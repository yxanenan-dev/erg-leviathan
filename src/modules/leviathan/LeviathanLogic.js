import { LeviathanState, LEVIATHAN_SEGMENT_COUNT } from '../../core/GameState.js';

export const SEGMENT_COUNT = LEVIATHAN_SEGMENT_COUNT; // 54 overlapping armored rings
export const SEGMENT_SPACING = 3.75; // 53 * 3.75 = 198.75m total colossus length
export const HEAD_RADIUS = 9.4; // ~18.8m head / ~19.55m core shoulder diameter
export const MOUNT_RANGE = 50.0; // meters from Colossus flank
export const APPROACH_START_DIST = 250.0; // meters
export const RIDER_SEGMENT_INDEX = 7; // base dorsal saddle reference behind anterior crown

export const BASE_CRUISE_SPEED = 18.0;
export const DEFAULT_RIDE_SPEED = 24.0;
export const MIN_RIDE_SPEED = 11.0;
export const MAX_RIDE_SPEED = 36.0;
export const BREACH_BOOST_SPEED = 51.0;

/**
 * Computes anatomical radius (in meters) for segment i of total.
 * Tapered anterior armored crown leading into colossal muscular shoulders (~19.55m dia) and sleek tapering tail.
 * @param {number} index
 * @param {number} [total]
 * @returns {number}
 */
export function computeSegmentRadius(index, total = SEGMENT_COUNT) {
  const t = index / Math.max(1, total - 1);
  // Continuous C1-smooth anterior-to-tail profile:
  // sculpted anterior crown (0.78R) swelling smoothly to colossal shoulders (1.04R)
  // then tapering organically with zero terminal slope kink down to a sleek 0.48m tail tip.
  const crownSwell = t < 0.12 ? 0.78 + 0.26 * (0.5 - 0.5 * Math.cos((t / 0.12) * Math.PI)) : 1.04;
  const tailT = Math.max(0, (t - 0.12) / 0.88);
  const tailFrac = Math.pow(tailT, 1.32);
  const smoothTail = 1.0 - tailFrac * tailFrac * (3.0 - 2.0 * tailFrac);
  const bodyProfile = 0.48 + (HEAD_RADIUS * 1.04 - 0.48) * smoothTail;
  return t < 0.12 ? HEAD_RADIUS * crownSwell : bodyProfile;
}

/**
 * Creates pre-allocated spine node objects (zero per-frame allocations later).
 * @param {number} [count]
 * @param {number} [spacing]
 */
export function createSpineNodes(count = SEGMENT_COUNT, spacing = SEGMENT_SPACING) {
  const nodes = new Array(count);
  for (let i = 0; i < count; i++) {
    nodes[i] = {
      x: 0,
      y: -30,
      z: -250 - i * spacing,
      roll: 0,
      radius: computeSegmentRadius(i, count),
      sandContact: 0,
    };
  }
  return nodes;
}

/**
 * Smoothly deflects and clamps the Leviathan's head around solid rock mesas.
 * Uses a soft tangent repulsion envelope plus a hard radial clamp at
 * `mesaRadius + bodyRadius * 0.9`, writing results into `out` (zero GC).
 *
 * @param {{ x: number, z: number, radius: number }} head
 * @param {number} headYaw
 * @param {Array<{ x: number, z: number, radius: number }>} obstacles
 * @param {number} dt
 * @param {{ yawDelta: number, scraped: boolean, intensity: number, contactX: number, contactZ: number }} out
 */
export function resolveMesaDeflection(head, headYaw, obstacles, dt, out) {
  out.yawDelta = 0;
  out.scraped = false;
  out.intensity = 0;
  out.speedScrub = 0;
  out.contactX = head.x;
  out.contactZ = head.z;

  if (!obstacles || obstacles.length === 0) return out;

  const fwdX = Math.sin(headYaw);
  const fwdZ = Math.cos(headYaw);
  const bodyClear = head.radius * 0.92;
  const softMargin = 38.0;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    let dx = head.x - obs.x;
    let dz = head.z - obs.z;
    let distSq = dx * dx + dz * dz;
    const hardR = obs.radius + bodyClear;
    const softR = hardR + softMargin;

    if (distSq >= softR * softR) continue;

    if (distSq < 1e-4) {
      dx = fwdX || 1;
      dz = fwdZ || 0;
      distSq = 1;
    }
    const dist = Math.sqrt(distSq);
    const nx = dx / dist;
    const nz = dz / dist;

    // Two candidate tangents around the mesa; pick the one best aligned with current heading
    const t1x = -nz;
    const t1z = nx;
    const dotT1 = t1x * fwdX + t1z * fwdZ;
    const tx = dotT1 >= 0 ? t1x : -t1x;
    const tz = dotT1 >= 0 ? t1z : -t1z;

    // Smooth proximity factor 0 at outer soft boundary -> 1 at hard cliff wall
    const prox = Math.max(0, Math.min(1, (softR - dist) / softMargin));
    const smoothProx = prox * prox * (3 - 2 * prox);
    const approaching = -(fwdX * nx + fwdZ * nz); // > 0 when heading into mesa

    if (approaching > -0.18) {
      // Blend target heading slightly outward along the tangent so it carves around without shuddering
      const pushOut = 0.22 + smoothProx * 0.24;
      const desiredX = tx + nx * pushOut;
      const desiredZ = tz + nz * pushOut;
      const desiredYaw = Math.atan2(desiredX, desiredZ);

      let diff = desiredYaw - headYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;

      const steerStrength = (1.8 + smoothProx * 5.2) * smoothProx;
      out.yawDelta += diff * Math.min(0.85, steerStrength * dt);
      if (smoothProx > 0.45 && approaching > 0.12) {
        const grazeScrub = Math.min(0.18, smoothProx * approaching * 0.24 * dt * 3.5);
        out.speedScrub = Math.max(out.speedScrub, grazeScrub);
      }
    }

    // Hard radial clamp at mesaRadius + bodyRadius * 0.92 so Leviathan never clips inside rock
    if (dist < hardR) {
      head.x = obs.x + nx * (hardR + 0.04);
      head.z = obs.z + nz * (hardR + 0.04);

      // Align smoothly along outward tangent without jittering back into rock
      if (approaching > -0.05) {
        const tangYaw = Math.atan2(tx + nx * 0.14, tz + nz * 0.14);
        let diff = tangYaw - headYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        out.yawDelta += diff * Math.min(0.9, dt * 12.5);
      }

      const impactAngle = Math.max(0, approaching);
      out.scraped = true;
      out.intensity = Math.max(out.intensity, Math.min(1, 0.42 + impactAngle * 0.58));
      // Controlled speed scrub proportional to oblique grazing vs. steeper impact
      out.speedScrub = Math.max(out.speedScrub, Math.min(0.42, (0.1 + impactAngle * 0.32) * dt * 3.5));
      out.contactX = obs.x + nx * obs.radius;
      out.contactZ = obs.z + nz * obs.radius;
    }
  }

  return out;
}

/**
 * Follow-the-leader distance-constrained kinematic chain solver.
 * Ensures segments never flatten awkwardly, pitch cleanly over dunes,
 * maintain exact inter-segment spacing, wrap around mesas, and roll/bank during turns.
 *
 * @param {Array<{x:number,y:number,z:number,roll:number,radius:number,sandContact:number}>} nodes
 * @param {number} spacing
 * @param {(x:number,z:number)=>number} getSandHeight
 * @param {string} state
 * @param {number} headYawRate
 * @param {number} elapsedTime
 * @param {number} dt
 * @param {number} speed
 * @param {Array<{ x: number, z: number, radius: number }>} [obstacles]
 * @param {number} [breachSettleBlend] 0 during peak breach leap -> 1 when settling onto surface
 * @param {'NONE' | 'DIVING' | 'BREACHING'} [divePhase]
 * @param {number} [diveDepth] 0..1 active riding submergence factor
 * @param {number} [carveFactor] 0..1 active Power-Carve R-turn intensity
 */
export function solveSpineChain(
  nodes,
  spacing,
  getSandHeight,
  state,
  headYawRate,
  elapsedTime,
  dt,
  speed,
  obstacles = null,
  breachSettleBlend = 0,
  divePhase = 'NONE',
  diveDepth = 0,
  carveFactor = 0
) {
  const count = nodes.length;
  if (count === 0) return;

  // LOCK LEVIATHAN ROLL STRICTLY UPRIGHT (<= 5 deg max!):
  // Keeps the massive 19.5m armored side flank steep & vertical while the rider swings 75-86 deg horizontally off it!
  const rollGain = 0.11 + carveFactor * 0.02;
  const maxRoll = 0.068 + carveFactor * 0.014; // 3.9° normal -> 4.7° max R-turn (strictly <= 5°!)
  const targetHeadRoll = Math.max(-maxRoll, Math.min(maxRoll, -headYawRate * rollGain));
  const rollBlend = 1 - Math.exp(-(7.5 + carveFactor * 3.5) * dt);
  nodes[0].roll += (targetHeadRoll - nodes[0].roll) * rollBlend;

  const isSurfaceMode =
    state === LeviathanState.CRUISING ||
    state === LeviathanState.MOUNTING ||
    state === LeviathanState.RIDING;
  const isDivingOut = state === LeviathanState.DISMOUNTING;
  const isInitialBreach = state === LeviathanState.BREACHING;
  const isRidingPorpoise = state === LeviathanState.RIDING && divePhase === 'BREACHING';
  const isRidingSubmerge = state === LeviathanState.RIDING && divePhase === 'DIVING';

  // Head sand contact check & relative head elevation for unbroken anterior-18 diving/breach arch
  const headGround = getSandHeight(nodes[0].x, nodes[0].z);
  const headRelY = nodes[0].y - headGround;
  nodes[0].sandContact =
    headRelY < nodes[0].radius * 1.08 && headRelY > -nodes[0].radius * 1.5 ? 1 : 0;

  const waveSpeed = 3.2 + speed * 0.14;
  const waveAmp = isSurfaceMode ? 0.036 + carveFactor * 0.035 : isInitialBreach ? 0.015 : 0.01;
  const rollPropagate = 1 - Math.exp(-(10.5 + carveFactor * 3.5) * dt);
  const hasObstacles = Boolean(obstacles && obstacles.length > 0);
  const undulateSpeed = 2.4 + speed * 0.068;
  const anteriorSpan = 18;
  const whipSign = headYawRate > 0.01 ? -1 : headYawRate < -0.01 ? 1 : 0;

  for (let i = 1; i < count; i++) {
    const prev = nodes[i - 1];
    const curr = nodes[i];

    let dx = curr.x - prev.x;
    let dy = curr.y - prev.y;
    let dz = curr.z - prev.z;

    let distSq = dx * dx + dy * dy + dz * dz;
    if (distSq < 1e-8) {
      dx = 0;
      dy = 0;
      dz = 1;
      distSq = 1;
    }

    const invDist = 1 / Math.sqrt(distSq);
    dx *= invDist;
    dy *= invDist;
    dz *= invDist;

    // Serpentine slither + dramatic S-curve whip wave traveling cleanly down all 54 rings during Power-Carve R-turns
    const uBody = i / count;
    const slither = Math.sin(elapsedTime * waveSpeed - i * 0.34) * waveAmp * uBody;
    const whipCurve =
      isSurfaceMode && carveFactor > 0.02
        ? (Math.sin(uBody * Math.PI * 2.2 - elapsedTime * 5.8) * 0.064 +
            whipSign * Math.sin(uBody * Math.PI) * 0.056) *
          carveFactor
        : 0;
    const lateralOffset = (slither + whipCurve) * spacing;
    const perpX = -dz;
    const perpZ = dx;

    let nx = prev.x + dx * spacing + perpX * lateralOffset;
    let ny = prev.y + dy * spacing;
    let nz = prev.z + dz * spacing + perpZ * lateralOffset;

    // Keep trailing body rings wrapping cleanly around solid rock mesas in ALL active states (including dives & breaches!)
    if (hasObstacles && (isSurfaceMode || isInitialBreach || isDivingOut)) {
      const segClear = curr.radius * 0.9;
      for (let o = 0; o < obstacles.length; o++) {
        const obs = obstacles[o];
        const odx = nx - obs.x;
        const odz = nz - obs.z;
        const minR = obs.radius + segClear;
        const oDistSq = odx * odx + odz * odz;
        if (oDistSq < minR * minR && oDistSq > 1e-6) {
          const invODist = minR / Math.sqrt(oDistSq);
          nx = obs.x + odx * invODist;
          nz = obs.z + odz * invODist;
        }
      }
    }

    const sandY = getSandHeight(nx, nz);
    const cruiseRelY = -curr.radius * 0.12;

    if (isRidingPorpoise) {
      // Unbroken C2-smooth parabolic arch along anterior 18 rings during eruption AND re-entry recovery
      // so segments 1-16 never sag beneath a flat patch of sand behind the emerging head.
      if (i <= anteriorSpan) {
        const uAnt = i / anteriorSpan;
        const arch = 0.5 * (1 + Math.cos(uAnt * Math.PI));
        const bridgeRelY = headRelY * arch + cruiseRelY * (1 - arch);
        const bridgeY = sandY + bridgeRelY;
        if (breachSettleBlend < 0.34) {
          if (ny < bridgeY - 0.1) {
            const liftRate = 11.2 + arch * 7.8;
            ny += (bridgeY - ny) * (1 - Math.exp(-liftRate * dt));
          }
          const minAscentY = sandY + Math.min(headRelY, cruiseRelY) - 1.15;
          if (ny < minAscentY) ny = minAscentY;
        } else {
          const recRate = 5.4 + breachSettleBlend * 5.2 + arch * 2.2;
          ny += (bridgeY - ny) * (1 - Math.exp(-recRate * dt));
          const minRecY = sandY + Math.min(headRelY, cruiseRelY) - 1.15;
          if (ny < minRecY) ny = minRecY;
        }
      } else {
        const tailPull = ((i - anteriorSpan) / (count - anteriorSpan)) * 4.2;
        if (tailPull > 0.01) {
          const pullBlend = 1 - Math.exp(-tailPull * dt);
          const targetY = sandY + cruiseRelY;
          ny += (targetY - ny) * pullBlend;
        }
      }
      const minSubY = sandY - 34.0;
      if (ny < minSubY) ny = minSubY;
    } else if (isSurfaceMode) {
      // Natural fluid dune undulation (45–55% submerged): glides through soft crests like a whale in liquid sand
      const rhythm =
        state === LeviathanState.RIDING && !isRidingSubmerge
          ? Math.sin(elapsedTime * undulateSpeed - i * 0.24) * 0.56 * Math.min(1, speed / 24)
          : 0;

      if (isRidingSubmerge && i <= anteriorSpan) {
        // Variant A ("Sub-Surface Surf Dive"): head & anterior neck (0..4) plunge deeply into soft sand
        // to build full breach momentum, while rider dorsal segments (5..9) stay semi-submerged so the
        // upper carapace crest and Nomad's shoulders/head/scarf slice visibly through the surging wave!
        const uAnt = i / anteriorSpan;
        const neckArch = Math.pow(0.5 * (1 + Math.cos(uAnt * Math.PI)), 1.65);
        let targetRelY = headRelY * neckArch + cruiseRelY * (1 - neckArch);
        // Keep rider dorsal segments (i >= 5) from burying the Nomad blind underground
        if (i >= 5) {
          const minSurfRelY = -curr.radius * 0.72;
          if (targetRelY < minSurfRelY) targetRelY = minSurfRelY;
        }
        const targetY = sandY + targetRelY;
        const pullRate = 9.0 + neckArch * 4.2;
        ny += (targetY - ny) * (1 - Math.exp(-pullRate * dt));

        const minDiveY =
          i >= 5 ? sandY - curr.radius * 0.76 : sandY + Math.min(targetRelY, cruiseRelY) - 0.65;
        if (ny < minDiveY) ny = minDiveY;
      } else if (state === LeviathanState.RIDING && !isRidingSubmerge && i <= anteriorSpan) {
        // Smooth post-dive / cruising anterior wave continuity so emerging head never detaches from segs 1-16
        const uAnt = i / anteriorSpan;
        const arch = 0.5 * (1 + Math.cos(uAnt * Math.PI));
        const targetRelY =
          (headRelY < cruiseRelY - 0.3 ? headRelY * arch + cruiseRelY * (1 - arch) : cruiseRelY) +
          rhythm;
        const targetY = sandY + targetRelY;
        const pullRate = 6.2 + arch * 2.4;
        ny += (targetY - ny) * (1 - Math.exp(-pullRate * dt));

        const minSurfaceY = sandY - curr.radius * 0.54;
        if (ny < minSurfaceY) ny = minSurfaceY;
      } else {
        const targetY = sandY + cruiseRelY + rhythm;
        const vertFollowBlend = 1 - Math.exp(-4.2 * dt);
        ny += (targetY - ny) * vertFollowBlend;

        const minY = sandY - curr.radius * 0.65;
        if (ny < minY) ny = minY;
      }
    } else if (isInitialBreach) {
      // Allow trailing body to arc smoothly out of sand, then settle organically into fluid cruise depth
      const pullRate = breachSettleBlend * 3.6;
      if (pullRate > 0.01) {
        const vertFollowBlend = 1 - Math.exp(-pullRate * dt);
        const targetY = sandY + cruiseRelY;
        ny += (targetY - ny) * vertFollowBlend;
      }
      const minSubY = sandY - 24;
      if (ny < minSubY) ny = minSubY;
    } else if (isDivingOut) {
      // Head-first crater dive: trailing rings still above the sand gently ride the dune
      // until the plunging chain ahead pulls them straight down nose-first through the entry crater!
      if (prev.y > sandY - curr.radius * 0.35 && ny > sandY + curr.radius * 0.15) {
        ny += (sandY + curr.radius * 0.05 - ny) * (1 - Math.exp(-4.5 * dt));
      }
    }

    // Re-enforce exact 3D distance constraint after vertical dune conformation
    let rdx = nx - prev.x;
    let rdy = ny - prev.y;
    let rdz = nz - prev.z;
    const rDist = Math.sqrt(rdx * rdx + rdy * rdy + rdz * rdz);
    if (rDist > 1e-6) {
      const scale = spacing / rDist;
      curr.x = prev.x + rdx * scale;
      curr.y = prev.y + rdy * scale;
      curr.z = prev.z + rdz * scale;
    } else {
      curr.x = nx;
      curr.y = ny;
      curr.z = nz;
    }

    // Propagate banking roll cohesively across muscular anterior chest (segs 1-10) then fluidly down all 48 rings
    const segRollProp = i <= 10 ? 1 - Math.exp(-24.0 * dt) : rollPropagate;
    curr.roll += (prev.roll - curr.roll) * segRollProp;

    // Track whether this segment is actively churning through the sand surface
    const localGround = getSandHeight(curr.x, curr.z);
    const diff = curr.y - localGround;
    curr.sandContact = diff < curr.radius * 0.98 && diff > -curr.radius * 1.4 ? 1 : 0;
  }

  // Multi-pass zero-GC parabolic vertical curvature relaxation across the anterior 16 rings:
  // guarantees unbroken C2-smooth arch continuity through dive, eruption, and recovery!
  const isDynamicArc = isRidingSubmerge || isRidingPorpoise || isInitialBreach || isDivingOut;
  if (isDynamicArc) {
    const smoothEnd = Math.min(count - 1, anteriorSpan + 2);
    const antAlpha = isDivingOut ? 0.24 : 0.36;
    for (let pass = 0; pass < 4; pass++) {
      for (let i = 1; i < smoothEnd; i++) {
        const prev = nodes[i - 1];
        const curr = nodes[i];
        const next = nodes[i + 1];
        const midY = (prev.y + next.y) * 0.5;
        curr.y += (midY - curr.y) * antAlpha;
      }
    }
  }
  const fullAlpha = isDynamicArc ? 0.22 : 0.14;
  for (let i = 1; i < count - 1; i++) {
    const prev = nodes[i - 1];
    const curr = nodes[i];
    const next = nodes[i + 1];
    const midY = (prev.y + next.y) * 0.5;
    curr.y += (midY - curr.y) * fullAlpha;
  }
  // Re-lock exact 3D spacing (and preserve rock mesa clearance) after curvature smoothing
  for (let i = 1; i < count; i++) {
    const prev = nodes[i - 1];
    const curr = nodes[i];
    let rdx = curr.x - prev.x;
    let rdy = curr.y - prev.y;
    let rdz = curr.z - prev.z;
    const rDist = Math.sqrt(rdx * rdx + rdy * rdy + rdz * rdz);
    if (rDist > 1e-6) {
      const s = spacing / rDist;
      curr.x = prev.x + rdx * s;
      curr.y = prev.y + rdy * s;
      curr.z = prev.z + rdz * s;
    }
    if (hasObstacles && (isSurfaceMode || isInitialBreach || isDivingOut)) {
      const segClear = curr.radius * 0.9;
      for (let o = 0; o < obstacles.length; o++) {
        const obs = obstacles[o];
        const odx = curr.x - obs.x;
        const odz = curr.z - obs.z;
        const minR = obs.radius + segClear;
        const oDistSq = odx * odx + odz * odz;
        if (oDistSq < minR * minR && oDistSq > 1e-6) {
          const invODist = minR / Math.sqrt(oDistSq);
          curr.x = obs.x + odx * invODist;
          curr.z = obs.z + odz * invODist;
        }
      }
    }
  }
}

/**
 * Pure simulation state machine for the Leviathan summon, approach, breach,
 * cruise, mount, ride, and dismount lifecycle.
 * Zero Three.js rendering dependencies so it can be unit-tested in milliseconds.
 */
export class LeviathanStateMachine {
  /**
   * @param {{
   *   getSandHeight: (x:number,z:number)=>number,
   *   getObstacles?: () => Array<{ x: number, z: number, radius: number }>,
   *   onEvent?: (name:string, payload:any)=>void,
   * }} options
   */
  constructor(options) {
    this.getSandHeight = options.getSandHeight || (() => 0);
    this.getObstacles = options.getObstacles || (() => []);
    this.onEvent = options.onEvent || (() => {});

    /** @type {string} */
    this.state = LeviathanState.DORMANT;
    this.nodes = createSpineNodes(SEGMENT_COUNT, SEGMENT_SPACING);

    this.headYaw = 0;
    this.headYawRate = 0;
    this.headPitch = 0;
    this.speed = 0;
    this.targetSpeed = 0;
    this.turnInput = 0;
    this.surgeFactor = 0;
    this.elapsedTime = 0;
    this.stateTime = 0;

    // PulseStake tracking
    this.stakeActive = false;
    this.stakeX = 0;
    this.stakeY = 0;
    this.stakeZ = 0;
    this.thumpInterval = 0.78;
    this.thumpTimer = 0;
    this.thumpCount = 0;

    // Approach & wake tracking
    this.wakeActive = false;
    this.wakeX = 0;
    this.wakeY = 0;
    this.wakeZ = 0;
    this.wakeRadius = 18;
    this.wakeAmplitude = 0;
    this.approachDistance = APPROACH_START_DIST;
    this.approachDirX = 0;
    this.approachDirZ = 1;

    // Smooth Breach-to-Cruise trajectory parameters
    this.breachStartX = 0;
    this.breachStartY = 0;
    this.breachStartZ = 0;
    this.breachDuration = 3.45;
    this.breachCenterX = 0;
    this.breachCenterZ = 0;

    // Mounting / Riding
    this.mountProgress = 0;
    this.mountDuration = 0.72;
    this.distanceToFlank = Infinity;
    this.closestFlankX = 0;
    this.closestFlankY = 0;
    this.closestFlankZ = 0;
    this.canMount = false;
    this.pryLeft = 0;
    this.pryRight = 0;
    this.carveFactor = 0; // 0..1 active Power-Carve R-turn intensity
    this.carveSigned = 0; // -1..+1 signed Power-Carve (+ = right turn / left outer flank)
    this.straightLeanFactor = 0; // 0 (replaced by aggressive ±65° side-flank swing on [Q])
    this.lastTurnSign = 1; // remembers last steering side (+1 right / -1 left) so [Q] alone always swings out!
    this._carveActivePrev = false;

    // Active Riding Dune-Dive & Porpoise Breach state
    /** @type {'NONE' | 'DIVING' | 'BREACHING'} */
    this.divePhase = 'NONE';
    this.diveCharge = 0; // 0..1 momentum stored while diving beneath dune
    this.diveDepth = 0; // 0..1 smoothed submergence factor
    this.diveTimer = 0;
    this.porpoiseTimer = 0;
    this.porpoiseDuration = 2.25;
    this.porpoisePeak = 24.0;
    this.porpoiseSlammed = false;
    this.airborneFactor = 0; // 0..1 height arc for VFX/camera
    this.sandSubmersion = 0; // 0..1 Nomad dorsal sand immersion (drives sand veil & low-pass audio muffle)
    this.headVelY = 0; // spring-damped fluid vertical buoyancy velocity
    this.breachBoostTimer = 0; // remaining seconds of 48-51 m/s post-breach surge
    this.breachBoostFactor = 0; // 0..1 normalized boost

    // Dismount nose-first entry crater coordinates
    this.dismountCraterX = 0;
    this.dismountCraterY = 0;
    this.dismountCraterZ = 0;

    // Zero-GC scratch for mesa deflection & scrape event throttling
    this._deflectOut = {
      yawDelta: 0,
      scraped: false,
      intensity: 0,
      speedScrub: 0,
      contactX: 0,
      contactZ: 0,
    };
    this._scrapeCooldown = 0;
    this.breachSideSign = 1;
  }

  /**
   * Resets the Leviathan cleanly to DORMANT beneath the dunes.
   */
  reset() {
    this.state = LeviathanState.DORMANT;
    this.stateTime = 0;
    this.speed = 0;
    this.targetSpeed = 0;
    this.headYawRate = 0;
    this.headPitch = 0;
    this.turnInput = 0;
    this.surgeFactor = 0;
    this.stakeActive = false;
    this.wakeActive = false;
    this.wakeAmplitude = 0;
    this.canMount = false;
    this.mountProgress = 0;
    this.distanceToFlank = Infinity;
    this.approachDistance = APPROACH_START_DIST;
    this.pryLeft = 0;
    this.pryRight = 0;
    this.carveFactor = 0;
    this.carveSigned = 0;
    this.straightLeanFactor = 0;
    this.lastTurnSign = 1;
    this._carveActivePrev = false;
    this.divePhase = 'NONE';
    this.diveCharge = 0;
    this.diveDepth = 0;
    this.diveTimer = 0;
    this.porpoiseTimer = 0;
    this.porpoiseSlammed = false;
    this.airborneFactor = 0;
    this.sandSubmersion = 0;
    this.headVelY = 0;
    this.breachBoostTimer = 0;
    this.breachBoostFactor = 0;
    this._scrapeCooldown = 0;
    for (let i = 0; i < this.nodes.length; i++) {
      this.nodes[i].x = 0;
      this.nodes[i].y = -50;
      this.nodes[i].z = -280 - i * SEGMENT_SPACING;
      this.nodes[i].roll = 0;
      this.nodes[i].sandContact = 0;
    }
    this.onEvent('leviathan:stateChange', { state: this.state });
  }

  /**
   * Plants a PulseStake at (x, z) and initiates SUMMONING when DORMANT.
   * @param {number} nomadX
   * @param {number} nomadZ
   * @param {number} forwardX
   * @param {number} forwardZ
   * @returns {boolean}
   */
  plantPulseStake(nomadX, nomadZ, forwardX, forwardZ) {
    if (this.state !== LeviathanState.DORMANT) return false;

    const fLen = Math.hypot(forwardX, forwardZ) || 1;
    const fx = forwardX / fLen;
    const fz = forwardZ / fLen;

    this.stakeX = nomadX + fx * 3.0;
    this.stakeZ = nomadZ + fz * 3.0;
    this.stakeY = this.getSandHeight(this.stakeX, this.stakeZ);
    this.stakeActive = true;

    // Approach from 250m ahead-oblique of the Nomad so the player sees the sand tsunami wake rushing in
    const angleOffset = 0.22; // dramatic oblique angle (~12.6 deg)
    const cosA = Math.cos(angleOffset);
    const sinA = Math.sin(angleOffset);
    const spawnDirX = fx * cosA - fz * sinA;
    const spawnDirZ = fx * sinA + fz * cosA;

    this.wakeX = this.stakeX + spawnDirX * APPROACH_START_DIST;
    this.wakeZ = this.stakeZ + spawnDirZ * APPROACH_START_DIST;
    this.wakeY = this.getSandHeight(this.wakeX, this.wakeZ);
    this.approachDirX = -spawnDirX;
    this.approachDirZ = -spawnDirZ;
    this.approachDistance = APPROACH_START_DIST;

    // Park subterranean spine deeply buried behind the wake point
    this.headYaw = Math.atan2(this.approachDirX, this.approachDirZ);
    for (let i = 0; i < this.nodes.length; i++) {
      const nx = this.wakeX - this.approachDirX * i * SEGMENT_SPACING;
      const nz = this.wakeZ - this.approachDirZ * i * SEGMENT_SPACING;
      this.nodes[i].x = nx;
      this.nodes[i].z = nz;
      this.nodes[i].y = this.getSandHeight(nx, nz) - 24.0;
      this.nodes[i].roll = 0;
    }

    this.thumpTimer = 0.08; // immediate first thump
    this.thumpCount = 0;
    this.wakeActive = false;
    this.wakeAmplitude = 0;

    this._setState(LeviathanState.SUMMONING);
    this.onEvent('pulseStake:planted', {
      x: this.stakeX,
      y: this.stakeY,
      z: this.stakeZ,
    });
    return true;
  }

  /**
   * Attempts to fire ScaleHooks and mount the Leviathan when within MOUNT_RANGE (50m) of its flank.
   * @param {number} nomadX
   * @param {number} nomadY
   * @param {number} nomadZ
   * @returns {boolean}
   */
  tryMount(nomadX, nomadY, nomadZ) {
    if (
      this.state !== LeviathanState.CRUISING &&
      this.state !== LeviathanState.BREACHING
    ) {
      return false;
    }
    this._updateFlankDistance(nomadX, nomadY, nomadZ);
    if (this.distanceToFlank > MOUNT_RANGE) {
      return false;
    }
    this.mountProgress = 0;
    this.canMount = false;
    this._setState(LeviathanState.MOUNTING);
    this.onEvent('leviathan:mountStart', {
      segmentIndex: RIDER_SEGMENT_INDEX,
    });
    return true;
  }

  /**
   * Releases ScaleHooks while riding, launching the Nomad off the flank while
   * the Leviathan dives back beneath the dunes.
   * @returns {{ vx: number, vy: number, vz: number } | null}
   */
  dismount() {
    if (this.state !== LeviathanState.RIDING && this.state !== LeviathanState.MOUNTING) {
      return null;
    }
    const dirX = Math.sin(this.headYaw);
    const dirZ = Math.cos(this.headYaw);
    const rightX = dirZ;
    const rightZ = -dirX;
    const sideSign = this.turnInput < -0.1 ? -1 : 1;
    const launch = {
      vx: dirX * (this.speed * 0.5) + rightX * (18.5 * sideSign),
      vy: 14.5,
      vz: dirZ * (this.speed * 0.5) + rightZ * (18.5 * sideSign),
    };

    this.mountProgress = 0;
    this.pryLeft = 0;
    this.pryRight = 0;
    this.carveFactor = 0;
    this.carveSigned = 0;
    this.straightLeanFactor = 0;
    this._carveActivePrev = false;
    this.divePhase = 'NONE';
    this.diveCharge = 0;
    this.diveDepth = 0;
    this.airborneFactor = 0;
    this.breachBoostTimer = 0;
    this.breachBoostFactor = 0;

    // Anchor head-first dive entry crater right ahead of current crown
    const head = this.nodes[0];
    this.dismountCraterX = head.x + dirX * 8.0;
    this.dismountCraterZ = head.z + dirZ * 8.0;
    this.dismountCraterY = this.getSandHeight(this.dismountCraterX, this.dismountCraterZ);
    this.headPitch = -0.68;

    this._setState(LeviathanState.DISMOUNTING);
    this.onEvent('leviathan:dismount', launch);
    this.onEvent('leviathan:diveCrater', {
      x: this.dismountCraterX,
      y: this.dismountCraterY,
      z: this.dismountCraterZ,
    });
    return launch;
  }

  /** @param {string} nextState */
  _setState(nextState) {
    if (this.state === nextState) return;
    this.state = nextState;
    this.stateTime = 0;
    this.onEvent('leviathan:stateChange', { state: nextState });
  }

  /**
   * Applies smooth mesa deflection & radial clamping to the head and emits scrape feedback.
   * @param {number} dt
   * @param {Array<{ x: number, z: number, radius: number }>} obstacles
   */
  _applyMesaDeflection(dt, obstacles) {
    if (!obstacles || obstacles.length === 0) return;
    const head = this.nodes[0];
    const res = resolveMesaDeflection(head, this.headYaw, obstacles, dt, this._deflectOut);
    if (res.yawDelta !== 0) {
      this.headYaw += res.yawDelta;
      // Smoothly damp yaw rate toward the deflection tangent to prevent perimeter shuddering
      const deflectRate = Math.max(-0.85, Math.min(0.85, res.yawDelta / Math.max(0.012, dt)));
      this.headYawRate += (deflectRate - this.headYawRate) * (1 - Math.exp(-5.0 * dt));
    }
    if (res.speedScrub > 0) {
      this.speed = Math.max(MIN_RIDE_SPEED, this.speed * (1 - res.speedScrub));
    }
    if (res.scraped && this._scrapeCooldown <= 0) {
      this._scrapeCooldown = 0.24;
      this.onEvent('leviathan:mesaScrape', {
        x: res.contactX,
        y: this.getSandHeight(res.contactX, res.contactZ) + 1.5,
        z: res.contactZ,
        intensity: res.intensity,
      });
    }
  }

  /**
   * Computes closest horizontal/3D distance from Nomad to Leviathan torso flank segments.
   * @param {number} nomadX
   * @param {number} nomadY
   * @param {number} nomadZ
   */
  _updateFlankDistance(nomadX, nomadY, nomadZ) {
    let bestDistSq = Infinity;
    let bestIdx = RIDER_SEGMENT_INDEX;
    const maxSeg = Math.min(this.nodes.length - 4, 34);
    for (let i = 2; i < maxSeg; i++) {
      const n = this.nodes[i];
      const dx = n.x - nomadX;
      const dy = (n.y - nomadY) * 0.5;
      const dz = n.z - nomadZ;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    this.distanceToFlank = Math.sqrt(bestDistSq);
    const seg = this.nodes[bestIdx];
    this.closestFlankX = seg.x;
    this.closestFlankY = seg.y;
    this.closestFlankZ = seg.z;
    this.canMount =
      (this.state === LeviathanState.CRUISING ||
        (this.state === LeviathanState.BREACHING && this.stateTime > 0.7)) &&
      this.distanceToFlank <= MOUNT_RANGE;
  }

  /**
   * Advances simulation by dt seconds.
   * @param {number} dt
   * @param {{
   *   nomadX: number,
   *   nomadY: number,
   *   nomadZ: number,
   *   steerInput?: number,
   *   throttle?: number,
   *   surge?: boolean,
   *   brake?: boolean,
   *   diveHeld?: boolean,
   *   diveTapped?: boolean
   * }} inputs
   */
  step(dt, inputs) {
    this.elapsedTime += dt;
    this.stateTime += dt;
    if (this._scrapeCooldown > 0) {
      this._scrapeCooldown = Math.max(0, this._scrapeCooldown - dt);
    }

    const nomadX = inputs.nomadX || 0;
    const nomadY = inputs.nomadY || 0;
    const nomadZ = inputs.nomadZ || 0;
    const obstacles = this.getObstacles();

    if (this.state === LeviathanState.DORMANT) {
      this.canMount = false;
      this.distanceToFlank = Infinity;
      this.wakeActive = false;
      this.wakeAmplitude = 0;
      this.speed = 0;
      return;
    }

    if (this.state === LeviathanState.SUMMONING) {
      this.thumpTimer -= dt;
      if (this.thumpTimer <= 0) {
        this.thumpTimer = this.thumpInterval;
        this.thumpCount++;
        this.onEvent('pulseStake:thump', {
          x: this.stakeX,
          y: this.stakeY,
          z: this.stakeZ,
          count: this.thumpCount,
          intensity: 0.32,
        });
      }
      if (this.stateTime >= 2.2) {
        this.wakeActive = true;
        this.wakeAmplitude = 10.4;
        this.wakeRadius = 34.0;
        this.speed = 46.0;
        this._setState(LeviathanState.APPROACHING);
      }
      return;
    }

    if (this.state === LeviathanState.APPROACHING) {
      // Keep stake thumping faster as the colossus draws near
      this.thumpTimer -= dt;
      if (this.thumpTimer <= 0) {
        this.thumpTimer = this.thumpInterval * 0.85;
        this.thumpCount++;
        this.onEvent('pulseStake:thump', {
          x: this.stakeX,
          y: this.stakeY,
          z: this.stakeZ,
          count: this.thumpCount,
          intensity: 0.25 + (1 - Math.min(1, this.approachDistance / APPROACH_START_DIST)) * 0.35,
        });
      }

      // Rush subterranean dune-tsunami wake toward a dramatic flanking breach point ~24m beside the PulseStake
      // (choosing the flank side away from the Nomad so the 20m-wide colossus looms overhead with ZERO clipping!)
      const perpX = -this.approachDirZ;
      const perpZ = this.approachDirX;
      if (this.approachDistance > 80) {
        const nomDot = (nomadX - this.stakeX) * perpX + (nomadZ - this.stakeZ) * perpZ;
        this.breachSideSign = nomDot >= 0 ? -1 : 1;
      }
      const clearanceOffset = 24.0 * this.breachSideSign;
      const targetX = this.stakeX + perpX * clearanceOffset;
      const targetZ = this.stakeZ + perpZ * clearanceOffset;

      const toX = targetX - this.wakeX;
      const toZ = targetZ - this.wakeZ;
      const dist = Math.hypot(toX, toZ);
      this.approachDistance = dist;

      this.speed = 44.0 + (1 - Math.min(1, dist / APPROACH_START_DIST)) * 12.0;
      if (dist > 0.1) {
        this.approachDirX = toX / dist;
        this.approachDirZ = toZ / dist;
      }

      this.wakeX += this.approachDirX * this.speed * dt;
      this.wakeZ += this.approachDirZ * this.speed * dt;
      this.wakeY = this.getSandHeight(this.wakeX, this.wakeZ);
      this.wakeActive = true;
      this.wakeAmplitude = 9.5 + Math.sin(this.elapsedTime * 7.2) * 0.9;
      this.wakeRadius = 34.0;

      this.headYaw = Math.atan2(this.approachDirX, this.approachDirZ);
      const head = this.nodes[0];
      head.x = this.wakeX;
      head.z = this.wakeZ;
      head.y = this.wakeY - 19.5;
      solveSpineChain(
        this.nodes,
        SEGMENT_SPACING,
        this.getSandHeight,
        this.state,
        0,
        this.elapsedTime,
        dt,
        this.speed,
        obstacles,
        0
      );

      // Trigger dramatic colossal breach ~24–28m clear of the player & PulseStake!
      if (dist <= 13.0) {
        this.headYaw += this.breachSideSign * 0.18;
        this.breachStartX = head.x;
        this.breachStartY = this.wakeY - 12.0;
        this.breachStartZ = head.z;
        this.breachCenterX = this.stakeX;
        this.breachCenterZ = this.stakeZ;
        this.stakeActive = false;
        this.speed = 28.0;
        this._setState(LeviathanState.BREACHING);
        this.onEvent('leviathan:breach', {
          position: { x: head.x, y: this.wakeY, z: head.z },
          intensity: 1.0,
        });
      }
      return;
    }

    if (this.state === LeviathanState.BREACHING) {
      const u = Math.min(1, this.stateTime / this.breachDuration);

      // Smoothly ease speed from 28 m/s down to BASE_CRUISE_SPEED over dive-in settle
      if (u > 0.6) {
        const speedT = (u - 0.6) / 0.4;
        const smoothT = speedT * speedT * (3 - 2 * speedT);
        this.speed = 28.0 + (BASE_CRUISE_SPEED - 28.0) * smoothT;
      }

      const dirX = Math.sin(this.headYaw);
      const dirZ = Math.cos(this.headYaw);
      const head = this.nodes[0];
      head.x += dirX * this.speed * dt;
      head.z += dirZ * this.speed * dt;
      this._applyMesaDeflection(dt, obstacles);

      const groundY = this.getSandHeight(head.x, head.z);
      const cruiseTargetY = groundY - head.radius * 0.12;

      // Two-phase C1-continuous Colossus breach trajectory (eliminates BREACHING -> CRUISING snap!):
      // Phase 1 (0..0.68): Towering parabolic eruption (~28.5m crest) plunging nose-first into sand
      // Phase 2 (0.68..1.0): Organic dune dive-in cushion (-2.2m splash) leveling smoothly into cruiseTargetY
      let heightOffset = 0;
      let settleBlend = 0;
      if (u < 0.68) {
        const p = u / 0.68;
        const lift = Math.sin(p * Math.PI) * 28.5;
        const emerge = -12.0 * Math.pow(1 - p, 2.2);
        const plungeEntry = -2.2 * Math.pow(p, 3.0);
        heightOffset = emerge + lift + plungeEntry;
        settleBlend = Math.max(0, (p - 0.72) / 0.28) * 0.35;
      } else {
        const s = (u - 0.68) / 0.32;
        const easeOut = 1 - Math.pow(1 - s, 3);
        const dipBounce = -Math.sin(s * Math.PI) * 1.05;
        heightOffset = -2.2 * (1 - easeOut) + dipBounce * (1 - s);
        settleBlend = 0.35 + easeOut * 0.65;
      }
      head.y = cruiseTargetY + heightOffset;

      // Collapse approaching sand wake rapidly over 0.25s so no solid sand roof hovers over the erupting Leviathan
      this.wakeX = head.x;
      this.wakeZ = head.z;
      this.wakeAmplitude = Math.max(0, (1 - this.stateTime / 0.25) * 9.5);
      this.wakeActive = this.wakeAmplitude > 0.05;

      solveSpineChain(
        this.nodes,
        SEGMENT_SPACING,
        this.getSandHeight,
        this.state,
        this.headYawRate,
        this.elapsedTime,
        dt,
        this.speed,
        obstacles,
        settleBlend
      );
      this._updateFlankDistance(nomadX, nomadY, nomadZ);

      if (u >= 1) {
        this.wakeActive = false;
        this.wakeAmplitude = 0;
        this.speed = BASE_CRUISE_SPEED;
        this.targetSpeed = BASE_CRUISE_SPEED;
        this._setState(LeviathanState.CRUISING);
      }
      return;
    }

    if (this.state === LeviathanState.CRUISING) {
      this.wakeActive = false;
      this.wakeAmplitude = 0;
      this.speed += (BASE_CRUISE_SPEED - this.speed) * (1 - Math.exp(-2.5 * dt));

      // Majestic wide sweeping arc orbiting the Nomad's vicinity (~46m–82m, inside 50m MOUNT_RANGE)
      const head = this.nodes[0];
      const toNomadX = nomadX - head.x;
      const toNomadZ = nomadZ - head.z;
      const distToNomad = Math.hypot(toNomadX, toNomadZ);

      let desiredYawRate = 0.14;
      if (distToNomad > 48) {
        const desiredHeading = Math.atan2(toNomadX, toNomadZ);
        let diff = desiredHeading - this.headYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        const flankOffset = distToNomad < 90 ? 0.34 : 0.12;
        desiredYawRate = Math.max(-0.38, Math.min(0.38, (diff + flankOffset) * 0.62));
      } else if (distToNomad < 26) {
        desiredYawRate = 0.2;
      }

      this.headYawRate += (desiredYawRate - this.headYawRate) * (1 - Math.exp(-2.4 * dt));
      this.headYaw += this.headYawRate * dt;

      const dirX = Math.sin(this.headYaw);
      const dirZ = Math.cos(this.headYaw);
      head.x += dirX * this.speed * dt;
      head.z += dirZ * this.speed * dt;
      this._applyMesaDeflection(dt, obstacles);

      const groundY = this.getSandHeight(head.x, head.z);
      const targetY = groundY - head.radius * 0.12;
      // Critically damped fluid buoyancy spring
      const kSpring = 18.0;
      const cDamp = 2 * Math.sqrt(kSpring);
      this.headVelY += ((targetY - head.y) * kSpring - this.headVelY * cDamp) * dt;
      head.y += this.headVelY * dt;

      solveSpineChain(
        this.nodes,
        SEGMENT_SPACING,
        this.getSandHeight,
        this.state,
        this.headYawRate,
        this.elapsedTime,
        dt,
        this.speed,
        obstacles,
        1
      );
      this._updateFlankDistance(nomadX, nomadY, nomadZ);
      return;
    }

    if (this.state === LeviathanState.MOUNTING) {
      this.speed += (DEFAULT_RIDE_SPEED - this.speed) * (1 - Math.exp(-2.2 * dt));
      this.headYawRate *= Math.exp(-3.0 * dt);
      this.headYaw += this.headYawRate * dt;

      const head = this.nodes[0];
      head.x += Math.sin(this.headYaw) * this.speed * dt;
      head.z += Math.cos(this.headYaw) * this.speed * dt;
      this._applyMesaDeflection(dt, obstacles);

      const groundY = this.getSandHeight(head.x, head.z);
      const mountTargetY = groundY - head.radius * 0.12;
      head.y += (mountTargetY - head.y) * (1 - Math.exp(-5.5 * dt));
      this.headVelY = 0;

      solveSpineChain(
        this.nodes,
        SEGMENT_SPACING,
        this.getSandHeight,
        this.state,
        this.headYawRate,
        this.elapsedTime,
        dt,
        this.speed,
        obstacles,
        1
      );

      this.mountProgress = Math.min(1, this.stateTime / this.mountDuration);
      if (this.mountProgress >= 1) {
        this._setState(LeviathanState.RIDING);
        this.onEvent('leviathan:mounted', { segmentIndex: RIDER_SEGMENT_INDEX });
      }
      return;
    }

    if (this.state === LeviathanState.RIDING) {
      const rawSteer = inputs.steerInput || 0; // -1 left (A), +1 right (D)
      const throttle = inputs.throttle || 0; // +1 W, -1 S
      const surge = Boolean(inputs.surge);
      const brake = Boolean(inputs.brake);
      const diveHeld = Boolean(inputs.diveHeld);
      const diveTapped = Boolean(inputs.diveTapped);
      const powerCarveHeld = Boolean(inputs.powerCarve);

      const diveSuppress = Math.max(0, 1 - this.diveDepth * 3.5);
      const absSteer = Math.abs(rawSteer);
      if (absSteer > 0.08) {
        this.lastTurnSign = Math.sign(rawSteer);
      }

      // Always drive a real carving turn when [Q] Power-Carve is held:
      // - [Q] + [A]/[D]: full 1.0 steer + 2.65x razor-sharp whip yaw rate
      // - [Q] alone: active banking carve in `lastTurnSign` (effectiveTurn = lastTurnSign * 0.65)
      const activeCarve = powerCarveHeld && diveSuppress > 0.05;
      const effectiveTurn = activeCarve
        ? absSteer > 0.08
          ? rawSteer
          : this.lastTurnSign * 0.65
        : rawSteer;

      const steerResp = activeCarve ? 12.0 : 5.8;
      this.turnInput += (effectiveTurn - this.turnInput) * (1 - Math.exp(-steerResp * dt));

      const speedReady = Math.max(0, Math.min(1, (this.speed - 12.0) / 12.0));
      let targetCarve = 0;
      let targetSigned = 0;
      if (diveSuppress > 0.05) {
        if (powerCarveHeld) {
          if (absSteer > 0.08) {
            targetCarve = 1.0 * diveSuppress;
            targetSigned = Math.sign(rawSteer) * targetCarve;
          } else {
            // Smooth active carve suspension on last turn flank whenever [Q] is held!
            targetCarve = 0.86 * diveSuppress;
            targetSigned = this.lastTurnSign * targetCarve;
          }
        } else if (absSteer > 0.08) {
          // Subtle organic flank shift on normal cruising turns; cables stay compact ~3.8m
          targetCarve = Math.min(1, absSteer) * 0.14 * speedReady * diveSuppress;
          targetSigned = Math.sign(rawSteer) * targetCarve;
        }
      }
      const carveRate = targetCarve > this.carveFactor ? 10.5 : 6.4;
      this.carveFactor += (targetCarve - this.carveFactor) * (1 - Math.exp(-carveRate * dt));

      const signedRate = Math.abs(targetSigned) > Math.abs(this.carveSigned) ? 10.2 : 6.2;
      this.carveSigned += (targetSigned - this.carveSigned) * (1 - Math.exp(-signedRate * dt));
      this.straightLeanFactor = 0;

      const carveActiveNow = powerCarveHeld && diveSuppress > 0.45;
      const hardPowerCarveNow = carveActiveNow && absSteer > 0.15;
      if (carveActiveNow && !this._carveActivePrev) {
        // Immediate angular yaw impulse for crisp carve entry (stronger on [Q]+[A]/[D])
        const carveDir = absSteer > 0.08 ? Math.sign(rawSteer) : this.lastTurnSign;
        const impulseMag = absSteer > 0.08 ? 0.56 : 0.34;
        this.headYawRate += -carveDir * impulseMag;
        this.onEvent('leviathan:powerCarve', {
          direction: carveDir,
          intensity: (absSteer > 0.08 ? 0.85 : 0.68) + speedReady * 0.15,
        });
      }
      this._carveActivePrev = carveActiveNow;

      // Inverse dorsal-plate steering physics driven by effectiveTurn:
      // Turning Right (+effectiveTurn) pulls LEFT ScaleHook & pries LEFT dorsal plates (pryLeft),
      // turning Left (-effectiveTurn) pulls RIGHT ScaleHook & pries RIGHT dorsal plates (pryRight).
      const diveRetract = Math.max(0, Math.min(1, Math.max(this.diveDepth * 1.15, this.sandSubmersion)));
      const pryAllowed = Math.max(0, 1 - diveRetract);
      const targetPryL = (effectiveTurn > 0.05 ? Math.min(1, effectiveTurn) : 0) * pryAllowed;
      const targetPryR = (effectiveTurn < -0.05 ? Math.min(1, -effectiveTurn) : 0) * pryAllowed;
      const pryBlend = 1 - Math.exp(-(diveRetract > 0.2 ? 12.0 : 7.2) * dt);
      this.pryLeft += (targetPryL - this.pryLeft) * pryBlend;
      this.pryRight += (targetPryR - this.pryRight) * pryBlend;

      // Decay post-breach adrenaline speed boost smoothly over ~3.2s
      if (this.breachBoostTimer > 0) {
        this.breachBoostTimer = Math.max(0, this.breachBoostTimer - dt);
      }
      this.breachBoostFactor = Math.min(1, this.breachBoostTimer / 2.6);

      // === ACTIVE DUNE-DIVE & PORPOISE BREACH STATE MACHINE ===
      if (this.divePhase === 'NONE') {
        this.airborneFactor += (0 - this.airborneFactor) * (1 - Math.exp(-6.0 * dt));
        this.diveDepth += (0 - this.diveDepth) * (1 - Math.exp(-5.0 * dt));
        if (diveHeld || diveTapped) {
          this.divePhase = 'DIVING';
          this.diveTimer = 0;
          this.diveCharge = 0.08;
          this.onEvent('leviathan:diveStart', {
            x: this.nodes[0].x,
            y: this.nodes[0].y,
            z: this.nodes[0].z,
          });
        }
      } else if (this.divePhase === 'DIVING') {
        this.diveTimer += dt;
        // Build dive charge smoothly (~1.25s to full deep-sand plunge)
        this.diveCharge = Math.min(1, this.diveCharge + dt * 0.8);
        this.diveDepth +=
          (Math.min(1, 0.5 + this.diveCharge * 0.5) - this.diveDepth) * (1 - Math.exp(-6.2 * dt));
        this.airborneFactor *= Math.exp(-8.0 * dt);

        // Release Space (after minimum 0.44s plunge) OR reach full charge -> explosive Colossus Porpoise Breach!
        const minDiveElapsed = this.diveTimer >= 0.44;
        if ((minDiveElapsed && !diveHeld) || this.diveCharge >= 1.0) {
          const charge = Math.max(0.4, this.diveCharge);
          this.divePhase = 'BREACHING';
          this.porpoiseTimer = 0;
          this.porpoiseDuration = 2.25 + charge * 0.5;
          this.porpoisePeak = 22.0 + charge * 12.0; // Towering 22-34m Colossus breach!
          this.porpoiseSlammed = false;
          this.speed = Math.max(this.speed + 7.5, 36.0 + charge * 9.5);
          const head = this.nodes[0];
          const gY = this.getSandHeight(head.x, head.z);
          this.onEvent('leviathan:porpoiseBreach', {
            position: { x: head.x, y: gY, z: head.z },
            intensity: 0.78 + charge * 0.22,
            charge,
          });
        }
      } else if (this.divePhase === 'BREACHING') {
        this.porpoiseTimer += dt;
        this.diveDepth *= Math.exp(-7.0 * dt);
        const u = Math.min(1, this.porpoiseTimer / this.porpoiseDuration);
        if (u >= 1) {
          this.divePhase = 'NONE';
          this.diveCharge = 0;
          this.airborneFactor = 0;
        }
      }

      // Speed control: S slows to 11 m/s, neutral glides at 24 m/s, W pushes to 30 m/s,
      // W+Shift surges to 36 m/s, Q+A/D Power-Carve holds explosive 39 m/s R-turn speed, Post-Breach surges to 51 m/s!
      if (this.breachBoostTimer > 0) {
        const boostTarget =
          MAX_RIDE_SPEED + (BREACH_BOOST_SPEED - MAX_RIDE_SPEED) * this.breachBoostFactor;
        this.targetSpeed = Math.max(boostTarget, 38.0);
      } else if (this.divePhase === 'BREACHING') {
        this.targetSpeed = 38.0 + this.diveCharge * 7.0;
      } else if (this.divePhase === 'DIVING') {
        this.targetSpeed = Math.max(this.speed, 30.0 + this.diveCharge * 7.5);
      } else if (brake || throttle < -0.1) {
        this.targetSpeed = MIN_RIDE_SPEED;
      } else if (hardPowerCarveNow) {
        this.targetSpeed = Math.max(this.speed, 39.0);
      } else if (carveActiveNow) {
        this.targetSpeed = Math.max(this.speed, 34.0);
      } else if (surge && throttle >= 0) {
        this.targetSpeed = MAX_RIDE_SPEED;
      } else if (throttle > 0.1) {
        this.targetSpeed = 30.0;
      } else {
        this.targetSpeed = DEFAULT_RIDE_SPEED;
      }

      const accelRate =
        this.breachBoostTimer > 0 && this.targetSpeed > this.speed
          ? 5.5
          : carveActiveNow
          ? 5.2
          : this.targetSpeed > this.speed
          ? 2.2
          : 2.3;
      this.speed += (this.targetSpeed - this.speed) * (1 - Math.exp(-accelRate * dt));
      this.surgeFactor = Math.max(
        0,
        Math.min(1.45, (this.speed - DEFAULT_RIDE_SPEED) / (MAX_RIDE_SPEED - DEFAULT_RIDE_SPEED))
      );

      // Explosive Instant Whip "R-Turn" Steering (2.6x sharper yaw rate on [Q]+A/D, active carve on [Q] alone!)
      const baseYawRate = 0.52 - Math.min(1, this.surgeFactor) * 0.06;
      const whipMult = activeCarve
        ? absSteer > 0.08
          ? 1.0 + this.carveFactor * 1.65
          : 1.0 + this.carveFactor * 0.85
        : 1.0;
      const maxYawRate = baseYawRate * whipMult;
      const desiredYawRate = -this.turnInput * maxYawRate;
      const yawResponse = activeCarve ? (absSteer > 0.08 ? 11.5 : 7.8) : 3.2;
      this.headYawRate += (desiredYawRate - this.headYawRate) * (1 - Math.exp(-yawResponse * dt));
      this.headYaw += this.headYawRate * dt;

      const head = this.nodes[0];
      const dirX = Math.sin(this.headYaw);
      const dirZ = Math.cos(this.headYaw);
      head.x += dirX * this.speed * dt;
      head.z += dirZ * this.speed * dt;
      this._applyMesaDeflection(dt, obstacles);

      const groundY = this.getSandHeight(head.x, head.z);
      let breachSettleBlend = 1.0;

      if (this.divePhase === 'DIVING') {
        // Deep-Sand Colossus Plunge (-8.6m to -12.0m) with smooth unbroken anterior arch
        const plungeDepth = 8.6 + this.diveCharge * 3.4;
        const plungeTarget = groundY - plungeDepth;
        const kDive = 18.0;
        const cDive = 2 * Math.sqrt(kDive);
        this.headVelY += ((plungeTarget - head.y) * kDive - this.headVelY * cDive) * dt;
        head.y += this.headVelY * dt;
        const targetDivePitch = -0.44 - this.diveCharge * 0.2;
        this.headPitch += (targetDivePitch - this.headPitch) * (1 - Math.exp(-7.5 * dt));
      } else if (this.divePhase === 'BREACHING') {
        const u = Math.min(1, this.porpoiseTimer / this.porpoiseDuration);
        const cruiseY = groundY - head.radius * 0.12;
        if (u < 0.72) {
          // Explosive parabolic Colossus Soft-Sand Breach Arc sending anterior 18 rings soaring unbroken!
          const p = u / 0.72;
          const arcLift = Math.sin(p * Math.PI) * this.porpoisePeak;
          const emergeOffset = -8.8 * Math.pow(1 - p, 2.25);
          const sliceEntry = -3.8 * Math.pow(p, 3.0);
          const targetY = cruiseY + emergeOffset + arcLift + sliceEntry;
          const prevY = head.y;
          head.y += (targetY - head.y) * (1 - Math.exp(-10.5 * dt));
          this.headVelY = (head.y - prevY) / Math.max(0.004, dt);
          this.airborneFactor = Math.max(0, Math.sin(p * Math.PI));
          const targetBreachPitch = Math.cos(p * Math.PI) * 0.74;
          this.headPitch += (targetBreachPitch - this.headPitch) * (1 - Math.exp(-9.0 * dt));
          breachSettleBlend = Math.max(0, (p - 0.74) / 0.26) * 0.34;
        } else {
          // Smooth fluid re-entry slice into soft dune + 51 m/s surge!
          if (!this.porpoiseSlammed) {
            this.porpoiseSlammed = true;
            this.breachBoostTimer = 3.4;
            this.breachBoostFactor = 1.0;
            this.speed = Math.max(this.speed, BREACH_BOOST_SPEED);
            this.onEvent('leviathan:breachSlam', {
              position: { x: head.x, y: groundY, z: head.z },
              intensity: 0.85 + this.diveCharge * 0.15,
            });
          }
          const s = (u - 0.72) / 0.28;
          const easeOut = 1 - Math.pow(1 - s, 3);
          const fluidTrough = -3.8 * (1 - easeOut) - Math.sin(s * Math.PI) * 1.1 * (1 - s);
          const targetY = cruiseY + fluidTrough;
          const kRec = 20.0;
          const cRec = 2 * Math.sqrt(kRec);
          this.headVelY += ((targetY - head.y) * kRec - this.headVelY * cRec) * dt;
          head.y += this.headVelY * dt;
          this.airborneFactor = 0;
          this.headPitch *= Math.exp(-5.5 * dt);
          breachSettleBlend = 0.34 + easeOut * 0.66;
        }
      } else {
        // Soft fluid desert gliding (~55% submerged): 9.5m tall armored dorsal ridge cutting through soft dunes!
        const aheadGround = this.getSandHeight(head.x + dirX * 14.0, head.z + dirZ * 14.0);
        const slopeDrop = Math.max(0, groundY - aheadGround);
        const crestBuoyancy = Math.min(2.4, slopeDrop * (this.speed / 30.0) * 0.52);
        const rhythmWave = Math.sin(this.elapsedTime * (2.2 + this.speed * 0.06)) * 0.78;
        const targetY =
          groundY -
          head.radius * (0.12 - Math.min(1, this.surgeFactor) * 0.04) +
          crestBuoyancy +
          rhythmWave;
        const kGlide = 18.0;
        const cGlide = 2 * Math.sqrt(kGlide);
        this.headVelY += ((targetY - head.y) * kGlide - this.headVelY * cGlide) * dt;
        head.y += this.headVelY * dt;
        const targetPitch = Math.atan2(aheadGround - groundY, 14.0) * 0.65;
        this.headPitch += (targetPitch - this.headPitch) * (1 - Math.exp(-4.5 * dt));
      }

      solveSpineChain(
        this.nodes,
        SEGMENT_SPACING,
        this.getSandHeight,
        this.state,
        this.headYawRate,
        this.elapsedTime,
        dt,
        this.speed,
        obstacles,
        breachSettleBlend,
        this.divePhase,
        this.diveDepth,
        this.carveFactor
      );

      // Compute Nomad dorsal sand submersion (0..1): Variant A surf dive keeps rider semi-submerged
      // so screen-edge sand veil stays a crisp golden peripheral rush (never blinding full-screen brownout)
      const riderNode = this.nodes[RIDER_SEGMENT_INDEX];
      const sandAtRider = this.getSandHeight(riderNode.x, riderNode.z);
      const riderPerchY = riderNode.y + riderNode.radius * 1.11;
      const rawSub = Math.max(0, Math.min(1, (sandAtRider - (riderPerchY - 1.4)) / 3.2));
      const targetSub =
        this.divePhase === 'DIVING'
          ? Math.min(0.38, Math.max(rawSub * 0.65, this.diveDepth * 0.34))
          : rawSub * 0.52;
      this.sandSubmersion += (targetSub - this.sandSubmersion) * (1 - Math.exp(-7.5 * dt));

      this.distanceToFlank = 0;
      this.canMount = false;
      return;
    }

    if (this.state === LeviathanState.DISMOUNTING) {
      this.surgeFactor *= Math.exp(-4.0 * dt);
      this.carveFactor *= Math.exp(-8.0 * dt);
      this.carveSigned *= Math.exp(-8.0 * dt);
      this.straightLeanFactor *= Math.exp(-8.0 * dt);
      this._carveActivePrev = false;
      this.headYawRate *= Math.exp(-2.2 * dt);
      this.headYaw += this.headYawRate * dt;
      this.speed += (42.0 - this.speed) * (1 - Math.exp(-2.8 * dt));

      const head = this.nodes[0];
      const dirX = Math.sin(this.headYaw);
      const dirZ = Math.cos(this.headYaw);
      // Steep head-first nose dive pulling all 54 colossus rings cleanly beneath the sand funnel
      const targetPitch = -Math.min(0.92, 0.68 + this.stateTime * 0.22);
      this.headPitch += (targetPitch - this.headPitch) * (1 - Math.exp(-6.0 * dt));
      const absPitch = Math.abs(this.headPitch);
      const horizSpeed = Math.cos(absPitch) * this.speed;
      const vertSpeed = -Math.sin(absPitch) * this.speed;

      head.x += dirX * horizSpeed * dt;
      head.z += dirZ * horizSpeed * dt;
      head.y += vertSpeed * dt;

      solveSpineChain(
        this.nodes,
        SEGMENT_SPACING,
        this.getSandHeight,
        this.state,
        this.headYawRate,
        this.elapsedTime,
        dt,
        this.speed,
        obstacles,
        0,
        'NONE',
        0
      );

      // Keep dismount active until the slender tail tip clears completely beneath the dunes (zero cut-off seam!)
      const tail = this.nodes[this.nodes.length - 1];
      const tailGround = this.getSandHeight(tail.x, tail.z);
      const tailSubmerged = tail.y < tailGround - Math.max(2.2, tail.radius * 3.0);
      if ((this.stateTime >= 2.2 && tailSubmerged) || this.stateTime >= 8.5) {
        this.reset();
      }
    }
  }
}

/**
 * Resolves solid physical collision between an on-foot Nomad capsule and the active
 * 48-sphere Leviathan spine chain, smoothly pushing the Nomad out of the carapace flank
 * with brief stagger impulse so the Nomad never clips inside the body (zero GC).
 *
 * @param {{ x: number, y: number, z: number }} pos
 * @param {{ x: number, y: number, z: number }} vel
 * @param {number} playerRadius
 * @param {Array<{ x: number, y: number, z: number, radius: number, active: boolean }>} colliders
 * @param {{ collided: boolean, pushX: number, pushZ: number, impactSpeed: number, segmentIndex: number }} out
 */
export function resolveSpineCollision(pos, vel, playerRadius, colliders, out) {
  out.collided = false;
  out.pushX = 0;
  out.pushZ = 0;
  out.impactSpeed = 0;
  out.segmentIndex = -1;

  if (!colliders || colliders.length === 0) return out;

  const playerCenterY = pos.y + 0.9;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (!c.active) continue;

    // Quick vertical slab reject (Nomad stands 0..1.8m from pos.y)
    const dy = playerCenterY - c.y;
    const minDist = c.radius + playerRadius;
    if (Math.abs(dy) > minDist + 0.9) continue;

    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const horizDistSq = dx * dx + dz * dz;
    // Account for cylindrical flank radius at Nomad's vertical slice
    const vRatio = Math.min(0.95, Math.abs(dy) / Math.max(0.1, minDist));
    const effRadius = Math.sqrt(Math.max(0.1, 1 - vRatio * vRatio * 0.55)) * minDist;

    if (horizDistSq >= effRadius * effRadius) continue;

    let nx = 1;
    let nz = 0;
    let dist = 0;
    if (horizDistSq > 1e-6) {
      dist = Math.sqrt(horizDistSq);
      nx = dx / dist;
      nz = dz / dist;
    }

    const penetration = effRadius - dist;
    pos.x += nx * penetration;
    pos.z += nz * penetration;

    const vn = vel.x * nx + vel.z * nz;
    if (vn < 0) {
      vel.x -= vn * nx;
      vel.z -= vn * nz;
    }
    // Gentle outward shove away from moving carapace
    const shove = Math.min(6.5, 2.8 + penetration * 2.5);
    vel.x += nx * shove;
    vel.z += nz * shove;

    out.collided = true;
    out.pushX = nx;
    out.pushZ = nz;
    out.impactSpeed = Math.max(out.impactSpeed, Math.abs(vn) + shove);
    out.segmentIndex = i;
  }

  return out;
}

/**
 * Resolves tight elliptical / tiered rock mesa collisions for the on-foot Nomad
 * with smooth tangential sliding (zero GC).
 *
 * @param {{ x: number, y: number, z: number }} pos
 * @param {{ x: number, y: number, z: number }} vel
 * @param {number} playerRadius
 * @param {Array<{ x: number, z: number, radius: number, rx?: number, rz?: number, yaw?: number, height?: number }>} obstacles
 * @returns {boolean} True if collision occurred
 */
export function resolveTieredMesaCollision(pos, vel, playerRadius, obstacles) {
  if (!obstacles || obstacles.length === 0) return false;
  let hit = false;

  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    const dx = pos.x - obs.x;
    const dz = pos.z - obs.z;
    const rx = (obs.rx || obs.radius) + playerRadius;
    const rz = (obs.rz || obs.radius) + playerRadius;
    const maxR = Math.max(rx, rz);
    if (dx * dx + dz * dz >= maxR * maxR) continue;

    // Rotate into mesa local elliptical frame
    const yaw = obs.yaw || 0;
    const cosY = Math.cos(-yaw);
    const sinY = Math.sin(-yaw);
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;

    const ex = lx / rx;
    const ez = lz / rz;
    const eDistSq = ex * ex + ez * ez;
    if (eDistSq >= 1.0) continue;

    const eDist = Math.sqrt(Math.max(1e-6, eDistSq));
    const pushLx = (lx / eDist) * 1.002;
    const pushLz = (lz / eDist) * 1.002;

    // Rotate resolved position back to world space
    const invCos = Math.cos(yaw);
    const invSin = Math.sin(yaw);
    pos.x = obs.x + pushLx * invCos - pushLz * invSin;
    pos.z = obs.z + pushLx * invSin + pushLz * invCos;

    // Compute outward ellipse normal in world space for crisp tangential slide
    const nlx = ex / rx;
    const nlz = ez / rz;
    const nLen = Math.hypot(nlx, nlz) || 1;
    const wnx = (nlx * invCos - nlz * invSin) / nLen;
    const wnz = (nlx * invSin + nlz * invCos) / nLen;

    const vn = vel.x * wnx + vel.z * wnz;
    if (vn < 0) {
      vel.x -= vn * wnx;
      vel.z -= vn * wnz;
    }
    hit = true;
  }

  return hit;
}

/**
 * Analytical 2-bone human leg IK solver in Nomad local space (`-Z` forward, `+Y` up, `+X` right).
 * Computes exact hip pitch/roll and backward-bending knee pitch so boots stay physically planted
 * on curved/sloped carapace ridges without sliding or floating (zero GC).
 *
 * Sign conventions (Three.js right-handed rotation on hanging `-Y` limb):
 * - `hipPitch > 0`: thigh lifts forward (`-Z`)
 * - `kneePitch <= 0`: shin bends naturally backward (`+Z`)
 * - `hipRoll > 0`: leg splays right (`+X`); `hipRoll < 0`: leg splays left (`-X`)
 *
 * @param {number} hipX
 * @param {number} hipY
 * @param {number} hipZ
 * @param {number} footX
 * @param {number} footY
 * @param {number} footZ
 * @param {number} thighLen
 * @param {number} shinLen
 * @param {{ hipPitch: number, hipRoll: number, kneePitch: number, reachRatio: number }} out
 */
export function solveTwoBoneLegIK(
  hipX,
  hipY,
  hipZ,
  footX,
  footY,
  footZ,
  thighLen,
  shinLen,
  out
) {
  const dx = footX - hipX;
  const dy = footY - hipY;
  const dz = footZ - hipZ;

  // Lateral splay around Z axis
  const downMag = Math.max(0.14, -dy);
  const hipRoll = Math.max(-0.62, Math.min(0.62, Math.atan2(dx, downMag)));

  // Project into rolled sagittal plane
  const sagDown = Math.hypot(dx, Math.max(0.08, -dy));
  const rawDist = Math.hypot(sagDown, dz);
  const maxReach = thighLen + shinLen - 0.006;
  const minReach = Math.max(0.18, Math.abs(thighLen - shinLen) + 0.04);
  const d = Math.max(minReach, Math.min(maxReach, rawDist));

  // Law of cosines for knee bend
  const cosKnee = Math.max(
    -1,
    Math.min(1, (thighLen * thighLen + shinLen * shinLen - d * d) / (2 * thighLen * shinLen))
  );
  const interiorKnee = Math.acos(cosKnee);
  const kneeBend = Math.PI - interiorKnee; // 0 straight -> >0 bent

  // Law of cosines for hip forward lift
  const cosAlpha = Math.max(
    -1,
    Math.min(1, (thighLen * thighLen + d * d - shinLen * shinLen) / (2 * thighLen * d))
  );
  const alpha = Math.acos(cosAlpha);

  // Base direction to target in sagittal plane (-Z is positive pitch)
  const basePitch = Math.atan2(-dz, sagDown);

  out.hipPitch = basePitch + alpha;
  out.kneePitch = -kneeBend;
  out.hipRoll = hipRoll;
  out.reachRatio = d / maxReach;
  return out;
}

/**
 * Deterministic non-repeating arhythmic desert-walk cadence generator (`Drift-Step`).
 * Every 2-3 low-profile steps, inserts an unpredictable brief beat-pause (0.22-0.48s)
 * coupled with an alternating sideways boot drag across the sand so footfall rhythm
 * breaks up completely and seismic signature flattens below 0.08.
 */
export class DriftStepCadence {
  constructor() {
    this._seed = 1337;
    this._stepsRemaining = 2;
    this._stepElapsed = 0;
    this._stepDuration = 0.42;
    this._inPause = false;
    this._pauseElapsed = 0;
    this._pauseDuration = 0.31;
    this._scuffSide = 1;
    this._scuffFired = false;
    this.stridePhase = 0;
    this.pauseCount = 0;
    this.scuffCount = 0;
  }

  /** @returns {number} Deterministic pseudo-random in [0, 1) */
  _nextRand() {
    this._seed = (this._seed * 1664525 + 1013904223) >>> 0;
    return this._seed / 4294967296;
  }

  reset() {
    this._seed = 1337;
    this._stepsRemaining = 2;
    this._stepElapsed = 0;
    this._stepDuration = 0.42;
    this._inPause = false;
    this._pauseElapsed = 0;
    this._pauseDuration = 0.31;
    this._scuffSide = 1;
    this._scuffFired = false;
    this.stridePhase = 0;
    this.pauseCount = 0;
    this.scuffCount = 0;
  }

  /**
   * Steps the arhythmic walk cadence (zero allocations).
   * @param {number} dt
   * @param {boolean} isMoving
   * @param {{
   *   speedScale: number,
   *   stridePhase: number,
   *   lateralSlide: number,
   *   pauseActive: boolean,
   *   scuffed: boolean,
   *   scuffSide: number,
   *   kneeDip: number,
   *   seismicLevel: number,
   * }} out
   */
  step(dt, isMoving, out) {
    out.scuffed = false;
    out.scuffSide = this._scuffSide;

    if (!isMoving) {
      out.speedScale = 0;
      out.stridePhase = this.stridePhase;
      out.lateralSlide = 0;
      out.pauseActive = false;
      out.kneeDip = 0.16;
      out.seismicLevel = 0.02;
      return out;
    }

    if (this._inPause) {
      this._pauseElapsed += dt;
      const pT = Math.min(1, this._pauseElapsed / Math.max(0.05, this._pauseDuration));

      // Trigger sideways boot drag midway through the broken beat pause
      if (!this._scuffFired && pT >= 0.28) {
        this._scuffFired = true;
        this.scuffCount++;
        out.scuffed = true;
        out.scuffSide = this._scuffSide;
      }

      // Smooth bell-shaped sideways drag & slow-down during beat-break
      const dragArc = Math.sin(pT * Math.PI);
      out.speedScale = 0.24 + (1 - dragArc) * 0.28;
      out.lateralSlide = this._scuffSide * dragArc * 0.42;
      out.pauseActive = true;
      out.kneeDip = 0.26 + dragArc * 0.14;
      out.stridePhase = this.stridePhase;
      // Broken rhythm stays quiet (sand-brush whisper < 0.065)
      out.seismicLevel = 0.032 + dragArc * 0.026;

      if (this._pauseElapsed >= this._pauseDuration) {
        this._inPause = false;
        this._stepElapsed = 0;
        this._stepsRemaining = this._nextRand() < 0.48 ? 2 : 3;
        this._stepDuration = 0.36 + this._nextRand() * 0.18;
        // Mostly alternate left/right boot drag with occasional irregular repeat
        this._scuffSide = this._nextRand() < 0.82 ? -this._scuffSide : this._scuffSide;
      }
      return out;
    }

    // Active low-profile desert stride
    this._stepElapsed += dt;
    const stepRate = Math.PI / Math.max(0.25, this._stepDuration);
    this.stridePhase += dt * stepRate;

    const u = Math.min(1, this._stepElapsed / this._stepDuration);
    out.speedScale = 0.82 + Math.sin(u * Math.PI) * 0.26;
    out.stridePhase = this.stridePhase;
    out.lateralSlide = 0;
    out.pauseActive = false;
    out.kneeDip = 0.22 + Math.abs(Math.sin(this.stridePhase)) * 0.06;
    // Soft padded desert footfalls stay flat & suppressed (< 0.075)
    out.seismicLevel = 0.036 + Math.abs(Math.sin(this.stridePhase)) * 0.032;

    if (this._stepElapsed >= this._stepDuration) {
      this._stepElapsed = 0;
      this._stepsRemaining--;
      if (this._stepsRemaining <= 0) {
        this._inPause = true;
        this._pauseElapsed = 0;
        this._pauseDuration = 0.22 + this._nextRand() * 0.26; // 0.22s - 0.48s unpredictable pause
        this._scuffFired = false;
        this.pauseCount++;
      } else {
        this._stepDuration = 0.35 + this._nextRand() * 0.19;
      }
    }
    return out;
  }
}

