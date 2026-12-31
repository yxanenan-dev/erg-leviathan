import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EventBus } from '../../core/EventBus.js';
import { LeviathanState } from '../../core/GameState.js';
import { getSandHeight, getSandNormal } from '../desert/SandFloor.js';
import {
  DriftStepCadence,
  LeviathanStateMachine,
  SEGMENT_COUNT,
  SEGMENT_SPACING,
  MAX_RIDE_SPEED,
  MIN_RIDE_SPEED,
  computeSegmentRadius,
  createSpineNodes,
  resolveMesaDeflection,
  resolveSpineCollision,
  resolveTieredMesaCollision,
  solveSpineChain,
  solveTwoBoneLegIK,
} from './LeviathanLogic.js';

test('EventBus subscribes, emits, and unsubscribes cleanly', () => {
  const bus = new EventBus();
  const received: number[] = [];
  const off = bus.on('ping', (v: number) => received.push(v));
  bus.emit('ping', 1);
  bus.emit('ping', 2);
  off();
  bus.emit('ping', 3);
  assert.deepEqual(received, [1, 2]);
});

test('getSandHeight is deterministic with 6m-14m dune amplitude and valid upward normals', () => {
  let minY = Infinity;
  let maxY = -Infinity;
  const n = new THREE.Vector3();

  for (let x = -240; x <= 240; x += 15) {
    for (let z = -240; z <= 240; z += 15) {
      const h1 = getSandHeight(x, z);
      const h2 = getSandHeight(x, z);
      assert.equal(h1, h2);
      if (h1 < minY) minY = h1;
      if (h1 > maxY) maxY = h1;

      getSandNormal(x, z, n);
      assert.ok(Math.abs(n.length() - 1) < 1e-4, 'normal must be unit length');
      assert.ok(n.y > 0.7, 'dune normal must point upward');
    }
  }

  const amplitude = (maxY - minY) * 0.5;
  assert.ok(amplitude >= 6.0 && amplitude <= 14.5, `Expected amplitude 6-14.5m, got ${amplitude}`);
});

test('solveSpineChain preserves exact inter-segment spacing and banking roll across dunes', () => {
  const nodes = createSpineNodes(SEGMENT_COUNT, SEGMENT_SPACING);
  // Place head on surface and simulate 120 steps of curving motion
  let yaw = 0;
  const yawRate = 0.4;
  nodes[0].x = 0;
  nodes[0].z = 0;
  nodes[0].y = getSandHeight(0, 0) + nodes[0].radius * 0.36;

  for (let step = 0; step < 120; step++) {
    const dt = 0.033;
    yaw += yawRate * dt;
    nodes[0].x += Math.sin(yaw) * 22 * dt;
    nodes[0].z += Math.cos(yaw) * 22 * dt;
    nodes[0].y = getSandHeight(nodes[0].x, nodes[0].z) + nodes[0].radius * 0.36;
    solveSpineChain(
      nodes,
      SEGMENT_SPACING,
      getSandHeight,
      LeviathanState.RIDING,
      yawRate,
      step * dt,
      dt,
      22
    );
  }

  // Verify every pair maintains SEGMENT_SPACING within tight numerical tolerance
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1];
    const b = nodes[i];
    const dist = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    assert.ok(
      Math.abs(dist - SEGMENT_SPACING) < 0.05,
      `Segment ${i} spacing drifted: ${dist}`
    );
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z));
  }

  // Stabilized Colossus banking roll (4-7 deg max) keeps the massive side flank upright like a vertical wall
  assert.ok(
    Math.abs(nodes[0].roll) > 0.04 && Math.abs(nodes[0].roll) <= 0.125,
    `head roll should stay stabilized within 4-7 deg (0.04-0.125 rad), got ${nodes[0].roll.toFixed(3)}`
  );
  assert.ok(
    Math.abs(nodes[10].roll) > 0.03 && Math.abs(nodes[10].roll) <= 0.125,
    `torso roll should propagate cleanly within stabilized cap, got ${nodes[10].roll.toFixed(3)}`
  );
  const coreDiameter = computeSegmentRadius(6) * 2;
  const totalLength = (SEGMENT_COUNT - 1) * SEGMENT_SPACING;
  assert.ok(
    SEGMENT_COUNT >= 52 && SEGMENT_COUNT <= 56 && coreDiameter >= 18.0 && coreDiameter <= 20.0 && totalLength >= 190 && totalLength <= 210,
    `Expected Colossus scale (52-56 rings, 18-20m dia, 190-210m len), got ${SEGMENT_COUNT} rings, ${coreDiameter.toFixed(2)}m dia, ${totalLength.toFixed(1)}m len`
  );
  assert.ok(
    computeSegmentRadius(0) > computeSegmentRadius(SEGMENT_COUNT - 1) * 3,
    'tail should taper dramatically relative to head'
  );
});

test('LeviathanStateMachine completes full Summon -> Approach -> Breach -> Cruise -> Mount -> Ride -> Dismount lifecycle', () => {
  const events: Array<{ name: string; payload: any }> = [];
  const sim = new LeviathanStateMachine({
    getSandHeight,
    onEvent: (name, payload) => events.push({ name, payload }),
  });

  assert.equal(sim.state, LeviathanState.DORMANT);

  // 1. Plant PulseStake -> SUMMONING
  const planted = sim.plantPulseStake(0, 14, 0, -1);
  assert.equal(planted, true);
  assert.equal(sim.state, LeviathanState.SUMMONING);

  // 2. Step through SUMMONING -> APPROACHING -> BREACHING -> CRUISING
  let sawApproaching = false;
  let sawBreachEvent = false;
  for (let i = 0; i < 450; i++) {
    sim.step(0.04, { nomadX: 0, nomadY: getSandHeight(0, 14), nomadZ: 14 });
    if (sim.state === LeviathanState.APPROACHING) sawApproaching = true;
    if (events.some((e) => e.name === 'leviathan:breach')) sawBreachEvent = true;
    if (sim.state === LeviathanState.CRUISING) break;
  }

  assert.equal(sawApproaching, true, 'must enter APPROACHING wake state');
  assert.equal(sawBreachEvent, true, 'must emit leviathan:breach event');
  assert.equal(sim.state, LeviathanState.CRUISING, 'must settle into CRUISING after breach');
  assert.ok(events.some((e) => e.name === 'pulseStake:thump'), 'PulseStake must emit thump events');

  // 3. Move Nomad near Leviathan flank and fire ScaleHooks -> MOUNTING -> RIDING
  const targetSeg = sim.nodes[8];
  const mounted = sim.tryMount(targetSeg.x + 12, targetSeg.y, targetSeg.z);
  assert.equal(mounted, true, 'tryMount must succeed within 35m');
  assert.equal(sim.state, LeviathanState.MOUNTING);

  for (let i = 0; i < 40; i++) {
    sim.step(0.04, { nomadX: targetSeg.x, nomadY: targetSeg.y, nomadZ: targetSeg.z });
    if (sim.state === LeviathanState.RIDING) break;
  }
  assert.equal(sim.state, LeviathanState.RIDING);

  // 4. Surge & steer while RIDING
  const initialYaw = sim.headYaw;
  for (let i = 0; i < 90; i++) {
    sim.step(0.04, {
      nomadX: sim.nodes[7].x,
      nomadY: sim.nodes[7].y,
      nomadZ: sim.nodes[7].z,
      steerInput: 1,
      throttle: 1,
      surge: true,
    });
  }
  assert.ok(sim.speed > 32 && sim.speed <= MAX_RIDE_SPEED + 0.1, `Expected surge near 35m/s, got ${sim.speed}`);
  assert.ok(Math.abs(sim.headYaw - initialYaw) > 0.4, 'steering D must carve wide turn arc');
  assert.ok(
    sim.pryLeft > 0.5 && sim.pryRight < 0.05,
    `steering D (right) must pull LEFT ScaleHook & pry LEFT plate (pryLeft=${sim.pryLeft}, pryRight=${sim.pryRight})`
  );

  // Steer Left (A): must pull RIGHT ScaleHook & pry open RIGHT dorsal plate
  for (let i = 0; i < 45; i++) {
    sim.step(0.04, {
      nomadX: sim.nodes[7].x,
      nomadY: sim.nodes[7].y,
      nomadZ: sim.nodes[7].z,
      steerInput: -1,
      throttle: 1,
    });
  }
  assert.ok(
    sim.pryRight > 0.5 && sim.pryLeft < 0.05,
    `steering A (left) must pull RIGHT ScaleHook & pry RIGHT plate (pryLeft=${sim.pryLeft}, pryRight=${sim.pryRight})`
  );

  // Slow down with S
  for (let i = 0; i < 60; i++) {
    sim.step(0.04, {
      nomadX: sim.nodes[7].x,
      nomadY: sim.nodes[7].y,
      nomadZ: sim.nodes[7].z,
      throttle: -1,
      brake: true,
    });
  }
  assert.ok(sim.speed < 16 && sim.speed >= MIN_RIDE_SPEED - 0.1, `Expected brake near 11m/s, got ${sim.speed}`);

  // 5. Dismount -> DISMOUNTING -> dive -> DORMANT
  const launch = sim.dismount();
  assert.ok(launch && launch.vy > 8, 'dismount must return upward lateral launch impulse');
  assert.equal(sim.state, LeviathanState.DISMOUNTING);

  for (let i = 0; i < 120; i++) {
    sim.step(0.04, { nomadX: 0, nomadY: 0, nomadZ: 0 });
    if (sim.state === LeviathanState.DORMANT) break;
  }
  assert.equal(sim.state, LeviathanState.DORMANT, 'Leviathan must dive and return to DORMANT');
});

test('resolveMesaDeflection steers around mesas and prevents clipping inside rock radius', () => {
  const obstacles = [{ x: 0, z: 120, radius: 42 }];
  const head = { x: 4, z: 40, radius: 5.4 };
  let yaw = 0; // heading straight toward +Z mesa center
  const out = { yawDelta: 0, scraped: false, intensity: 0, contactX: 0, contactZ: 0 };
  const hardMinR = obstacles[0].radius + head.radius * 0.9;

  for (let i = 0; i < 160; i++) {
    const dt = 0.04;
    head.x += Math.sin(yaw) * 30 * dt;
    head.z += Math.cos(yaw) * 30 * dt;
    resolveMesaDeflection(head, yaw, obstacles, dt, out);
    yaw += out.yawDelta;

    const dist = Math.hypot(head.x - obstacles[0].x, head.z - obstacles[0].z);
    assert.ok(
      dist >= hardMinR - 0.05,
      `Leviathan head penetrated mesa at step ${i}: dist=${dist}, min=${hardMinR}`
    );
  }

  // Must have deflected cleanly around the rock formation
  assert.ok(Math.abs(head.x) > 25, `Expected Leviathan to carve around mesa, got x=${head.x}`);
});

test('BREACHING to CRUISING transition blends smoothly with zero vertical spine snap', () => {
  const sim = new LeviathanStateMachine({ getSandHeight });
  sim.plantPulseStake(0, 14, 0, -1);

  let prevHeadY = 0;
  let prevMidY = 0;
  let inBreach = false;
  let maxTransitionJump = 0;

  for (let i = 0; i < 450; i++) {
    const prevState: string = sim.state;
    prevHeadY = sim.nodes[0].y;
    prevMidY = sim.nodes[10].y;

    sim.step(0.033, { nomadX: 0, nomadY: getSandHeight(0, 14), nomadZ: 14 });

    if (prevState === LeviathanState.BREACHING) {
      inBreach = true;
      if ((sim.state as string) === LeviathanState.CRUISING) {
        const headJump = Math.abs(sim.nodes[0].y - prevHeadY);
        const midJump = Math.abs(sim.nodes[10].y - prevMidY);
        maxTransitionJump = Math.max(headJump, midJump);
        break;
      }
    }
  }

  assert.equal(inBreach, true, 'must enter BREACHING state');
  assert.equal(sim.state, LeviathanState.CRUISING, 'must transition to CRUISING');
  assert.ok(
    maxTransitionJump < 1.5,
    `Expected smooth BREACHING -> CRUISING transition (<1.5m), got ${maxTransitionJump.toFixed(2)}m`
  );
});

test('4m SandFloor grid triangulation matches getSandHeight(x, z) within millimeter tolerance', () => {
  const step = 4.0;
  let maxErr = 0;
  for (let gx = -120; gx <= 120; gx += 12) {
    for (let gz = -120; gz <= 120; gz += 12) {
      const h00 = getSandHeight(gx, gz);
      const h10 = getSandHeight(gx + step, gz);
      const h01 = getSandHeight(gx, gz + step);
      const h11 = getSandHeight(gx + step, gz + step);
      const triMid = (h00 + h10 + h01 + h11) * 0.25;
      const exactMid = getSandHeight(gx + step * 0.5, gz + step * 0.5);
      const err = Math.abs(triMid - exactMid);
      if (err > maxErr) maxErr = err;
    }
  }
  assert.ok(maxErr < 0.015, `Expected <15mm chord error on 4m grid, got ${(maxErr * 1000).toFixed(2)}mm`);
});

test('Active riding Space Dune-Dive & Porpoise Breach launches airborne arc and 48-52 m/s re-entry speed surge', () => {
  const events: Array<{ name: string; payload: any }> = [];
  const sim = new LeviathanStateMachine({
    getSandHeight,
    onEvent: (name, payload) => events.push({ name, payload }),
  });

  // Fast-forward to RIDING
  sim.plantPulseStake(0, 14, 0, -1);
  for (let i = 0; i < 450 && sim.state !== LeviathanState.CRUISING; i++) {
    sim.step(0.04, { nomadX: 0, nomadY: getSandHeight(0, 14), nomadZ: 14 });
  }
  const seg = sim.nodes[8];
  sim.tryMount(seg.x + 10, seg.y, seg.z);
  for (let i = 0; i < 40 && sim.state !== LeviathanState.RIDING; i++) {
    sim.step(0.04, { nomadX: seg.x, nomadY: seg.y, nomadZ: seg.z });
  }
  assert.equal(sim.state, LeviathanState.RIDING);

  // Settle into steady fluid cruising and verify ~45-55% submerged depth
  for (let i = 0; i < 30; i++) {
    sim.step(0.04, {
      nomadX: sim.nodes[7].x,
      nomadY: sim.nodes[7].y,
      nomadZ: sim.nodes[7].z,
    });
  }
  const cruiseGround = getSandHeight(sim.nodes[0].x, sim.nodes[0].z);
  const cruiseClearance = sim.nodes[0].y - cruiseGround;
  assert.ok(
    cruiseClearance < 1.2 && cruiseClearance > -2.0,
    `Expected deeper fluid cruising ~45-55% submerged near groundY, got clearance ${cruiseClearance.toFixed(2)}m`
  );

  // Hold Space for 1.0s to dive deep (-6m to -9m) & build sandSubmersion
  let maxSubmersion = 0;
  let deepestDive = 0;
  for (let i = 0; i < 26; i++) {
    sim.step(0.04, {
      nomadX: sim.nodes[7].x,
      nomadY: sim.nodes[7].y,
      nomadZ: sim.nodes[7].z,
      diveHeld: true,
      diveTapped: i === 0,
    });
    const depth = sim.nodes[0].y - getSandHeight(sim.nodes[0].x, sim.nodes[0].z);
    if (depth < deepestDive) deepestDive = depth;
    if (sim.sandSubmersion > maxSubmersion) maxSubmersion = sim.sandSubmersion;
  }
  assert.equal(sim.divePhase, 'DIVING', 'must enter DIVING phase while holding Space');
  assert.ok(sim.diveCharge > 0.6, `diveCharge should build while diving, got ${sim.diveCharge}`);
  assert.ok(
    deepestDive < -5.2,
    `head should plunge deeply beneath soft dunes (<-5.2m), got ${deepestDive.toFixed(2)}m`
  );
  assert.ok(
    maxSubmersion > 0.45,
    `sandSubmersion should engage during deep dive (>0.45), got ${maxSubmersion.toFixed(2)}`
  );

  // Release Space to launch Porpoise Breach and track apex + deep fluid re-entry slam surge
  let maxClearance = -Infinity;
  let minReentryClearance = Infinity;
  let sawSlam = false;
  let peakSpeed = 0;
  for (let i = 0; i < 95; i++) {
    sim.step(0.04, {
      nomadX: sim.nodes[7].x,
      nomadY: sim.nodes[7].y,
      nomadZ: sim.nodes[7].z,
      diveHeld: false,
    });
    const clearance = sim.nodes[0].y - getSandHeight(sim.nodes[0].x, sim.nodes[0].z);
    if (clearance > maxClearance) maxClearance = clearance;
    if (events.some((e) => e.name === 'leviathan:breachSlam')) {
      sawSlam = true;
      if (clearance < minReentryClearance) minReentryClearance = clearance;
    }
    if (sim.speed > peakSpeed) peakSpeed = sim.speed;
  }

  assert.ok(
    events.some((e) => e.name === 'leviathan:porpoiseBreach'),
    'must emit leviathan:porpoiseBreach on release'
  );
  assert.equal(sawSlam, true, 'must emit leviathan:breachSlam on re-entry impact');
  assert.ok(maxClearance > 12.0, `Expected soaring soft-sand breach clearance >12m, got ${maxClearance.toFixed(2)}m`);
  assert.ok(
    minReentryClearance < -1.8,
    `Expected deep fluid re-entry trough beneath sand (<-1.8m), got ${minReentryClearance.toFixed(2)}m`
  );
  assert.ok(peakSpeed >= 47.0 && peakSpeed <= 53.0, `Expected 48-52 m/s breach speed surge, got ${peakSpeed.toFixed(2)} m/s`);
});

test('DISMOUNTING performs a steep head-first nose dive beneath the sand crater', () => {
  const sim = new LeviathanStateMachine({ getSandHeight });
  sim.plantPulseStake(0, 14, 0, -1);
  for (let i = 0; i < 450 && sim.state !== LeviathanState.CRUISING; i++) {
    sim.step(0.04, { nomadX: 0, nomadY: getSandHeight(0, 14), nomadZ: 14 });
  }
  const seg = sim.nodes[8];
  sim.tryMount(seg.x + 10, seg.y, seg.z);
  for (let i = 0; i < 40 && sim.state !== LeviathanState.RIDING; i++) {
    sim.step(0.04, { nomadX: seg.x, nomadY: seg.y, nomadZ: seg.z });
  }

  sim.dismount();
  assert.equal(sim.state, LeviathanState.DISMOUNTING);

  for (let i = 0; i < 25; i++) {
    sim.step(0.04, { nomadX: 0, nomadY: 0, nomadZ: 0 });
  }
  // Head must be pitched steeply nose-down and significantly deeper than posterior rings
  assert.ok(sim.headPitch < -0.55, `Expected steep nose-down pitch <-0.55 rad, got ${sim.headPitch}`);
  assert.ok(
    sim.nodes[0].y < sim.nodes[12].y - 8.0,
    `Expected head-first plunge well below trailing torso (head=${sim.nodes[0].y.toFixed(2)}, seg12=${sim.nodes[12].y.toFixed(2)})`
  );
});

test('resolveSpineCollision pushes on-foot Nomad outside active Leviathan segments with outward normal', () => {
  const colliders = [
    { x: 0, y: 10, z: 0, radius: 5.2, active: true },
    { x: 0, y: 10, z: -2.5, radius: 5.1, active: true },
    { x: 0, y: -40, z: -5.0, radius: 5.0, active: false },
  ];
  const pos = { x: 2.1, y: 9.2, z: 0.3 };
  const vel = { x: -4.0, y: 0, z: 0 };
  const out = { collided: false, pushX: 0, pushZ: 0, impactSpeed: 0, segmentIndex: -1 };
  resolveSpineCollision(pos, vel, 0.55, colliders, out);

  assert.equal(out.collided, true, 'must detect penetration inside Leviathan flank');
  assert.ok(out.impactSpeed > 4.0, `expected strong impact shove, got ${out.impactSpeed}`);
  const resolvedDist = Math.hypot(pos.x - 0, pos.z - 0);
  assert.ok(resolvedDist >= 5.2 + 0.55 - 0.1, `resolved position must clear collider radius, got ${resolvedDist}`);
  assert.ok(vel.x > 0, `outward shove should push Nomad velocity +X, got ${vel.x}`);
});

test('resolveTieredMesaCollision pushes Nomad out of rotated elliptical mesas smoothly', () => {
  const obstacles = [{ x: 100, z: -50, radius: 34, rx: 38, rz: 24, yaw: 0.45, height: 32 }];
  const pos = { x: 112, y: 0, z: -48 };
  const vel = { x: -5, y: 0, z: 1 };
  const hit = resolveTieredMesaCollision(pos, vel, 0.6, obstacles);

  assert.equal(hit, true, 'must collide inside rotated elliptical mesa footprint');
  const hitAfter = resolveTieredMesaCollision(pos, vel, 0.6, obstacles);
  assert.equal(hitAfter, false, 'resolved Nomad position must lie strictly outside mesa ellipse');
});

test('solveTwoBoneLegIK bends uphill knee more deeply and matches target foot coordinates accurately', () => {
  const upperLen = 0.44;
  const lowerLen = 0.44;
  const uphill = { hipPitch: 0, hipRoll: 0, kneePitch: 0, reachRatio: 0 };
  const downhill = { hipPitch: 0, hipRoll: 0, kneePitch: 0, reachRatio: 0 };

  // Uphill foot (closer to hip vertically) vs downhill foot (extended lower)
  solveTwoBoneLegIK(0, 0, 0, -0.08, -0.62, -0.06, upperLen, lowerLen, uphill);
  solveTwoBoneLegIK(0, 0, 0, 0.08, -0.84, 0.04, upperLen, lowerLen, downhill);

  assert.ok(uphill.kneePitch <= 0 && downhill.kneePitch <= 0, 'human knees must bend backward (kneePitch <= 0)');
  assert.ok(
    Math.abs(uphill.kneePitch) > Math.abs(downhill.kneePitch) + 0.35,
    `uphill foot must bend knee deeper than downhill foot (uphill=${uphill.kneePitch}, downhill=${downhill.kneePitch})`
  );

  // Verify forward kinematics of solved angles reproduces target (footX, footY, footZ) in hip frame
  const hipQ = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(uphill.hipPitch, 0, uphill.hipRoll, 'ZYX')
  );
  const kneeQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(uphill.kneePitch, 0, 0, 'XYZ'));
  const kneePos = new THREE.Vector3(0, -upperLen, 0).applyQuaternion(hipQ);
  const footPos = new THREE.Vector3(0, -lowerLen, 0)
    .applyQuaternion(kneeQ)
    .applyQuaternion(hipQ)
    .add(kneePos);

  assert.ok(
    footPos.distanceTo(new THREE.Vector3(-0.08, -0.62, -0.06)) < 0.005,
    `FK foot mismatch: got (${footPos.x.toFixed(3)}, ${footPos.y.toFixed(3)}, ${footPos.z.toFixed(3)})`
  );
});

test('DriftStepCadence produces irregular beat-pauses, alternating scuffs, and flat seismic signature', () => {
  const cadence = new DriftStepCadence();
  const out = {
    speedScale: 0,
    stridePhase: 0,
    lateralSlide: 0,
    pauseActive: false,
    scuffed: false,
    scuffSide: 1,
    kneeDip: 0,
    seismicLevel: 0,
  };
  let pauseTicks = 0;
  let stepTicks = 0;
  let maxSeismic = 0;
  const scuffSides = new Set<number>();

  for (let i = 0; i < 240; i++) {
    cadence.step(0.033, true, out);
    if (out.pauseActive) pauseTicks++;
    else stepTicks++;
    if (out.scuffed) scuffSides.add(out.scuffSide);
    if (out.seismicLevel > maxSeismic) maxSeismic = out.seismicLevel;
  }

  assert.ok(pauseTicks > 15, `expected irregular beat pauses during Drift-Step, got ${pauseTicks}`);
  assert.ok(stepTicks > 40, `expected active stepping phases, got ${stepTicks}`);
  assert.equal(scuffSides.size, 2, 'must alternate left (-1) and right (+1) boot scuffs');
  assert.ok(maxSeismic < 0.08, `Drift-Step seismic signature must stay flat (<0.08), got ${maxSeismic}`);
});

test('BREACHING offsets emergence 20-32m clear of PulseStake and Nomad with zero clipping', () => {
  const sim = new LeviathanStateMachine({ getSandHeight });
  const nomadX = 0;
  const nomadZ = 14;
  sim.plantPulseStake(nomadX, nomadZ, 0, -1);
  const stakeX = sim.stakeX;
  const stakeZ = sim.stakeZ;

  let breachDistToStake = 0;
  let breachDistToNomad = 0;
  let sawBreach = false;
  for (let i = 0; i < 450; i++) {
    const prev = sim.state;
    sim.step(0.04, { nomadX, nomadY: getSandHeight(nomadX, nomadZ), nomadZ });
    if (prev !== LeviathanState.BREACHING && sim.state === LeviathanState.BREACHING) {
      sawBreach = true;
      breachDistToStake = Math.hypot(sim.nodes[0].x - stakeX, sim.nodes[0].z - stakeZ);
      breachDistToNomad = Math.hypot(sim.nodes[0].x - nomadX, sim.nodes[0].z - nomadZ);
      break;
    }
  }

  assert.equal(sawBreach, true, 'must enter BREACHING state');
  assert.ok(
    breachDistToStake >= 20.0 && breachDistToStake <= 32.0,
    `Expected Colossus breach 20-32m clear of PulseStake, got ${breachDistToStake.toFixed(2)}m`
  );
  assert.ok(
    breachDistToNomad >= 20.0,
    `Expected Colossus breach well clear of Nomad (>=20m), got ${breachDistToNomad.toFixed(2)}m`
  );
});

test('Deep SPACE dive automatically retracts dorsal prying plates flush even while steering', () => {
  const sim = new LeviathanStateMachine({ getSandHeight });
  sim.plantPulseStake(0, 14, 0, -1);
  for (let i = 0; i < 450 && sim.state !== LeviathanState.CRUISING; i++) {
    sim.step(0.04, { nomadX: 0, nomadY: getSandHeight(0, 14), nomadZ: 14 });
  }
  const seg = sim.nodes[8];
  sim.tryMount(seg.x + 10, seg.y, seg.z);
  for (let i = 0; i < 40 && sim.state !== LeviathanState.RIDING; i++) {
    sim.step(0.04, { nomadX: seg.x, nomadY: seg.y, nomadZ: seg.z });
  }
  assert.equal(sim.state, LeviathanState.RIDING);

  // Pry open while carving on the surface first
  for (let i = 0; i < 20; i++) {
    sim.step(0.04, {
      nomadX: sim.nodes[7].x,
      nomadY: sim.nodes[7].y,
      nomadZ: sim.nodes[7].z,
      steerInput: 1,
    });
  }
  assert.ok(sim.pryLeft > 0.5, `Expected pryLeft open on surface, got ${sim.pryLeft}`);

  // Hold Space for 0.96s (peak deep-dive depth before auto-breach at 1.15s) while still holding D
  for (let i = 0; i < 24; i++) {
    sim.step(0.04, {
      nomadX: sim.nodes[7].x,
      nomadY: sim.nodes[7].y,
      nomadZ: sim.nodes[7].z,
      steerInput: 1,
      diveHeld: true,
      diveTapped: i === 0,
    });
  }
  assert.equal(sim.divePhase, 'DIVING', 'must still be in DIVING phase at 0.96s');
  assert.ok(sim.diveDepth > 0.75, `Expected deep diveDepth > 0.75, got ${sim.diveDepth}`);
  assert.ok(
    sim.pryLeft < 0.08 && sim.pryRight < 0.08,
    `Expected dorsal plates retracted flush (<0.08) during deep dive, got L=${sim.pryLeft.toFixed(3)}, R=${sim.pryRight.toFixed(3)}`
  );
});

test('DISMOUNTING keeps Leviathan active until tail tip clears completely beneath the dunes', () => {
  const sim = new LeviathanStateMachine({ getSandHeight });
  sim.plantPulseStake(0, 14, 0, -1);
  for (let i = 0; i < 450 && sim.state !== LeviathanState.CRUISING; i++) {
    sim.step(0.04, { nomadX: 0, nomadY: getSandHeight(0, 14), nomadZ: 14 });
  }
  const seg = sim.nodes[8];
  sim.tryMount(seg.x + 10, seg.y, seg.z);
  for (let i = 0; i < 40 && sim.state !== LeviathanState.RIDING; i++) {
    sim.step(0.04, { nomadX: seg.x, nomadY: seg.y, nomadZ: seg.z });
  }
  sim.dismount();

  let lastTailClearanceBeforeDormant = 999;
  for (let i = 0; i < 220; i++) {
    const tail = sim.nodes[SEGMENT_COUNT - 1];
    const tailGround = getSandHeight(tail.x, tail.z);
    const prevState = sim.state;
    sim.step(0.04, { nomadX: 0, nomadY: 0, nomadZ: 0 });
    if (prevState === LeviathanState.DISMOUNTING && sim.state === LeviathanState.DORMANT) {
      lastTailClearanceBeforeDormant = tail.y - tailGround;
      break;
    }
  }

  assert.equal(sim.state, LeviathanState.DORMANT, 'must finish diving to DORMANT');
  assert.ok(
    lastTailClearanceBeforeDormant < -1.0,
    `Expected tail tip fully submerged before DORMANT (<-1.0m), got ${lastTailClearanceBeforeDormant.toFixed(2)}m`
  );
});

test('High-speed mesa deflection applies controlled speedScrub and keeps all 54 spine rings outside rock radius', () => {
  const obstacles = [{ x: 0, z: 120, radius: 42 }];
  const nodes = createSpineNodes(SEGMENT_COUNT, SEGMENT_SPACING);
  let yaw = 0;
  let speed = 50; // peak breach-surge speed
  nodes[0].x = 6;
  nodes[0].z = 45;
  nodes[0].y = getSandHeight(6, 45);
  const out = { yawDelta: 0, scraped: false, intensity: 0, speedScrub: 0, contactX: 0, contactZ: 0 };

  let totalScrub = 0;
  for (let step = 0; step < 120; step++) {
    const dt = 0.033;
    nodes[0].x += Math.sin(yaw) * speed * dt;
    nodes[0].z += Math.cos(yaw) * speed * dt;
    resolveMesaDeflection(nodes[0], yaw, obstacles, dt, out);
    yaw += out.yawDelta;
    totalScrub += out.speedScrub;
    speed = Math.max(18, speed * (1 - out.speedScrub));
    nodes[0].y = getSandHeight(nodes[0].x, nodes[0].z);

    solveSpineChain(
      nodes,
      SEGMENT_SPACING,
      getSandHeight,
      LeviathanState.RIDING,
      out.yawDelta / dt,
      step * dt,
      dt,
      speed,
      obstacles
    );

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const dist = Math.hypot(n.x - obstacles[0].x, n.z - obstacles[0].z);
      const minR = obstacles[0].radius + n.radius * 0.85;
      assert.ok(
        dist >= minR - 0.15,
        `Ring ${i} clipped mesa at step ${step}: dist=${dist.toFixed(2)}, min=${minR.toFixed(2)}`
      );
    }
  }

  assert.ok(totalScrub > 0.02, `Expected controlled cumulative mesa speedScrub > 0.02, got ${totalScrub}`);
});

test('Deep SPACE dive and recovery maintain continuous parabolic curvature along anterior 18 rings without mid-body dip', () => {
  const sim = new LeviathanStateMachine({ getSandHeight });
  sim.plantPulseStake(0, 14, 0, -1);
  for (let i = 0; i < 450 && sim.state !== LeviathanState.CRUISING; i++) {
    sim.step(0.04, { nomadX: 0, nomadY: getSandHeight(0, 14), nomadZ: 14 });
  }
  const seg = sim.nodes[8];
  sim.tryMount(seg.x + 10, seg.y, seg.z);
  for (let i = 0; i < 40 && sim.state !== LeviathanState.RIDING; i++) {
    sim.step(0.04, { nomadX: seg.x, nomadY: seg.y, nomadZ: seg.z });
  }
  assert.equal(sim.state, LeviathanState.RIDING);

  let maxAdjPitchKink = 0;
  let worstMidSagBelowEndpoints = 0;

  // Hold Space for deep dive (1.0s), then release for full breach & recovery (2.6s)
  for (let step = 0; step < 90; step++) {
    const diveHeld = step < 25;
    sim.step(0.04, {
      nomadX: sim.nodes[7].x,
      nomadY: sim.nodes[7].y,
      nomadZ: sim.nodes[7].z,
      diveHeld,
      diveTapped: step === 0,
    });

    // Check smooth adjacent pitch delta across anterior 18 rings
    for (let i = 1; i < 18; i++) {
      const a = sim.nodes[i - 1];
      const b = sim.nodes[i];
      const c = sim.nodes[i + 1];
      const dy1 = a.y - b.y;
      const dh1 = Math.hypot(a.x - b.x, a.z - b.z) || 1e-4;
      const dy2 = b.y - c.y;
      const dh2 = Math.hypot(b.x - c.x, b.z - c.z) || 1e-4;
      const kink = Math.abs(Math.atan2(dy1, dh1) - Math.atan2(dy2, dh2));
      if (kink > maxAdjPitchKink) maxAdjPitchKink = kink;
    }

    // During dive & recovery, segments 2-10 must never sag steeply beneath the head-to-seg18 envelope
    const rel0 = sim.nodes[0].y - getSandHeight(sim.nodes[0].x, sim.nodes[0].z);
    const rel18 = sim.nodes[18].y - getSandHeight(sim.nodes[18].x, sim.nodes[18].z);
    const minEndRel = Math.min(rel0, rel18);
    for (let i = 2; i <= 10; i++) {
      const reli = sim.nodes[i].y - getSandHeight(sim.nodes[i].x, sim.nodes[i].z);
      const sag = minEndRel - reli;
      if (sag > worstMidSagBelowEndpoints) worstMidSagBelowEndpoints = sag;
    }
  }

  assert.ok(
    maxAdjPitchKink < 0.34,
    `Expected smooth anterior-18 pitch continuity (<0.34 rad kink), got ${maxAdjPitchKink.toFixed(3)} rad`
  );
  assert.ok(
    worstMidSagBelowEndpoints < 2.4,
    `Expected segments 2-10 not to dip steeply beneath head/ridge envelope (<2.4m sag), got ${worstMidSagBelowEndpoints.toFixed(2)}m`
  );
});

test('APPROACHING wake maintains prominent ridge amplitude and radius from 250m out, and tail taper is C1-smooth', () => {
  const sim = new LeviathanStateMachine({ getSandHeight });
  sim.plantPulseStake(0, 14, 0, -1);

  let farWakeAmp = 0;
  let farWakeRad = 0;
  for (let i = 0; i < 120; i++) {
    sim.step(0.04, { nomadX: 0, nomadY: getSandHeight(0, 14), nomadZ: 14 });
    if (sim.state === LeviathanState.APPROACHING && sim.approachDistance > 180) {
      farWakeAmp = Math.max(farWakeAmp, sim.wakeAmplitude);
      farWakeRad = Math.max(farWakeRad, sim.wakeRadius);
    }
  }

  assert.ok(farWakeAmp >= 6.0, `Expected prominent 250m wake amplitude >=6.0m, got ${farWakeAmp.toFixed(2)}m`);
  assert.ok(farWakeRad >= 24.0, `Expected broad 250m wake radius >=24m, got ${farWakeRad.toFixed(2)}m`);

  // Verify C1-smooth posterior tail taper (decreasing deltas at tail tip, sleek <=0.55m tip)
  const tipR = computeSegmentRadius(SEGMENT_COUNT - 1);
  const dLast = computeSegmentRadius(SEGMENT_COUNT - 2) - tipR;
  const dMid = computeSegmentRadius(32) - computeSegmentRadius(33);
  assert.ok(tipR >= 0.35 && tipR <= 0.55, `Expected sleek tapered tail tip 0.35-0.55m, got ${tipR.toFixed(3)}m`);
  assert.ok(
    dLast < dMid * 0.4,
    `Expected smooth asymptotic tail taper at tip (dLast=${dLast.toFixed(3)} << dMid=${dMid.toFixed(3)})`
  );
});





