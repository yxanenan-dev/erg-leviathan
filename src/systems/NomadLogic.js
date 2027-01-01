import * as THREE from 'three';

const FOOTPRINT_POOL = 96;
const DUST_POOL = 180;

/**
 * Authentic Velocity-Coupled Arhythmic [C] Drift-Step Choreography Table.
 * Non-repeating 10-move sequence of 4 distinct desert techniques:
 *   0 = WIDE_GLIDE        (wide diagonal lunge-slide, bell-curve surge)
 *   1 = DRAG_CLOSE        (rise tall, drag trailing boot flush beside lead boot)
 *   2 = HESITATION_DRIFT  (micro-pause, tall lateral weight-transfer balance sway)
 *   3 = QUICK_SHUFFLE     (short uneven off-beat step breaking rhythm)
 * Strictly zero per-frame allocations.
 */
const DRIFT_WIDE_GLIDE = 0;
const DRIFT_DRAG_CLOSE = 1;
const DRIFT_HESITATION = 2;
const DRIFT_QUICK_SHUFFLE = 3;

const DRIFT_CHOREOGRAPHY = [
  { type: DRIFT_WIDE_GLIDE, side: -1, dur: 0.45 },
  { type: DRIFT_DRAG_CLOSE, side: 1, dur: 0.42 },
  { type: DRIFT_HESITATION, side: -1, dur: 0.36 },
  { type: DRIFT_QUICK_SHUFFLE, side: 1, dur: 0.25 },
  { type: DRIFT_WIDE_GLIDE, side: 1, dur: 0.47 },
  { type: DRIFT_DRAG_CLOSE, side: -1, dur: 0.41 },
  { type: DRIFT_WIDE_GLIDE, side: -1, dur: 0.44 },
  { type: DRIFT_QUICK_SHUFFLE, side: -1, dur: 0.27 },
  { type: DRIFT_HESITATION, side: 1, dur: 0.41 },
  { type: DRIFT_DRAG_CLOSE, side: 1, dur: 0.43 },
];

/**
 * Deliberate Silent Wayfarer idle horizon-scanning gaze targets (radians) & pause durations (s).
 * Produces calm, observant gaze shifts with pauses — never continuous metronomic sine waving.
 */
const IDLE_GAZE_YAWS = [0.0, 0.24, 0.24, 0.02, -0.22, -0.22, 0.08, 0.0];
const IDLE_GAZE_HOLDS = [2.4, 2.8, 1.8, 2.6, 3.1, 1.9, 2.2, 3.4];

/**
 * 4-Keyframe Cyclic Procedural Upper-Body Pose Tables (Contact -> Down -> Passing -> Up,
 * mirrored 0.5 out of phase across 8 knots on [0..1) and sampled via smooth Catmull-Rom spline).
 * Knot phases: [0.00, 0.14, 0.28, 0.42, 0.50, 0.64, 0.78, 0.92]
 */
const POSE_KNOT_T = [0.0, 0.14, 0.28, 0.42, 0.5, 0.64, 0.78, 0.92];

const WALK_POSE = {
  // Balanced pendulum swing with real backswing and relaxed elbows (zero forward tray-holding)
  armL: [-0.42, -0.3, -0.02, 0.22, 0.28, 0.19, -0.08, -0.36],
  armR: [0.28, 0.19, -0.08, -0.36, -0.42, -0.3, -0.02, 0.22],
  armOutL: [-0.148, -0.136, -0.116, -0.11, -0.118, -0.126, -0.138, -0.146],
  armOutR: [0.118, 0.126, 0.138, 0.146, 0.148, 0.136, 0.116, 0.11],
  elbowL: [0.16, 0.19, 0.26, 0.34, 0.36, 0.31, 0.23, 0.17],
  elbowR: [0.36, 0.31, 0.23, 0.17, 0.16, 0.19, 0.26, 0.34],
  spinePitch: [-0.015, -0.045, 0.018, 0.026, -0.015, -0.045, 0.018, 0.026],
  spineYaw: [-0.14, -0.1, 0.0, 0.1, 0.14, 0.1, 0.0, -0.1],
  shElevL: [-0.022, -0.03, 0.006, 0.016, 0.018, 0.008, -0.008, -0.018],
  shElevR: [0.018, 0.008, -0.008, -0.018, -0.022, -0.03, 0.006, 0.016],
  shProL: [-0.06, -0.04, 0.01, 0.07, 0.08, 0.05, -0.01, -0.05],
  shProR: [0.08, 0.05, -0.01, -0.05, -0.06, -0.04, 0.01, 0.07],
};

const SPRINT_POSE = {
  // Wander athletic drive: forward arm pumps across chest (~1.42-1.56 rad elbow),
  // backswing arm extends/opens naturally (~0.64-0.78 rad elbow) with slight outward flare (±0.16-0.23 rad)
  armL: [-0.84, -0.6, 0.14, 0.78, 0.96, 0.72, -0.1, -0.7],
  armR: [0.96, 0.72, -0.1, -0.7, -0.84, -0.6, 0.14, 0.78],
  armOutL: [-0.23, -0.2, -0.15, -0.12, -0.11, -0.14, -0.18, -0.22],
  armOutR: [0.11, 0.14, 0.18, 0.22, 0.23, 0.2, 0.15, 0.12],
  elbowL: [0.64, 0.74, 1.1, 1.5, 1.64, 1.44, 0.96, 0.68],
  elbowR: [1.64, 1.44, 0.96, 0.68, 0.64, 0.74, 1.1, 1.5],
  spinePitch: [-0.045, -0.068, 0.032, 0.048, -0.045, -0.068, 0.032, 0.048],
  spineYaw: [-0.26, -0.19, 0.0, 0.19, 0.26, 0.19, 0.0, -0.19],
  shElevL: [-0.025, -0.04, 0.03, 0.055, 0.06, 0.035, 0.0, -0.02],
  shElevR: [0.06, 0.035, 0.0, -0.02, -0.025, -0.04, 0.03, 0.055],
  shProL: [-0.16, -0.11, 0.02, 0.15, 0.19, 0.13, -0.02, -0.14],
  shProR: [0.19, 0.13, -0.02, -0.14, -0.16, -0.11, 0.02, 0.15],
};

/**
 * Zero-GC cyclic Catmull-Rom spline evaluator over non-uniform periodic knots on [0..1).
 * @param {number[]} values - 8-element cyclic value array
 * @param {number} phase - normalized phase in [0..1)
 */
function sampleCyclicPose(values, phase) {
  const n = 8;
  const p = ((phase % 1.0) + 1.0) % 1.0;
  let i1 = 7;
  for (let i = 0; i < n; i++) {
    const nextT = i === n - 1 ? 1.0 : POSE_KNOT_T[i + 1];
    if (p >= POSE_KNOT_T[i] && p < nextT) {
      i1 = i;
      break;
    }
  }
  const t0 = POSE_KNOT_T[i1];
  const t1 = i1 === n - 1 ? 1.0 : POSE_KNOT_T[i1 + 1];
  const u = (p - t0) / Math.max(1e-4, t1 - t0);
  const u2 = u * u;
  const u3 = u2 * u;

  const p0 = values[(i1 + n - 1) & 7];
  const p1 = values[i1];
  const p2 = values[(i1 + 1) & 7];
  const p3 = values[(i1 + 2) & 7];

  return (
    0.5 *
    (2.0 * p1 +
      (-p0 + p2) * u +
      (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * u2 +
      (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * u3)
  );
}

const DEG2RAD = Math.PI / 180;

/**
 * Soft anatomical joint limit helper (CDC/AAOS clinical bounds).
 * Eases smoothly into joint boundaries over `softRad` so joints never snap or hyperextend.
 */
function softLimit(valRad, minRad, maxRad, softRad = 4 * DEG2RAD) {
  if (valRad > maxRad - softRad) {
    return maxRad - softRad * Math.exp((maxRad - softRad - valRad) / softRad);
  }
  if (valRad < minRad + softRad) {
    return minRad + softRad * Math.exp((valRad - minRad - softRad) / softRad);
  }
  return valRad;
}

/**
 * Lightweight pre-allocated zero-GC second-order damped spring (position + velocity).
 * Substeps internally when dt > 12ms for rock-solid stability across 30/60/120/240 Hz.
 */
class Spring1D {
  constructor(stiffness, damping, initial = 0) {
    this.value = initial;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  reset(val = 0) {
    this.value = val;
    this.velocity = 0;
  }

  step(target, dt) {
    const steps = dt > 0.012 ? 2 : 1;
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const accel = (target - this.value) * this.stiffness - this.velocity * this.damping;
      this.velocity += accel * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
}

/**
 * Pre-allocated persistent world-space state for one foot (zero per-frame GC).
 */
function createFootState() {
  return {
    plantedWorld: new THREE.Vector3(),
    plantedNormal: new THREE.Vector3(0, 1, 0),
    stepStartWorld: new THREE.Vector3(),
    stepTargetWorld: new THREE.Vector3(),
    stepCurrentWorld: new THREE.Vector3(),
    stepNormal: new THREE.Vector3(0, 1, 0),
    isPinned: true,
    wasInStance: true,
    isDriftMoving: false,
    driftProgress: 1.0,
    driftDuration: 0.34,
    driftLift: 0.03,
    driftArc: 0.028,
    driftScuffEmitted: false,
    footRollPitch: 0,
  };
}

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2.0;
  while (r < -Math.PI) r += Math.PI * 2.0;
  return r;
}

/**
 * Generates a soft procedural desert footprint sand-impression CanvasTexture
 * (darkened oval recess with warm sunlit sand rim — zero external assets).
 * @returns {THREE.CanvasTexture}
 */
function createFootprintTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const rimGrad = ctx.createRadialGradient(32, 32, 10, 32, 32, 28);
  rimGrad.addColorStop(0.0, 'rgba(92, 54, 24, 0.0)');
  rimGrad.addColorStop(0.55, 'rgba(84, 48, 20, 0.48)');
  rimGrad.addColorStop(0.76, 'rgba(232, 184, 118, 0.22)');
  rimGrad.addColorStop(1.0, 'rgba(232, 184, 118, 0.0)');

  ctx.save();
  ctx.translate(32, 32);
  ctx.scale(0.58, 1.0);
  ctx.beginPath();
  ctx.arc(0, 0, 28, 0, Math.PI * 2);
  ctx.fillStyle = rimGrad;
  ctx.fill();

  const heelGrad = ctx.createRadialGradient(0, 12, 1, 0, 12, 13);
  heelGrad.addColorStop(0, 'rgba(58, 32, 12, 0.72)');
  heelGrad.addColorStop(1, 'rgba(58, 32, 12, 0.0)');
  ctx.fillStyle = heelGrad;
  ctx.beginPath();
  ctx.arc(0, 12, 13, 0, Math.PI * 2);
  ctx.fill();

  const toeGrad = ctx.createRadialGradient(0, -10, 2, 0, -10, 16);
  toeGrad.addColorStop(0, 'rgba(64, 36, 14, 0.76)');
  toeGrad.addColorStop(1, 'rgba(64, 36, 14, 0.0)');
  ctx.fillStyle = toeGrad;
  ctx.beginPath();
  ctx.arc(0, -10, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a soft wispy backlit desert sand-dust puff CanvasTexture (zero external assets).
 * @returns {THREE.CanvasTexture}
 */
function createDustPuffTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const puffs = [
    { x: 32, y: 32, r: 24, a: 0.42 },
    { x: 24, y: 30, r: 18, a: 0.32 },
    { x: 40, y: 34, r: 17, a: 0.3 },
    { x: 31, y: 24, r: 15, a: 0.28 },
  ];
  for (const p of puffs) {
    const g = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.r);
    g.addColorStop(0, `rgba(246, 212, 156, ${p.a})`);
    g.addColorStop(0.5, `rgba(222, 174, 108, ${p.a * 0.58})`);
    g.addColorStop(1, 'rgba(202, 148, 82, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Wander-Level Biomechanical Locomotion Engine for the Nomad Wayfarer (Zero-GC):
 * - Distance-locked gait cycle + Hybrid World-Space Stance Pinning (zero ice-skating, true human arcs)
 * - True human speeds: Walk 1.85 m/s (stride 1.50m, inverted-pendulum pelvis), Sprint 5.85 m/s
 *   (stride 2.95m, ballistic flight phase, high rear heel-kick 100-115 deg, spring-mass pogo bounce)
 * - Uphill dune effort scaling (speed reduction, deeper torso lean, higher knee drive)
 * - Wander-style hard sand-braking skid (0.28s braced plant + dust spray on sudden sprint stop/reversal)
 * - Living animated shoulders (shoulderL/R protraction, elevation & counter-twist) + inward sprint arm drive
 * - Dedicated arhythmic [C] Drift-Step stealth timer draining seismic signature near 0.0
 * - Weighty 4-phase [Space] Wander leap & heavy cushioned landing recovery
 * - Preserves Dune-Slope Sliding, [E] PulseStake, [F] ScaleHooks, pooled footprints & dust VFX
 */
export class NomadLogic {
  constructor() {
    this._scene = null;
    this._state = null;
    this._events = null;
    this._input = null;
    this._rig = null;

    // Kinematics & Momentum
    this._pos = new THREE.Vector3(0, 0, 4);
    this._vel = new THREE.Vector3(0, 0, 0);
    this._prevVel = new THREE.Vector3(0, 0, 0);
    this._fwdAccelSmooth = 0;
    this._yaw = 0; // 0 = facing -Z
    this._turnRate = 0;
    this._angVelSmooth = 0;
    this._grounded = true;
    this._airTime = 0;
    this._uphillEffort = 0;
    this._downhillEffort = 0;

    // Hybrid Distance-Driven Gait State
    this._gaitPhase = 0.0;
    this._prevGaitPhase = 0.0;
    this._moveBlend = 0.0;
    this._sprintBlend = 0.0;
    this._stopSettleTimer = 0.0;
    this._stopSettleSide = -1;
    this._wasMoving = false;
    this._footL = createFootState();
    this._footR = createFootState();

    // Wander-Style Hard Braking Skid & 180-Deg Pivot Push-Off State
    this._braking = false;
    this._prevBraking = false;
    this._brakeTimer = 0;
    this._brakeDuration = 0.28;
    this._brakeSide = -1; // -1 = left boot braces forward, +1 = right boot braces forward
    this._brakeBlend = 0;
    this._brakeSprayAccum = 0;
    this._brakeReversing = false;
    this._brakeDir = new THREE.Vector3(0, 0, -1);

    // Dedicated Velocity-Coupled Arhythmic [C] Drift-Step Choreography State
    this._driftStepActive = false;
    this._driftSeqIdx = 0;
    this._driftCycleCount = 0;
    this._driftMoveActive = false;
    this._driftFinishing = false;
    this._driftMoveType = DRIFT_HESITATION;
    this._driftMoveSide = -1;
    this._driftMoveTime = 0;
    this._driftMoveDur = 0.42;
    this._driftBlend = 0;
    this._driftSwayPhase = 0;
    this._driftDragDustAccum = 0;
    this._driftScuffFootAccum = 0;
    this._driftScuffDone = false;
    this._driftFootprintDone = false;
    this._driftAnchorSide = 1;
    this._driftWishDir = new THREE.Vector3(0, 0, -1);
    this._seismic = 0;

    // Living Silent Wayfarer Idle Horizon-Scanning State
    this._idleGazeIdx = 0;
    this._idleGazeTimer = 2.4;
    this._idleGazeYaw = 0;

    // Weighty Wander Jump & 3-Tier Landing State ('NONE' | 'ANTICIPATION' | 'ASCENT' | 'DESCENT' | 'LANDING' | 'HEAVY_LAND')
    this._jumpPhase = 'NONE';
    this._jumpPhaseTime = 0;
    this._jumpLeadSide = -1;
    this._jumpTakeoffSpeed = 0;
    this._highFallBlend = 0;
    this._landingArmDip = 0;
    this._heavyLandTimer = 0;
    this._heavyLandBlend = 0;

    // Carving Dune-Slope Sliding State
    this._sliding = false;
    this._prevSliding = false;
    this._slideBlend = 0;
    this._slideSprayAccum = 0;
    this._slideSide = 1;
    this._slideCarve = 0;

    // Interactive Gear states (with 0.26s physical ScaleHooks draw/stow ritual!)
    this._scaleHooksDrawn = false;
    this._hooksBlend = 0;
    this._hookAction = null; // null | 'DRAW' | 'STOW'
    this._hookActionTime = 0;
    this._hookSwapped = false;
    this._stakeAction = null; // null | 'PLANT' | 'RETRIEVE'
    this._prevStakeAction = null;
    this._stakeActionTime = 0;
    this._stakeHandSwitched = false;
    this._stakeWorldSwitched = false;

    // World-planted PulseStake & shockwave ripple
    this._worldStake = null;
    this._worldStakePos = new THREE.Vector3();
    this._worldStakePulseTimer = 0;
    this._worldStakePistonPhase = 0;
    this._rippleMesh = null;
    this._rippleMat = null;
    this._rippleAge = 99;
    this._rippleDuration = 1.35;

    // Pooled Footprints (zero GC)
    this._fpMesh = null;
    this._fpTex = null;
    this._fpGeo = null;
    this._fpMat = null;
    this._fpCursor = 0;
    this._fpPos = new Float32Array(FOOTPRINT_POOL * 3);
    this._fpQuat = new Float32Array(FOOTPRINT_POOL * 4);
    this._fpAge = new Float32Array(FOOTPRINT_POOL);
    this._fpLife = new Float32Array(FOOTPRINT_POOL);

    // Pooled Dust & Slide Spray (zero GC)
    this._dustMesh = null;
    this._dustTex = null;
    this._dustGeo = null;
    this._dustMat = null;
    this._dustCursor = 0;
    this._dustPos = new Float32Array(DUST_POOL * 3);
    this._dustVel = new Float32Array(DUST_POOL * 3);
    this._dustAge = new Float32Array(DUST_POOL);
    this._dustLife = new Float32Array(DUST_POOL);
    this._dustSize = new Float32Array(DUST_POOL);
    this._dustSpin = new Float32Array(DUST_POOL);

    // Pre-allocated Second-Order Springs (heavy grounded Wander weight, zero GC!)
    this._spPelvisDrop = new Spring1D(185, 22, 0.01);
    this._spPelvisSwayX = new Spring1D(145, 21, 0);
    this._spPelvisRoll = new Spring1D(150, 22, 0);
    this._spPelvisTurnRoll = new Spring1D(125, 19, 0);
    this._spPelvisYaw = new Spring1D(165, 22, 0);
    this._spSpinePitch = new Spring1D(135, 19, -0.03);
    this._spSpineRoll = new Spring1D(135, 19, 0);
    this._spSpineYaw = new Spring1D(155, 20, 0);
    this._spHeadYaw = new Spring1D(110, 17, 0);
    this._spCamLook = new Spring1D(64, 14.5, 0);
    this._spCamPitch = new Spring1D(58, 13.5, 0);
    this._spHeadPitch = new Spring1D(135, 18, 0);
    this._spShoulderElevL = new Spring1D(150, 20, 0);
    this._spShoulderElevR = new Spring1D(150, 20, 0);
    this._spShoulderProL = new Spring1D(155, 20, 0);
    this._spShoulderProR = new Spring1D(155, 20, 0);
    this._spArmL = new Spring1D(135, 16.5, -0.02);
    this._spArmR = new Spring1D(135, 16.5, 0.06);
    this._spArmOutL = new Spring1D(125, 17.5, -0.095);
    this._spArmOutR = new Spring1D(125, 17.5, 0.082);
    this._spArmYawL = new Spring1D(130, 17.5, -0.17);
    this._spArmYawR = new Spring1D(130, 17.5, 0.2);
    this._spElbowL = new Spring1D(84, 12.0, 0.22);
    this._spElbowR = new Spring1D(84, 12.0, 0.32);
    this._spWristL = new Spring1D(62, 9.2, 0);
    this._spWristR = new Spring1D(62, 9.2, 0);
    this._prevArmVelL = 0;
    this._prevArmVelR = 0;

    this._breathTime = 0;

    // Pre-allocated zero-GC scratch math objects
    this._vUp = new THREE.Vector3(0, 1, 0);
    this._vZ = new THREE.Vector3(0, 0, 1);
    this._vNormal = new THREE.Vector3(0, 1, 0);
    this._vMoveWish = new THREE.Vector3();
    this._vCamFwd = new THREE.Vector3();
    this._vCamRight = new THREE.Vector3();
    this._vSlopeDown = new THREE.Vector3();
    this._vFootWorldL = new THREE.Vector3();
    this._vFootWorldR = new THREE.Vector3();
    this._vFootLocalL = new THREE.Vector3();
    this._vFootLocalR = new THREE.Vector3();
    this._vFootNormalL = new THREE.Vector3(0, 1, 0);
    this._vFootNormalR = new THREE.Vector3(0, 1, 0);
    this._vTmpA = new THREE.Vector3();
    this._vTmpB = new THREE.Vector3();
    this._vScale = new THREE.Vector3();
    this._qA = new THREE.Quaternion();
    this._qB = new THREE.Quaternion();
    this._qYaw = new THREE.Quaternion();
    this._qInvYaw = new THREE.Quaternion();
    this._m4 = new THREE.Matrix4();

    // Pre-allocated motion params object passed to NomadRig.update() (zero GC!)
    this._rigMotionParams = {
      windDir: new THREE.Vector3(0.76, 0, 0.65).normalize(),
      windStrength: 1.0,
      velocity: this._vel,
      speed: 0,
      turnRate: 0,
      sliding: false,
      leftThighPitch: 0,
      rightThighPitch: 0,
      getGroundHeight: null,
      groundY: 0,
    };

    // Initial spawn coordinates
    this._spawnPos = new THREE.Vector3(0, 0, 4);
    this._spawnYaw = 0;
  }

  /**
   * Standard module lifecycle: init(scene, context).
   */
  init(scene, context) {
    this._scene = scene;
    this._state = context.state;
    this._events = context.events;
    this._input = context.input;
    this._rig = context.rig;

    if (context.spawnPos) this._spawnPos.copy(context.spawnPos);
    if (typeof context.spawnYaw === 'number') this._spawnYaw = context.spawnYaw;

    if (typeof context.createPulseStake === 'function') {
      this._worldStake = context.createPulseStake();
      this._worldStake.group.visible = false;
      this._scene.add(this._worldStake.group);
    }

    this._buildShockwaveRipple();
    this._buildFootprintPool();
    this._buildDustPool();

    this.reset();
  }

  _buildShockwaveRipple() {
    const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this._rippleGeo = geo;

    this._rippleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uProgress: { value: 1.0 },
        uColor: { value: new THREE.Color(0xffb44c) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uProgress;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          float r = length(p);
          if (r > 1.0) discard;
          float ring1 = smoothstep(0.08, 0.0, abs(r - uProgress));
          float ring2 = smoothstep(0.055, 0.0, abs(r - max(0.0, uProgress - 0.14))) * 0.55;
          float fade = (1.0 - uProgress) * (1.0 - uProgress);
          float alpha = (ring1 + ring2) * fade * 0.72;
          if (alpha < 0.005) discard;
          gl_FragColor = vec4(uColor * (1.1 + ring1 * 0.5), alpha);
        }
      `,
    });

    this._rippleMesh = new THREE.Mesh(geo, this._rippleMat);
    this._rippleMesh.visible = false;
    this._rippleMesh.renderOrder = 3;
    this._scene.add(this._rippleMesh);
  }

  _buildFootprintPool() {
    this._fpTex = createFootprintTexture();
    this._fpGeo = new THREE.PlaneGeometry(0.24, 0.42);
    this._fpGeo.rotateX(-Math.PI / 2);
    this._fpMat = new THREE.MeshBasicMaterial({
      map: this._fpTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this._fpMesh = new THREE.InstancedMesh(this._fpGeo, this._fpMat, FOOTPRINT_POOL);
    this._fpMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._fpMesh.frustumCulled = false;
    this._fpMesh.renderOrder = 1;
    for (let i = 0; i < FOOTPRINT_POOL; i++) {
      this._fpLife[i] = 0;
      this._fpAge[i] = 0;
      this._m4.makeScale(0, 0, 0);
      this._fpMesh.setMatrixAt(i, this._m4);
    }
    this._fpMesh.instanceMatrix.needsUpdate = true;
    this._scene.add(this._fpMesh);
  }

  _buildDustPool() {
    this._dustTex = createDustPuffTexture();
    this._dustGeo = new THREE.PlaneGeometry(1, 1);
    this._dustMat = new THREE.MeshBasicMaterial({
      map: this._dustTex,
      color: 0xe6bc80,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this._dustMesh = new THREE.InstancedMesh(this._dustGeo, this._dustMat, DUST_POOL);
    this._dustMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._dustMesh.frustumCulled = false;
    this._dustMesh.renderOrder = 4;
    for (let i = 0; i < DUST_POOL; i++) {
      this._dustLife[i] = 0;
      this._dustAge[i] = 0;
      this._m4.makeScale(0, 0, 0);
      this._dustMesh.setMatrixAt(i, this._m4);
    }
    this._dustMesh.instanceMatrix.needsUpdate = true;
    this._scene.add(this._dustMesh);
  }

  /**
   * Atomically locks both boots onto the exact sand surface in a grounded asymmetric Wander stance
   * (parallel tracks +-0.12m, subtle staggered lFwd +0.05 / rFwd -0.04).
   */
  _snapFeetToCurrentStance(lLat = -0.12, rLat = 0.12, lFwd = 0.05, rFwd = -0.04) {
    const rightX = Math.cos(this._yaw);
    const rightZ = -Math.sin(this._yaw);
    const fwdX = -Math.sin(this._yaw);
    const fwdZ = -Math.cos(this._yaw);

    const lx = this._pos.x + rightX * lLat + fwdX * lFwd;
    const lz = this._pos.z + rightZ * lLat + fwdZ * lFwd;
    const ly = this._state.getDisplacedSandHeight(lx, lz);
    this._footL.plantedWorld.set(lx, ly, lz);
    this._state.getSandNormal(lx, lz, this._footL.plantedNormal);
    this._footL.stepStartWorld.copy(this._footL.plantedWorld);
    this._footL.stepTargetWorld.copy(this._footL.plantedWorld);
    this._footL.stepCurrentWorld.copy(this._footL.plantedWorld);
    this._footL.stepNormal.copy(this._footL.plantedNormal);
    this._footL.isPinned = true;
    this._footL.wasInStance = true;
    this._footL.isDriftMoving = false;
    this._footL.driftProgress = 1.0;
    this._footL.footRollPitch = 0;

    const rx = this._pos.x + rightX * rLat + fwdX * rFwd;
    const rz = this._pos.z + rightZ * rLat + fwdZ * rFwd;
    const ry = this._state.getDisplacedSandHeight(rx, rz);
    this._footR.plantedWorld.set(rx, ry, rz);
    this._state.getSandNormal(rx, rz, this._footR.plantedNormal);
    this._footR.stepStartWorld.copy(this._footR.plantedWorld);
    this._footR.stepTargetWorld.copy(this._footR.plantedWorld);
    this._footR.stepCurrentWorld.copy(this._footR.plantedWorld);
    this._footR.stepNormal.copy(this._footR.plantedNormal);
    this._footR.isPinned = true;
    this._footR.wasInStance = true;
    this._footR.isDriftMoving = false;
    this._footR.driftProgress = 1.0;
    this._footR.footRollPitch = 0;
  }

  reset() {
    this._pos.copy(this._spawnPos);
    const groundY = this._state.getDisplacedSandHeight(this._pos.x, this._pos.z);
    this._pos.y = groundY;
    this._vel.set(0, 0, 0);
    this._prevVel.set(0, 0, 0);
    this._fwdAccelSmooth = 0;
    this._yaw = this._spawnYaw;
    this._turnRate = 0;
    this._angVelSmooth = 0;
    this._grounded = true;
    this._airTime = 0;
    this._uphillEffort = 0;
    this._downhillEffort = 0;

    this._gaitPhase = 0;
    this._prevGaitPhase = 0;
    this._moveBlend = 0;
    this._sprintBlend = 0;
    this._stopSettleTimer = 0;
    this._stopSettleSide = -1;
    this._wasMoving = false;

    this._braking = false;
    this._prevBraking = false;
    this._brakeTimer = 0;
    this._brakeBlend = 0;
    this._brakeSprayAccum = 0;
    this._brakeReversing = false;

    this._jumpPhase = 'NONE';
    this._jumpPhaseTime = 0;
    this._jumpTakeoffSpeed = 0;
    this._highFallBlend = 0;
    this._landingArmDip = 0;
    this._heavyLandTimer = 0;
    this._heavyLandBlend = 0;

    this._driftStepActive = false;
    this._driftSeqIdx = 0;
    this._driftCycleCount = 0;
    this._driftMoveActive = false;
    this._driftFinishing = false;
    this._driftMoveType = DRIFT_HESITATION;
    this._driftMoveSide = -1;
    this._driftMoveTime = 0;
    this._driftMoveDur = 0.42;
    this._driftBlend = 0;
    this._driftSwayPhase = 0;
    this._driftDragDustAccum = 0;
    this._driftScuffFootAccum = 0;
    this._driftScuffDone = false;
    this._driftFootprintDone = false;
    this._driftAnchorSide = 1;
    this._driftWishDir.set(0, 0, -1);
    this._seismic = 0;

    this._idleGazeIdx = 0;
    this._idleGazeTimer = IDLE_GAZE_HOLDS[0];
    this._idleGazeYaw = 0;

    this._sliding = false;
    this._prevSliding = false;
    this._slideBlend = 0;
    this._slideSprayAccum = 0;
    this._slideCarve = 0;

    this._scaleHooksDrawn = false;
    this._hooksBlend = 0;
    this._hookAction = null;
    this._hookActionTime = 0;
    this._hookSwapped = false;
    this._stakeAction = null;
    this._prevStakeAction = null;
    this._stakeActionTime = 0;

    // Reset all second-order springs cleanly
    this._spPelvisDrop.reset(0.01);
    this._spPelvisSwayX.reset(0.008);
    this._spPelvisRoll.reset(-0.012);
    this._spPelvisTurnRoll.reset(0);
    this._spPelvisYaw.reset(0.09);
    this._spSpinePitch.reset(-0.03);
    this._spSpineRoll.reset(0);
    this._spSpineYaw.reset(-0.08);
    this._spHeadYaw.reset(0);
    this._spCamLook.reset(0);
    this._spCamPitch.reset(0);
    this._spHeadPitch.reset(0);
    this._spShoulderElevL.reset(0);
    this._spShoulderElevR.reset(0);
    this._spShoulderProL.reset(0);
    this._spShoulderProR.reset(0);
    this._spArmL.reset(-0.02);
    this._spArmR.reset(0.06);
    this._spArmOutL.reset(-0.095);
    this._spArmOutR.reset(0.082);
    this._spArmYawL.reset(-0.17);
    this._spArmYawR.reset(0.2);
    this._spElbowL.reset(0.22);
    this._spElbowR.reset(0.32);
    this._spWristL.reset(0);
    this._spWristR.reset(0);
    this._prevArmVelL = 0;
    this._prevArmVelR = 0;

    this._snapFeetToCurrentStance();

    if (this._worldStake) {
      this._worldStake.group.visible = false;
    }
    if (this._rippleMesh) {
      this._rippleMesh.visible = false;
      this._rippleAge = 99;
    }

    for (let i = 0; i < FOOTPRINT_POOL; i++) {
      this._fpLife[i] = 0;
      this._fpAge[i] = 0;
      this._m4.makeScale(0, 0, 0);
      this._fpMesh.setMatrixAt(i, this._m4);
    }
    this._fpMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < DUST_POOL; i++) {
      this._dustLife[i] = 0;
      this._dustAge[i] = 0;
      this._m4.makeScale(0, 0, 0);
      this._dustMesh.setMatrixAt(i, this._m4);
    }
    this._dustMesh.instanceMatrix.needsUpdate = true;

    this._state.pulseStakeActive = false;
    this._state.pulseStakeState = 'BACK_MOUNTED';
    this._state.scaleHooksState = 'BELT_STOWED';
    this._state.driftStepActive = false;
    this._state.seismicSignature = 0;
    this._state.nomadSliding = false;
    this._state.nomadSlideIntensity = 0;
    this._state.nomadState = 'IDLE';

    if (this._rig) {
      this._rig.root.position.copy(this._pos);
      this._rig.root.rotation.set(0, this._yaw, 0);
      this._rig.setPulseStakeState('BACK_MOUNTED');
      this._rig.setScaleHooksState('BELT_STOWED');
      this._syncState();
      this._rig.resetCloth();
    }
  }

  _spawnFootprint(wx, wz, yaw, side) {
    const idx = this._fpCursor;
    this._fpCursor = (this._fpCursor + 1) % FOOTPRINT_POOL;

    const wy = this._state.getDisplacedSandHeight(wx, wz) + 0.018;
    this._state.getSandNormal(wx, wz, this._vTmpA);

    this._qA.setFromUnitVectors(this._vUp, this._vTmpA);
    this._qB.setFromAxisAngle(this._vUp, yaw + side * 0.08);
    this._qA.multiply(this._qB);

    const i3 = idx * 3;
    const i4 = idx * 4;
    this._fpPos[i3] = wx;
    this._fpPos[i3 + 1] = wy;
    this._fpPos[i3 + 2] = wz;
    this._fpQuat[i4] = this._qA.x;
    this._fpQuat[i4 + 1] = this._qA.y;
    this._fpQuat[i4 + 2] = this._qA.z;
    this._fpQuat[i4 + 3] = this._qA.w;
    this._fpAge[idx] = 0;
    this._fpLife[idx] = 14.0;
  }

  _spawnDust(x, y, z, vx, vy, vz, size, life) {
    const idx = this._dustCursor;
    this._dustCursor = (this._dustCursor + 1) % DUST_POOL;
    const i3 = idx * 3;
    this._dustPos[i3] = x;
    this._dustPos[i3 + 1] = y;
    this._dustPos[i3 + 2] = z;
    this._dustVel[i3] = vx;
    this._dustVel[i3 + 1] = vy;
    this._dustVel[i3 + 2] = vz;
    this._dustSize[idx] = size;
    this._dustLife[idx] = life;
    this._dustAge[idx] = 0;
    this._dustSpin[idx] = Math.random() * Math.PI * 2.0;
  }

  _emitFootstepBurst(wx, wz, intensity, isDrift) {
    const wy = this._state.getDisplacedSandHeight(wx, wz) + 0.05;
    const count = isDrift ? 2 : intensity > 0.7 ? 5 : 3;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2.0;
      const spd = (0.42 + Math.random() * 0.9) * (0.6 + intensity * 0.6);
      this._spawnDust(
        wx + (Math.random() - 0.5) * 0.12,
        wy + Math.random() * 0.04,
        wz + (Math.random() - 0.5) * 0.12,
        Math.cos(ang) * spd - this._vel.x * 0.16,
        (0.45 + Math.random() * 0.68) * (isDrift ? 0.52 : 0.75 + intensity * 0.55),
        Math.sin(ang) * spd - this._vel.z * 0.16,
        (0.22 + Math.random() * 0.19) * (isDrift ? 0.72 : 0.75 + intensity * 0.4),
        0.5 + Math.random() * 0.38
      );
    }
  }

  _emitBrakeSpray(wx, wz, dirX, dirZ, speed) {
    const wy = this._state.getDisplacedSandHeight(wx, wz) + 0.05;
    const mag = THREE.MathUtils.clamp(speed / 5.5, 0.35, 1.15);
    const count = 4;
    for (let i = 0; i < count; i++) {
      const lat = (Math.random() - 0.5) * 1.65;
      const rightX = -dirZ;
      const rightZ = dirX;
      this._spawnDust(
        wx + (Math.random() - 0.5) * 0.14,
        wy + Math.random() * 0.05,
        wz + (Math.random() - 0.5) * 0.14,
        (dirX * (1.2 + Math.random() * 1.4) + rightX * lat) * mag,
        (0.65 + Math.random() * 0.95) * mag,
        (dirZ * (1.2 + Math.random() * 1.4) + rightZ * lat) * mag,
        (0.24 + Math.random() * 0.22) * mag,
        0.48 + Math.random() * 0.36
      );
    }
  }

  _emitLandingRing(impactSpeed) {
    const isHeavy = impactSpeed >= 10.5;
    const mag = Math.min(1.85, Math.max(0.55, impactSpeed / 7.2));
    const count = isHeavy ? 24 : 14;
    const gy = this._pos.y + 0.06;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2.0 + (Math.random() - 0.5) * 0.25;
      const out = (isHeavy ? 1.55 : 1.15) + Math.random() * 1.55;
      this._spawnDust(
        this._pos.x + Math.cos(ang) * (isHeavy ? 0.3 : 0.22),
        gy,
        this._pos.z + Math.sin(ang) * (isHeavy ? 0.3 : 0.22),
        Math.cos(ang) * out * mag,
        (0.75 + Math.random() * (isHeavy ? 1.35 : 0.95)) * mag,
        Math.sin(ang) * out * mag,
        (0.32 + Math.random() * (isHeavy ? 0.36 : 0.24)) * mag,
        (isHeavy ? 0.85 : 0.65) + Math.random() * 0.5
      );
    }
  }

  /**
   * Analytic 2-bone leg IK solver in NomadRoot local space with clinical anatomical joint limits
   * (zero hyperextension, zero midline crossing, zero per-frame GC).
   */
  _solveLegIK(side, footLocalTarget, worldNormal, pelvisPitch, pelvisRoll, footRollPitch) {
    const cfg = this._rig.ikConfig;
    const bones = this._rig.bones;
    const pelvis = bones.pelvis;
    const hipOff = side === 'L' ? cfg.hipLocalL : cfg.hipLocalR;
    const sideSign = side === 'L' ? -1 : 1;

    const cR = Math.cos(pelvisRoll);
    const sR = Math.sin(pelvisRoll);
    const hx = pelvis.position.x + hipOff.x * cR - hipOff.y * sR;
    const hy = pelvis.position.y + hipOff.x * sR + hipOff.y * cR;
    const hz = pelvis.position.z + hipOff.z;

    // Keep solid parallel leg tracks (feet never cross midline into opposite leg!)
    const safeFootX =
      sideSign < 0
        ? Math.min(-0.078, footLocalTarget.x)
        : Math.max(0.078, footLocalTarget.x);

    const dx = safeFootX - hx;
    const dy = footLocalTarget.y - hy;
    const dz = footLocalTarget.z - hz;

    const L1 = cfg.thighLen;
    const L2 = cfg.shinLen;
    // Slight athletic micro-bend floor so knees never lock into rigid straight rods
    const maxReach = L1 + L2 - 0.008;
    const rawDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const D = Math.max(0.18, Math.min(maxReach, rawDist));

    const downLen = Math.max(0.08, Math.sqrt(dy * dy + dz * dz));
    const hipRoll = Math.atan2(dx, downLen);
    const basePitch = Math.atan2(-dz, -dy);

    const cosHipOffset = THREE.MathUtils.clamp(
      (L1 * L1 + D * D - L2 * L2) / (2.0 * L1 * D),
      -1.0,
      1.0
    );
    const hipOffset = Math.acos(cosHipOffset);

    const cosKneeInt = THREE.MathUtils.clamp(
      (L1 * L1 + L2 * L2 - D * D) / (2.0 * L1 * L2),
      -1.0,
      1.0
    );
    const rawKneeFlex = Math.PI - Math.acos(cosKneeInt);

    // Clinical anatomical limits allowing full 115-125 deg sprint heel-kick & banked turn planting
    const kneeFlex = softLimit(rawKneeFlex, 4 * DEG2RAD, 134 * DEG2RAD);
    const rawThighPitch = basePitch + hipOffset - pelvisPitch;
    const thighPitch = softLimit(rawThighPitch, -28 * DEG2RAD, 118 * DEG2RAD);
    const thighRoll = softLimit(hipRoll - pelvisRoll, -24 * DEG2RAD, 24 * DEG2RAD);
    const shinPitch = -kneeFlex;

    const thighBone = bones[`thigh${side}`];
    const shinBone = bones[`shin${side}`];
    const footBone = bones[`foot${side}`];

    thighBone.rotation.set(thighPitch, 0, thighRoll);
    shinBone.rotation.set(shinPitch, 0, 0);

    this._vTmpB.copy(worldNormal).applyQuaternion(this._qInvYaw);
    const slopePitch = Math.atan2(this._vTmpB.z, Math.max(0.2, this._vTmpB.y));
    const slopeRoll = Math.atan2(-this._vTmpB.x, Math.max(0.2, this._vTmpB.y));

    const rawAnklePitch = slopePitch + footRollPitch - (pelvisPitch + thighPitch + shinPitch);
    const anklePitch = softLimit(rawAnklePitch, -48 * DEG2RAD, 32 * DEG2RAD);
    const ankleRoll = softLimit(slopeRoll - (pelvisRoll + thighRoll), -18 * DEG2RAD, 18 * DEG2RAD);

    footBone.rotation.set(anklePitch, 0, ankleRoll);

    return thighPitch;
  }

  /**
   * Standard module lifecycle: update(dt, cameraYaw).
   */
  update(dt, cameraYaw = 0) {
    if (!this._state || !this._rig) return;
    const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    this._breathTime += safeDt;

    this._prevVel.copy(this._vel);
    this._prevSliding = this._sliding;
    this._prevStakeAction = this._stakeAction;
    this._prevBraking = this._braking;

    // 1. Gear & Mode Toggles
    if (this._input.consumeJustPressed('driftStep') && !this._stakeAction) {
      this._driftStepActive = !this._driftStepActive;
      this._state.driftStepActive = this._driftStepActive;
      this._driftMoveActive = false;
      this._driftFinishing = false;
      this._driftMoveTime = 0;
      this._driftDragDustAccum = 0;
      if (this._driftStepActive) {
        this._braking = false;
        this._snapFeetToCurrentStance(-0.125, 0.125, 0.04, -0.04);
      } else {
        this._snapFeetToCurrentStance();
      }
      this._events.emit('nomad:driftStepToggle', { active: this._driftStepActive });
    }

    // Physical 0.26s [F] ScaleHooks Draw / Stow Ritual (hands sweep to belt sockets & swap at t=0.48)
    if (this._input.consumeJustPressed('hook') && !this._stakeAction && !this._hookAction) {
      this._hookAction = this._scaleHooksDrawn ? 'STOW' : 'DRAW';
      this._hookActionTime = 0;
      this._hookSwapped = false;
    }
    if (this._hookAction) {
      this._hookActionTime += safeDt;
      const ht = Math.min(1.0, this._hookActionTime / 0.26);
      if (ht >= 0.48 && !this._hookSwapped) {
        this._hookSwapped = true;
        this._scaleHooksDrawn = this._hookAction === 'DRAW';
        const newHookState = this._scaleHooksDrawn ? 'DUAL_HAND_READY' : 'BELT_STOWED';
        this._state.scaleHooksState = newHookState;
        this._rig.setScaleHooksState(newHookState);
        this._events.emit('nomad:hooksToggle', { drawn: this._scaleHooksDrawn });
      }
      if (ht >= 1.0) {
        this._hookAction = null;
      }
    }

    if (
      this._input.consumeJustPressed('stake') &&
      this._grounded &&
      !this._stakeAction &&
      !this._sliding &&
      !this._braking &&
      this._jumpPhase !== 'ANTICIPATION' &&
      this._jumpPhase !== 'HEAVY_LAND'
    ) {
      if (this._state.pulseStakeState === 'BACK_MOUNTED') {
        this._stakeAction = 'PLANT';
        this._stakeActionTime = 0;
        this._stakeHandSwitched = false;
        this._stakeWorldSwitched = false;
        this._hookAction = null;
        if (this._scaleHooksDrawn) {
          this._scaleHooksDrawn = false;
          this._state.scaleHooksState = 'BELT_STOWED';
          this._rig.setScaleHooksState('BELT_STOWED');
        }
      } else if (this._state.pulseStakeState === 'PLANTED_IN_WORLD') {
        const dist = this._pos.distanceTo(this._worldStakePos);
        if (dist <= 4.8) {
          const dx = this._worldStakePos.x - this._pos.x;
          const dz = this._worldStakePos.z - this._pos.z;
          if (dx * dx + dz * dz > 0.01) {
            this._yaw = Math.atan2(-dx, -dz);
          }
          this._stakeAction = 'RETRIEVE';
          this._stakeActionTime = 0;
          this._stakeHandSwitched = false;
          this._stakeWorldSwitched = false;
        }
      }
    }

    // 2. Sample Terrain Under Nomad
    const groundY = this._state.getDisplacedSandHeight(this._pos.x, this._pos.z);
    this._state.getSandNormal(this._pos.x, this._pos.z, this._vNormal);
    const slopeAngle = Math.acos(THREE.MathUtils.clamp(this._vNormal.y, -1, 1));
    this._state.nomadSlopeAngle = slopeAngle;

    const slopeHorizLen = Math.hypot(this._vNormal.x, this._vNormal.z);
    if (slopeHorizLen > 0.001) {
      this._vSlopeDown.set(this._vNormal.x / slopeHorizLen, 0, this._vNormal.z / slopeHorizLen);
    } else {
      this._vSlopeDown.set(0, 0, 0);
    }

    // 3. Movement Input, Uphill Effort, Dune Sliding & Wander Hard Braking Skid
    const moveF =
      (this._input.isDown('forward') ? 1 : 0) - (this._input.isDown('backward') ? 1 : 0);
    const moveR = (this._input.isDown('right') ? 1 : 0) - (this._input.isDown('left') ? 1 : 0);
    const wantSprint = this._input.isDown('sprint') && !this._driftStepActive;
    const wantCrouchSlide = this._input.isDown('crouch');
    const wantJump = this._input.consumeJustPressed('jump');

    this._vCamFwd.set(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    this._vCamRight.set(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));

    this._vMoveWish
      .set(0, 0, 0)
      .addScaledVector(this._vCamFwd, moveF)
      .addScaledVector(this._vCamRight, moveR);
    const hasMoveInput = this._vMoveWish.lengthSq() > 0.001 && !this._stakeAction;
    if (hasMoveInput) {
      this._vMoveWish.normalize();
    }

    const horizSpeed = Math.hypot(this._vel.x, this._vel.z);
    const downhillDot =
      slopeHorizLen > 0.01 && horizSpeed > 0.25
        ? (this._vel.x * this._vSlopeDown.x + this._vel.z * this._vSlopeDown.z) / horizSpeed
        : hasMoveInput
          ? this._vMoveWish.dot(this._vSlopeDown)
          : 0;

    // Uphill & Downhill effort factors [0..1] for authentic slope biomechanics
    const uphillDot = Math.max(0, -downhillDot);
    const targetUphill =
      this._grounded && !this._sliding && (hasMoveInput || horizSpeed > 0.4)
        ? uphillDot * THREE.MathUtils.clamp((slopeAngle - 0.05) / 0.32, 0, 1)
        : 0;
    this._uphillEffort += (targetUphill - this._uphillEffort) * (1.0 - Math.exp(-7.5 * safeDt));

    const targetDownhill =
      this._grounded && !this._sliding && (hasMoveInput || horizSpeed > 0.4)
        ? Math.max(0, downhillDot) * THREE.MathUtils.clamp((slopeAngle - 0.06) / 0.24, 0, 1)
        : 0;
    this._downhillEffort += (targetDownhill - this._downhillEffort) * (1.0 - Math.exp(-7.5 * safeDt));

    // Check Dune-Slope Sliding Trigger & Continuation
    if (this._grounded && !this._stakeAction && this._jumpPhase !== 'ANTICIPATION' && this._jumpPhase !== 'HEAVY_LAND') {
      if (!this._sliding) {
        const autoSlide = slopeAngle > 0.26 && horizSpeed > 3.2 && downhillDot > 0.35;
        const manualSlide = wantCrouchSlide && slopeAngle > 0.145 && downhillDot > 0.15;
        if (autoSlide || manualSlide) {
          this._sliding = true;
          this._braking = false;
          this._driftStepActive = false;
          this._state.driftStepActive = false;
          this._slideSide = moveR < -0.1 ? -1 : 1;
          this._slideCarve = moveR * 0.6;
        }
      } else {
        if (slopeAngle < 0.1 && horizSpeed < 3.6) {
          this._sliding = false;
        } else if (downhillDot < -0.25 && slopeAngle > 0.15) {
          this._sliding = false;
        } else if (horizSpeed < 2.2) {
          this._sliding = false;
        }
      }
    } else if (!this._grounded) {
      this._sliding = false;
    }

    // Check Wander-Style Hard Braking Skid & 180-Deg Reversal Trigger (above 3.8 m/s on stop or >120 deg reversal)
    if (
      this._grounded &&
      !this._sliding &&
      !this._stakeAction &&
      !this._driftStepActive &&
      !this._braking &&
      this._jumpPhase !== 'ANTICIPATION' &&
      this._jumpPhase !== 'HEAVY_LAND' &&
      horizSpeed > 3.8
    ) {
      const velDirX = this._vel.x / horizSpeed;
      const velDirZ = this._vel.z / horizSpeed;
      const reverseDot = hasMoveInput
        ? velDirX * this._vMoveWish.x + velDirZ * this._vMoveWish.z
        : -1.0;
      // cos(120 deg) = -0.50
      if (!hasMoveInput || reverseDot < -0.5) {
        this._braking = true;
        this._brakeTimer = 0;
        this._brakeSprayAccum = 0;
        this._brakeSide = this._gaitPhase < 0.5 ? -1 : 1;
        this._brakeReversing = hasMoveInput && reverseDot < -0.5;
        this._brakeDir.set(velDirX, 0, velDirZ);
        const bx = this._pos.x + velDirX * 0.38;
        const bz = this._pos.z + velDirZ * 0.38;
        this._emitBrakeSpray(bx, bz, velDirX, velDirZ, horizSpeed);
        this._events.emit('nomad:footstep', { intensity: 0.94, sprint: true });
        this._events.emit('nomad:brakeSkid', {
          intensity: THREE.MathUtils.clamp(horizSpeed / 6.0, 0.5, 1.0),
        });
        this._spPelvisDrop.velocity += 1.55;
        this._spSpinePitch.velocity += 1.85;
        this._spArmOutL.velocity -= 3.0;
        this._spArmOutR.velocity += 3.0;
        this._spArmL.velocity += this._brakeSide < 0 ? 1.9 : -1.5;
        this._spArmR.velocity += this._brakeSide < 0 ? -1.5 : 1.9;
        this._spWristL.velocity -= 2.7;
        this._spWristR.velocity -= 2.7;
        this._seismic = Math.min(1.0, this._seismic + 0.25);
      }
    }

    // Walk Stop-Settle trigger when releasing input cleanly below sprint-brake threshold (0.5..3.8 m/s)
    if (
      this._grounded &&
      !this._sliding &&
      !this._braking &&
      !this._driftStepActive &&
      !this._stakeAction &&
      this._wasMoving &&
      !hasMoveInput &&
      horizSpeed > 0.5 &&
      horizSpeed <= 3.8
    ) {
      this._stopSettleTimer = 0.25;
      this._stopSettleSide = this._gaitPhase < 0.5 ? -1 : 1;
      this._spSpinePitch.velocity -= 0.48;
      this._spPelvisDrop.velocity += 0.32;
    }
    if (this._stopSettleTimer > 0) {
      this._stopSettleTimer = Math.max(0, this._stopSettleTimer - safeDt);
      if (hasMoveInput) this._stopSettleTimer = 0;
    }
    this._wasMoving = hasMoveInput;

    if (this._stakeAction) {
      const damp = Math.exp(-12.0 * safeDt);
      this._vel.x *= damp;
      this._vel.z *= damp;
      this._turnRate = 0;
      this._updateStakeAction(safeDt);
    } else if (this._jumpPhase === 'HEAVY_LAND') {
      // Heavy dune-drop sand-brace recovery: strongly arrests drift while Nomad catches himself on sand
      const braceDamp = Math.exp(-(this._heavyLandTimer > 0.16 ? 9.5 : 5.5) * safeDt);
      this._vel.x *= braceDamp;
      this._vel.z *= braceDamp;
      this._turnRate *= Math.exp(-10.0 * safeDt);
    } else if (this._sliding) {
      const slideAccel = Math.sin(slopeAngle) * 18.8;
      this._vel.x += this._vSlopeDown.x * slideAccel * safeDt;
      this._vel.z += this._vSlopeDown.z * slideAccel * safeDt;

      // Dynamic carving steering (left/right input carves body roll & drops inside hand toward sand!)
      const targetCarve = THREE.MathUtils.clamp(moveR, -1, 1);
      this._slideCarve += (targetCarve - this._slideCarve) * (1.0 - Math.exp(-8.5 * safeDt));
      if (Math.abs(moveR) > 0.15) {
        this._slideSide = moveR > 0 ? 1 : -1;
      }

      if (hasMoveInput) {
        this._vel.x += this._vMoveWish.x * 7.8 * safeDt;
        this._vel.z += this._vMoveWish.z * 7.8 * safeDt;
      }

      const slideDrag = Math.exp(-1.12 * safeDt);
      this._vel.x *= slideDrag;
      this._vel.z *= slideDrag;

      const spd = Math.hypot(this._vel.x, this._vel.z);
      if (spd > 13.4) {
        const sc = 13.4 / spd;
        this._vel.x *= sc;
        this._vel.z *= sc;
      }

      if (spd > 0.6) {
        const targetYaw = Math.atan2(-this._vel.x, -this._vel.z);
        this._rotateYawToward(targetYaw, 7.8 * safeDt);
      }

      // Twin rooster-tail sand plumes spraying dynamically off BOTH left & right boots!
      this._slideSprayAccum += safeDt * (20 + spd * 2.6);
      while (this._slideSprayAccum >= 1.0) {
        this._slideSprayAccum -= 1.0;
        const rightX = Math.cos(this._yaw);
        const rightZ = -Math.sin(this._yaw);
        const vInv = 1.0 / Math.max(1, spd);
        const backX = -this._vel.x * vInv;
        const backZ = -this._vel.z * vInv;
        for (const bootSide of [-1, 1]) {
          const sx = this._pos.x + rightX * (bootSide * 0.17) + backX * 0.2;
          const sz = this._pos.z + rightZ * (bootSide * 0.17) + backZ * 0.2;
          const sy = this._state.getDisplacedSandHeight(sx, sz) + 0.05;
          const carveBoost = 1.0 + Math.abs(this._slideCarve) * 0.45;
          this._spawnDust(
            sx + (Math.random() - 0.5) * 0.08,
            sy,
            sz + (Math.random() - 0.5) * 0.08,
            (backX * (1.4 + spd * 0.24) + rightX * (bootSide * 1.15 - this._slideCarve * 1.4)) * carveBoost,
            0.85 + Math.random() * 1.35 + spd * 0.07,
            (backZ * (1.4 + spd * 0.24) + rightZ * (bootSide * 1.15 - this._slideCarve * 1.4)) * carveBoost,
            0.28 + Math.random() * 0.34,
            0.52 + Math.random() * 0.42
          );
        }
      }
    } else if (this._braking) {
      this._brakeTimer += safeDt;
      const brakeDrag = Math.exp(-9.4 * safeDt);
      this._vel.x *= brakeDrag;
      this._vel.z *= brakeDrag;

      if (hasMoveInput) {
        const revCheck = this._brakeDir.x * this._vMoveWish.x + this._brakeDir.z * this._vMoveWish.z;
        if (revCheck < -0.35) this._brakeReversing = true;
      }

      const skidYaw = Math.atan2(-this._brakeDir.x, -this._brakeDir.z);
      this._rotateYawToward(skidYaw, 5.2 * safeDt);

      // Continuous gritty sand spray from the bracing front boot & dragging back boot trench
      if (this._brakeTimer < 0.24 && horizSpeed > 0.7) {
        this._brakeSprayAccum += safeDt * 20.0;
        while (this._brakeSprayAccum >= 1.0) {
          this._brakeSprayAccum -= 1.0;
          const bx = this._pos.x + this._brakeDir.x * 0.38;
          const bz = this._pos.z + this._brakeDir.z * 0.38;
          this._emitBrakeSpray(bx, bz, this._brakeDir.x, this._brakeDir.z, horizSpeed);
        }
      }

      if (this._brakeTimer >= this._brakeDuration || !this._grounded) {
        this._braking = false;
        // Punchy 180-deg pivot push-off if player holds opposite direction through the skid!
        if (this._grounded && this._brakeReversing && hasMoveInput) {
          const targetYaw = Math.atan2(-this._vMoveWish.x, -this._vMoveWish.z);
          this._yaw = targetYaw;
          this._vel.x = this._vMoveWish.x * 1.95;
          this._vel.z = this._vMoveWish.z * 1.95;
          this._spSpinePitch.velocity -= 1.9;
          this._spPelvisDrop.velocity -= 0.8;
          this._emitFootstepBurst(this._pos.x, this._pos.z, 0.9, false);
        }
        this._brakeReversing = false;
      }
    } else if (this._driftStepActive && this._grounded) {
      // AUTHENTIC VELOCITY-COUPLED ARHYTHMIC [C] DRIFT-STEP CHOREOGRAPHY
      const uphillScale = 1.0 - 0.24 * this._uphillEffort;

      if (hasMoveInput) {
        this._driftWishDir.copy(this._vMoveWish);
        this._driftFinishing = false;
        const targetYaw = Math.atan2(-this._vMoveWish.x, -this._vMoveWish.z);
        this._rotateYawToward(targetYaw, 6.4 * safeDt);

        if (!this._driftMoveActive) {
          const entry = DRIFT_CHOREOGRAPHY[this._driftSeqIdx];
          this._startDriftMove(entry.type, entry.side, entry.dur, false);
        }
      }

      if (this._driftMoveActive) {
        this._driftMoveTime += safeDt;
        const u = Math.min(1.0, this._driftMoveTime / Math.max(0.12, this._driftMoveDur));
        const wishX = this._driftWishDir.x;
        const wishZ = this._driftWishDir.z;
        const latRightX = -wishZ;
        const latRightZ = wishX;

        let targetSpd = 0;
        let latWeave = 0;
        if (this._driftMoveType === DRIFT_WIDE_GLIDE) {
          // Smooth bell-curve surge (~2.35 m/s peak) + diagonal lateral weave toward active foot
          const bell = Math.sin(u * Math.PI);
          targetSpd = (0.3 + bell * 2.08) * uphillScale;
          latWeave = this._driftMoveSide * 0.16 * bell;
        } else if (this._driftMoveType === DRIFT_DRAG_CLOSE) {
          // Slow poised glide (~0.45 m/s tapering down) while trailing boot drags flush beside lead boot
          targetSpd = (this._driftFinishing ? 0.34 : 0.52) * (1.0 - 0.58 * u) * uphillScale;
        } else if (this._driftMoveType === DRIFT_HESITATION) {
          // Sudden micro-pause & balance sway (~0.16 m/s near-halt)
          targetSpd = 0.18 * (1.0 - u) * uphillScale;
        } else {
          // QUICK_SHUFFLE: crisp uneven off-beat step (~1.75 m/s peak)
          targetSpd = (0.62 + Math.sin(u * Math.PI) * 1.15) * uphillScale;
          latWeave = this._driftMoveSide * 0.06 * Math.sin(u * Math.PI);
        }

        const dirX = wishX + latRightX * latWeave;
        const dirZ = wishZ + latRightZ * latWeave;
        const dirLen = Math.hypot(dirX, dirZ) || 1.0;
        const targetVx = (dirX / dirLen) * targetSpd;
        const targetVz = (dirZ / dirLen) * targetSpd;
        const velBlend = 1.0 - Math.exp(-11.5 * safeDt);
        this._vel.x += (targetVx - this._vel.x) * velBlend;
        this._vel.z += (targetVz - this._vel.z) * velBlend;

        if (this._driftMoveTime >= this._driftMoveDur) {
          this._finishCurrentDriftMove();
          if (hasMoveInput) {
            this._driftSeqIdx = (this._driftSeqIdx + 1) % DRIFT_CHOREOGRAPHY.length;
            if (this._driftSeqIdx === 0) this._driftCycleCount++;
            const nextEntry = DRIFT_CHOREOGRAPHY[this._driftSeqIdx];
            this._startDriftMove(nextEntry.type, nextEntry.side, nextEntry.dur, false);
          } else if (
            !this._driftFinishing &&
            (this._driftMoveType === DRIFT_WIDE_GLIDE || this._driftMoveType === DRIFT_QUICK_SHUFFLE)
          ) {
            // Smoothly gather trailing foot beside lead foot when WASD is released mid-glide
            this._startDriftMove(DRIFT_DRAG_CLOSE, -this._driftMoveSide, 0.36, true);
          } else {
            this._driftMoveActive = false;
            this._driftFinishing = false;
          }
        }
      } else {
        const damp = Math.exp(-10.0 * safeDt);
        this._vel.x *= damp;
        this._vel.z *= damp;
        this._turnRate *= Math.exp(-9.0 * safeDt);
      }
    } else {
      // True Human Speeds: Walk 1.85 m/s, Sprint 5.85 m/s (scaled down uphill!)
      const uphillScale = 1.0 - 0.28 * this._uphillEffort;
      const baseSpeed = this._driftStepActive ? 1.55 : wantSprint ? 5.85 : 1.85;
      const maxSpeed = baseSpeed * uphillScale;
      // Smooth ~0.32s ramp from idle to full sprint with weighty momentum
      const accel = this._grounded ? (wantSprint ? 8.8 : 8.2) : 4.5;

      if (hasMoveInput) {
        const targetVx = this._vMoveWish.x * maxSpeed;
        const targetVz = this._vMoveWish.z * maxSpeed;
        const blend = 1.0 - Math.exp(-accel * safeDt);
        this._vel.x += (targetVx - this._vel.x) * blend;
        this._vel.z += (targetVz - this._vel.z) * blend;

        const targetYaw = Math.atan2(-this._vMoveWish.x, -this._vMoveWish.z);
        const turnSpeed = wantSprint ? 6.4 : 7.6;
        this._rotateYawToward(targetYaw, turnSpeed * safeDt);
      } else {
        const stopRate = this._grounded ? 9.5 : 1.3;
        const damp = Math.exp(-stopRate * safeDt);
        this._vel.x *= damp;
        this._vel.z *= damp;
        this._turnRate *= Math.exp(-9.0 * safeDt);
      }
    }

    // 4. Weighty 4-Phase Wander Jump (Crisp 0.055s compression -> Forward-Driving Leap -> Heavy Cushioned Landing)
    if (
      wantJump &&
      this._grounded &&
      !this._stakeAction &&
      this._jumpPhase !== 'ANTICIPATION'
    ) {
      this._jumpPhase = 'ANTICIPATION';
      this._jumpPhaseTime = 0;
      this._sliding = false;
      this._braking = false;
      // Lead knee drives from the currently trailing leg for authentic stride-to-leap continuity
      this._jumpLeadSide = this._gaitPhase < 0.5 ? 1 : -1;
      this._spPelvisDrop.velocity += 2.0;
    }

    if (this._jumpPhase === 'ANTICIPATION') {
      this._jumpPhaseTime += safeDt;
      if (this._jumpPhaseTime >= 0.055) {
        this._grounded = false;
        this._sliding = false;
        this._braking = false;
        this._jumpTakeoffSpeed = horizSpeed;
        this._highFallBlend = 0;
        this._vel.y = 6.95;
        // Subtle forward leap drive when jumping out of movement
        if (hasMoveInput && horizSpeed > 1.2) {
          this._vel.x += this._vMoveWish.x * 0.55;
          this._vel.z += this._vMoveWish.z * 0.55;
        }
        this._airTime = 0;
        this._jumpPhase = 'ASCENT';
        this._jumpPhaseTime = 0;
        this._spPelvisDrop.velocity = -2.4;
        // Upward-outward V-launch arm momentum on idle jump
        if (horizSpeed < 1.2) {
          this._spArmL.velocity += 3.2;
          this._spArmR.velocity += 3.2;
          this._spArmOutL.velocity -= 1.8;
          this._spArmOutR.velocity += 1.8;
        }
        this._emitFootstepBurst(this._pos.x, this._pos.z, 0.95, false);
        this._events.emit('nomad:jump');
      }
    } else if (this._jumpPhase === 'LANDING') {
      this._jumpPhaseTime += safeDt;
      if (this._jumpPhaseTime >= 0.3) {
        this._jumpPhase = 'NONE';
      }
    } else if (this._jumpPhase === 'HEAVY_LAND') {
      this._jumpPhaseTime += safeDt;
      this._heavyLandTimer = Math.max(0, 0.42 - this._jumpPhaseTime);
      if (this._jumpPhaseTime >= 0.42) {
        this._jumpPhase = 'NONE';
        this._heavyLandTimer = 0;
      }
    }

    // Smooth blend for heavy sand-brace landing pose
    const targetHeavyBlend =
      this._jumpPhase === 'HEAVY_LAND'
        ? Math.sin(Math.min(1.0, this._jumpPhaseTime / 0.42) * Math.PI)
        : 0;
    this._heavyLandBlend +=
      (targetHeavyBlend - this._heavyLandBlend) * (1.0 - Math.exp(-18.0 * safeDt));

    // Decay reactive landing arm balance dip (weighty sand absorption curve)
    this._landingArmDip *= Math.exp(-4.2 * safeDt);

    // 5. Integrate Position & Ground / Obstacle Contact
    this._pos.x += this._vel.x * safeDt;
    this._pos.z += this._vel.z * safeDt;

    const obstacles = this._state.obstacles;
    if (obstacles && obstacles.length > 0) {
      for (let i = 0; i < obstacles.length; i++) {
        const ob = obstacles[i];
        const dx = this._pos.x - ob.x;
        const dz = this._pos.z - ob.z;
        const minR = (ob.radius || 10) + 0.85;
        const dSq = dx * dx + dz * dz;
        if (dSq < minR * minR && dSq > 1e-4) {
          const d = Math.sqrt(dSq);
          const push = (minR - d) / d;
          this._pos.x += dx * push;
          this._pos.z += dz * push;
        }
      }
    }

    const newGroundY = this._state.getDisplacedSandHeight(this._pos.x, this._pos.z);

    if (this._grounded) {
      const drop = this._pos.y - newGroundY;
      if (drop > 0.75) {
        this._grounded = false;
        this._jumpTakeoffSpeed = horizSpeed;
        this._airTime = 0;
        this._vel.y = -1.2;
        this._jumpPhase = 'DESCENT';
        this._jumpPhaseTime = 0;
      } else {
        this._pos.y = newGroundY;
        this._vel.y = 0;
        this._highFallBlend *= Math.exp(-10.0 * safeDt);
      }
    } else {
      this._airTime += safeDt;
      this._jumpPhaseTime += safeDt;
      this._vel.y -= 18.8 * safeDt;
      this._pos.y += this._vel.y * safeDt;

      // High-Fall Air Resistance blend when airborne descent persists (steep dune leap!)
      const isHighFall = this._airTime > 0.4 && this._vel.y < -3.0;
      this._highFallBlend +=
        ((isHighFall ? 1.0 : 0.0) - this._highFallBlend) * (1.0 - Math.exp(-6.8 * safeDt));

      if (this._vel.y <= 0.5 && this._jumpPhase !== 'DESCENT') {
        this._jumpPhase = 'DESCENT';
        this._jumpPhaseTime = 0;
      }

      if (this._pos.y <= newGroundY) {
        const impactSpeed = Math.abs(this._vel.y);
        this._pos.y = newGroundY;
        this._vel.y = 0;
        this._grounded = true;
        this._highFallBlend = 0;

        // 3-Tier Velocity-Scaled Landing: Light (<6.0), Medium (6.0-10.5), Heavy Dune Drop (>=10.5)
        const tier = impactSpeed >= 10.5 ? 'HEAVY' : impactSpeed >= 6.0 ? 'MEDIUM' : 'LIGHT';
        if (tier === 'HEAVY') {
          this._jumpPhase = 'HEAVY_LAND';
          this._jumpPhaseTime = 0;
          this._heavyLandTimer = 0.42;
          this._snapFeetToCurrentStance(-0.17, 0.17, 0.16, -0.14);
          this._spPelvisDrop.velocity += 4.2;
          this._spSpinePitch.velocity -= 4.0;
          this._spHeadPitch.velocity -= 2.4;
          this._spArmR.velocity += 3.6;
          this._spArmL.velocity -= 3.0;
          this._spArmOutL.velocity -= 2.4;
          this._landingArmDip = 0.35;
        } else {
          this._jumpPhase = 'LANDING';
          this._jumpPhaseTime = 0;
          this._snapFeetToCurrentStance(-0.13, 0.13, 0.08, -0.06);
          const impactNorm =
            tier === 'LIGHT'
              ? THREE.MathUtils.clamp(impactSpeed / 8.5, 0.32, 0.68)
              : THREE.MathUtils.clamp(impactSpeed / 8.0, 0.75, 1.35);
          this._spPelvisDrop.velocity += 2.75 * impactNorm;
          this._spSpinePitch.velocity -= 2.85 * impactNorm;
          this._spHeadPitch.velocity -= 1.85 * impactNorm;
          this._spArmL.velocity -= 2.4 * impactNorm;
          this._spArmR.velocity -= 2.4 * impactNorm;
          this._spArmOutL.velocity -= 1.2 * impactNorm;
          this._spArmOutR.velocity += 1.2 * impactNorm;
          this._spWristL.velocity += 2.1 * impactNorm;
          this._spWristR.velocity += 2.1 * impactNorm;
          this._landingArmDip = tier === 'LIGHT' ? 0.38 : Math.min(1.0, impactNorm * 0.94);
        }

        this._emitLandingRing(impactSpeed);
        this._seismic = Math.min(1.0, this._seismic + Math.min(0.55, impactSpeed * 0.048));
        this._events.emit('nomad:landed', { impactSpeed, tier });
      }
    }

    // Re-lock feet seamlessly upon exiting slide, stake kneel, or braking skid
    if (
      (this._prevSliding && !this._sliding) ||
      (this._prevStakeAction && !this._stakeAction) ||
      (this._prevBraking && !this._braking)
    ) {
      this._snapFeetToCurrentStance();
    }

    // Smooth local forward acceleration & angular velocity for inertial body lean/banking
    const fwdX = -Math.sin(this._yaw);
    const fwdZ = -Math.cos(this._yaw);
    const rawFwdAccel = THREE.MathUtils.clamp(
      ((this._vel.x - this._prevVel.x) * fwdX + (this._vel.z - this._prevVel.z) * fwdZ) / safeDt,
      -18,
      18
    );
    this._fwdAccelSmooth += (rawFwdAccel - this._fwdAccelSmooth) * (1.0 - Math.exp(-9.5 * safeDt));

    const rawAngVel = THREE.MathUtils.clamp(this._turnRate / safeDt, -7.5, 7.5);
    this._angVelSmooth += (rawAngVel - this._angVelSmooth) * (1.0 - Math.exp(-11.0 * safeDt));

    // 6. Update World-Planted PulseStake & Smooth Mode Blends
    this._updateWorldPulseStake(safeDt);

    const planarSpeed = Math.hypot(this._vel.x, this._vel.z);
    const targetSlideBlend = this._sliding ? 1.0 : 0.0;
    this._slideBlend += (targetSlideBlend - this._slideBlend) * (1.0 - Math.exp(-10.0 * safeDt));
    const targetHooksBlend = this._scaleHooksDrawn ? 1.0 : 0.0;
    this._hooksBlend += (targetHooksBlend - this._hooksBlend) * (1.0 - Math.exp(-11.0 * safeDt));
    const targetBrakeBlend = this._braking ? 1.0 : 0.0;
    this._brakeBlend += (targetBrakeBlend - this._brakeBlend) * (1.0 - Math.exp(-18.0 * safeDt));
    const targetDriftBlend =
      this._driftStepActive && this._grounded && !this._sliding && !this._stakeAction
        ? this._driftMoveActive || planarSpeed > 0.14
          ? 1.0
          : 0.55
        : 0.0;
    this._driftBlend += (targetDriftBlend - this._driftBlend) * (1.0 - Math.exp(-9.0 * safeDt));

    // Smooth locomotion gait blends (Idle <-> Walk <-> Sprint)
    const targetMoveBlend =
      this._grounded && !this._braking && !this._sliding && !this._stakeAction && !this._driftStepActive
        ? THREE.MathUtils.clamp((planarSpeed - 0.16) / 0.55, 0, 1)
        : 0;
    this._moveBlend += (targetMoveBlend - this._moveBlend) * (1.0 - Math.exp(-9.5 * safeDt));

    const targetSprintBlend =
      this._grounded && !this._driftStepActive && !this._braking
        ? THREE.MathUtils.clamp((planarSpeed - 2.15) / 2.85, 0, 1)
        : 0;
    this._sprintBlend += (targetSprintBlend - this._sprintBlend) * (1.0 - Math.exp(-7.5 * safeDt));

    // 7. Hybrid Distance-Locked Gait, Dual-Mode Pelvis, Living Shoulders, 2-Bone IK & Cloth
    this._updateLocomotionAndPose(safeDt, planarSpeed, wantSprint, cameraYaw);

    // 8. Continuous Seismic Decay / Drift-Step Drain / Slide Vibration
    this._updateSeismicEnvelope(safeDt, planarSpeed, wantSprint);

    // 9. Update Pooled Footprints & Dust VFX
    this._updateFootprints(safeDt);
    this._updateDust(safeDt);

    // 10. Publish Shared State to GameState
    this._syncState(planarSpeed, wantSprint);
  }

  _rotateYawToward(targetYaw, maxStep) {
    const diff = wrapAngle(targetYaw - this._yaw);
    const step = THREE.MathUtils.clamp(diff, -maxStep, maxStep);
    this._yaw += step;
    this._turnRate = step;
  }

  _updateStakeAction(dt) {
    this._stakeActionTime += dt;
    if (this._stakeAction === 'PLANT') {
      const dur = 1.32;
      const t = Math.min(1.0, this._stakeActionTime / dur);
      if (t >= 0.24 && !this._stakeHandSwitched) {
        this._stakeHandSwitched = true;
        this._state.pulseStakeState = 'IN_HAND';
        this._rig.setPulseStakeState('IN_HAND');
      }
      if (t >= 0.6 && !this._stakeWorldSwitched) {
        this._stakeWorldSwitched = true;
        const fwdX = -Math.sin(this._yaw);
        const fwdZ = -Math.cos(this._yaw);
        const rightX = Math.cos(this._yaw);
        const rightZ = -Math.sin(this._yaw);
        const sx = this._pos.x + fwdX * 0.68 + rightX * 0.14;
        const sz = this._pos.z + fwdZ * 0.68 + rightZ * 0.14;
        const sy = this._state.getDisplacedSandHeight(sx, sz);

        this._worldStakePos.set(sx, sy, sz);
        this._state.pulseStakePosition.copy(this._worldStakePos);
        this._state.pulseStakeActive = true;
        this._state.pulseStakeState = 'PLANTED_IN_WORLD';
        this._rig.setPulseStakeState('PLANTED_IN_WORLD');

        if (this._worldStake) {
          this._worldStake.group.visible = true;
          this._worldStake.group.position.set(sx, sy + 0.34, sz);
          this._state.getSandNormal(sx, sz, this._vTmpA);
          this._vTmpA.lerp(this._vUp, 0.6).normalize();
          this._worldStake.group.quaternion.setFromUnitVectors(this._vUp, this._vTmpA);
          this._worldStake.glowMat.emissiveIntensity = 2.6;
        }
        // Sharp downward impact recoil + radial sand burst + dedicated camera-shake event!
        this._spPelvisDrop.velocity += 1.65;
        this._spSpinePitch.velocity -= 1.85;
        this._worldStakePulseTimer = 0.25;
        this._triggerStakeThump();
        this._events.emit('nomad:stakePlant');
        this._events.emit('nomad:stakeImpact', { intensity: 1.0, position: this._worldStakePos });
        this._emitLandingRing(8.2);
      }
      if (t >= 1.0) {
        this._stakeAction = null;
      }
    } else if (this._stakeAction === 'RETRIEVE') {
      const dur = 0.96;
      const t = Math.min(1.0, this._stakeActionTime / dur);
      if (t >= 0.42 && !this._stakeWorldSwitched) {
        this._stakeWorldSwitched = true;
        if (this._worldStake) {
          this._worldStake.group.visible = false;
        }
        this._state.pulseStakeActive = false;
        this._state.pulseStakeState = 'IN_HAND';
        this._rig.setPulseStakeState('IN_HAND');
        this._events.emit('nomad:stakeRetrieve');
        this._emitFootstepBurst(this._worldStakePos.x, this._worldStakePos.z, 0.6, false);
      }
      if (t >= 0.78 && !this._stakeHandSwitched) {
        this._stakeHandSwitched = true;
        this._state.pulseStakeState = 'BACK_MOUNTED';
        this._rig.setPulseStakeState('BACK_MOUNTED');
      }
      if (t >= 1.0) {
        this._stakeAction = null;
      }
    }
  }

  _triggerStakeThump() {
    this._worldStakePistonPhase = 1.0;
    this._rippleAge = 0;
    if (this._rippleMesh) {
      this._rippleMesh.visible = true;
      const sx = this._worldStakePos.x;
      const sz = this._worldStakePos.z;
      const sy = this._state.getDisplacedSandHeight(sx, sz) + 0.08;
      this._rippleMesh.position.set(sx, sy, sz);
      this._state.getSandNormal(sx, sz, this._vTmpA);
      this._rippleMesh.quaternion.setFromUnitVectors(this._vUp, this._vTmpA);
      this._rippleMesh.scale.set(1, 1, 1);
    }
    this._seismic = Math.min(1.0, Math.max(this._seismic, 0.72) + 0.28);
    this._emitFootstepBurst(this._worldStakePos.x, this._worldStakePos.z, 0.95, false);
    this._events.emit('pulseStake:thump', {
      intensity: 0.85,
      position: this._worldStakePos,
    });
  }

  _updateWorldPulseStake(dt) {
    if (this._state.pulseStakeActive && this._worldStake) {
      this._worldStakePulseTimer -= dt;
      if (this._worldStakePulseTimer <= 0) {
        this._worldStakePulseTimer = 1.48;
        this._triggerStakeThump();
      }
      this._worldStakePistonPhase = Math.max(0, this._worldStakePistonPhase - dt * 2.4);
      const lift = Math.sin(this._worldStakePistonPhase * Math.PI) * 0.09;
      this._worldStake.capGroup.position.y = 0.28 + lift;
      this._worldStake.glowMat.emissiveIntensity = 1.15 + this._worldStakePistonPhase * 2.2;
    }

    if (this._rippleMesh && this._rippleAge < this._rippleDuration) {
      this._rippleAge += dt;
      const u = Math.min(1.0, this._rippleAge / this._rippleDuration);
      const radius = 0.6 + u * 8.4;
      this._rippleMesh.scale.set(radius * 2.0, 1.0, radius * 2.0);
      this._rippleMat.uniforms.uProgress.value = u;
      if (u >= 1.0) {
        this._rippleMesh.visible = false;
      }
    }
  }

  _updateSeismicEnvelope(dt, planarSpeed, wantSprint) {
    if (this._grounded && !this._sliding && !this._stakeAction && planarSpeed > 0.25) {
      if (this._driftStepActive) {
        // Dedicated Arhythmic Drift-Step actively drains seismic vibration to 0.0!
        const target = this._state.pulseStakeActive ? 0.24 : 0.0;
        this._seismic += (target - this._seismic) * (1.0 - Math.exp(-4.2 * dt));
      } else {
        const sustain = wantSprint ? 0.86 : 0.36;
        const rate = wantSprint ? 2.1 : 1.0;
        this._seismic += (sustain - this._seismic) * (1.0 - Math.exp(-rate * dt));
      }
    } else if (this._sliding) {
      const slideTarget = 0.45 + Math.min(0.42, planarSpeed * 0.032);
      this._seismic += (slideTarget - this._seismic) * (1.0 - Math.exp(-2.8 * dt));
    } else {
      const floorSeismic = this._state.pulseStakeActive ? 0.16 : 0.0;
      this._seismic += (floorSeismic - this._seismic) * (1.0 - Math.exp(-1.9 * dt));
    }
  }

  /**
   * Hybrid Distance-Locked Gait + World Stance-Pinning for one foot (Walk & Sprint).
   * - Stance window (`phi < stanceFrac`): world-pinned on exact touchdown sand spot (zero sliding!),
   *   gently releasing heel into toe-off in final 18% of stance.
   * - Swing window (`phi >= stanceFrac`):
   *   - Walk: low smooth ground-skimming arc (~0.10m lift, ~48 deg knee bend, heel-strike landing).
   *   - Sprint: unmistakable high rear heel-kick (~0.36-0.40m lift behind hip -> 100-115 deg knee flex!),
   *     whipping forward into a decisive athletic strike.
   */
  _updateHybridGaitFoot(
    foot,
    sideSign,
    phi,
    prevPhi,
    stanceFrac,
    strideLength,
    planarSpeed,
    dt,
    rightX,
    rightZ,
    fwdX,
    fwdZ
  ) {
    const sb = this._sprintBlend;
    const mb = this._moveBlend;
    const up = this._uphillEffort;
    const dh = this._downhillEffort;

    const stanceW = THREE.MathUtils.lerp(0.12, 0.106, sb) + this._hooksBlend * 0.022;
    const plantFwd = THREE.MathUtils.lerp(0.4, 0.46, sb) * (1.0 - 0.12 * up - 0.16 * dh);
    const toeOffFwd = THREE.MathUtils.lerp(-0.4, -0.48, sb) * (1.0 - 0.08 * up - 0.14 * dh);

    // Travel direction (aligned to velocity when moving, facing forward when settling)
    const dirX = planarSpeed > 0.25 ? this._vel.x / planarSpeed : fwdX;
    const dirZ = planarSpeed > 0.25 ? this._vel.z / planarSpeed : fwdZ;

    // Grounded asymmetric Wander idle target for smooth settling when planarSpeed < 0.18
    const idleFwd = sideSign < 0 ? 0.05 : -0.04;
    const idleX = this._pos.x + rightX * (sideSign * 0.12) + fwdX * idleFwd;
    const idleZ = this._pos.z + rightZ * (sideSign * 0.12) + fwdZ * idleFwd;
    const idleY = this._state.getDisplacedSandHeight(idleX, idleZ);

    const inStance = phi < stanceFrac;
    const crossedZero = prevPhi > phi && mb > 0.18;

    // Exact Touchdown Pinning when phi crosses 0!
    if (crossedZero || (inStance && !foot.wasInStance && mb > 0.18)) {
      const px = this._pos.x + rightX * (sideSign * stanceW) + dirX * (plantFwd * mb);
      const pz = this._pos.z + rightZ * (sideSign * stanceW) + dirZ * (plantFwd * mb);
      const py = this._state.getDisplacedSandHeight(px, pz);
      foot.plantedWorld.set(px, py, pz);
      this._state.getSandNormal(px, pz, foot.plantedNormal);
      foot.isPinned = true;

      // Spawn footprint, sand puff (extra heel-braking sand spray on downhill slopes!), footstep audio & seismic pulse
      this._spawnFootprint(px, pz, this._yaw, sideSign);
      const intensity = 0.42 + sb * 0.56 + dh * 0.28;
      this._emitFootstepBurst(px, pz, intensity, false);
      if (dh > 0.28) {
        this._emitBrakeSpray(px, pz, dirX, dirZ, planarSpeed * 0.65);
      }
      this._events.emit('nomad:footstep', {
        intensity: 0.46 + sb * 0.48,
        sprint: sb > 0.38,
      });
      this._spPelvisDrop.velocity += 0.28 + sb * 0.85 + dh * 0.22;
      this._seismic = Math.min(1.0, this._seismic + (0.09 + sb * 0.15));
    }

    // On exact Stance -> Swing exit, lock exact world toe-off start coordinate (zero pop!)
    if (!inStance && foot.wasInStance) {
      foot.stepStartWorld.copy(foot.stepCurrentWorld);
      foot.isPinned = false;
    }

    foot.wasInStance = inStance;

    if (mb < 0.04) {
      // Settled grounded Wander idle stance tracking exact slope height & normal
      const settle = 1.0 - Math.exp(-9.0 * dt);
      foot.plantedWorld.x += (idleX - foot.plantedWorld.x) * settle;
      foot.plantedWorld.z += (idleZ - foot.plantedWorld.z) * settle;
      foot.plantedWorld.y = this._state.getDisplacedSandHeight(
        foot.plantedWorld.x,
        foot.plantedWorld.z
      );
      this._state.getSandNormal(foot.plantedWorld.x, foot.plantedWorld.z, foot.plantedNormal);
      foot.stepCurrentWorld.copy(foot.plantedWorld);
      foot.stepNormal.copy(foot.plantedNormal);
      foot.footRollPitch += (0 - foot.footRollPitch) * (1.0 - Math.exp(-12.0 * dt));
      return;
    }

    if (inStance) {
      // STANCE PHASE: World-Space Pinning (zero ice-skating!) + final 18% smooth toe-off release
      const sU = phi / Math.max(0.05, stanceFrac);

      // Soft safety tether only on sharp pivots so planted boot never drags past anatomical reach
      const idealHipX = this._pos.x + rightX * (sideSign * stanceW);
      const idealHipZ = this._pos.z + rightZ * (sideSign * stanceW);
      const lagX = foot.plantedWorld.x - idealHipX;
      const lagZ = foot.plantedWorld.z - idealHipZ;
      const lagDist = Math.hypot(lagX, lagZ);
      const maxReachXZ = THREE.MathUtils.lerp(0.5, 0.58, sb);
      if (lagDist > maxReachXZ) {
        const sc = maxReachXZ / lagDist;
        foot.plantedWorld.x = idealHipX + lagX * sc;
        foot.plantedWorld.z = idealHipZ + lagZ * sc;
      }

      const kinFwd = THREE.MathUtils.lerp(plantFwd, toeOffFwd, sU);
      const kinX = this._pos.x + rightX * (sideSign * stanceW) + dirX * kinFwd;
      const kinZ = this._pos.z + rightZ * (sideSign * stanceW) + dirZ * kinFwd;

      // Final 18% of stance blends gently from strict world pin into natural heel-peel toe-off
      const pinRelease = THREE.MathUtils.smoothstep(sU, 0.82, 1.0);
      const gaitX = THREE.MathUtils.lerp(foot.plantedWorld.x, kinX, pinRelease * 0.62);
      const gaitZ = THREE.MathUtils.lerp(foot.plantedWorld.z, kinZ, pinRelease * 0.62);

      const finalX = THREE.MathUtils.lerp(idleX, gaitX, mb);
      const finalZ = THREE.MathUtils.lerp(idleZ, gaitZ, mb);
      const sandY = this._state.getDisplacedSandHeight(finalX, finalZ);
      const toePeelLift = pinRelease * (0.025 + sb * 0.032) * mb;

      foot.stepCurrentWorld.set(finalX, sandY + toePeelLift, finalZ);
      this._state.getSandNormal(finalX, finalZ, foot.stepNormal);

      // Authentic stance ankle roll: heel-strike (-0.22) -> flat (0.0) -> toe-off push (+0.36..+0.46)
      let targetRoll = 0;
      if (sU < 0.22) {
        targetRoll = THREE.MathUtils.lerp(-0.22 * (1.0 - sb * 0.55), 0.0, sU / 0.22);
      } else if (sU > 0.72) {
        const pushU = (sU - 0.72) / 0.28;
        targetRoll = pushU * pushU * THREE.MathUtils.lerp(0.34, 0.44, sb);
      }
      foot.footRollPitch = targetRoll * mb;
    } else {
      // SWING PHASE: Walk low sand-skimming arc vs Sprint high rear heel-kick + forward knee whip!
      const swingFrac = Math.max(0.05, 1.0 - stanceFrac);
      const u = THREE.MathUtils.clamp((phi - stanceFrac) / swingFrac, 0.0, 1.0);

      // Predict exact future touchdown world coordinates at u = 1.0
      const cycleDur = strideLength / Math.max(0.4, planarSpeed);
      const remTime = (1.0 - u) * swingFrac * cycleDur;
      const futureX = this._pos.x + this._vel.x * remTime;
      const futureZ = this._pos.z + this._vel.z * remTime;
      const targetX = futureX + rightX * (sideSign * stanceW) + dirX * plantFwd;
      const targetZ = futureZ + rightZ * (sideSign * stanceW) + dirZ * plantFwd;

      // 1) WALK SWING CURVE: smooth forward S-curve + slight early trail fold (~48 deg knee) + ~0.10m lift
      const sWalk = u * u * (3.0 - 2.0 * u);
      const walkTrailLag = Math.sin(u * Math.PI) * (1.0 - u) * 0.06;
      const walkFwdLocal = THREE.MathUtils.lerp(toeOffFwd, plantFwd, sWalk) - walkTrailLag;
      const walkLift = Math.sin(Math.pow(u, 0.84) * Math.PI) * (0.105 + 0.085 * up);

      // 2) SPRINT SWING CURVE: HIGH REAR HEEL-KICK (u: 0->0.45) -> FORWARD KNEE WHIP (u: 0.45->0.90) -> PLANT!
      let sprintFwdLocal;
      let sprintLift;
      if (u < 0.44) {
        // Pull heel tight & high BEHIND hip (-0.44 -> -0.24 forward, lift peaks 0.37-0.41m -> ~105-115 deg knee flex!)
        const k = u / 0.44;
        const ks = k * k * (3.0 - 2.0 * k);
        sprintFwdLocal = THREE.MathUtils.lerp(toeOffFwd, -0.23, ks);
        sprintLift = Math.sin(k * Math.PI * 0.56) * (0.375 + 0.055 * up);
      } else if (u < 0.88) {
        // Whip shin rapidly forward through high knee drive (-0.23 -> +0.44 forward)
        const k = (u - 0.44) / 0.44;
        const ks = k * k * (3.0 - 2.0 * k);
        sprintFwdLocal = THREE.MathUtils.lerp(-0.23, plantFwd + 0.03, ks);
        // Descend smoothly from heel-kick peak (~0.36m) through knee drive (~0.20m) toward strike (~0.06m)
        sprintLift = THREE.MathUtils.lerp(0.365 + 0.05 * up, 0.055, Math.pow(k, 1.35));
      } else {
        // Final active paw-back plant right into the sand!
        const k = (u - 0.88) / 0.12;
        sprintFwdLocal = THREE.MathUtils.lerp(plantFwd + 0.03, plantFwd, k);
        sprintLift = 0.055 * (1.0 - k);
      }

      const fwdLocal = THREE.MathUtils.lerp(walkFwdLocal, sprintFwdLocal, sb);
      const liftY = THREE.MathUtils.lerp(walkLift, sprintLift, sb);

      // Character-relative biomechanical swing point blended cleanly with exact world takeoff/landing
      let swingX = this._pos.x + rightX * (sideSign * stanceW) + dirX * fwdLocal;
      let swingZ = this._pos.z + rightZ * (sideSign * stanceW) + dirZ * fwdLocal;

      // Exact continuity at takeoff (u < 0.16) and landing (u > 0.78)
      if (u < 0.16) {
        const wStart = 1.0 - u / 0.16;
        swingX = THREE.MathUtils.lerp(swingX, foot.stepStartWorld.x, wStart * wStart);
        swingZ = THREE.MathUtils.lerp(swingZ, foot.stepStartWorld.z, wStart * wStart);
      } else if (u > 0.78) {
        const wEnd = (u - 0.78) / 0.22;
        swingX = THREE.MathUtils.lerp(swingX, targetX, wEnd * wEnd);
        swingZ = THREE.MathUtils.lerp(swingZ, targetZ, wEnd * wEnd);
      }

      const finalX = THREE.MathUtils.lerp(idleX, swingX, mb);
      const finalZ = THREE.MathUtils.lerp(idleZ, swingZ, mb);
      const pathGroundY = this._state.getDisplacedSandHeight(finalX, finalZ);
      const finalY = THREE.MathUtils.lerp(idleY, pathGroundY + liftY, mb);

      foot.stepCurrentWorld.set(finalX, finalY, finalZ);
      this._state.getSandNormal(finalX, finalZ, foot.stepNormal);

      // Swing ankle roll: plantarflexed toe during heel-kick -> dorsiflexed clearance -> heel/midfoot strike
      let swingRoll = 0;
      if (u < 0.35) {
        swingRoll = THREE.MathUtils.lerp(0.34 + sb * 0.1, 0.14 * sb, u / 0.35);
      } else if (u < 0.78) {
        swingRoll = THREE.MathUtils.lerp(0.14 * sb, -0.22 * (1.0 - sb * 0.35), (u - 0.35) / 0.43);
      } else {
        swingRoll = THREE.MathUtils.lerp(-0.22 * (1.0 - sb * 0.35), -0.18 * (1.0 - sb * 0.6), (u - 0.78) / 0.22);
      }
      foot.footRollPitch = swingRoll * mb;
    }
  }

  /**
   * Begins one move in the 10-step arhythmic Drift-Step choreography (zero GC).
   */
  _startDriftMove(type, side, baseDur, finishing) {
    // Subtle deterministic phase jitter (±0.024s) so cycles never feel mechanical
    const jitter = Math.sin(this._driftCycleCount * 2.39 + this._driftSeqIdx * 1.73) * 0.024;
    this._driftMoveActive = true;
    this._driftFinishing = finishing;
    this._driftMoveType = type;
    this._driftMoveSide = side;
    this._driftAnchorSide = -side;
    this._driftMoveTime = 0;
    this._driftMoveDur = Math.max(0.2, baseDur + jitter);
    this._driftScuffDone = false;
    this._driftFootprintDone = false;

    const activeFoot = side < 0 ? this._footL : this._footR;
    const anchorFoot = side < 0 ? this._footR : this._footL;
    activeFoot.stepStartWorld.copy(activeFoot.stepCurrentWorld);
    anchorFoot.plantedWorld.copy(anchorFoot.stepCurrentWorld);
    activeFoot.isDriftMoving = type !== DRIFT_HESITATION;
    anchorFoot.isDriftMoving = false;
    activeFoot.driftProgress = 0;
    anchorFoot.driftProgress = 1.0;

    if (type === DRIFT_DRAG_CLOSE) {
      // Hushed continuous sand-drag scuff cue as trailing boot pulls beside lead boot
      this._events.emit('nomad:driftScuff', { intensity: 0.42 });
      this._driftScuffDone = true;
    }

    // Inject directional balance impulses into loose Drift-Step arm/elbow/wrist springs on move transitions
    if (!this._scaleHooksDrawn && !this._stakeAction) {
      if (type === DRIFT_WIDE_GLIDE) {
        this._spArmOutL.velocity += side < 0 ? -1.15 : -0.55;
        this._spArmOutR.velocity += side > 0 ? 1.15 : 0.55;
        this._spArmL.velocity += side * 0.95;
        this._spArmR.velocity -= side * 0.95;
        this._spElbowL.velocity += side * 0.85;
        this._spElbowR.velocity -= side * 0.85;
        this._spWristL.velocity -= side * 1.35;
        this._spWristR.velocity += side * 1.35;
      } else if (type === DRIFT_DRAG_CLOSE) {
        // Exhale & release outward tension as trailing foot gathers smoothly
        this._spArmOutL.velocity += 0.65;
        this._spArmOutR.velocity -= 0.65;
        this._spElbowL.velocity -= 0.45;
        this._spElbowR.velocity -= 0.45;
        this._spWristL.velocity += 0.85;
        this._spWristR.velocity += 0.85;
      } else if (type === DRIFT_HESITATION) {
        // Sudden stop arrest: loose arms catch body momentum before settling into poised sway
        this._spArmL.velocity += 0.72 + side * 0.45;
        this._spArmR.velocity += 0.72 - side * 0.45;
        this._spArmOutL.velocity -= 0.55;
        this._spArmOutR.velocity += 0.55;
        this._spWristL.velocity -= 1.2;
        this._spWristR.velocity -= 1.2;
      } else {
        // QUICK_SHUFFLE: crisp asymmetric counterbalance flick
        this._spArmL.velocity -= side * 1.15;
        this._spArmR.velocity += side * 1.15;
        this._spElbowL.velocity -= side * 0.75;
        this._spElbowR.velocity += side * 0.75;
        this._spWristL.velocity += side * 1.2;
        this._spWristR.velocity -= side * 1.2;
      }
    }
  }

  /**
   * Finalizes the current Drift-Step choreography move seamlessly onto sand (zero pop).
   */
  _finishCurrentDriftMove() {
    const side = this._driftMoveSide;
    const activeFoot = side < 0 ? this._footL : this._footR;
    const cx = activeFoot.stepCurrentWorld.x;
    const cz = activeFoot.stepCurrentWorld.z;
    const gy = this._state.getDisplacedSandHeight(cx, cz);

    activeFoot.isDriftMoving = false;
    activeFoot.driftProgress = 1.0;
    activeFoot.plantedWorld.set(cx, gy, cz);
    this._state.getSandNormal(cx, cz, activeFoot.plantedNormal);
    activeFoot.stepCurrentWorld.copy(activeFoot.plantedWorld);
    activeFoot.stepNormal.copy(activeFoot.plantedNormal);

    if (
      !this._driftFootprintDone &&
      (this._driftMoveType === DRIFT_WIDE_GLIDE || this._driftMoveType === DRIFT_QUICK_SHUFFLE)
    ) {
      this._driftFootprintDone = true;
      this._spawnFootprint(cx, cz, this._yaw, side);
      this._emitFootstepBurst(cx, cz, 0.2, true);
      if (!this._driftScuffDone) {
        this._events.emit('nomad:driftScuff', { intensity: 0.34 });
        this._driftScuffDone = true;
      }
    }
  }

  /**
   * Dedicated Velocity-Coupled Arhythmic [C] Drift-Step Sand Choreography Foot Controller.
   * Executes 4 distinct sand moves:
   *  - WIDE_GLIDE: wide diagonal lunge-slide (+0.44m fwd, ±0.22m wide, 0.018m skim lift)
   *  - DRAG_CLOSE: trailing boot drags flush along sand (0.005m lift, continuous dust) beside lead boot
   *  - HESITATION: both boots grounded while weight sways tall and poised
   *  - QUICK_SHUFFLE: light uneven off-beat step (+0.24m fwd, 0.03m lift)
   */
  _updateDriftStepFeet(dt, planarSpeed, rightX, rightZ, fwdX, fwdZ) {
    const wishX = this._driftWishDir.x;
    const wishZ = this._driftWishDir.z;
    const wishRightX = -wishZ;
    const wishRightZ = wishX;

    if (!this._driftMoveActive) {
      // Settled poised Drift-Step stance: both boots grounded cleanly on sand
      for (const side of [-1, 1]) {
        const foot = side < 0 ? this._footL : this._footR;
        foot.isDriftMoving = false;
        foot.driftProgress = 1.0;
        const idealX = this._pos.x + rightX * (side * 0.125) + fwdX * (side < 0 ? 0.03 : -0.03);
        const idealZ = this._pos.z + rightZ * (side * 0.125) + fwdZ * (side < 0 ? 0.03 : -0.03);
        const settle = 1.0 - Math.exp(-7.5 * dt);
        foot.plantedWorld.x += (idealX - foot.plantedWorld.x) * settle;
        foot.plantedWorld.z += (idealZ - foot.plantedWorld.z) * settle;
        foot.plantedWorld.y = this._state.getDisplacedSandHeight(
          foot.plantedWorld.x,
          foot.plantedWorld.z
        );
        this._state.getSandNormal(foot.plantedWorld.x, foot.plantedWorld.z, foot.plantedNormal);
        foot.stepCurrentWorld.copy(foot.plantedWorld);
        foot.stepNormal.copy(foot.plantedNormal);
        foot.footRollPitch *= Math.exp(-12.0 * dt);
      }
      return;
    }

    const u = THREE.MathUtils.clamp(
      this._driftMoveTime / Math.max(0.12, this._driftMoveDur),
      0.0,
      1.0
    );
    const s = u * u * (3.0 - 2.0 * u);
    const side = this._driftMoveSide;
    const activeFoot = side < 0 ? this._footL : this._footR;
    const anchorFoot = side < 0 ? this._footR : this._footL;
    const anchorSide = -side;

    // 1. Anchor foot stays solidly pinned on sand (generous reach guard prevents awkward snapping)
    const maxAnchorReach = this._driftMoveType === DRIFT_WIDE_GLIDE ? 0.62 : 0.48;
    const idealAncX = this._pos.x + rightX * (anchorSide * 0.13);
    const idealAncZ = this._pos.z + rightZ * (anchorSide * 0.13);
    const alx = anchorFoot.plantedWorld.x - idealAncX;
    const alz = anchorFoot.plantedWorld.z - idealAncZ;
    const ad = Math.hypot(alx, alz);
    if (ad > maxAnchorReach) {
      const sc = maxAnchorReach / ad;
      anchorFoot.plantedWorld.x = idealAncX + alx * sc;
      anchorFoot.plantedWorld.z = idealAncZ + alz * sc;
    }
    anchorFoot.plantedWorld.y = this._state.getDisplacedSandHeight(
      anchorFoot.plantedWorld.x,
      anchorFoot.plantedWorld.z
    );
    this._state.getSandNormal(
      anchorFoot.plantedWorld.x,
      anchorFoot.plantedWorld.z,
      anchorFoot.plantedNormal
    );
    anchorFoot.stepCurrentWorld.copy(anchorFoot.plantedWorld);
    anchorFoot.stepNormal.copy(anchorFoot.plantedNormal);
    anchorFoot.footRollPitch *= Math.exp(-10.0 * dt);

    // 2. Active foot executes the current choreography move
    if (this._driftMoveType === DRIFT_HESITATION) {
      // Both feet grounded on sand while upper body & hips perform deliberate balance sway
      const idealActX = this._pos.x + rightX * (side * 0.13);
      const idealActZ = this._pos.z + rightZ * (side * 0.13);
      const hlx = activeFoot.plantedWorld.x - idealActX;
      const hlz = activeFoot.plantedWorld.z - idealActZ;
      const hd = Math.hypot(hlx, hlz);
      if (hd > 0.42) {
        activeFoot.plantedWorld.x = idealActX + (hlx / hd) * 0.42;
        activeFoot.plantedWorld.z = idealActZ + (hlz / hd) * 0.42;
      }
      activeFoot.plantedWorld.y = this._state.getDisplacedSandHeight(
        activeFoot.plantedWorld.x,
        activeFoot.plantedWorld.z
      );
      this._state.getSandNormal(
        activeFoot.plantedWorld.x,
        activeFoot.plantedWorld.z,
        activeFoot.plantedNormal
      );
      activeFoot.stepCurrentWorld.copy(activeFoot.plantedWorld);
      activeFoot.stepNormal.copy(activeFoot.plantedNormal);
      activeFoot.footRollPitch *= Math.exp(-10.0 * dt);
      return;
    }

    activeFoot.driftProgress = u;
    const remTime = (1.0 - u) * this._driftMoveDur;

    if (this._driftMoveType === DRIFT_WIDE_GLIDE) {
      // Signature Wide Diagonal Lunge-Slide (+0.44m fwd, ±0.22m wide, low 0.018m sand skim)
      const predX = this._pos.x + this._vel.x * remTime * 0.55;
      const predZ = this._pos.z + this._vel.z * remTime * 0.55;
      const tx = predX + wishRightX * (side * 0.22) + wishX * 0.44;
      const tz = predZ + wishRightZ * (side * 0.22) + wishZ * 0.44;
      const outArc = Math.sin(u * Math.PI) * 0.055 * side;
      const cx = THREE.MathUtils.lerp(activeFoot.stepStartWorld.x, tx, s) + wishRightX * outArc;
      const cz = THREE.MathUtils.lerp(activeFoot.stepStartWorld.z, tz, s) + wishRightZ * outArc;
      const gy = this._state.getDisplacedSandHeight(cx, cz);
      const liftY = Math.sin(u * Math.PI) * 0.018;

      activeFoot.stepCurrentWorld.set(cx, gy + liftY, cz);
      this._state.getSandNormal(cx, cz, activeFoot.stepNormal);
      activeFoot.footRollPitch = THREE.MathUtils.lerp(0.12, -0.14, s);

      // Soft sand-skim puffs along the wide glide
      this._driftDragDustAccum += dt * 11.0;
      if (this._driftDragDustAccum >= 1.0 && u > 0.15 && u < 0.9) {
        this._driftDragDustAccum -= 1.0;
        this._spawnDust(
          cx + (Math.random() - 0.5) * 0.08,
          gy + 0.035,
          cz + (Math.random() - 0.5) * 0.08,
          -wishX * 0.45 + wishRightX * side * 0.35 + (Math.random() - 0.5) * 0.3,
          0.22 + Math.random() * 0.28,
          -wishZ * 0.45 + wishRightZ * side * 0.35 + (Math.random() - 0.5) * 0.3,
          0.16 + Math.random() * 0.11,
          0.42 + Math.random() * 0.26
        );
      }
      if (!this._driftScuffDone && u >= 0.38) {
        this._driftScuffDone = true;
        this._events.emit('nomad:driftScuff', { intensity: 0.38 });
      }
    } else if (this._driftMoveType === DRIFT_DRAG_CLOSE) {
      // Signature Trailing-Foot Sand-Drag Together: flush along sand (0.005m lift), landing BESIDE lead boot!
      const leadX = anchorFoot.plantedWorld.x;
      const leadZ = anchorFoot.plantedWorld.z;
      const tx = leadX + rightX * (side * 0.21) + fwdX * 0.01;
      const tz = leadZ + rightZ * (side * 0.21) + fwdZ * 0.01;
      const cx = THREE.MathUtils.lerp(activeFoot.stepStartWorld.x, tx, s);
      const cz = THREE.MathUtils.lerp(activeFoot.stepStartWorld.z, tz, s);
      const gy = this._state.getDisplacedSandHeight(cx, cz);
      const liftY = Math.sin(u * Math.PI) * 0.005;

      activeFoot.stepCurrentWorld.set(cx, gy + liftY, cz);
      this._state.getSandNormal(cx, cz, activeFoot.stepNormal);
      // Slight trailing toe-drag plantarflexion settling flat beside lead boot
      activeFoot.footRollPitch = Math.sin(u * Math.PI) * 0.16;

      // Continuous low sand-drag dust ribbon + elongated sand-scuff footprint trail during DRAG_CLOSE!
      this._driftScuffFootAccum += dt * 7.2;
      if (this._driftScuffFootAccum >= 1.0 && u > 0.14 && u < 0.88) {
        this._driftScuffFootAccum -= 1.0;
        this._spawnFootprint(cx, cz, this._yaw, side);
      }
      this._driftDragDustAccum += dt * 16.0;
      while (this._driftDragDustAccum >= 1.0) {
        this._driftDragDustAccum -= 1.0;
        if (u > 0.08 && u < 0.94) {
          this._spawnDust(
            cx + (Math.random() - 0.5) * 0.07,
            gy + 0.03,
            cz + (Math.random() - 0.5) * 0.07,
            -fwdX * 0.28 + (Math.random() - 0.5) * 0.35,
            0.18 + Math.random() * 0.24,
            -fwdZ * 0.28 + (Math.random() - 0.5) * 0.35,
            0.15 + Math.random() * 0.1,
            0.44 + Math.random() * 0.28
          );
        }
      }
    } else {
      // QUICK_SHUFFLE: crisp uneven off-beat short step (+0.24m fwd, 0.03m lift)
      const predX = this._pos.x + this._vel.x * remTime * 0.5;
      const predZ = this._pos.z + this._vel.z * remTime * 0.5;
      const tx = predX + wishRightX * (side * 0.135) + wishX * 0.24;
      const tz = predZ + wishRightZ * (side * 0.135) + wishZ * 0.24;
      const cx = THREE.MathUtils.lerp(activeFoot.stepStartWorld.x, tx, s);
      const cz = THREE.MathUtils.lerp(activeFoot.stepStartWorld.z, tz, s);
      const gy = this._state.getDisplacedSandHeight(cx, cz);
      const liftY = Math.sin(u * Math.PI) * 0.03;

      activeFoot.stepCurrentWorld.set(cx, gy + liftY, cz);
      this._state.getSandNormal(cx, cz, activeFoot.stepNormal);
      activeFoot.footRollPitch = Math.sin(u * Math.PI * 2.0) * 0.08;
    }
  }

  _updateLocomotionAndPose(dt, planarSpeed, wantSprint, cameraYaw = 0) {
    const bones = this._rig.bones;
    const cfg = this._rig.ikConfig;

    this._rig.root.position.copy(this._pos);
    this._rig.root.rotation.set(0, this._yaw, 0);
    this._qYaw.setFromAxisAngle(this._vUp, this._yaw);
    this._qInvYaw.copy(this._qYaw).invert();

    const mb = this._moveBlend;
    const sb = this._sprintBlend;
    const db = this._driftBlend;
    const up = this._uphillEffort;
    const speedNorm = Math.min(1.0, planarSpeed / 5.85);

    // Living Silent Wayfarer idle weight (peaks cleanly when standing still & not bracing/staking/drifting)
    const idleWeight =
      this._grounded && !this._stakeAction && !this._braking && !this._sliding && !this._driftMoveActive
        ? THREE.MathUtils.clamp((1.0 - mb) * (1.0 - this._brakeBlend) * (1.0 - this._slideBlend), 0, 1)
        : 0;

    // Advance deliberate desert-horizon idle gaze scanning timer (fallback when camera orbits behind Nomad)
    if (idleWeight > 0.45 && planarSpeed < 0.18) {
      this._idleGazeTimer -= dt;
      if (this._idleGazeTimer <= 0) {
        this._idleGazeIdx = (this._idleGazeIdx + 1) % IDLE_GAZE_YAWS.length;
        this._idleGazeYaw = IDLE_GAZE_YAWS[this._idleGazeIdx];
        this._idleGazeTimer = IDLE_GAZE_HOLDS[this._idleGazeIdx];
      }
    } else {
      this._idleGazeYaw *= Math.exp(-6.0 * dt);
    }

    const rightX = Math.cos(this._yaw);
    const rightZ = -Math.sin(this._yaw);
    const fwdX = -Math.sin(this._yaw);
    const fwdZ = -Math.cos(this._yaw);

    let lRollPitch = 0;
    let rRollPitch = 0;

    let targetPelvisDrop = 0.01;
    let targetPelvisSwayX = 0;
    let targetPelvisRoll = 0;
    let targetPelvisTurnRoll = 0;
    let targetPelvisYaw = 0;
    let targetSpinePitch = -0.03;
    let targetSpineRoll = 0;
    let targetSpineYaw = 0;

    // Pre-sample 4-keyframe cyclic Catmull-Rom upper-body pose values for Walk & Sprint
    const phase = this._gaitPhase;
    const kArmL = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.armL, phase),
      sampleCyclicPose(SPRINT_POSE.armL, phase),
      sb
    );
    const kArmR = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.armR, phase),
      sampleCyclicPose(SPRINT_POSE.armR, phase),
      sb
    );
    const kArmOutL = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.armOutL, phase),
      sampleCyclicPose(SPRINT_POSE.armOutL, phase),
      sb
    );
    const kArmOutR = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.armOutR, phase),
      sampleCyclicPose(SPRINT_POSE.armOutR, phase),
      sb
    );
    const kElbowL = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.elbowL, phase),
      sampleCyclicPose(SPRINT_POSE.elbowL, phase),
      sb
    );
    const kElbowR = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.elbowR, phase),
      sampleCyclicPose(SPRINT_POSE.elbowR, phase),
      sb
    );
    const kSpinePitchDelta = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.spinePitch, phase),
      sampleCyclicPose(SPRINT_POSE.spinePitch, phase),
      sb
    );
    const kSpineYaw = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.spineYaw, phase),
      sampleCyclicPose(SPRINT_POSE.spineYaw, phase),
      sb
    );
    const kShElevL = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.shElevL, phase),
      sampleCyclicPose(SPRINT_POSE.shElevL, phase),
      sb
    );
    const kShElevR = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.shElevR, phase),
      sampleCyclicPose(SPRINT_POSE.shElevR, phase),
      sb
    );
    const kShProL = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.shProL, phase),
      sampleCyclicPose(SPRINT_POSE.shProL, phase),
      sb
    );
    const kShProR = THREE.MathUtils.lerp(
      sampleCyclicPose(WALK_POSE.shProR, phase),
      sampleCyclicPose(SPRINT_POSE.shProR, phase),
      sb
    );

    let kneelAmount = 0;
    let stakeReachBack = 0;
    let stakeDriveDown = 0;
    let driftBalanceSway = 0;

    // =========================================================================
    // A. ADVANCE GAIT & RESOLVE WORLD ANKLE POSITIONS BY ACTIVE LOCOMOTION MODE
    // =========================================================================
    if (this._stakeAction) {
      const isPlant = this._stakeAction === 'PLANT';
      const dur = isPlant ? 1.32 : 0.96;
      const t = Math.min(1.0, this._stakeActionTime / dur);
      kneelAmount =
        t < 0.25
          ? THREE.MathUtils.smoothstep(t, 0, 0.25)
          : t > 0.78
            ? 1.0 - THREE.MathUtils.smoothstep(t, 0.78, 1.0)
            : 1.0;

      if (isPlant) {
        stakeReachBack = t < 0.36 ? Math.sin((t / 0.36) * Math.PI) : 0;
        stakeDriveDown =
          t > 0.34 && t < 0.78 ? Math.sin(((t - 0.34) / 0.44) * Math.PI) : 0;
      } else {
        stakeDriveDown = t < 0.5 ? Math.sin((t / 0.5) * Math.PI) : 0;
        stakeReachBack = t > 0.52 ? Math.sin(((t - 0.52) / 0.48) * Math.PI) : 0;
      }

      const lFwd = 0.26 * kneelAmount + 0.04 * (1 - kneelAmount);
      const rFwd = -0.28 * kneelAmount - 0.03 * (1 - kneelAmount);
      const lx = this._pos.x - rightX * 0.135 + fwdX * lFwd;
      const lz = this._pos.z - rightZ * 0.135 + fwdZ * lFwd;
      const rx = this._pos.x + rightX * 0.135 + fwdX * rFwd;
      const rz = this._pos.z + rightZ * 0.135 + fwdZ * rFwd;

      this._vFootWorldL.set(lx, this._state.getDisplacedSandHeight(lx, lz) + cfg.footHeight, lz);
      this._vFootWorldR.set(rx, this._state.getDisplacedSandHeight(rx, rz) + cfg.footHeight, rz);
      this._state.getSandNormal(lx, lz, this._vFootNormalL);
      this._state.getSandNormal(rx, rz, this._vFootNormalR);

      targetPelvisDrop = 0.015 + kneelAmount * 0.4;
      targetSpinePitch = -0.04 - kneelAmount * 0.36 - stakeDriveDown * 0.18;
      targetSpineYaw = stakeReachBack * 0.3 - stakeDriveDown * 0.16;
    } else if (this._jumpPhase === 'HEAVY_LAND') {
      // Heavy Dune-Drop 3-Tier Sand-Brace Recovery (deep crouch, right hand braces sand, left arm flares high!)
      const hb = this._heavyLandBlend;
      const lx = this._pos.x - rightX * 0.18 + fwdX * 0.18;
      const lz = this._pos.z - rightZ * 0.18 + fwdZ * 0.18;
      const rx = this._pos.x + rightX * 0.18 - fwdX * 0.15;
      const rz = this._pos.z + rightZ * 0.18 - fwdZ * 0.15;
      this._vFootWorldL.set(lx, this._state.getDisplacedSandHeight(lx, lz) + cfg.footHeight, lz);
      this._vFootWorldR.set(rx, this._state.getDisplacedSandHeight(rx, rz) + cfg.footHeight, rz);
      this._state.getSandNormal(lx, lz, this._vFootNormalL);
      this._state.getSandNormal(rx, rz, this._vFootNormalR);
      lRollPitch = -0.14 * hb;
      rRollPitch = 0.22 * hb;

      targetPelvisDrop = 0.03 + hb * 0.32;
      targetSpinePitch = -0.05 - hb * 0.42;
      targetPelvisYaw = 0.14 * hb;
      targetSpineYaw = -0.18 * hb;
      targetSpineRoll = -0.08 * hb;
    } else if (!this._grounded) {
      // Weighty Wander Forward-Driving Chasm Leap + High-Fall Air-Resistance Balance Kicks
      const isLeadL = this._jumpLeadSide < 0;
      const takeoffExt = Math.max(0, 1.0 - this._airTime / 0.08);
      const descBlend = THREE.MathUtils.smoothstep(-this._vel.y, -0.5, 4.0);
      const hfKick = this._highFallBlend > 0.01 ? Math.sin(this._breathTime * 7.8) * 0.09 * this._highFallBlend : 0;

      const leadFwd = THREE.MathUtils.lerp(0.24, 0.11, descBlend) * (1.0 - takeoffExt * 0.65) + hfKick;
      const leadLift = THREE.MathUtils.lerp(0.32, 0.07, descBlend) * (1.0 - takeoffExt * 0.8) + Math.abs(hfKick) * 0.35;
      const leadRoll = THREE.MathUtils.lerp(0.16, -0.14, descBlend);

      const trailFwd = THREE.MathUtils.lerp(-0.34, -0.11, descBlend) - hfKick;
      const trailLift = THREE.MathUtils.lerp(0.08, 0.04, descBlend) * (1.0 - takeoffExt * 0.6) + Math.abs(hfKick) * 0.3;
      const trailRoll = THREE.MathUtils.lerp(0.38, -0.06, descBlend);

      const lFwd = isLeadL ? leadFwd : trailFwd;
      const rFwd = isLeadL ? trailFwd : leadFwd;
      const lLift = isLeadL ? leadLift : trailLift;
      const rLift = isLeadL ? trailLift : leadLift;
      lRollPitch = isLeadL ? leadRoll : trailRoll;
      rRollPitch = isLeadL ? trailRoll : leadRoll;

      const lx = this._pos.x - rightX * 0.125 + fwdX * lFwd;
      const lz = this._pos.z - rightZ * 0.125 + fwdZ * lFwd;
      const rx = this._pos.x + rightX * 0.125 + fwdX * rFwd;
      const rz = this._pos.z + rightZ * 0.125 + fwdZ * rFwd;

      this._vFootWorldL.set(lx, this._pos.y + cfg.footHeight + lLift, lz);
      this._vFootWorldR.set(rx, this._pos.y + cfg.footHeight + rLift, rz);
      this._vFootNormalL.copy(this._vUp);
      this._vFootNormalR.copy(this._vUp);

      targetPelvisDrop = 0.025 + 0.035 * descBlend;
      targetSpinePitch = THREE.MathUtils.lerp(-0.24, -0.16, descBlend) - speedNorm * 0.08;
      targetPelvisYaw = this._jumpLeadSide * 0.12 * (1.0 - descBlend);
      targetSpineYaw = -targetPelvisYaw * 1.15;
    } else if (this._slideBlend > 0.05) {
      // Dynamic Carving Dune-Slope Surfing Stance (roll ±0.24 rad, inside hand skims sand!)
      const slb = this._slideBlend;
      const side = this._slideSide;
      const carve = this._slideCarve;
      const lFwd = (0.24 - carve * 0.06) * slb;
      const rFwd = (-0.21 - carve * 0.06) * slb;
      const lx = this._pos.x - rightX * 0.165 + fwdX * lFwd;
      const lz = this._pos.z - rightZ * 0.165 + fwdZ * lFwd;
      const rx = this._pos.x + rightX * 0.165 + fwdX * rFwd;
      const rz = this._pos.z + rightZ * 0.165 + fwdZ * rFwd;

      this._vFootWorldL.set(lx, this._state.getDisplacedSandHeight(lx, lz) + cfg.footHeight, lz);
      this._vFootWorldR.set(rx, this._state.getDisplacedSandHeight(rx, rz) + cfg.footHeight, rz);
      this._state.getSandNormal(lx, lz, this._vFootNormalL);
      this._state.getSandNormal(rx, rz, this._vFootNormalR);

      targetPelvisDrop = 0.02 + (0.24 + Math.abs(carve) * 0.05) * slb;
      targetSpinePitch = -0.04 - 0.22 * slb;
      targetSpineYaw = (side * 0.44 - carve * 0.18) * slb;
      targetPelvisTurnRoll = -carve * 0.18 * slb;
      targetSpineRoll = (-side * 0.08 - carve * 0.22) * slb;
      targetPelvisYaw = side * 0.34 * slb;
    } else if (this._braking) {
      // VISCERAL WANDER-STYLE HARD SAND-BRAKING SKID PLANT (+0.38m front brace, -0.30m back trench!)
      const isLeftLead = this._brakeSide < 0;
      const lFwd = isLeftLead ? 0.38 : -0.3;
      const rFwd = isLeftLead ? -0.3 : 0.38;
      const lx = this._pos.x - rightX * 0.15 + fwdX * lFwd;
      const lz = this._pos.z - rightZ * 0.15 + fwdZ * lFwd;
      const rx = this._pos.x + rightX * 0.15 + fwdX * rFwd;
      const rz = this._pos.z + rightZ * 0.15 + fwdZ * rFwd;

      this._vFootWorldL.set(lx, this._state.getDisplacedSandHeight(lx, lz) + cfg.footHeight, lz);
      this._vFootWorldR.set(rx, this._state.getDisplacedSandHeight(rx, rz) + cfg.footHeight, rz);
      this._state.getSandNormal(lx, lz, this._vFootNormalL);
      this._state.getSandNormal(rx, rz, this._vFootNormalR);
      lRollPitch = isLeftLead ? -0.28 : 0.22;
      rRollPitch = isLeftLead ? 0.22 : -0.28;

      targetPelvisDrop = 0.18;
      targetSpinePitch = 0.16; // Leaning BACK against sand momentum!
      targetPelvisYaw = this._brakeSide * 0.24;
      targetSpineYaw = -this._brakeSide * 0.2;
      targetSpineRoll = -this._brakeSide * 0.08;
    } else if (this._driftStepActive) {
      // AUTHENTIC VELOCITY-COUPLED ARHYTHMIC [C] DRIFT-STEP CHOREOGRAPHY
      // Upright poised desert posture (gentle -0.05..-0.11 rad torso, NO deep ninja crouch!)
      if (this._jumpPhase !== 'ANTICIPATION') {
        this._updateDriftStepFeet(dt, planarSpeed, rightX, rightZ, fwdX, fwdZ);
      }

      this._vFootWorldL.copy(this._footL.stepCurrentWorld);
      this._vFootWorldL.y += cfg.footHeight;
      this._vFootNormalL.copy(this._footL.stepNormal);
      lRollPitch = this._footL.footRollPitch;

      this._vFootWorldR.copy(this._footR.stepCurrentWorld);
      this._vFootWorldR.y += cfg.footHeight;
      this._vFootNormalR.copy(this._footR.stepNormal);
      rRollPitch = this._footR.footRollPitch;

      this._vFootLocalL.copy(this._vFootWorldL).sub(this._pos).applyQuaternion(this._qInvYaw);
      this._vFootLocalR.copy(this._vFootWorldR).sub(this._pos).applyQuaternion(this._qInvYaw);

      const u = this._driftMoveActive
        ? THREE.MathUtils.clamp(this._driftMoveTime / Math.max(0.12, this._driftMoveDur), 0, 1)
        : 0;
      const bell = Math.sin(u * Math.PI);
      const sU = u * u * (3.0 - 2.0 * u);
      const side = this._driftMoveSide;

      if (this._jumpPhase === 'ANTICIPATION') {
        const antT = Math.min(1.0, this._jumpPhaseTime / 0.055);
        targetPelvisDrop = 0.05 + 0.14 * antT;
        targetSpinePitch = -0.08 - 0.18 * antT;
      } else if (!this._driftMoveActive) {
        // Calm upright poised ready stance when toggled on at rest
        targetPelvisDrop = 0.022;
        targetPelvisSwayX = 0.008;
        targetPelvisRoll = -0.012;
        targetPelvisYaw = 0.08;
        targetSpineYaw = -0.07;
        targetSpinePitch = -0.055;
        targetSpineRoll = 0;
      } else if (this._driftMoveType === DRIFT_WIDE_GLIDE) {
        // Diagonal lunge-slide: knee bends into lunge (drop ~0.10-0.12m), upright torso leans gently into glide
        driftBalanceSway = side * bell;
        targetPelvisDrop = 0.028 + bell * 0.092;
        targetPelvisSwayX = side * 0.022 * bell;
        targetPelvisRoll = side * 0.024 * bell;
        targetPelvisYaw = -side * 0.14 * bell;
        targetSpineYaw = side * 0.13 * bell;
        targetSpinePitch = -(0.065 + bell * 0.045 + up * 0.09);
        targetSpineRoll = side * 0.055 * bell;
      } else if (this._driftMoveType === DRIFT_DRAG_CLOSE) {
        // Rise tall onto planted lead leg (~0.025m drop) while trailing boot drags smoothly beside it
        driftBalanceSway = -side * (1.0 - sU * 0.6);
        targetPelvisDrop = THREE.MathUtils.lerp(0.082, 0.025, sU);
        targetPelvisSwayX = -side * 0.018 * (1.0 - sU * 0.5);
        targetPelvisRoll = -side * 0.022 * (1.0 - sU * 0.45);
        targetPelvisYaw = side * 0.08 * (1.0 - sU);
        targetSpineYaw = -side * 0.07 * (1.0 - sU * 0.7);
        targetSpinePitch = -(0.06 - sU * 0.012 + up * 0.07);
        targetSpineRoll = -side * 0.042 * (1.0 - sU * 0.5);
      } else if (this._driftMoveType === DRIFT_HESITATION) {
        // Tall poised micro-pause with deliberate lateral weight-transfer sway (±0.05 rad roll/yaw)
        const swayWave = Math.sin(u * Math.PI * 1.15 - 0.15) * side;
        driftBalanceSway = swayWave;
        targetPelvisDrop = 0.022;
        targetPelvisSwayX = swayWave * 0.018;
        targetPelvisRoll = swayWave * 0.025;
        targetPelvisYaw = swayWave * 0.055;
        targetSpineYaw = -swayWave * 0.052;
        targetSpinePitch = -(0.052 + up * 0.06);
        targetSpineRoll = swayWave * 0.05;
      } else {
        // QUICK_SHUFFLE: light quick step breaking rhythm
        driftBalanceSway = side * bell * 0.6;
        targetPelvisDrop = 0.032 + bell * 0.028;
        targetPelvisSwayX = side * 0.012 * bell;
        targetPelvisRoll = side * 0.016 * bell;
        targetPelvisYaw = -side * 0.09 * bell;
        targetSpineYaw = side * 0.08 * bell;
        targetSpinePitch = -(0.075 + up * 0.08);
        targetSpineRoll = side * 0.032 * bell;
      }
      targetSpineRoll += THREE.MathUtils.clamp(this._angVelSmooth * 0.024, -0.09, 0.09);
    } else {
      // HYBRID DISTANCE-DRIVEN BIOMECHANICAL GAIT (Idle / Walk / Sprint / Uphill / Downhill / Stop-Settle)
      const dh = this._downhillEffort;
      const strideLength = THREE.MathUtils.lerp(1.76, 3.32, sb) * (1.0 - 0.14 * up - 0.16 * dh);
      const stanceFrac = THREE.MathUtils.lerp(0.56, 0.34, sb);

      this._prevGaitPhase = this._gaitPhase;
      if (this._jumpPhase !== 'ANTICIPATION' && planarSpeed > 0.16) {
        const phaseDelta = (planarSpeed * dt) / Math.max(0.8, strideLength);
        this._gaitPhase = (this._gaitPhase + phaseDelta) % 1.0;
      }

      if (this._jumpPhase !== 'ANTICIPATION') {
        const phiL = this._gaitPhase;
        const prevPhiL = this._prevGaitPhase;
        const phiR = (this._gaitPhase + 0.5) % 1.0;
        const prevPhiR = (this._prevGaitPhase + 0.5) % 1.0;

        this._updateHybridGaitFoot(
          this._footL,
          -1,
          phiL,
          prevPhiL,
          stanceFrac,
          strideLength,
          planarSpeed,
          dt,
          rightX,
          rightZ,
          fwdX,
          fwdZ
        );
        this._updateHybridGaitFoot(
          this._footR,
          1,
          phiR,
          prevPhiR,
          stanceFrac,
          strideLength,
          planarSpeed,
          dt,
          rightX,
          rightZ,
          fwdX,
          fwdZ
        );
      }

      this._vFootWorldL.copy(this._footL.stepCurrentWorld);
      this._vFootWorldL.y += cfg.footHeight;
      this._vFootNormalL.copy(this._footL.stepNormal);
      lRollPitch = this._footL.footRollPitch;

      this._vFootWorldR.copy(this._footR.stepCurrentWorld);
      this._vFootWorldR.y += cfg.footHeight;
      this._vFootNormalR.copy(this._footR.stepNormal);
      rRollPitch = this._footR.footRollPitch;

      if (this._jumpPhase === 'ANTICIPATION') {
        const antT = Math.min(1.0, this._jumpPhaseTime / 0.055);
        targetPelvisDrop = 0.02 + 0.145 * antT;
        targetSpinePitch = -0.05 - 0.22 * antT;
      } else {
        // AUTHENTIC DUAL-MODE VERTICAL PELVIS PHYSICS + Downhill Braking CoG Lowering
        const walkDrop = 0.044 + Math.cos(this._gaitPhase * Math.PI * 4.0) * 0.027;
        const sprintDrop =
          0.088 + Math.sin((this._gaitPhase * 2.0 - 0.05) * Math.PI * 2.0) * 0.062;
        const activeDrop = THREE.MathUtils.lerp(walkDrop, sprintDrop, sb);

        // Periodic ~7.2s Living Idle contrapposto hip weight-shift + wind-bracing micro-lean
        const idleWeightShift = Math.sin(this._breathTime * 0.8726);
        const windGust = Math.max(0, (this._state.windStrength || 1.0) - 0.82);
        const windDotFwd =
          this._state.windDirection.x * fwdX + this._state.windDirection.z * fwdZ;
        const windDotRight =
          this._state.windDirection.x * rightX + this._state.windDirection.z * rightZ;
        const windBracePitch = windDotFwd * windGust * 0.045 * idleWeight;
        const windBraceRoll = -windDotRight * windGust * 0.04 * idleWeight;

        const stopSettleEnv =
          this._stopSettleTimer > 0 ? Math.sin((this._stopSettleTimer / 0.25) * Math.PI) : 0;

        targetPelvisDrop =
          THREE.MathUtils.lerp(0.012, activeDrop, mb) +
          this._hooksBlend * (1.0 - mb * 0.5) * 0.042 +
          up * 0.035 +
          dh * 0.048 +
          stopSettleEnv * 0.026;

        const lateralWave = -Math.sin(this._gaitPhase * Math.PI * 2.0);
        const swayAmp = THREE.MathUtils.lerp(0.014, 0.009, sb) * mb;
        targetPelvisSwayX =
          lateralWave * swayAmp + idleWeight * (0.006 + idleWeightShift * 0.011);
        targetPelvisRoll =
          lateralWave * THREE.MathUtils.lerp(0.017, 0.012, sb) * mb -
          idleWeight * (0.008 + idleWeightShift * 0.015);

        const strideWave = Math.cos(this._gaitPhase * Math.PI * 2.0);
        const pelvisYawAmp = THREE.MathUtils.lerp(0.09, 0.145, sb) * mb;
        targetPelvisYaw =
          strideWave * pelvisYawAmp + idleWeight * (0.08 + idleWeightShift * 0.035);
        targetSpineYaw =
          kSpineYaw * mb - idleWeight * (0.075 + idleWeightShift * 0.03);

        // Forward chest lean + Downhill defensive lean-back (+0.12 rad) + wind-bracing micro-lean
        const accelLean = THREE.MathUtils.clamp(-this._fwdAccelSmooth * 0.016, -0.14, 0.1);
        const downhillLeanBack = dh * (0.11 + sb * 0.05);
        targetSpinePitch =
          -(0.024 + 0.068 * mb + 0.235 * sb + up * 0.2 + this._hooksBlend * 0.06) +
          downhillLeanBack +
          kSpinePitchDelta * mb +
          accelLean +
          windBracePitch;

        // Wander procedural hip/pelvis + chest turn banking INTO curves (±0.20 rad on Sprint carves!)
        targetPelvisTurnRoll = THREE.MathUtils.clamp(
          this._angVelSmooth * 0.046 * (0.25 + sb * 0.75) * mb,
          -0.2,
          0.2
        );
        targetSpineRoll =
          THREE.MathUtils.clamp(
            this._angVelSmooth * 0.032 * (0.2 + speedNorm * 0.8),
            -0.17,
            0.17
          ) + windBraceRoll;
      }
    }

    // Slope-aware pelvis drop when downhill foot sits lower than pelvis ground
    let slopeFootDrop = 0;
    if (this._grounded && this._jumpPhase !== 'ANTICIPATION') {
      const lowestFootDelta = Math.min(
        this._vFootWorldL.y - cfg.footHeight - this._pos.y,
        this._vFootWorldR.y - cfg.footHeight - this._pos.y
      );
      if (lowestFootDelta < -0.015) {
        slopeFootDrop = Math.min(0.18, -lowestFootDelta - 0.012);
      }
    }

    // =========================================================================
    // B. STEP SECOND-ORDER SPRINGS & ANIMATE SPINE, UNIVERSAL CAMERA-LOOK & HEAD
    // =========================================================================
    const rawPelvisDrop = this._spPelvisDrop.step(targetPelvisDrop + slopeFootDrop, dt);
    const pelvisDrop = THREE.MathUtils.clamp(rawPelvisDrop, -0.02, 0.42);
    this._spPelvisDrop.value = pelvisDrop;
    const maxSwayClamp = db > 0.1 ? 0.026 : 0.02;
    const pelvisSwayX = THREE.MathUtils.clamp(
      this._spPelvisSwayX.step(targetPelvisSwayX, dt),
      -maxSwayClamp,
      maxSwayClamp
    );
    const pelvisSwayRoll = this._spPelvisRoll.step(targetPelvisRoll, dt);
    const pelvisTurnRoll = THREE.MathUtils.clamp(
      this._spPelvisTurnRoll.step(targetPelvisTurnRoll, dt),
      -0.22,
      0.22
    );
    const pelvisRoll = pelvisSwayRoll + pelvisTurnRoll;
    const pelvisYaw = this._spPelvisYaw.step(targetPelvisYaw, dt);
    const spinePitch = this._spSpinePitch.step(targetSpinePitch, dt);
    const spineRoll = this._spSpineRoll.step(targetSpineRoll, dt);
    const spineYaw = this._spSpineYaw.step(targetSpineYaw, dt);

    const pelvisY = cfg.pelvisRestY - pelvisDrop;
    bones.pelvis.position.set(pelvisSwayX, pelvisY, 0);
    bones.pelvis.rotation.set(0, pelvisYaw, pelvisRoll);

    // UNIVERSAL CAMERA-LOOK (works identically in Third-Person AND [V] Inspect mode via 3D cameraPosition!)
    let rawCamLookTarget = 0;
    let rawCamPitchTarget = 0;
    if (
      idleWeight > 0.3 &&
      planarSpeed < 0.18 &&
      !this._stakeAction &&
      !this._braking &&
      this._jumpPhase !== 'HEAVY_LAND'
    ) {
      const camPos = this._state.cameraPosition;
      const dx = camPos.x - this._pos.x;
      const dy = camPos.y - (this._pos.y + 1.56);
      const dz = camPos.z - this._pos.z;
      const horizDist = Math.hypot(dx, dz);
      const yawToCam = horizDist > 0.2 ? Math.atan2(-dx, -dz) : cameraYaw;
      const camLookDiff = wrapAngle(yawToCam - this._yaw);
      const absCamDiff = Math.abs(camLookDiff);
      if (absCamDiff < 2.05) {
        const edgeFade = 1.0 - THREE.MathUtils.smoothstep(absCamDiff, 1.72, 2.05);
        const clampedCam = THREE.MathUtils.clamp(camLookDiff, -0.88, 0.88);
        rawCamLookTarget = clampedCam * edgeFade + this._idleGazeYaw * (1.0 - edgeFade);
        const rawPitch = Math.atan2(dy, Math.max(0.45, horizDist));
        rawCamPitchTarget = THREE.MathUtils.clamp(rawPitch, -0.22, 0.28) * edgeFade;
      } else {
        rawCamLookTarget = this._idleGazeYaw;
        rawCamPitchTarget = 0;
      }
    }
    const camLookSmooth = this._spCamLook.step(rawCamLookTarget * idleWeight, dt);
    const camPitchSmooth = this._spCamPitch.step(rawCamPitchTarget * idleWeight, dt);
    // Distribute camera-look naturally: 12% spineUpper, 23% neck, 65% head!
    const camSpineFollow = camLookSmooth * 0.12 * idleWeight;

    // Slow deep Silent Wayfarer breathing expanding upper chest & shoulders
    const breath = Math.sin(this._breathTime * 1.65) * (0.015 + speedNorm * 0.011);
    bones.spineLower.rotation.set(
      spinePitch * 0.42,
      spineYaw * 0.38,
      spineRoll * 0.48 - pelvisSwayRoll * 0.45
    );
    bones.spineUpper.rotation.set(
      spinePitch * 0.58 + breath,
      spineYaw * 0.62 + camSpineFollow,
      spineRoll * 0.52 - pelvisSwayRoll * 0.35
    );

    // Horizon-stabilized head + Wander moving head lead (±0.34 rad) + Universal camera-look + landing bob
    const turnLook =
      THREE.MathUtils.clamp(this._angVelSmooth * 0.085, -0.34, 0.34) * (1.0 - idleWeight);
    const headYawSmooth = this._spHeadYaw.step(turnLook, dt);
    const strideHeadBob = mb * (0.012 + sb * 0.022) * kSpinePitchDelta * 4.5;
    const headPitchBob = THREE.MathUtils.clamp(
      this._spHeadPitch.step(strideHeadBob, dt),
      -0.18,
      0.14
    );

    const totalPitch = spinePitch + breath;
    const totalRoll = pelvisTurnRoll + pelvisSwayRoll * 0.2 + spineRoll;

    bones.neck.rotation.set(
      -spinePitch * 0.32 + headPitchBob * 0.35 + camPitchSmooth * 0.35,
      -spineYaw * 0.34 + headYawSmooth * 0.35 + camLookSmooth * 0.23,
      -totalRoll * 0.32
    );
    bones.head.rotation.set(
      -spinePitch * 0.4 - breath * 0.65 + headPitchBob * 0.65 + camPitchSmooth * 0.65,
      -spineYaw * 0.5 + headYawSmooth * 0.65 + camLookSmooth * 0.65,
      -totalRoll * 0.42
    );

    // =========================================================================
    // C. GRAVITY PLUMB-LINE ARMS, DOUBLE-PENDULUM LAG, DRIFT-STEP BALANCE & JUMPS
    // =========================================================================
    this._vFootLocalL.copy(this._vFootWorldL).sub(this._pos).applyQuaternion(this._qInvYaw);
    this._vFootLocalR.copy(this._vFootWorldR).sub(this._pos).applyQuaternion(this._qInvYaw);

    // Wander-Calibrated Idle Arms: left hangs heavy & straight under gravity (12-14 deg crook),
    // right hangs poised slightly closer near rope belt / stowed ScaleHook (~0.32 rad)
    const idleArmL = -0.02 + breath * 0.45;
    const idleArmR = 0.06 + breath * 0.35;
    const idleArmOutL = -0.095;
    const idleArmOutR = 0.082;
    const idleArmYawL = -0.17;
    const idleArmYawR = 0.2;
    const idleElbowL = 0.22;
    const idleElbowR = 0.32;

    let targetArmL = THREE.MathUtils.lerp(idleArmL, kArmL, mb);
    let targetArmR = THREE.MathUtils.lerp(idleArmR, kArmR, mb);

    let targetArmOutL = THREE.MathUtils.lerp(idleArmOutL, kArmOutL, mb);
    let targetArmOutR = THREE.MathUtils.lerp(idleArmOutR, kArmOutR, mb);

    // Wander outside-arm counterbalance flare (+0.08..0.14 rad) during sharp curved turns
    const turnFlare =
      THREE.MathUtils.clamp(Math.abs(this._angVelSmooth) / 4.2, 0, 1) *
      mb *
      (0.35 + 0.65 * sb);
    if (this._angVelSmooth > 0.15) {
      // Turning left -> right arm is outside counterbalance
      targetArmOutR += turnFlare * 0.13;
    } else if (this._angVelSmooth < -0.15) {
      // Turning right -> left arm is outside counterbalance
      targetArmOutL -= turnFlare * 0.13;
    }

    // Anatomical Humeral Rotation (elbows slightly out-and-back, palms naturally inward):
    // Sprint forward-pumping arm drives cleanly inward across sternum; backswing arm opens naturally
    const inDriveL = Math.max(0, kArmL);
    const inDriveR = Math.max(0, kArmR);
    const walkYawL = -0.16 - inDriveL * 0.05;
    const walkYawR = 0.16 + inDriveR * 0.05;
    const sprintYawL = -(0.14 + inDriveL * 0.3);
    const sprintYawR = 0.14 + inDriveR * 0.3;
    let targetArmYawL = THREE.MathUtils.lerp(
      idleArmYawL,
      THREE.MathUtils.lerp(walkYawL, sprintYawL, sb),
      mb
    );
    let targetArmYawR = THREE.MathUtils.lerp(
      idleArmYawR,
      THREE.MathUtils.lerp(walkYawR, sprintYawR, sb),
      mb
    );

    let targetElbowL = THREE.MathUtils.lerp(idleElbowL, kElbowL, mb);
    let targetElbowR = THREE.MathUtils.lerp(idleElbowR, kElbowR, mb);

    // Living shoulders driven by 4-pose curves + breathing elevation
    let targetShElevL = breath * 1.15 + kShElevL * mb;
    let targetShElevR = breath * 1.15 + kShElevR * mb;
    let targetShProL = kShProL * mb - idleWeight * 0.025;
    let targetShProR = kShProR * mb + idleWeight * 0.035;

    // LOOSE BROKEN-JOINT [C] DRIFT-STEP BALANCE ARMS (Outward forearm drape, zero hip clipping!)
    if (db > 0.01) {
      const sway = driftBalanceSway;
      const isGlideOrPause =
        this._driftMoveActive &&
        (this._driftMoveType === DRIFT_WIDE_GLIDE || this._driftMoveType === DRIFT_HESITATION);
      const isDragClose = !this._driftMoveActive || this._driftMoveType === DRIFT_DRAG_CLOSE;
      const baseFlare = isDragClose ? 0.26 : isGlideOrPause ? 0.38 : 0.32;

      const dArmOutL = -THREE.MathUtils.clamp(
        baseFlare + Math.max(0, -sway) * 0.08 - Math.max(0, sway) * 0.03,
        0.22,
        0.46
      );
      const dArmOutR = THREE.MathUtils.clamp(
        baseFlare + Math.max(0, sway) * 0.08 - Math.max(0, -sway) * 0.03,
        0.22,
        0.46
      );

      const dArmL = -0.15 + sway * 0.18;
      const dArmR = -0.11 - sway * 0.18;

      const dElbowL = THREE.MathUtils.clamp(
        0.44 + sway * 0.08 + (isGlideOrPause ? 0.03 : -0.02),
        0.38,
        0.56
      );
      const dElbowR = THREE.MathUtils.clamp(
        0.48 - sway * 0.08 + (isGlideOrPause ? 0.03 : -0.02),
        0.38,
        0.56
      );

      targetArmL = THREE.MathUtils.lerp(targetArmL, dArmL, db);
      targetArmR = THREE.MathUtils.lerp(targetArmR, dArmR, db);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, dArmOutL, db);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, dArmOutR, db);
      targetArmYawL = THREE.MathUtils.lerp(targetArmYawL, 0.26 + sway * 0.04, db);
      targetArmYawR = THREE.MathUtils.lerp(targetArmYawR, -0.26 + sway * 0.04, db);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, dElbowL, db);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, dElbowR, db);
      targetShElevL = THREE.MathUtils.lerp(targetShElevL, 0.015 - sway * 0.055 + breath, db);
      targetShElevR = THREE.MathUtils.lerp(targetShElevR, 0.015 + sway * 0.055 + breath, db);
      targetShProL = THREE.MathUtils.lerp(targetShProL, -0.03 + sway * 0.065, db);
      targetShProR = THREE.MathUtils.lerp(targetShProR, -0.03 - sway * 0.065, db);
    }

    // Crisp 180-Degree Turn / Hard Sand-Braking Skid Balance Fling
    if (this._brakeBlend > 0.01) {
      const bb = this._brakeBlend;
      const isLeftLead = this._brakeSide < 0;
      targetArmL = THREE.MathUtils.lerp(targetArmL, isLeftLead ? 0.38 : -0.28, bb);
      targetArmR = THREE.MathUtils.lerp(targetArmR, isLeftLead ? -0.28 : 0.38, bb);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, isLeftLead ? -0.46 : -0.42, bb);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, isLeftLead ? 0.42 : 0.46, bb);
      targetArmYawL = THREE.MathUtils.lerp(targetArmYawL, 0.16, bb);
      targetArmYawR = THREE.MathUtils.lerp(targetArmYawR, -0.16, bb);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, isLeftLead ? 0.54 : 0.6, bb);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, isLeftLead ? 0.6 : 0.54, bb);
      targetShElevL = THREE.MathUtils.lerp(targetShElevL, 0.095, bb);
      targetShElevR = THREE.MathUtils.lerp(targetShElevR, 0.095, bb);
    }

    // Weighty Wander Jump, High-Fall, Medium Landing Counter-Swing & Heavy Dune-Drop Sand Brace!
    if (this._jumpPhase === 'ANTICIPATION') {
      targetArmL = -0.52;
      targetArmR = -0.52;
      targetArmOutL = -0.12;
      targetArmOutR = 0.12;
      targetArmYawL = -0.14;
      targetArmYawR = 0.14;
      targetElbowL = 0.48;
      targetElbowR = 0.48;
      targetShElevL = -0.04;
      targetShElevR = -0.04;
    } else if (!this._grounded) {
      const descBlend = THREE.MathUtils.smoothstep(-this._vel.y, -0.4, 3.8);
      const movingJump = THREE.MathUtils.smoothstep(this._jumpTakeoffSpeed, 0.8, 1.8);
      const isLeadL = this._jumpLeadSide < 0;

      const idleJumpArmL = THREE.MathUtils.lerp(0.85, 0.28, descBlend);
      const idleJumpArmR = THREE.MathUtils.lerp(0.85, 0.28, descBlend);
      const idleJumpOutL = THREE.MathUtils.lerp(-0.46, -0.28, descBlend);
      const idleJumpOutR = THREE.MathUtils.lerp(0.46, 0.28, descBlend);
      const idleJumpElbowL = THREE.MathUtils.lerp(0.36, 0.44, descBlend);
      const idleJumpElbowR = THREE.MathUtils.lerp(0.36, 0.44, descBlend);

      const moveJumpArmL = THREE.MathUtils.lerp(isLeadL ? -0.38 : 0.82, 0.2, descBlend);
      const moveJumpArmR = THREE.MathUtils.lerp(isLeadL ? 0.82 : -0.38, 0.2, descBlend);
      const moveJumpOutL = THREE.MathUtils.lerp(-0.26, -0.3, descBlend);
      const moveJumpOutR = THREE.MathUtils.lerp(0.26, 0.3, descBlend);
      const moveJumpElbowL = THREE.MathUtils.lerp(isLeadL ? 0.58 : 0.88, 0.52, descBlend);
      const moveJumpElbowR = THREE.MathUtils.lerp(isLeadL ? 0.88 : 0.58, 0.52, descBlend);

      targetArmL = THREE.MathUtils.lerp(idleJumpArmL, moveJumpArmL, movingJump);
      targetArmR = THREE.MathUtils.lerp(idleJumpArmR, moveJumpArmR, movingJump);
      targetArmOutL = THREE.MathUtils.lerp(idleJumpOutL, moveJumpOutL, movingJump);
      targetArmOutR = THREE.MathUtils.lerp(idleJumpOutR, moveJumpOutR, movingJump);
      targetArmYawL = THREE.MathUtils.lerp(0.08, -0.14, movingJump);
      targetArmYawR = THREE.MathUtils.lerp(-0.08, 0.14, movingJump);
      targetElbowL = THREE.MathUtils.lerp(idleJumpElbowL, moveJumpElbowL, movingJump);
      targetElbowR = THREE.MathUtils.lerp(idleJumpElbowR, moveJumpElbowR, movingJump);
      targetShElevL = THREE.MathUtils.lerp(0.11, 0.06, descBlend);
      targetShElevR = THREE.MathUtils.lerp(0.11, 0.06, descBlend);

      if (this._highFallBlend > 0.01) {
        const hf = this._highFallBlend;
        const airWave = Math.sin(this._breathTime * 10.8) * 0.065 * hf;
        targetArmL = THREE.MathUtils.lerp(targetArmL, 1.35 + airWave, hf);
        targetArmR = THREE.MathUtils.lerp(targetArmR, 1.35 - airWave, hf);
        targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.44, hf);
        targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.44, hf);
        targetArmYawL = THREE.MathUtils.lerp(targetArmYawL, 0.12, hf);
        targetArmYawR = THREE.MathUtils.lerp(targetArmYawR, -0.12, hf);
        targetElbowL = THREE.MathUtils.lerp(targetElbowL, 0.36, hf);
        targetElbowR = THREE.MathUtils.lerp(targetElbowR, 0.36, hf);
        targetShElevL = THREE.MathUtils.lerp(targetShElevL, 0.13, hf);
        targetShElevR = THREE.MathUtils.lerp(targetShElevR, 0.13, hf);
      }
    } else if (this._heavyLandBlend > 0.02) {
      // HEAVY_LAND Sand-Brace Recovery: right gloved hand braces low-forward toward sand, left arm flares high!
      const hb = this._heavyLandBlend;
      targetArmR = THREE.MathUtils.lerp(targetArmR, 0.92, hb);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.18, hb);
      targetArmYawR = THREE.MathUtils.lerp(targetArmYawR, -0.18, hb);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, 0.32, hb);
      targetArmL = THREE.MathUtils.lerp(targetArmL, -0.42, hb);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.5, hb);
      targetArmYawL = THREE.MathUtils.lerp(targetArmYawL, 0.22, hb);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, 0.56, hb);
      targetShElevL = THREE.MathUtils.lerp(targetShElevL, 0.09, hb);
      targetShElevR = THREE.MathUtils.lerp(targetShElevR, -0.05, hb);
    } else if (this._landingArmDip > 0.02) {
      const ld = this._landingArmDip;
      targetArmL = THREE.MathUtils.lerp(targetArmL, -0.38, ld);
      targetArmR = THREE.MathUtils.lerp(targetArmR, -0.38, ld);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.32, ld);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.32, ld);
      targetArmYawL = THREE.MathUtils.lerp(targetArmYawL, 0.08, ld);
      targetArmYawR = THREE.MathUtils.lerp(targetArmYawR, -0.08, ld);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, 0.44, ld);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, 0.44, ld);
      targetShElevL = THREE.MathUtils.lerp(targetShElevL, 0.06, ld);
      targetShElevR = THREE.MathUtils.lerp(targetShElevR, 0.06, ld);
    }

    // Contact-Rigged [F] ScaleHooks Dual-Hand Ready Guard + Physical 0.26s Hip-Belt Draw/Stow Sweep!
    if (this._hooksBlend > 0.01) {
      const hb = this._hooksBlend;
      const guardSway = Math.cos(this._gaitPhase * Math.PI * 2.0) * 0.16 * mb;
      targetArmL = THREE.MathUtils.lerp(targetArmL, 0.26 - guardSway, hb);
      targetArmR = THREE.MathUtils.lerp(targetArmR, 0.26 + guardSway, hb);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.105, hb);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.105, hb);
      targetArmYawL = THREE.MathUtils.lerp(targetArmYawL, -0.18, hb);
      targetArmYawR = THREE.MathUtils.lerp(targetArmYawR, 0.18, hb);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, 1.08, hb);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, 1.08, hb);
    }
    if (this._hookAction) {
      const ht = Math.min(1.0, this._hookActionTime / 0.26);
      const beltReach = Math.sin(ht * Math.PI);
      targetArmL = THREE.MathUtils.lerp(targetArmL, 0.14, beltReach * 0.92);
      targetArmR = THREE.MathUtils.lerp(targetArmR, 0.14, beltReach * 0.92);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.14, beltReach * 0.9);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.14, beltReach * 0.9);
      targetArmYawL = THREE.MathUtils.lerp(targetArmYawL, -0.28, beltReach * 0.9);
      targetArmYawR = THREE.MathUtils.lerp(targetArmYawR, 0.28, beltReach * 0.9);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, 0.86, beltReach * 0.95);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, 0.86, beltReach * 0.95);
    }

    // Dynamic Carving Dune-Sliding arms (inside hand drops low skimming sand, outside arm counterbalances high!)
    if (this._slideBlend > 0.01) {
      const slb = this._slideBlend;
      const carve = this._slideCarve;
      const leftInside = Math.max(0, -carve);
      const rightInside = Math.max(0, carve);
      const slArmL = 0.24 + rightInside * 0.44 + leftInside * 0.1;
      const slArmR = -0.06 + leftInside * 0.56 + rightInside * 0.36;
      const slOutL = -(0.36 + leftInside * 0.16 + rightInside * 0.26);
      const slOutR = 0.34 + rightInside * 0.16 + leftInside * 0.26;
      const slElbL = 0.62 - leftInside * 0.32 - rightInside * 0.14;
      const slElbR = 0.58 - rightInside * 0.3 - leftInside * 0.14;
      targetArmL = THREE.MathUtils.lerp(targetArmL, slArmL, slb);
      targetArmR = THREE.MathUtils.lerp(targetArmR, slArmR, slb);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, slOutL, slb);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, slOutR, slb);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, slElbL, slb);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, slElbR, slb);
    }

    // Override arms during weighty [E] PulseStake kneeling plant / retrieve ritual
    if (this._stakeAction) {
      targetArmL = 0.3 * kneelAmount;
      targetArmOutL = -0.12;
      targetArmYawL = -0.12;
      targetElbowL = 0.68 * kneelAmount;

      targetArmR = 0.24 * kneelAmount + stakeReachBack * 2.15 + stakeDriveDown * 0.88;
      targetArmOutR = 0.1 + stakeReachBack * 0.18 - stakeDriveDown * 0.08;
      targetArmYawR = 0.12;
      targetElbowR = 0.32 + stakeReachBack * 1.15 + stakeDriveDown * 0.48;
    }

    // WORLD-VERTICAL GRAVITY PLUMB-LINE COUNTER-ROTATION:
    // Heavy 0.78 hang in Idle, balanced 0.30 in Walk, 0.28 in Drift-Step, 0.22 in Sprint
    const gripLock = Math.max(
      this._hooksBlend,
      this._hookAction ? 0.9 : 0.0,
      this._stakeAction ? 1.0 : 0.0,
      this._heavyLandBlend * 0.9
    );
    const activeMoveGravity = THREE.MathUtils.lerp(0.3, 0.22, sb);
    let gravityWeight = THREE.MathUtils.lerp(0.78, activeMoveGravity, mb);
    gravityWeight = THREE.MathUtils.lerp(gravityWeight, 0.28, db);
    if (this._landingArmDip > 0.02) {
      gravityWeight = THREE.MathUtils.lerp(gravityWeight, 0.24, this._landingArmDip);
    }
    if (!this._grounded || this._jumpPhase === 'ANTICIPATION') {
      gravityWeight *= 0.12;
    }
    gravityWeight *= (1.0 - gripLock * 0.9) * (1.0 - this._slideBlend * 0.6);

    targetArmL += -totalPitch * gravityWeight;
    targetArmR += -totalPitch * gravityWeight;

    const gravRollComp = -totalRoll * gravityWeight * 0.48;
    targetArmOutL = Math.min(-0.062, targetArmOutL + gravRollComp);
    targetArmOutR = Math.max(0.062, targetArmOutR + gravRollComp);

    const shElevL = THREE.MathUtils.clamp(this._spShoulderElevL.step(targetShElevL, dt), -0.07, 0.15);
    const shElevR = THREE.MathUtils.clamp(this._spShoulderElevR.step(targetShElevR, dt), -0.07, 0.15);
    const shProL = THREE.MathUtils.clamp(this._spShoulderProL.step(targetShProL, dt), -0.18, 0.22);
    const shProR = THREE.MathUtils.clamp(this._spShoulderProR.step(targetShProR, dt), -0.18, 0.22);

    const armL = softLimit(this._spArmL.step(targetArmL, dt), -60 * DEG2RAD, 152 * DEG2RAD);
    const armR = softLimit(this._spArmR.step(targetArmR, dt), -60 * DEG2RAD, 152 * DEG2RAD);
    const armOutL = this._spArmOutL.step(targetArmOutL, dt);
    const armOutR = this._spArmOutR.step(targetArmOutR, dt);
    const armYawL = this._spArmYawL.step(targetArmYawL, dt);
    const armYawR = this._spArmYawR.step(targetArmYawR, dt);

    // Compute upper-arm angular acceleration for passive double-pendulum forearm & wrist inertia
    const armAccelL = THREE.MathUtils.clamp(
      (this._spArmL.velocity - this._prevArmVelL) / dt,
      -26,
      26
    );
    const armAccelR = THREE.MathUtils.clamp(
      (this._spArmR.velocity - this._prevArmVelR) / dt,
      -26,
      26
    );
    this._prevArmVelL = this._spArmL.velocity;
    this._prevArmVelR = this._spArmR.velocity;

    // Adaptive forearm & wrist spring softness: weighty pendulum in Idle/Walk/Drift-Step, crisp in Sprint/Gear
    const crispWeight = THREE.MathUtils.clamp(
      sb * mb + gripLock + (!this._grounded ? 0.42 : 0) + this._brakeBlend * 0.35,
      0,
      1
    );
    const elbowK = THREE.MathUtils.lerp(76, 175, crispWeight);
    const elbowD = THREE.MathUtils.lerp(11.2, 20.5, crispWeight);
    this._spElbowL.stiffness = elbowK;
    this._spElbowL.damping = elbowD;
    this._spElbowR.stiffness = elbowK;
    this._spElbowR.damping = elbowD;

    const wristK = THREE.MathUtils.lerp(56, 145, crispWeight);
    const wristD = THREE.MathUtils.lerp(8.6, 17.5, crispWeight);
    this._spWristL.stiffness = wristK;
    this._spWristL.damping = wristD;
    this._spWristR.stiffness = wristK;
    this._spWristR.damping = wristD;

    // Passive double-pendulum forearm lag (negative upper-arm acceleration trails forearm behind reversal!)
    const pendulumWeight = (1.0 - gripLock) * (1.0 - sb * 0.45);
    const pendElbowLagL = (-armAccelL * 0.015 - this._spArmL.velocity * 0.022) * pendulumWeight;
    const pendElbowLagR = (-armAccelR * 0.015 - this._spArmR.velocity * 0.022) * pendulumWeight;

    const elbowL = softLimit(
      this._spElbowL.step(targetElbowL + pendElbowLagL, dt),
      10 * DEG2RAD,
      130 * DEG2RAD
    );
    const elbowR = softLimit(
      this._spElbowR.step(targetElbowR + pendElbowLagR, dt),
      10 * DEG2RAD,
      130 * DEG2RAD
    );

    // Animate living shoulders (protraction/retraction Y, elevation Z, sympathetic pitch X)
    bones.shoulderL.rotation.set(shProL * 0.45, shProL, -shElevL);
    bones.shoulderR.rotation.set(shProR * 0.45, -shProR, shElevR);

    bones.upperArmL.rotation.set(armL, armYawL, armOutL);
    bones.upperArmR.rotation.set(armR, armYawR, armOutR);

    // Forearm cant: inward cross-chest drive on Sprint forward pump; outward-clear drape in Drift-Step
    const sprintForearmCant =
      (0.03 + sb * 0.14 * mb) * (1.0 - this._hooksBlend) * (1.0 - db);
    const driftForearmDrape = db * 0.14 * (1.0 - gripLock);
    bones.forearmL.rotation.set(elbowL, 0, sprintForearmCant - driftForearmDrape);
    bones.forearmR.rotation.set(elbowR, 0, -sprintForearmCant + driftForearmDrape);

    // Passive Double-Pendulum Wrist Hang & Follow-Through (loose under gravity, flutter on high-fall, locked on gear)
    const highFallFlutterL =
      this._highFallBlend > 0.01
        ? Math.sin(this._breathTime * 16.0) * 0.16 * this._highFallBlend
        : 0;
    const highFallFlutterR =
      this._highFallBlend > 0.01
        ? Math.cos(this._breathTime * 16.5) * 0.16 * this._highFallBlend
        : 0;

    const driftWristDroop = db * 0.24 * (1.0 - gripLock);
    const idleGravityWrist = idleWeight * 0.07 * (1.0 - gripLock);

    const rawWristTargetL =
      THREE.MathUtils.clamp(
        -(
          this._spElbowL.velocity * 0.062 +
          this._spArmL.velocity * 0.046 +
          armAccelL * 0.015
        ),
        -0.44,
        0.42
      ) *
        (1.0 - gripLock) -
      driftWristDroop -
      idleGravityWrist +
      highFallFlutterL;
    const rawWristTargetR =
      THREE.MathUtils.clamp(
        -(
          this._spElbowR.velocity * 0.062 +
          this._spArmR.velocity * 0.046 +
          armAccelR * 0.015
        ),
        -0.44,
        0.42
      ) *
        (1.0 - gripLock) -
      driftWristDroop -
      idleGravityWrist +
      highFallFlutterR;

    const wristLagL = THREE.MathUtils.clamp(this._spWristL.step(rawWristTargetL, dt), -0.46, 0.44);
    const wristLagR = THREE.MathUtils.clamp(this._spWristR.step(rawWristTargetR, dt), -0.46, 0.44);

    const hookWristPitch = -0.18 * this._hooksBlend;
    const hookWristYaw = 0.22 * this._hooksBlend;
    const stakeWristPitch = this._stakeAction ? -0.24 * stakeDriveDown : 0;
    const wristHangZ =
      (0.08 + db * 0.2 + this._brakeBlend * 0.14) * (1.0 - gripLock) + 0.05 * gripLock;
    const wristRollVelL =
      THREE.MathUtils.clamp(-this._spArmOutL.velocity * 0.065, -0.24, 0.24) * (1.0 - gripLock);
    const wristRollVelR =
      THREE.MathUtils.clamp(-this._spArmOutR.velocity * 0.065, -0.24, 0.24) * (1.0 - gripLock);

    bones.handL.rotation.set(
      wristLagL + hookWristPitch,
      hookWristYaw,
      wristHangZ + wristRollVelL
    );
    bones.handR.rotation.set(
      wristLagR + hookWristPitch + stakeWristPitch,
      -hookWristYaw,
      -wristHangZ + wristRollVelR
    );

    // =========================================================================
    // D. SOLVE ANALYTIC 2-BONE LEG IK & UPDATE NOMAD RIG CLOTH / SKIRT
    // =========================================================================
    const leftThighPitch = this._solveLegIK(
      'L',
      this._vFootLocalL,
      this._vFootNormalL,
      0,
      pelvisRoll,
      lRollPitch
    );
    const rightThighPitch = this._solveLegIK(
      'R',
      this._vFootLocalR,
      this._vFootNormalR,
      0,
      pelvisRoll,
      rRollPitch
    );

    const mp = this._rigMotionParams;
    mp.windDir.copy(this._state.windDirection);
    mp.windStrength = this._state.windStrength;
    mp.speed = planarSpeed;
    mp.turnRate = this._turnRate;
    mp.sliding = this._sliding;
    mp.leftThighPitch = leftThighPitch;
    mp.rightThighPitch = rightThighPitch;
    mp.getGroundHeight = this._state.getDisplacedSandHeight;
    mp.groundY = this._pos.y;

    this._rig.update(dt, mp);
  }

  _updateFootprints(dt) {
    let dirty = false;
    for (let i = 0; i < FOOTPRINT_POOL; i++) {
      const life = this._fpLife[i];
      if (life <= 0) continue;
      const age = this._fpAge[i] + dt;
      this._fpAge[i] = age;
      dirty = true;

      if (age >= life) {
        this._fpLife[i] = 0;
        this._m4.makeScale(0, 0, 0);
        this._fpMesh.setMatrixAt(i, this._m4);
        continue;
      }

      const u = age / life;
      const scaleFade = u < 0.45 ? 1.0 : 1.0 - (u - 0.45) / 0.55;
      const i3 = i * 3;
      const i4 = i * 4;
      this._vTmpA.set(this._fpPos[i3], this._fpPos[i3 + 1], this._fpPos[i3 + 2]);
      this._qA.set(this._fpQuat[i4], this._fpQuat[i4 + 1], this._fpQuat[i4 + 2], this._fpQuat[i4 + 3]);
      this._vScale.set(scaleFade, 1.0, scaleFade);
      this._m4.compose(this._vTmpA, this._qA, this._vScale);
      this._fpMesh.setMatrixAt(i, this._m4);
    }
    if (dirty) {
      this._fpMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _updateDust(dt) {
    const camQ = this._state.cameraQuaternion;
    const wind = this._state.windDirection;
    let dirty = false;

    for (let i = 0; i < DUST_POOL; i++) {
      const life = this._dustLife[i];
      if (life <= 0) continue;
      const age = this._dustAge[i] + dt;
      this._dustAge[i] = age;
      dirty = true;

      if (age >= life) {
        this._dustLife[i] = 0;
        this._m4.makeScale(0, 0, 0);
        this._dustMesh.setMatrixAt(i, this._m4);
        continue;
      }

      const u = age / life;
      const i3 = i * 3;
      const damp = Math.exp(-2.4 * dt);
      this._dustVel[i3] = this._dustVel[i3] * damp + wind.x * 1.6 * dt;
      this._dustVel[i3 + 1] -= 3.8 * dt;
      this._dustVel[i3 + 2] = this._dustVel[i3 + 2] * damp + wind.z * 1.6 * dt;

      let px = this._dustPos[i3] + this._dustVel[i3] * dt;
      let py = this._dustPos[i3 + 1] + this._dustVel[i3 + 1] * dt;
      let pz = this._dustPos[i3 + 2] + this._dustVel[i3 + 2] * dt;
      const gy = this._state.getDisplacedSandHeight(px, pz) + 0.04;
      if (py < gy) {
        py = gy;
        this._dustVel[i3 + 1] = 0;
      }
      this._dustPos[i3] = px;
      this._dustPos[i3 + 1] = py;
      this._dustPos[i3 + 2] = pz;
      this._dustSpin[i] += dt * 1.25;

      const env = Math.sin(u * Math.PI) * (1.0 - u * 0.35);
      const s = this._dustSize[i] * (0.65 + u * 1.45) * Math.max(0.001, env);
      this._vTmpA.set(px, py, pz);
      this._qB.setFromAxisAngle(this._vZ, this._dustSpin[i]);
      this._qA.copy(camQ).multiply(this._qB);
      this._vScale.set(s, s * 0.85, 1.0);
      this._m4.compose(this._vTmpA, this._qA, this._vScale);
      this._dustMesh.setMatrixAt(i, this._m4);
    }

    if (dirty) {
      this._dustMesh.instanceMatrix.needsUpdate = true;
    }
  }

  _syncState(planarSpeed = 0, wantSprint = false) {
    const st = this._state;
    st.nomadPosition.copy(this._pos);
    st.nomadVelocity.copy(this._vel);
    st.nomadForward.set(-Math.sin(this._yaw), 0, -Math.cos(this._yaw));
    st.nomadSpeed = planarSpeed;
    st.nomadYaw = this._yaw;
    st.nomadGrounded = this._grounded;
    st.driftStepActive = this._driftStepActive;
    st.seismicSignature = THREE.MathUtils.clamp(this._seismic, 0, 1);
    st.nomadSliding = this._sliding;
    st.nomadSlideIntensity = this._sliding
      ? THREE.MathUtils.clamp(planarSpeed / 11.5, 0.15, 1.0)
      : 0;

    if (this._rig && this._rig.sockets) {
      this._rig.sockets.leftHand.getWorldPosition(st.nomadHandLeft);
      this._rig.sockets.rightHand.getWorldPosition(st.nomadHandRight);
    }

    if (this._stakeAction === 'PLANT') {
      st.nomadState = 'PLANT_STAKE';
    } else if (this._stakeAction === 'RETRIEVE') {
      st.nomadState = 'RETRIEVE_STAKE';
    } else if (this._jumpPhase === 'HEAVY_LAND') {
      st.nomadState = 'HEAVY_LAND';
    } else if (!this._grounded || this._jumpPhase === 'ANTICIPATION') {
      st.nomadState = 'JUMP';
    } else if (this._sliding) {
      st.nomadState = 'SLIDE';
    } else if (this._braking) {
      st.nomadState = 'BRAKE';
    } else if (this._driftStepActive) {
      st.nomadState = 'DRIFT_STEP';
    } else if (planarSpeed > 3.5 || (wantSprint && planarSpeed > 2.0)) {
      st.nomadState = 'SPRINT';
    } else if (planarSpeed > 0.28) {
      st.nomadState = 'WALK';
    } else {
      st.nomadState = 'IDLE';
    }
  }

  dispose() {
    if (this._worldStake) {
      this._scene.remove(this._worldStake.group);
      this._worldStake.dispose();
      this._worldStake = null;
    }
    if (this._rippleMesh) {
      this._scene.remove(this._rippleMesh);
      this._rippleGeo?.dispose();
      this._rippleMat?.dispose();
    }
    if (this._fpMesh) {
      this._scene.remove(this._fpMesh);
      this._fpGeo?.dispose();
      this._fpMat?.dispose();
      this._fpTex?.dispose();
    }
    if (this._dustMesh) {
      this._scene.remove(this._dustMesh);
      this._dustGeo?.dispose();
      this._dustMat?.dispose();
      this._dustTex?.dispose();
    }
  }
}
