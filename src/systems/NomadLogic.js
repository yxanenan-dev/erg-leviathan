import * as THREE from 'three';

const FOOTPRINT_POOL = 96;
const DUST_POOL = 180;

/**
 * Dedicated irregular non-repeating Drift-Step timing table (seconds).
 * Completely independent from regular Walk/Sprint gait phase so zero periodic
 * seismic rhythm ever emerges while gliding low across the sand.
 */
const DRIFT_STEP_DURATIONS = [0.34, 0.62, 0.28, 0.56, 0.41, 0.68];
const DRIFT_STEP_ARCS = [0.022, 0.042, 0.018, 0.038, 0.026, 0.045];
const DRIFT_STEP_LIFTS = [0.026, 0.036, 0.022, 0.034, 0.028, 0.035];
const DRIFT_STEP_LEADS = [0.18, 0.27, 0.16, 0.25, 0.2, 0.28];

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

    // Hybrid Distance-Driven Gait State
    this._gaitPhase = 0.0;
    this._prevGaitPhase = 0.0;
    this._moveBlend = 0.0;
    this._sprintBlend = 0.0;
    this._footL = createFootState();
    this._footR = createFootState();

    // Wander-Style Hard Braking Skid State
    this._braking = false;
    this._prevBraking = false;
    this._brakeTimer = 0;
    this._brakeDuration = 0.28;
    this._brakeSide = -1; // -1 = left boot braces forward, +1 = right boot braces forward
    this._brakeBlend = 0;
    this._brakeSprayAccum = 0;
    this._brakeDir = new THREE.Vector3(0, 0, -1);

    // Dedicated Arhythmic [C] Drift-Step Stealth State (independent of gaitPhase!)
    this._driftStepActive = false;
    this._driftPatternIdx = 0;
    this._driftTimer = 0;
    this._driftNextSide = -1;
    this._seismic = 0;

    // Weighty 4-Phase Wander Jump State ('NONE' | 'ANTICIPATION' | 'ASCENT' | 'DESCENT' | 'LANDING')
    this._jumpPhase = 'NONE';
    this._jumpPhaseTime = 0;
    this._jumpLeadSide = -1;
    this._landingArmDip = 0;

    // Dune-slope sliding state
    this._sliding = false;
    this._prevSliding = false;
    this._slideBlend = 0;
    this._slideSprayAccum = 0;
    this._slideSide = 1;

    // Interactive Gear states
    this._scaleHooksDrawn = false;
    this._hooksBlend = 0;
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
    this._spPelvisYaw = new Spring1D(165, 22, 0);
    this._spSpinePitch = new Spring1D(135, 19, -0.03);
    this._spSpineRoll = new Spring1D(135, 19, 0);
    this._spSpineYaw = new Spring1D(155, 20, 0);
    this._spHeadYaw = new Spring1D(110, 17, 0);
    this._spShoulderElevL = new Spring1D(150, 20, 0);
    this._spShoulderElevR = new Spring1D(150, 20, 0);
    this._spShoulderProL = new Spring1D(155, 20, 0);
    this._spShoulderProR = new Spring1D(155, 20, 0);
    this._spArmL = new Spring1D(145, 17, 0);
    this._spArmR = new Spring1D(145, 17, 0);
    this._spArmOutL = new Spring1D(130, 18, -0.06);
    this._spArmOutR = new Spring1D(130, 18, 0.06);
    this._spArmYawL = new Spring1D(135, 18, 0);
    this._spArmYawR = new Spring1D(135, 18, 0);
    this._spElbowL = new Spring1D(165, 19, 0.2);
    this._spElbowR = new Spring1D(165, 19, 0.2);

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

    this._gaitPhase = 0;
    this._prevGaitPhase = 0;
    this._moveBlend = 0;
    this._sprintBlend = 0;

    this._braking = false;
    this._prevBraking = false;
    this._brakeTimer = 0;
    this._brakeBlend = 0;
    this._brakeSprayAccum = 0;

    this._jumpPhase = 'NONE';
    this._jumpPhaseTime = 0;
    this._landingArmDip = 0;

    this._driftStepActive = false;
    this._driftPatternIdx = 0;
    this._driftTimer = 0;
    this._driftNextSide = -1;
    this._seismic = 0;

    this._sliding = false;
    this._prevSliding = false;
    this._slideBlend = 0;
    this._slideSprayAccum = 0;

    this._scaleHooksDrawn = false;
    this._hooksBlend = 0;
    this._stakeAction = null;
    this._prevStakeAction = null;
    this._stakeActionTime = 0;

    // Reset all second-order springs cleanly
    this._spPelvisDrop.reset(0.01);
    this._spPelvisSwayX.reset(0);
    this._spPelvisRoll.reset(0);
    this._spPelvisYaw.reset(0);
    this._spSpinePitch.reset(-0.03);
    this._spSpineRoll.reset(0);
    this._spSpineYaw.reset(0);
    this._spHeadYaw.reset(0);
    this._spShoulderElevL.reset(0);
    this._spShoulderElevR.reset(0);
    this._spShoulderProL.reset(0);
    this._spShoulderProR.reset(0);
    this._spArmL.reset(0);
    this._spArmR.reset(0);
    this._spArmOutL.reset(-0.06);
    this._spArmOutR.reset(0.06);
    this._spArmYawL.reset(0);
    this._spArmYawR.reset(0);
    this._spElbowL.reset(0.2);
    this._spElbowR.reset(0.2);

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
    const mag = Math.min(1.6, Math.max(0.55, impactSpeed / 7.5));
    const count = 14;
    const gy = this._pos.y + 0.06;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2.0 + (Math.random() - 0.5) * 0.25;
      const out = (1.15 + Math.random() * 1.45) * mag;
      this._spawnDust(
        this._pos.x + Math.cos(ang) * 0.22,
        gy,
        this._pos.z + Math.sin(ang) * 0.22,
        Math.cos(ang) * out,
        (0.75 + Math.random() * 0.95) * mag,
        Math.sin(ang) * out,
        (0.32 + Math.random() * 0.24) * mag,
        0.65 + Math.random() * 0.45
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

    const hx = pelvis.position.x + hipOff.x;
    const hy = pelvis.position.y + hipOff.y;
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

    // Clinical anatomical limits allowing full 115-125 deg sprint heel-kick & athletic leaps
    const kneeFlex = softLimit(rawKneeFlex, 4 * DEG2RAD, 134 * DEG2RAD);
    const rawThighPitch = basePitch + hipOffset - pelvisPitch;
    const thighPitch = softLimit(rawThighPitch, -28 * DEG2RAD, 118 * DEG2RAD);
    const thighRoll = softLimit(hipRoll - pelvisRoll, -16 * DEG2RAD, 20 * DEG2RAD);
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
      this._driftTimer = 0.05;
      if (this._driftStepActive) {
        this._braking = false;
        this._snapFeetToCurrentStance(-0.135, 0.135, 0.06, -0.06);
      }
      this._events.emit('nomad:driftStepToggle', { active: this._driftStepActive });
    }

    if (this._input.consumeJustPressed('hook') && !this._stakeAction) {
      this._scaleHooksDrawn = !this._scaleHooksDrawn;
      const newHookState = this._scaleHooksDrawn ? 'DUAL_HAND_READY' : 'BELT_STOWED';
      this._state.scaleHooksState = newHookState;
      this._rig.setScaleHooksState(newHookState);
      this._events.emit('nomad:hooksToggle', { drawn: this._scaleHooksDrawn });
    }

    if (
      this._input.consumeJustPressed('stake') &&
      this._grounded &&
      !this._stakeAction &&
      !this._sliding &&
      !this._braking &&
      this._jumpPhase !== 'ANTICIPATION'
    ) {
      if (this._state.pulseStakeState === 'BACK_MOUNTED') {
        this._stakeAction = 'PLANT';
        this._stakeActionTime = 0;
        this._stakeHandSwitched = false;
        this._stakeWorldSwitched = false;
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

    // Uphill effort factor [0..1] when climbing desert dunes
    const uphillDot = Math.max(0, -downhillDot);
    const targetUphill =
      this._grounded && !this._sliding && (hasMoveInput || horizSpeed > 0.4)
        ? uphillDot * THREE.MathUtils.clamp((slopeAngle - 0.05) / 0.32, 0, 1)
        : 0;
    this._uphillEffort += (targetUphill - this._uphillEffort) * (1.0 - Math.exp(-7.5 * safeDt));

    // Check Dune-Slope Sliding Trigger & Continuation
    if (this._grounded && !this._stakeAction && this._jumpPhase !== 'ANTICIPATION') {
      if (!this._sliding) {
        const autoSlide = slopeAngle > 0.26 && horizSpeed > 3.2 && downhillDot > 0.35;
        const manualSlide = wantCrouchSlide && slopeAngle > 0.145 && downhillDot > 0.15;
        if (autoSlide || manualSlide) {
          this._sliding = true;
          this._braking = false;
          this._driftStepActive = false;
          this._state.driftStepActive = false;
          this._slideSide = moveR < -0.1 ? -1 : 1;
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

    // Check Wander-Style Hard Braking Skid Trigger (releasing input or >125 deg reversal above 4.0 m/s)
    if (
      this._grounded &&
      !this._sliding &&
      !this._stakeAction &&
      !this._driftStepActive &&
      !this._braking &&
      this._jumpPhase !== 'ANTICIPATION' &&
      horizSpeed > 4.0
    ) {
      const velDirX = this._vel.x / horizSpeed;
      const velDirZ = this._vel.z / horizSpeed;
      const reverseDot = hasMoveInput
        ? velDirX * this._vMoveWish.x + velDirZ * this._vMoveWish.z
        : -1.0;
      // cos(125 deg) = -0.5736
      if (!hasMoveInput || reverseDot < -0.5736) {
        this._braking = true;
        this._brakeTimer = 0;
        this._brakeSprayAccum = 0;
        this._brakeSide = this._gaitPhase < 0.5 ? -1 : 1;
        this._brakeDir.set(velDirX, 0, velDirZ);
        // Immediate sand-spray burst from bracing lead boot
        const bx = this._pos.x + velDirX * 0.36;
        const bz = this._pos.z + velDirZ * 0.36;
        this._emitBrakeSpray(bx, bz, velDirX, velDirZ, horizSpeed);
        this._events.emit('nomad:footstep', { intensity: 0.92, sprint: true });
        this._spPelvisDrop.velocity += 1.45;
        this._spSpinePitch.velocity += 1.65;
        this._seismic = Math.min(1.0, this._seismic + 0.24);
      }
    }

    if (this._stakeAction) {
      const damp = Math.exp(-12.0 * safeDt);
      this._vel.x *= damp;
      this._vel.z *= damp;
      this._turnRate = 0;
      this._updateStakeAction(safeDt);
    } else if (this._sliding) {
      const slideAccel = Math.sin(slopeAngle) * 18.5;
      this._vel.x += this._vSlopeDown.x * slideAccel * safeDt;
      this._vel.z += this._vSlopeDown.z * slideAccel * safeDt;

      if (hasMoveInput) {
        this._vel.x += this._vMoveWish.x * 7.2 * safeDt;
        this._vel.z += this._vMoveWish.z * 7.2 * safeDt;
      }

      const slideDrag = Math.exp(-1.15 * safeDt);
      this._vel.x *= slideDrag;
      this._vel.z *= slideDrag;

      const spd = Math.hypot(this._vel.x, this._vel.z);
      if (spd > 13.2) {
        const sc = 13.2 / spd;
        this._vel.x *= sc;
        this._vel.z *= sc;
      }

      if (spd > 0.6) {
        const targetYaw = Math.atan2(-this._vel.x, -this._vel.z);
        this._rotateYawToward(targetYaw, 7.5 * safeDt);
      }

      this._slideSprayAccum += safeDt * (18 + spd * 2.4);
      while (this._slideSprayAccum >= 1.0) {
        this._slideSprayAccum -= 1.0;
        const sideJitter = (Math.random() - 0.5) * 0.42;
        const rightX = Math.cos(this._yaw);
        const rightZ = -Math.sin(this._yaw);
        const sx = this._pos.x + rightX * sideJitter - (this._vel.x / Math.max(1, spd)) * 0.25;
        const sz = this._pos.z + rightZ * sideJitter - (this._vel.z / Math.max(1, spd)) * 0.25;
        const sy = this._state.getDisplacedSandHeight(sx, sz) + 0.06;
        this._spawnDust(
          sx,
          sy,
          sz,
          -this._vel.x * 0.34 + rightX * sideJitter * 3.8 + (Math.random() - 0.5) * 1.1,
          0.9 + Math.random() * 1.45 + spd * 0.08,
          -this._vel.z * 0.34 + rightZ * sideJitter * 3.8 + (Math.random() - 0.5) * 1.1,
          0.32 + Math.random() * 0.36,
          0.55 + Math.random() * 0.45
        );
      }
    } else if (this._braking) {
      this._brakeTimer += safeDt;
      // Gritty sand skid deceleration over 0.28s
      const brakeDrag = Math.exp(-9.2 * safeDt);
      this._vel.x *= brakeDrag;
      this._vel.z *= brakeDrag;

      // Keep Nomad facing along skid momentum while bracing, then allow slight twist toward reversal
      const skidYaw = Math.atan2(-this._brakeDir.x, -this._brakeDir.z);
      this._rotateYawToward(skidYaw, 5.0 * safeDt);

      // Continuous gritty sand spray from the bracing front boot
      if (this._brakeTimer < 0.22 && horizSpeed > 0.8) {
        this._brakeSprayAccum += safeDt * 18.0;
        while (this._brakeSprayAccum >= 1.0) {
          this._brakeSprayAccum -= 1.0;
          const bx = this._pos.x + this._brakeDir.x * 0.36;
          const bz = this._pos.z + this._brakeDir.z * 0.36;
          this._emitBrakeSpray(bx, bz, this._brakeDir.x, this._brakeDir.z, horizSpeed);
        }
      }

      if (this._brakeTimer >= this._brakeDuration || !this._grounded) {
        this._braking = false;
      }
    } else {
      // True Human Speeds: Walk 1.85 m/s, Drift-Step 1.55 m/s, Sprint 5.85 m/s (scaled down uphill!)
      const uphillScale = 1.0 - 0.28 * this._uphillEffort;
      const baseSpeed = this._driftStepActive ? 1.55 : wantSprint ? 5.85 : 1.85;
      const maxSpeed = baseSpeed * uphillScale;
      // Smooth ~0.32s ramp from idle to full sprint with weighty momentum
      const accel = this._grounded
        ? this._driftStepActive
          ? 7.5
          : wantSprint
            ? 8.8
            : 8.2
        : 4.5;

      if (hasMoveInput) {
        const targetVx = this._vMoveWish.x * maxSpeed;
        const targetVz = this._vMoveWish.z * maxSpeed;
        const blend = 1.0 - Math.exp(-accel * safeDt);
        this._vel.x += (targetVx - this._vel.x) * blend;
        this._vel.z += (targetVz - this._vel.z) * blend;

        const targetYaw = Math.atan2(-this._vMoveWish.x, -this._vMoveWish.z);
        const turnSpeed = wantSprint ? 6.4 : this._driftStepActive ? 6.8 : 7.6;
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
        this._emitFootstepBurst(this._pos.x, this._pos.z, 0.95, false);
        this._events.emit('nomad:jump');
      }
    } else if (this._jumpPhase === 'LANDING') {
      this._jumpPhaseTime += safeDt;
      if (this._jumpPhaseTime >= 0.3) {
        this._jumpPhase = 'NONE';
      }
    }

    // Decay reactive landing arm balance dip
    this._landingArmDip *= Math.exp(-7.2 * safeDt);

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
        this._vel.y = -1.2;
        this._jumpPhase = 'DESCENT';
        this._jumpPhaseTime = 0;
      } else {
        this._pos.y = newGroundY;
        this._vel.y = 0;
      }
    } else {
      this._airTime += safeDt;
      this._jumpPhaseTime += safeDt;
      this._vel.y -= 18.8 * safeDt;
      this._pos.y += this._vel.y * safeDt;

      if (this._vel.y <= 0.5 && this._jumpPhase !== 'DESCENT') {
        this._jumpPhase = 'DESCENT';
        this._jumpPhaseTime = 0;
      }

      if (this._pos.y <= newGroundY) {
        const impactSpeed = Math.abs(this._vel.y);
        this._pos.y = newGroundY;
        this._vel.y = 0;
        this._grounded = true;
        this._jumpPhase = 'LANDING';
        this._jumpPhaseTime = 0;

        this._snapFeetToCurrentStance(-0.13, 0.13, 0.08, -0.06);

        // Heavy velocity-scaled Wander sand landing absorption!
        const impactNorm = THREE.MathUtils.clamp(impactSpeed / 8.0, 0.4, 1.45);
        this._spPelvisDrop.velocity += 2.75 * impactNorm;
        this._spSpinePitch.velocity -= 2.85 * impactNorm;
        this._landingArmDip = Math.min(1.0, impactNorm * 0.92);

        this._emitLandingRing(impactSpeed);
        this._seismic = Math.min(1.0, this._seismic + Math.min(0.45, impactSpeed * 0.045));
        this._events.emit('nomad:landed', { impactSpeed });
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
    this._updateLocomotionAndPose(safeDt, planarSpeed, wantSprint);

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
      if (t >= 0.22 && !this._stakeHandSwitched) {
        this._stakeHandSwitched = true;
        this._state.pulseStakeState = 'IN_HAND';
        this._rig.setPulseStakeState('IN_HAND');
      }
      if (t >= 0.62 && !this._stakeWorldSwitched) {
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
          this._worldStake.glowMat.emissiveIntensity = 2.4;
        }
        this._worldStakePulseTimer = 0.25;
        this._triggerStakeThump();
        this._events.emit('nomad:stakePlant');
        this._emitFootstepBurst(sx, sz, 1.0, false);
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

    const stanceW = THREE.MathUtils.lerp(0.12, 0.106, sb) + this._hooksBlend * 0.022;
    const plantFwd = THREE.MathUtils.lerp(0.4, 0.46, sb) * (1.0 - 0.12 * up);
    const toeOffFwd = THREE.MathUtils.lerp(-0.4, -0.48, sb) * (1.0 - 0.08 * up);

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

      // Spawn footprint, sand puff, footstep audio & seismic pulse on real touchdown!
      this._spawnFootprint(px, pz, this._yaw, sideSign);
      const intensity = 0.42 + sb * 0.56;
      this._emitFootstepBurst(px, pz, intensity, false);
      this._events.emit('nomad:footstep', {
        intensity: 0.46 + sb * 0.48,
        sprint: sb > 0.38,
      });
      this._spPelvisDrop.velocity += 0.28 + sb * 0.85;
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
   * Dedicated Arhythmic [C] Drift-Step stealth foot controller (completely independent of gaitPhase!).
   * Uses the irregular timing sequence [0.34, 0.62, 0.28, 0.56, 0.41, 0.68]s with wide angled
   * sand-gliding arcs (max lift ~0.035m) and soft drag puffs.
   */
  _updateDriftStepFeet(dt, planarSpeed, rightX, rightZ, fwdX, fwdZ) {
    const dirX = planarSpeed > 0.2 ? this._vel.x / planarSpeed : fwdX;
    const dirZ = planarSpeed > 0.2 ? this._vel.z / planarSpeed : fwdZ;

    // Advance irregular step trigger timer when moving in Drift-Step
    if (planarSpeed > 0.22) {
      this._driftTimer -= dt;
      if (this._driftTimer <= 0 && !this._footL.isDriftMoving && !this._footR.isDriftMoving) {
        const idx = this._driftPatternIdx;
        this._driftPatternIdx = (this._driftPatternIdx + 1) % DRIFT_STEP_DURATIONS.length;

        const dur = DRIFT_STEP_DURATIONS[idx];
        const lift = DRIFT_STEP_LIFTS[idx];
        const arc = DRIFT_STEP_ARCS[idx];
        const lead = DRIFT_STEP_LEADS[idx];

        const side = this._driftNextSide;
        this._driftNextSide = -side;
        const foot = side < 0 ? this._footL : this._footR;

        foot.isDriftMoving = true;
        foot.driftProgress = 0;
        foot.driftDuration = dur * 0.76; // glide takes ~76%, irregular micro-pause fills remainder
        foot.driftLift = lift;
        foot.driftArc = arc;
        foot.driftScuffEmitted = false;
        foot.stepStartWorld.copy(foot.plantedWorld);

        const futureX = this._pos.x + this._vel.x * foot.driftDuration;
        const futureZ = this._pos.z + this._vel.z * foot.driftDuration;
        const tx = futureX + rightX * (side * 0.142) + dirX * lead;
        const tz = futureZ + rightZ * (side * 0.142) + dirZ * lead;
        const ty = this._state.getDisplacedSandHeight(tx, tz);
        foot.stepTargetWorld.set(tx, ty, tz);

        // Next step waits the irregular table duration (no rhythmic cadence!)
        this._driftTimer = dur;
      }
    }

    for (const side of [-1, 1]) {
      const foot = side < 0 ? this._footL : this._footR;
      if (!foot.isDriftMoving) {
        // Keep stance boot anchored cleanly on sand (gentle max-reach guard)
        const idealX = this._pos.x + rightX * (side * 0.138);
        const idealZ = this._pos.z + rightZ * (side * 0.138);
        const lx = foot.plantedWorld.x - idealX;
        const lz = foot.plantedWorld.z - idealZ;
        const d = Math.hypot(lx, lz);
        if (d > 0.4) {
          foot.plantedWorld.x = idealX + (lx / d) * 0.4;
          foot.plantedWorld.z = idealZ + (lz / d) * 0.4;
        }
        foot.plantedWorld.y = this._state.getDisplacedSandHeight(
          foot.plantedWorld.x,
          foot.plantedWorld.z
        );
        this._state.getSandNormal(foot.plantedWorld.x, foot.plantedWorld.z, foot.plantedNormal);
        foot.stepCurrentWorld.copy(foot.plantedWorld);
        foot.stepNormal.copy(foot.plantedNormal);
        foot.footRollPitch *= Math.exp(-12.0 * dt);
      } else {
        foot.driftProgress = Math.min(1.0, foot.driftProgress + dt / Math.max(0.14, foot.driftDuration));
        const p = foot.driftProgress;
        const s = p * p * (3.0 - 2.0 * p);

        // Wide outward sand-skimming curve
        const outArc = Math.sin(p * Math.PI) * foot.driftArc * side;
        const cx = THREE.MathUtils.lerp(foot.stepStartWorld.x, foot.stepTargetWorld.x, s) + rightX * outArc;
        const cz = THREE.MathUtils.lerp(foot.stepStartWorld.z, foot.stepTargetWorld.z, s) + rightZ * outArc;
        const groundY = this._state.getDisplacedSandHeight(cx, cz);
        const liftY = Math.sin(p * Math.PI) * foot.driftLift;

        foot.stepCurrentWorld.set(cx, groundY + liftY, cz);
        this._state.getSandNormal(cx, cz, foot.stepNormal);
        foot.footRollPitch = Math.sin(p * Math.PI * 2.0) * 0.05;

        if (!foot.driftScuffEmitted && p >= 0.48) {
          foot.driftScuffEmitted = true;
          this._emitFootstepBurst(cx, cz, 0.2, true);
        }

        if (p >= 1.0) {
          foot.isDriftMoving = false;
          foot.plantedWorld.set(cx, groundY, cz);
          this._state.getSandNormal(cx, cz, foot.plantedNormal);
          foot.stepCurrentWorld.copy(foot.plantedWorld);
          foot.stepNormal.copy(foot.plantedNormal);
          this._spawnFootprint(cx, cz, this._yaw, side);
          this._emitFootstepBurst(cx, cz, 0.22, true);
          this._events.emit('nomad:driftScuff', { intensity: 0.45 });
          this._spPelvisDrop.velocity += 0.12;
        }
      }
    }
  }

  _updateLocomotionAndPose(dt, planarSpeed, wantSprint) {
    const bones = this._rig.bones;
    const cfg = this._rig.ikConfig;

    this._rig.root.position.copy(this._pos);
    this._rig.root.rotation.set(0, this._yaw, 0);
    this._qYaw.setFromAxisAngle(this._vUp, this._yaw);
    this._qInvYaw.copy(this._qYaw).invert();

    const mb = this._moveBlend;
    const sb = this._sprintBlend;
    const up = this._uphillEffort;
    const speedNorm = Math.min(1.0, planarSpeed / 5.85);

    const rightX = Math.cos(this._yaw);
    const rightZ = -Math.sin(this._yaw);
    const fwdX = -Math.sin(this._yaw);
    const fwdZ = -Math.cos(this._yaw);

    let lRollPitch = 0;
    let rRollPitch = 0;

    let targetPelvisDrop = 0.01;
    let targetPelvisSwayX = 0;
    let targetPelvisRoll = 0;
    let targetPelvisYaw = 0;
    let targetSpinePitch = -0.03;
    let targetSpineRoll = 0;
    let targetSpineYaw = 0;

    let kneelAmount = 0;
    let stakeReachBack = 0;
    let stakeDriveDown = 0;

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

      targetPelvisDrop = 0.015 + kneelAmount * 0.35;
      targetSpinePitch = -0.04 - kneelAmount * 0.34 - stakeDriveDown * 0.14;
      targetSpineYaw = stakeReachBack * 0.28 - stakeDriveDown * 0.14;
    } else if (!this._grounded) {
      // Weighty Wander Forward-Driving Chasm Leap (lead knee drives up-forward, trail leg extends straight back-down!)
      const isLeadL = this._jumpLeadSide < 0;
      const takeoffExt = Math.max(0, 1.0 - this._airTime / 0.08);
      const descBlend = THREE.MathUtils.smoothstep(-this._vel.y, -0.5, 4.0);

      const leadFwd = THREE.MathUtils.lerp(0.24, 0.11, descBlend) * (1.0 - takeoffExt * 0.65);
      const leadLift = THREE.MathUtils.lerp(0.32, 0.07, descBlend) * (1.0 - takeoffExt * 0.8);
      const leadRoll = THREE.MathUtils.lerp(0.16, -0.14, descBlend);

      const trailFwd = THREE.MathUtils.lerp(-0.34, -0.11, descBlend);
      const trailLift = THREE.MathUtils.lerp(0.08, 0.04, descBlend) * (1.0 - takeoffExt * 0.6);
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
      // Athletic Dune-Slope Surfing Stance
      const slb = this._slideBlend;
      const side = this._slideSide;
      const lFwd = 0.23 * slb;
      const rFwd = -0.21 * slb;
      const lx = this._pos.x - rightX * 0.155 + fwdX * lFwd;
      const lz = this._pos.z - rightZ * 0.155 + fwdZ * lFwd;
      const rx = this._pos.x + rightX * 0.155 + fwdX * rFwd;
      const rz = this._pos.z + rightZ * 0.155 + fwdZ * rFwd;

      this._vFootWorldL.set(lx, this._state.getDisplacedSandHeight(lx, lz) + cfg.footHeight, lz);
      this._vFootWorldR.set(rx, this._state.getDisplacedSandHeight(rx, rz) + cfg.footHeight, rz);
      this._state.getSandNormal(lx, lz, this._vFootNormalL);
      this._state.getSandNormal(rx, rz, this._vFootNormalR);

      targetPelvisDrop = 0.02 + 0.24 * slb;
      targetSpinePitch = -0.04 - 0.22 * slb;
      targetSpineYaw = side * 0.48 * slb;
      targetSpineRoll = -side * 0.09 * slb;
      targetPelvisYaw = side * 0.34 * slb;
    } else if (this._braking) {
      // WANDER-STYLE HARD SAND-BRAKING SKID PLANT!
      // Lead boot braces forward (+0.36m), trailing foot anchors back (-0.28m), pelvis drops ~0.16m, torso leans back (+0.14 rad)!
      const isLeftLead = this._brakeSide < 0;
      const lFwd = isLeftLead ? 0.36 : -0.28;
      const rFwd = isLeftLead ? -0.28 : 0.36;
      const lx = this._pos.x - rightX * 0.145 + fwdX * lFwd;
      const lz = this._pos.z - rightZ * 0.145 + fwdZ * lFwd;
      const rx = this._pos.x + rightX * 0.145 + fwdX * rFwd;
      const rz = this._pos.z + rightZ * 0.145 + fwdZ * rFwd;

      this._vFootWorldL.set(lx, this._state.getDisplacedSandHeight(lx, lz) + cfg.footHeight, lz);
      this._vFootWorldR.set(rx, this._state.getDisplacedSandHeight(rx, rz) + cfg.footHeight, rz);
      this._state.getSandNormal(lx, lz, this._vFootNormalL);
      this._state.getSandNormal(rx, rz, this._vFootNormalR);
      lRollPitch = isLeftLead ? -0.26 : 0.18;
      rRollPitch = isLeftLead ? 0.18 : -0.26;

      targetPelvisDrop = 0.16;
      targetSpinePitch = 0.14; // Leaning BACK against sand momentum!
      targetPelvisYaw = this._brakeSide * 0.22;
      targetSpineYaw = -this._brakeSide * 0.18;
      targetSpineRoll = -this._brakeSide * 0.07;
    } else if (this._driftStepActive) {
      // DEDICATED ARHYTHMIC [C] DRIFT-STEP LOW SAND-GLIDING STEALTH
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

      const strideDeltaZ = this._vFootLocalL.z - this._vFootLocalR.z;
      const lMove = this._footL.isDriftMoving ? Math.sin(this._footL.driftProgress * Math.PI) : 0;
      const rMove = this._footR.isDriftMoving ? Math.sin(this._footR.driftProgress * Math.PI) : 0;
      const weightSign = lMove - rMove;

      if (this._jumpPhase === 'ANTICIPATION') {
        const antT = Math.min(1.0, this._jumpPhaseTime / 0.055);
        targetPelvisDrop = 0.17 + 0.08 * antT;
        targetSpinePitch = -0.26 - 0.14 * antT;
      } else {
        targetPelvisDrop = 0.172 - Math.max(lMove, rMove) * 0.01;
        targetPelvisSwayX = weightSign * 0.012;
        targetPelvisRoll = weightSign * 0.014;
        targetPelvisYaw = THREE.MathUtils.clamp(strideDeltaZ * 0.22, -0.1, 0.1);
        targetSpineYaw = -targetPelvisYaw * 0.9;
        targetSpinePitch = -0.26 - up * 0.14;
        targetSpineRoll = THREE.MathUtils.clamp(-this._angVelSmooth * 0.028, -0.11, 0.11);
      }
    } else {
      // HYBRID DISTANCE-DRIVEN BIOMECHANICAL GAIT (Idle / Walk / Sprint / Jump Launch)
      const strideLength = THREE.MathUtils.lerp(1.76, 3.32, sb) * (1.0 - 0.14 * up);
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
        // AUTHENTIC DUAL-MODE VERTICAL PELVIS PHYSICS:
        // - Walk (Inverted Pendulum): HIGHEST at mid-stance (+0.032m rise), LOWEST at double-support crossing (-0.022m dip)
        // - Sprint (Spring-Mass Pogo): LOWEST at mid-stance absorption (-0.065m), HIGHEST in flight apex (+0.058m)!
        const walkDrop = 0.044 + Math.cos(this._gaitPhase * Math.PI * 4.0) * 0.027;
        const sprintDrop =
          0.088 + Math.sin((this._gaitPhase * 2.0 - 0.05) * Math.PI * 2.0) * 0.062;
        const activeDrop = THREE.MathUtils.lerp(walkDrop, sprintDrop, sb);

        targetPelvisDrop =
          THREE.MathUtils.lerp(0.01, activeDrop, mb) +
          this._hooksBlend * (1.0 - mb * 0.5) * 0.042 +
          up * 0.035;

        // Grounded lateral weight transfer (strictly <= 0.018m, zero catwalk sway!)
        // Shifts gently toward Left (-X) during L mid-stance (gaitPhase ~ 0.25) and Right (+X) during R mid-stance (~ 0.75)
        const lateralWave = -Math.sin(this._gaitPhase * Math.PI * 2.0);
        const swayAmp = THREE.MathUtils.lerp(0.015, 0.009, sb) * mb;
        targetPelvisSwayX = lateralWave * swayAmp;
        targetPelvisRoll = lateralWave * THREE.MathUtils.lerp(0.018, 0.012, sb) * mb;

        // Pelvis yaw drives smoothly with stride phase; countered cleanly by upper spine & living shoulders!
        const strideWave = Math.cos(this._gaitPhase * Math.PI * 2.0); // +1 when L forward, -1 when R forward
        const pelvisYawAmp = THREE.MathUtils.lerp(0.09, 0.145, sb) * mb;
        targetPelvisYaw = strideWave * pelvisYawAmp;
        // Counter-twist: ~+-10 deg walk, ~+-16 deg sprint across torso + shoulders
        targetSpineYaw = -strideWave * THREE.MathUtils.lerp(0.15, 0.25, sb) * mb;

        // Forward chest lean: Wander walk (~8 deg), athletic sprint (~21 deg), deeper uphill lean & acceleration lean-in!
        const accelLean = THREE.MathUtils.clamp(-this._fwdAccelSmooth * 0.016, -0.14, 0.1);
        targetSpinePitch =
          -(0.03 + 0.115 * mb + 0.22 * sb + up * 0.2 + this._hooksBlend * 0.06) + accelLean;

        // Weighty turn banking into curves
        targetSpineRoll = THREE.MathUtils.clamp(
          -this._angVelSmooth * 0.042 * (0.2 + speedNorm * 0.8),
          -0.2,
          0.2
        );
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
    // B. STEP SECOND-ORDER SPRINGS & ANIMATE SPINE, HEAD & LIVING SHOULDERS
    // =========================================================================
    const rawPelvisDrop = this._spPelvisDrop.step(targetPelvisDrop + slopeFootDrop, dt);
    const pelvisDrop = THREE.MathUtils.clamp(rawPelvisDrop, -0.02, 0.38);
    this._spPelvisDrop.value = pelvisDrop;
    const pelvisSwayX = THREE.MathUtils.clamp(
      this._spPelvisSwayX.step(targetPelvisSwayX, dt),
      -0.018,
      0.018
    );
    const pelvisRoll = this._spPelvisRoll.step(targetPelvisRoll, dt);
    const pelvisYaw = this._spPelvisYaw.step(targetPelvisYaw, dt);
    const spinePitch = this._spSpinePitch.step(targetSpinePitch, dt);
    const spineRoll = this._spSpineRoll.step(targetSpineRoll, dt);
    const spineYaw = this._spSpineYaw.step(targetSpineYaw, dt);

    const pelvisY = cfg.pelvisRestY - pelvisDrop;
    bones.pelvis.position.set(pelvisSwayX, pelvisY, 0);
    bones.pelvis.rotation.set(0, pelvisYaw, pelvisRoll);

    const breath = Math.sin(this._breathTime * 1.85) * (0.013 + speedNorm * 0.012);
    bones.spineLower.rotation.set(
      spinePitch * 0.44,
      spineYaw * 0.42,
      spineRoll * 0.48 - pelvisRoll * 0.45
    );
    bones.spineUpper.rotation.set(
      spinePitch * 0.56 + breath,
      spineYaw * 0.58,
      spineRoll * 0.52 - pelvisRoll * 0.35
    );

    // Calm, level head stabilization + subtle look-ahead into turns
    const headLookTarget =
      THREE.MathUtils.clamp(this._angVelSmooth * 0.072, -0.28, 0.28) +
      Math.sin(this._breathTime * 0.55) * 0.03 * (1.0 - speedNorm);
    const headYawSmooth = this._spHeadYaw.step(headLookTarget, dt);

    bones.neck.rotation.set(
      -spinePitch * 0.38,
      -spineYaw * 0.32 + headYawSmooth * 0.35,
      -spineRoll * 0.35
    );
    bones.head.rotation.set(
      -spinePitch * 0.48 - breath * 0.7,
      -spineYaw * 0.48 + headYawSmooth * 0.65,
      -spineRoll * 0.45
    );

    // =========================================================================
    // C. WANDER-STYLE ATHLETIC ARMS, INWARD SPRINT DRIVE & LIVING SHOULDERS
    // =========================================================================
    this._vFootLocalL.copy(this._vFootWorldL).sub(this._pos).applyQuaternion(this._qInvYaw);
    this._vFootLocalR.copy(this._vFootWorldR).sub(this._pos).applyQuaternion(this._qInvYaw);

    // Smooth opposing sagittal arm swing driven by gait phase (Walk relaxed pendulum -> Sprint forceful pump)
    const phaseArmWave = Math.cos(this._gaitPhase * Math.PI * 2.0); // +1 when L foot forward -> R arm forward!
    const driftSwing = THREE.MathUtils.clamp((this._vFootLocalR.z - this._vFootLocalL.z) * 0.9, -0.4, 0.4);
    const armAmp = THREE.MathUtils.lerp(0.42, 0.86, sb) * mb;
    let targetArmL = this._driftStepActive ? -driftSwing + 0.14 : -phaseArmWave * armAmp + sb * 0.08 * mb;
    let targetArmR = this._driftStepActive ? driftSwing + 0.14 : phaseArmWave * armAmp + sb * 0.08 * mb;

    // Arms hang close to torso at idle (~+-0.06 rad) & stay athletic during walk/sprint
    let targetArmOutL = -0.06 - sb * 0.035 * mb;
    let targetArmOutR = 0.06 + sb * 0.035 * mb;

    // CRITICAL HUMAN RUNNING BIOMECHANICS: Sprint arms angle INWARD toward sternum on forward drive!
    const inDriveL = Math.max(0, targetArmL);
    const inDriveR = Math.max(0, targetArmR);
    let targetArmYawL = -(0.04 + sb * (0.2 + inDriveL * 0.24)) * mb;
    let targetArmYawR = (0.04 + sb * (0.2 + inDriveR * 0.24)) * mb;

    // Walk: ~18 deg backswing -> ~42 deg forward swing; Sprint: purposeful 85-105 deg pumping!
    const walkElbowL = 0.22 + mb * (0.1 + inDriveL * 0.46);
    const walkElbowR = 0.22 + mb * (0.1 + inDriveR * 0.46);
    const sprintElbowL = 1.32 + inDriveL * 0.34;
    const sprintElbowR = 1.32 + inDriveR * 0.34;
    let targetElbowL = THREE.MathUtils.lerp(walkElbowL, sprintElbowL, sb * mb);
    let targetElbowR = THREE.MathUtils.lerp(walkElbowR, sprintElbowR, sb * mb);

    // Living shoulder targets (protraction, elevation, counter-twist)
    let targetShElevL = breath * 1.1 + sb * 0.045 * mb;
    let targetShElevR = breath * 1.1 + sb * 0.045 * mb;
    let targetShProL = targetArmL * (0.14 + sb * 0.08);
    let targetShProR = targetArmR * (0.14 + sb * 0.08);

    // Drift-Step low stealth balance arms (elbows slightly out for low crouch stability)
    if (this._driftStepActive && this._grounded && !this._sliding && !this._stakeAction) {
      targetArmOutL = -0.145;
      targetArmOutR = 0.145;
      targetArmYawL = -0.14;
      targetArmYawR = 0.14;
      targetElbowL = 0.56;
      targetElbowR = 0.56;
      targetShElevL = 0.03;
      targetShElevR = 0.03;
    }

    // Wander-Style Hard Sand-Braking Skid Balance Arms (arms open +-0.32 rad, shoulders elevated!)
    if (this._brakeBlend > 0.01) {
      const bb = this._brakeBlend;
      targetArmL = THREE.MathUtils.lerp(targetArmL, this._brakeSide < 0 ? 0.34 : -0.18, bb);
      targetArmR = THREE.MathUtils.lerp(targetArmR, this._brakeSide < 0 ? -0.18 : 0.34, bb);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.32, bb);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.32, bb);
      targetArmYawL = THREE.MathUtils.lerp(targetArmYawL, -0.1, bb);
      targetArmYawR = THREE.MathUtils.lerp(targetArmYawR, 0.1, bb);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, 0.68, bb);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, 0.68, bb);
      targetShElevL = THREE.MathUtils.lerp(targetShElevL, 0.1, bb);
      targetShElevR = THREE.MathUtils.lerp(targetShElevR, 0.1, bb);
    }

    // Weighty Wander Jump & Landing Arms
    if (this._jumpPhase === 'ANTICIPATION') {
      targetArmL = -0.52;
      targetArmR = -0.52;
      targetArmOutL = -0.1;
      targetArmOutR = 0.1;
      targetElbowL = 0.52;
      targetElbowR = 0.52;
      targetShElevL = -0.04;
      targetShElevR = -0.04;
    } else if (!this._grounded) {
      const descBlend = THREE.MathUtils.smoothstep(-this._vel.y, -0.4, 3.8);
      const isLeadL = this._jumpLeadSide < 0;
      // Forward/upward athletic leap reach on ascent -> open balance on descent
      targetArmL = THREE.MathUtils.lerp(isLeadL ? 0.56 : 0.88, 0.24, descBlend);
      targetArmR = THREE.MathUtils.lerp(isLeadL ? 0.88 : 0.56, 0.24, descBlend);
      targetArmOutL = THREE.MathUtils.lerp(-0.16, -0.26, descBlend);
      targetArmOutR = THREE.MathUtils.lerp(0.16, 0.26, descBlend);
      targetArmYawL = -0.14;
      targetArmYawR = 0.14;
      targetElbowL = THREE.MathUtils.lerp(1.12, 0.58, descBlend);
      targetElbowR = THREE.MathUtils.lerp(1.12, 0.58, descBlend);
      targetShElevL = THREE.MathUtils.lerp(0.11, 0.06, descBlend);
      targetShElevR = THREE.MathUtils.lerp(0.11, 0.06, descBlend);
    } else if (this._landingArmDip > 0.02) {
      // Heavy Wander landing recovery: arms briefly drop outward/down toward sand for balance!
      const ld = this._landingArmDip;
      targetArmL = THREE.MathUtils.lerp(targetArmL, 0.22, ld);
      targetArmR = THREE.MathUtils.lerp(targetArmR, 0.22, ld);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.26, ld);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.26, ld);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, 0.48, ld);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, 0.48, ld);
      targetShElevL = THREE.MathUtils.lerp(targetShElevL, 0.07, ld);
      targetShElevR = THREE.MathUtils.lerp(targetShElevR, 0.07, ld);
    }

    // Contact-Rigged [F] ScaleHooks Dual-Hand Ready Guard (elbows tight at waist, forward claw angle)
    if (this._hooksBlend > 0.01) {
      const hb = this._hooksBlend;
      targetArmL = THREE.MathUtils.lerp(targetArmL, 0.26 - phaseArmWave * 0.18 * mb, hb);
      targetArmR = THREE.MathUtils.lerp(targetArmR, 0.26 + phaseArmWave * 0.18 * mb, hb);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.105, hb);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.105, hb);
      targetArmYawL = THREE.MathUtils.lerp(targetArmYawL, -0.18, hb);
      targetArmYawR = THREE.MathUtils.lerp(targetArmYawR, 0.18, hb);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, 1.08, hb);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, 1.08, hb);
    }

    // Dune-Sliding athletic counterbalance arms
    if (this._slideBlend > 0.01) {
      const slb = this._slideBlend;
      targetArmL = THREE.MathUtils.lerp(targetArmL, 0.24, slb);
      targetArmR = THREE.MathUtils.lerp(targetArmR, -0.12, slb);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.34, slb);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.3, slb);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, 0.68, slb);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, 0.62, slb);
    }

    // Override arms during [E] PulseStake kneeling plant / retrieve
    if (this._stakeAction) {
      targetArmL = 0.28 * kneelAmount;
      targetArmOutL = -0.11;
      targetArmYawL = -0.12;
      targetElbowL = 0.64 * kneelAmount;

      targetArmR = 0.22 * kneelAmount + stakeReachBack * 2.05 + stakeDriveDown * 0.78;
      targetArmOutR = 0.1 + stakeReachBack * 0.16 - stakeDriveDown * 0.08;
      targetArmYawR = 0.12;
      targetElbowR = 0.32 + stakeReachBack * 1.1 + stakeDriveDown * 0.45;
    }

    const shElevL = THREE.MathUtils.clamp(this._spShoulderElevL.step(targetShElevL, dt), -0.06, 0.14);
    const shElevR = THREE.MathUtils.clamp(this._spShoulderElevR.step(targetShElevR, dt), -0.06, 0.14);
    const shProL = THREE.MathUtils.clamp(this._spShoulderProL.step(targetShProL, dt), -0.18, 0.22);
    const shProR = THREE.MathUtils.clamp(this._spShoulderProR.step(targetShProR, dt), -0.18, 0.22);

    const armL = softLimit(this._spArmL.step(targetArmL, dt), -58 * DEG2RAD, 150 * DEG2RAD);
    const armR = softLimit(this._spArmR.step(targetArmR, dt), -58 * DEG2RAD, 150 * DEG2RAD);
    const armOutL = this._spArmOutL.step(targetArmOutL, dt);
    const armOutR = this._spArmOutR.step(targetArmOutR, dt);
    const armYawL = this._spArmYawL.step(targetArmYawL, dt);
    const armYawR = this._spArmYawR.step(targetArmYawR, dt);

    // Delayed natural forearm follow-through behind upper-arm swing velocity
    const elbowL = softLimit(
      this._spElbowL.step(targetElbowL + Math.max(0, this._spArmL.velocity * 0.042), dt),
      10 * DEG2RAD,
      135 * DEG2RAD
    );
    const elbowR = softLimit(
      this._spElbowR.step(targetElbowR + Math.max(0, this._spArmR.velocity * 0.042), dt),
      10 * DEG2RAD,
      135 * DEG2RAD
    );

    // Animate living shoulders (protraction/retraction Y, elevation Z, sympathetic pitch X)
    bones.shoulderL.rotation.set(shProL * 0.45, shProL, -shElevL);
    bones.shoulderR.rotation.set(shProR * 0.45, -shProR, shElevR);

    bones.upperArmL.rotation.set(armL, armYawL, armOutL);
    bones.upperArmR.rotation.set(armR, armYawR, armOutR);

    // Slight inward sternum-directed forearm cant during sprint pumping
    const sprintForearmCant = 0.04 + sb * 0.13 * mb * (1.0 - this._hooksBlend);
    bones.forearmL.rotation.set(elbowL, 0, sprintForearmCant);
    bones.forearmR.rotation.set(elbowR, 0, -sprintForearmCant);

    // Subtle contact-aligned wrist orientation
    const hookWristPitch = -0.18 * this._hooksBlend;
    const hookWristYaw = 0.22 * this._hooksBlend;
    const stakeWristPitch = this._stakeAction ? -0.24 * stakeDriveDown : 0;
    bones.handL.rotation.set(hookWristPitch, hookWristYaw, 0.05);
    bones.handR.rotation.set(hookWristPitch + stakeWristPitch, -hookWristYaw, -0.05);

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
