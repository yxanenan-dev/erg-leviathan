import * as THREE from 'three';

const FOOTPRINT_POOL = 96;
const DUST_POOL = 180;

/**
 * Non-repeating asymmetrical arhythmic Drift-Step cadence table.
 * Grounded low sand-skimming stealth: short drag -> long soft glide -> brief pause
 * so zero periodic seismic beat emerges while staying tightly within reach.
 */
const DRIFT_PATTERN = [
  { thresh: 0.14, dur: 0.24, arc: 0.018, pause: 0.05 },
  { thresh: 0.27, dur: 0.44, arc: 0.032, pause: 0.18 },
  { thresh: 0.16, dur: 0.28, arc: 0.02, pause: 0.22 },
  { thresh: 0.25, dur: 0.38, arc: 0.036, pause: 0.06 },
  { thresh: 0.15, dur: 0.23, arc: 0.016, pause: 0.14 },
  { thresh: 0.28, dur: 0.46, arc: 0.03, pause: 0.2 },
  { thresh: 0.19, dur: 0.31, arc: 0.024, pause: 0.05 },
  { thresh: 0.24, dur: 0.36, arc: 0.034, pause: 0.24 },
  { thresh: 0.15, dur: 0.26, arc: 0.018, pause: 0.08 },
];

const DEG2RAD = Math.PI / 180;

/**
 * Soft anatomical joint limit helper (from threejs-character-animation/assets/locomotion/limits.js).
 * Eases smoothly into clinical joint boundaries over `softRad` (default ~4 deg) so joints never snap.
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
 * Substeps internally when dt > 12ms so response stays stable across 30/60/120/240 Hz.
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
    isStepping: false,
    stepProgress: 1.0,
    stepDuration: 0.3,
    stepLiftHeight: 0.1,
    stepLateralArc: 0.0,
    isDriftStep: false,
    driftScuffEmitted: false,
    plantedYaw: 0,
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
 * True Procedural Locomotion Engine for the Nomad Wayfarer (Zero-GC):
 * - World-space foot locking & velocity-predictive stepping (zero ice-skating on dunes)
 * - Asymmetric parabolic step arcs with uphill clearance & heel-strike -> flat -> toe-off roll
 * - Second-order damped spring dynamics for pelvis weight shift, Trendelenburg hip drop,
 *   acceleration/braking spine lean, turn banking, counter-rotation, head look-ahead & arm lag
 * - Unmistakable arhythmic [C] Drift-Step sand-gliding stealth gait draining seismic signature
 * - Expressive 4-phase [Space] Jump (anticipation dip -> launch/tuck -> apex/reach -> cushioned land)
 * - Seamless Dune-Slope Sliding, [E] PulseStake plant/retrieve, [F] ScaleHooks, pooled VFX
 */
export class NomadLogic {
  constructor() {
    this._scene = null;
    this._state = null;
    this._events = null;
    this._input = null;
    this._rig = null;

    // Kinematics
    this._pos = new THREE.Vector3(0, 0, 4);
    this._vel = new THREE.Vector3(0, 0, 0);
    this._prevVel = new THREE.Vector3(0, 0, 0);
    this._fwdAccelSmooth = 0;
    this._yaw = 0; // 0 = facing -Z
    this._turnRate = 0;
    this._angVelSmooth = 0;
    this._grounded = true;
    this._airTime = 0;

    // World-space Foot-Locking & Stepping State
    this._footL = createFootState();
    this._footR = createFootState();
    this._lastSteppedSide = 1; // -1 = L, +1 = R
    this._feetInitialized = false;

    // Arhythmic Drift-Step Stealth State
    this._driftStepActive = false;
    this._driftPatternIdx = 0;
    this._driftPauseTimer = 0;
    this._driftSideBias = 1;
    this._seismic = 0;

    // Expressive 4-Phase Jump State ('NONE' | 'ANTICIPATION' | 'ASCENT' | 'DESCENT' | 'LANDING')
    this._jumpPhase = 'NONE';
    this._jumpPhaseTime = 0;
    this._jumpLeadSide = -1; // -1 = left knee drives up, +1 = right knee drives up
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

    // Pre-allocated Second-Order Springs (stoic weight, momentum, zero GC!)
    this._spPelvisDrop = new Spring1D(190, 24, 0.026);
    this._spPelvisSwayX = new Spring1D(140, 21, 0);
    this._spPelvisRoll = new Spring1D(155, 22, 0);
    this._spPelvisYaw = new Spring1D(160, 22, 0);
    this._spSpinePitch = new Spring1D(145, 20, -0.03);
    this._spSpineRoll = new Spring1D(135, 19, 0);
    this._spSpineYaw = new Spring1D(150, 20, 0);
    this._spHeadYaw = new Spring1D(110, 17, 0);
    this._spArmL = new Spring1D(145, 18, 0);
    this._spArmR = new Spring1D(145, 18, 0);
    this._spArmOutL = new Spring1D(130, 19, -0.06);
    this._spArmOutR = new Spring1D(130, 19, 0.06);
    this._spArmYawL = new Spring1D(135, 19, 0);
    this._spArmYawR = new Spring1D(135, 19, 0);
    this._spElbowL = new Spring1D(165, 20, 0.18);
    this._spElbowR = new Spring1D(165, 20, 0.18);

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
   * Atomically locks both feet onto the exact sand surface at the Nomad's current stance
   * (solid parallel athletic stance width ~0.23m — zero midline crossing or pop!).
   */
  _snapFeetToCurrentStance(lLat = -0.116, rLat = 0.116, lFwd = 0.03, rFwd = -0.025) {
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
    this._footL.isStepping = false;
    this._footL.stepProgress = 1.0;
    this._footL.plantedYaw = this._yaw;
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
    this._footR.isStepping = false;
    this._footR.stepProgress = 1.0;
    this._footR.plantedYaw = this._yaw;
    this._footR.footRollPitch = 0;

    this._feetInitialized = true;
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

    this._jumpPhase = 'NONE';
    this._jumpPhaseTime = 0;
    this._landingArmDip = 0;

    this._driftStepActive = false;
    this._driftPatternIdx = 0;
    this._driftPauseTimer = 0;
    this._driftSideBias = 1;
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
    this._spPelvisDrop.reset(0.026);
    this._spPelvisSwayX.reset(0);
    this._spPelvisRoll.reset(0);
    this._spPelvisYaw.reset(0);
    this._spSpinePitch.reset(-0.03);
    this._spSpineRoll.reset(0);
    this._spSpineYaw.reset(0);
    this._spHeadYaw.reset(0);
    this._spArmL.reset(0);
    this._spArmR.reset(0);
    this._spArmOutL.reset(-0.06);
    this._spArmOutR.reset(0.06);
    this._spArmYawL.reset(0);
    this._spArmYawR.reset(0);
    this._spElbowL.reset(0.18);
    this._spElbowR.reset(0.18);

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
   * (from threejs-character-animation/assets/locomotion/limits.js — zero hyperextension, zero GC).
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

    // Enforce solid parallel leg tracks: foot target never crosses midline into opposite leg!
    const safeFootX =
      sideSign < 0
        ? Math.min(-0.082, footLocalTarget.x)
        : Math.max(0.082, footLocalTarget.x);

    const dx = safeFootX - hx;
    const dy = footLocalTarget.y - hy;
    const dz = footLocalTarget.z - hz;

    const L1 = cfg.thighLen;
    const L2 = cfg.shinLen;
    // Keep a minimum athletic micro-bend (never hyperextend to a rigid straight rod!)
    const maxReach = L1 + L2 - 0.012;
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

    // Apply soft anatomical joint limits (CDC/AAOS clinical bounds from limits.js)
    const kneeFlex = softLimit(rawKneeFlex, 5 * DEG2RAD, 134 * DEG2RAD);
    const rawThighPitch = basePitch + hipOffset - pelvisPitch;
    const thighPitch = softLimit(rawThighPitch, -24 * DEG2RAD, 118 * DEG2RAD);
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
    const anklePitch = softLimit(rawAnklePitch, -46 * DEG2RAD, 28 * DEG2RAD);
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

    // 1. Gear & Mode Toggles
    if (this._input.consumeJustPressed('driftStep') && !this._stakeAction) {
      this._driftStepActive = !this._driftStepActive;
      this._state.driftStepActive = this._driftStepActive;
      this._driftPauseTimer = 0;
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

    // 3. Movement Input & Kinematics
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

    // Check Dune-Slope Sliding Trigger & Continuation
    const horizSpeed = Math.hypot(this._vel.x, this._vel.z);
    const downhillDot =
      slopeHorizLen > 0.01 && horizSpeed > 0.25
        ? (this._vel.x * this._vSlopeDown.x + this._vel.z * this._vSlopeDown.z) / horizSpeed
        : hasMoveInput
          ? this._vMoveWish.dot(this._vSlopeDown)
          : 0;

    if (this._grounded && !this._stakeAction && this._jumpPhase !== 'ANTICIPATION') {
      if (!this._sliding) {
        const autoSlide = slopeAngle > 0.26 && horizSpeed > 3.2 && downhillDot > 0.35;
        const manualSlide = wantCrouchSlide && slopeAngle > 0.145 && downhillDot > 0.15;
        if (autoSlide || manualSlide) {
          this._sliding = true;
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
    } else {
      // Heavy, deliberate desert-wanderer walk (~3.45 m/s), grounded stealth Drift-Step (~2.15 m/s), athletic sprint (~7.45 m/s)
      const maxSpeed = this._driftStepActive ? 2.15 : wantSprint ? 7.45 : 3.45;
      const accel = this._grounded ? (this._driftStepActive ? 9.5 : 14.5) : 5.2;

      if (hasMoveInput) {
        const targetVx = this._vMoveWish.x * maxSpeed;
        const targetVz = this._vMoveWish.z * maxSpeed;
        const blend = 1.0 - Math.exp(-accel * safeDt);
        this._vel.x += (targetVx - this._vel.x) * blend;
        this._vel.z += (targetVz - this._vel.z) * blend;

        const targetYaw = Math.atan2(-this._vMoveWish.x, -this._vMoveWish.z);
        this._rotateYawToward(targetYaw, (wantSprint ? 10.5 : 8.8) * safeDt);
      } else {
        const stopRate = this._grounded ? 12.0 : 1.4;
        const damp = Math.exp(-stopRate * safeDt);
        this._vel.x *= damp;
        this._vel.z *= damp;
        this._turnRate *= Math.exp(-10.0 * safeDt);
      }
    }

    // 4. Physical 4-Phase Jump State Machine (Crisp 0.06s Takeoff Push -> Athletic Ascent -> Descent -> Heavy Cushioned Landing)
    if (
      wantJump &&
      this._grounded &&
      !this._stakeAction &&
      this._jumpPhase !== 'ANTICIPATION'
    ) {
      this._jumpPhase = 'ANTICIPATION';
      this._jumpPhaseTime = 0;
      this._sliding = false;
      // Lead knee drives from whichever foot is currently trailing
      const fwdX = -Math.sin(this._yaw);
      const fwdZ = -Math.cos(this._yaw);
      const lRel = (this._footL.plantedWorld.x - this._pos.x) * fwdX + (this._footL.plantedWorld.z - this._pos.z) * fwdZ;
      const rRel = (this._footR.plantedWorld.x - this._pos.x) * fwdX + (this._footR.plantedWorld.z - this._pos.z) * fwdZ;
      this._jumpLeadSide = lRel <= rRel ? -1 : 1;
      // Crisp brief crouch push impulse
      this._spPelvisDrop.velocity += 1.65;
    }

    if (this._jumpPhase === 'ANTICIPATION') {
      this._jumpPhaseTime += safeDt;
      if (this._jumpPhaseTime >= 0.06) {
        // Launch!
        this._grounded = false;
        this._sliding = false;
        this._vel.y = 6.75;
        this._airTime = 0;
        this._jumpPhase = 'ASCENT';
        this._jumpPhaseTime = 0;
        this._spPelvisDrop.velocity = -2.2;
        this._emitFootstepBurst(this._pos.x, this._pos.z, 0.95, false);
        this._events.emit('nomad:jump');
      }
    } else if (this._jumpPhase === 'LANDING') {
      this._jumpPhaseTime += safeDt;
      if (this._jumpPhaseTime >= 0.28) {
        this._jumpPhase = 'NONE';
      }
    }

    // Decay reactive landing arm balance dip
    this._landingArmDip *= Math.exp(-8.5 * safeDt);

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

      if (this._vel.y <= 0.6 && this._jumpPhase !== 'DESCENT') {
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

        // Lock both feet cleanly on parallel landing tracks (zero post-landing foot slide!)
        this._snapFeetToCurrentStance(-0.125, 0.125, 0.05, -0.04);

        // Heavy cushioned knee-flex sand landing absorption via second-order springs!
        const impactNorm = THREE.MathUtils.clamp(impactSpeed / 8.5, 0.35, 1.35);
        this._spPelvisDrop.velocity += 2.35 * impactNorm;
        this._spSpinePitch.velocity -= 2.4 * impactNorm;
        this._landingArmDip = Math.min(1.0, impactNorm * 0.8);

        this._emitLandingRing(impactSpeed);
        this._seismic = Math.min(1.0, this._seismic + Math.min(0.45, impactSpeed * 0.045));
        this._events.emit('nomad:landed', { impactSpeed });
      }
    }

    // Re-lock feet seamlessly upon exiting slide or stake kneel (zero slide/pop!)
    if ((this._prevSliding && !this._sliding) || (this._prevStakeAction && !this._stakeAction)) {
      this._snapFeetToCurrentStance();
    }

    // Measure smooth local forward acceleration & angular velocity for inertial body lean/banking
    const fwdX = -Math.sin(this._yaw);
    const fwdZ = -Math.cos(this._yaw);
    const rawFwdAccel = THREE.MathUtils.clamp(
      ((this._vel.x - this._prevVel.x) * fwdX + (this._vel.z - this._prevVel.z) * fwdZ) / safeDt,
      -18,
      18
    );
    this._fwdAccelSmooth += (rawFwdAccel - this._fwdAccelSmooth) * (1.0 - Math.exp(-10.0 * safeDt));

    const rawAngVel = THREE.MathUtils.clamp(this._turnRate / safeDt, -7.5, 7.5);
    this._angVelSmooth += (rawAngVel - this._angVelSmooth) * (1.0 - Math.exp(-12.0 * safeDt));

    // 6. Update World-Planted PulseStake & Smooth Mode Blends
    this._updateWorldPulseStake(safeDt);

    const planarSpeed = Math.hypot(this._vel.x, this._vel.z);
    const targetSlideBlend = this._sliding ? 1.0 : 0.0;
    this._slideBlend += (targetSlideBlend - this._slideBlend) * (1.0 - Math.exp(-10.0 * safeDt));
    const targetHooksBlend = this._scaleHooksDrawn ? 1.0 : 0.0;
    this._hooksBlend += (targetHooksBlend - this._hooksBlend) * (1.0 - Math.exp(-11.0 * safeDt));

    // 7. World-Space Foot-Locking, Second-Order Springs, 2-Bone IK & Cloth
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
    if (this._grounded && !this._sliding && !this._stakeAction && planarSpeed > 0.3) {
      if (this._driftStepActive) {
        // Arhythmic Drift-Step actively drains seismic vibration near 0.0!
        const target = this._state.pulseStakeActive ? 0.26 : 0.015;
        this._seismic += (target - this._seismic) * (1.0 - Math.exp(-3.8 * dt));
      } else {
        const sustain = wantSprint ? 0.88 : 0.42;
        const rate = wantSprint ? 2.2 : 1.05;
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
   * Computes a grounded, parallel-track velocity-predicted world landing point on the dune surface.
   * Keeps stride compact (~0.38-0.44m walk), parallel (never crossing midline), and strictly
   * inside natural anatomical reach so knees bend naturally without scissor splits.
   */
  _beginFootStep(foot, sideSign, planarSpeed, walkNorm, sprintNorm, isSettle) {
    const rightX = Math.cos(this._yaw);
    const rightZ = -Math.sin(this._yaw);
    const fwdX = -Math.sin(this._yaw);
    const fwdZ = -Math.cos(this._yaw);

    const isDrift = this._driftStepActive && !isSettle && planarSpeed > 0.22;
    let dur = 0.25;
    let landingLead = 0.0;
    let lateralArc = 0.0;
    // Solid grounded athletic stance width (~0.23m hip spacing; slightly wider in Drift-Step/Hooks)
    const stanceW = isDrift
      ? 0.132
      : 0.116 + sprintNorm * 0.006 + this._hooksBlend * 0.022;

    if (isDrift) {
      const pat = DRIFT_PATTERN[this._driftPatternIdx];
      this._driftPatternIdx = (this._driftPatternIdx + 1) % DRIFT_PATTERN.length;
      this._driftPauseTimer = pat.pause;
      this._driftSideBias = sideSign;
      dur = THREE.MathUtils.clamp(pat.dur * 0.78, 0.18, 0.36);
      landingLead = THREE.MathUtils.clamp(planarSpeed * dur * 0.38, 0.08, 0.22);
      lateralArc = pat.arc;
    } else if (isSettle) {
      dur = 0.22;
      landingLead = 0;
    } else {
      // Measured, heavy desert-wanderer walk (~0.40m per step) -> athletic sprint (~0.56m per step)
      const stepSpan = THREE.MathUtils.lerp(0.42, 0.62, sprintNorm);
      dur = THREE.MathUtils.clamp(
        stepSpan / Math.max(1.4, planarSpeed),
        0.135,
        0.26
      );
      landingLead = THREE.MathUtils.clamp(stepSpan * 0.48, 0.12, 0.3);
    }

    const idleFwd = isSettle ? (sideSign < 0 ? 0.03 : -0.025) : 0;
    // Future body center at exact touchdown (p = 1.0)
    const futureX = this._pos.x + this._vel.x * dur;
    const futureZ = this._pos.z + this._vel.z * dur;
    const velDirX = planarSpeed > 0.2 ? this._vel.x / planarSpeed : fwdX;
    const velDirZ = planarSpeed > 0.2 ? this._vel.z / planarSpeed : fwdZ;

    let tx = futureX + velDirX * landingLead + rightX * (sideSign * stanceW) + fwdX * idleFwd;
    let tz = futureZ + velDirZ * landingLead + rightZ * (sideSign * stanceW) + fwdZ * idleFwd;

    // Enforce strict parallel-track corridor relative to future pelvis (zero midline crossing!)
    const relRight = (tx - futureX) * rightX + (tz - futureZ) * rightZ;
    const minSide = 0.095;
    if (sideSign < 0 && relRight > -minSide) {
      const fix = -minSide - relRight;
      tx += rightX * fix;
      tz += rightZ * fix;
    } else if (sideSign > 0 && relRight < minSide) {
      const fix = minSide - relRight;
      tx += rightX * fix;
      tz += rightZ * fix;
    }

    // Clamp forward/radial target tightly inside anatomical touchdown reach (<= 0.36m)
    const offX = tx - futureX;
    const offZ = tz - futureZ;
    const maxTouchdownReach = isDrift ? 0.28 : THREE.MathUtils.lerp(0.32, 0.38, sprintNorm);
    const offLen = Math.hypot(offX, offZ);
    if (offLen > maxTouchdownReach && offLen > 1e-4) {
      const sc = maxTouchdownReach / offLen;
      tx = futureX + offX * sc;
      tz = futureZ + offZ * sc;
    }

    const ty = this._state.getDisplacedSandHeight(tx, tz);
    const climbDelta = Math.max(0, ty - foot.plantedWorld.y);

    foot.isStepping = true;
    foot.stepProgress = 0;
    foot.stepDuration = dur;
    foot.isDriftStep = isDrift;
    foot.driftScuffEmitted = false;
    foot.stepLateralArc = lateralArc;
    foot.stepStartWorld.copy(foot.plantedWorld);
    foot.stepTargetWorld.set(tx, ty, tz);

    if (isDrift) {
      // Unmistakable low grounded sand-skim (~0.028-0.038m lift, zero hopping!)
      foot.stepLiftHeight = Math.min(0.038, 0.028 + climbDelta * 0.1);
    } else if (isSettle) {
      foot.stepLiftHeight = 0.055 + climbDelta * 0.25;
    } else {
      // Walk: low grounded ~0.08m clearance; Sprint: compact athletic ~0.18m knee drive
      foot.stepLiftHeight =
        THREE.MathUtils.lerp(0.078, 0.185, sprintNorm) * (0.55 + 0.45 * walkNorm) +
        climbDelta * 0.38;
    }

    this._lastSteppedSide = sideSign;
  }

  /**
   * Advances world-space foot-locking with strict <=0.42m lag clamp, parallel non-crossing tracks,
   * natural trailing knee-fold swing arcs, and exact touchdown footprint/dust events (zero GC).
   */
  _updateWorldSpaceFeet(dt, planarSpeed, walkNorm, sprintNorm, wantSprint) {
    if (!this._feetInitialized) {
      this._snapFeetToCurrentStance();
    }

    const rightX = Math.cos(this._yaw);
    const rightZ = -Math.sin(this._yaw);
    const fwdX = -Math.sin(this._yaw);
    const fwdZ = -Math.cos(this._yaw);

    if (this._driftPauseTimer > 0) {
      this._driftPauseTimer = Math.max(0, this._driftPauseTimer - dt);
    }

    const stanceW = this._driftStepActive
      ? 0.132
      : 0.116 + sprintNorm * 0.006 + this._hooksBlend * 0.024;
    const isIdle = planarSpeed < 0.2;
    const lIdleFwd = isIdle ? 0.03 + this._hooksBlend * 0.08 : 0;
    const rIdleFwd = isIdle ? -0.025 - this._hooksBlend * 0.08 : 0;

    // Ideal rest positions on parallel hip tracks
    const idealLX = this._pos.x - rightX * stanceW + fwdX * lIdleFwd;
    const idealLZ = this._pos.z - rightZ * stanceW + fwdZ * lIdleFwd;
    const idealRX = this._pos.x + rightX * stanceW + fwdX * rIdleFwd;
    const idealRZ = this._pos.z + rightZ * stanceW + fwdZ * rIdleFwd;

    const distL = Math.hypot(idealLX - this._footL.plantedWorld.x, idealLZ - this._footL.plantedWorld.z);
    const distR = Math.hypot(idealRX - this._footR.plantedWorld.x, idealRZ - this._footR.plantedWorld.z);
    const yawErrL = Math.abs(wrapAngle(this._yaw - this._footL.plantedYaw));
    const yawErrR = Math.abs(wrapAngle(this._yaw - this._footR.plantedYaw));

    // Compact grounded stride thresholds so feet always release before legs lock into scissors
    const driftPat = DRIFT_PATTERN[this._driftPatternIdx];
    const baseThresh = this._driftStepActive
      ? driftPat.thresh
      : isIdle
        ? 0.16
        : THREE.MathUtils.lerp(0.2, 0.28, sprintNorm);
    const yawThresh = isIdle ? 0.5 : 0.65;

    // One foot at a time in Walk/Drift-Step; controlled flight overlap in Sprint;
    // EMERGENCY RELEASE if any planted foot approaches the strict 0.39m lag ceiling!
    const allowSprintOverlap = sprintNorm > 0.35 && !this._driftStepActive;
    const overlapProgress = THREE.MathUtils.lerp(0.76, 0.52, sprintNorm);
    const urgentL = !this._footL.isStepping && distL > 0.38;
    const urgentR = !this._footR.isStepping && distR > 0.38;

    const canStepL =
      !this._footL.isStepping &&
      (urgentL || !this._footR.isStepping || (allowSprintOverlap && this._footR.stepProgress >= overlapProgress));
    const canStepR =
      !this._footR.isStepping &&
      (urgentR || !this._footL.isStepping || (allowSprintOverlap && this._footL.stepProgress >= overlapProgress));

    const driftReady = !this._driftStepActive || this._driftPauseTimer <= 0;

    const wantL = canStepL && (distL > (driftReady ? baseThresh : 0.32) || yawErrL > yawThresh || urgentL);
    const wantR = canStepR && (distR > (driftReady ? baseThresh : 0.32) || yawErrR > yawThresh || urgentR);

    if (wantL && wantR) {
      if (distL > distR + 0.015 || (Math.abs(distL - distR) <= 0.015 && this._lastSteppedSide > 0)) {
        this._beginFootStep(this._footL, -1, planarSpeed, walkNorm, sprintNorm, isIdle);
      } else {
        this._beginFootStep(this._footR, 1, planarSpeed, walkNorm, sprintNorm, isIdle);
      }
    } else if (wantL) {
      this._beginFootStep(this._footL, -1, planarSpeed, walkNorm, sprintNorm, isIdle);
    } else if (wantR) {
      this._beginFootStep(this._footR, 1, planarSpeed, walkNorm, sprintNorm, isIdle);
    }

    this._stepOrLockFoot(
      this._footL,
      -1,
      dt,
      planarSpeed,
      sprintNorm,
      wantSprint,
      rightX,
      rightZ,
      fwdX,
      fwdZ,
      idealLX,
      idealLZ
    );
    this._stepOrLockFoot(
      this._footR,
      1,
      dt,
      planarSpeed,
      sprintNorm,
      wantSprint,
      rightX,
      rightZ,
      fwdX,
      fwdZ,
      idealRX,
      idealRZ
    );
  }

  _stepOrLockFoot(
    foot,
    sideSign,
    dt,
    planarSpeed,
    sprintNorm,
    wantSprint,
    rightX,
    rightZ,
    fwdX,
    fwdZ,
    idealX,
    idealZ
  ) {
    if (!foot.isStepping) {
      // STANCE FOOT: locked in world XZ on sand, with strict <= 0.42m maximum lag clamp
      // so a foot can NEVER get tangled behind or yank the leg into a scissor split!
      const lagX = foot.plantedWorld.x - idealX;
      const lagZ = foot.plantedWorld.z - idealZ;
      const lagDistSq = lagX * lagX + lagZ * lagZ;
      const maxLag = 0.42;
      if (lagDistSq > maxLag * maxLag) {
        const sc = maxLag / Math.sqrt(lagDistSq);
        foot.plantedWorld.x = idealX + lagX * sc;
        foot.plantedWorld.z = idealZ + lagZ * sc;
        this._state.getSandNormal(foot.plantedWorld.x, foot.plantedWorld.z, foot.plantedNormal);
      }

      const curSandY = this._state.getDisplacedSandHeight(foot.plantedWorld.x, foot.plantedWorld.z);
      foot.plantedWorld.y = curSandY;
      foot.stepCurrentWorld.copy(foot.plantedWorld);
      foot.stepNormal.copy(foot.plantedNormal);

      // Subtle grounded heel-peel / toe-off roll as body advances over planted boot
      const relFwd =
        (foot.plantedWorld.x - this._pos.x) * fwdX + (foot.plantedWorld.z - this._pos.z) * fwdZ;
      const toeOff = relFwd < -0.07 ? THREE.MathUtils.clamp((-relFwd - 0.07) * 1.25, 0, 0.36) : 0;
      foot.footRollPitch += (toeOff - foot.footRollPitch) * (1.0 - Math.exp(-18.0 * dt));
      return;
    }

    // SWING FOOT: advance phase-local progress [0..1]
    foot.stepProgress = Math.min(1.0, foot.stepProgress + dt / Math.max(0.08, foot.stepDuration));
    const p = foot.stepProgress;

    // Early-swing target refinement (first 36%) relative to remaining future pelvis position
    if (p < 0.36 && planarSpeed > 0.3) {
      const stanceW = foot.isDriftStep ? 0.132 : 0.116 + sprintNorm * 0.006;
      const remainTime = (1.0 - p) * foot.stepDuration;
      const futureX = this._pos.x + this._vel.x * remainTime;
      const futureZ = this._pos.z + this._vel.z * remainTime;
      const velDirX = this._vel.x / planarSpeed;
      const velDirZ = this._vel.z / planarSpeed;
      const lead = foot.isDriftStep
        ? THREE.MathUtils.clamp(planarSpeed * foot.stepDuration * 0.38, 0.08, 0.22)
        : THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.42, 0.62, sprintNorm) * 0.48, 0.12, 0.3);

      let tx = futureX + velDirX * lead + rightX * (sideSign * stanceW);
      let tz = futureZ + velDirZ * lead + rightZ * (sideSign * stanceW);
      const ox = tx - futureX;
      const oz = tz - futureZ;
      const maxR = foot.isDriftStep ? 0.28 : THREE.MathUtils.lerp(0.32, 0.38, sprintNorm);
      const olen = Math.hypot(ox, oz);
      if (olen > maxR && olen > 1e-4) {
        tx = futureX + (ox / olen) * maxR;
        tz = futureZ + (oz / olen) * maxR;
      }
      const ty = this._state.getDisplacedSandHeight(tx, tz);
      const blendT = 1.0 - Math.exp(-12.0 * dt);
      foot.stepTargetWorld.x += (tx - foot.stepTargetWorld.x) * blendT;
      foot.stepTargetWorld.z += (tz - foot.stepTargetWorld.z) * blendT;
      foot.stepTargetWorld.y = ty;
    }

    // Smooth forward swing XZ curve with slight early trailing fold (ensures clear 35-45 deg trailing knee bend!)
    // Using a gently delayed S-curve early in swing lets the knee fold cleanly as the foot lifts off behind the hip.
    const s = p * p * (3.0 - 2.0 * p);
    const trailLag = foot.isDriftStep ? 0.0 : Math.sin(p * Math.PI) * (1.0 - p) * (0.065 + sprintNorm * 0.085);
    const arcOut = Math.sin(p * Math.PI) * foot.stepLateralArc * sideSign;
    const cx =
      THREE.MathUtils.lerp(foot.stepStartWorld.x, foot.stepTargetWorld.x, s) +
      rightX * arcOut -
      fwdX * trailLag;
    const cz =
      THREE.MathUtils.lerp(foot.stepStartWorld.z, foot.stepTargetWorld.z, s) +
      rightZ * arcOut -
      fwdZ * trailLag;

    // Asymmetric grounded vertical clearance arc (peaks around p ~ 0.38 for trailing knee bend, plants decisively)
    const uLift = Math.pow(p, 0.78);
    const liftY = Math.sin(uLift * Math.PI) * foot.stepLiftHeight;
    const pathGroundY = this._state.getDisplacedSandHeight(cx, cz);
    const baseLineY = THREE.MathUtils.lerp(foot.stepStartWorld.y, foot.stepTargetWorld.y, s);
    const cy = Math.max(baseLineY, pathGroundY) + liftY;

    foot.stepCurrentWorld.set(cx, cy, cz);
    this._state.getSandNormal(cx, cz, foot.stepNormal);

    // Emit soft sand-gliding scuff puff mid-glide during Drift-Step
    if (foot.isDriftStep && !foot.driftScuffEmitted && p >= 0.48) {
      foot.driftScuffEmitted = true;
      this._emitFootstepBurst(cx, cz, 0.22, true);
    }

    // Clinical Heel-Strike -> Flat-Stance -> Toe-Off ankle roll (staying cleanly inside limits.js)
    if (foot.isDriftStep) {
      foot.footRollPitch = Math.sin(p * Math.PI * 2.0) * 0.05;
    } else if (p < 0.26) {
      const k = 1.0 - p / 0.26;
      foot.footRollPitch = 0.28 * k; // Toe-off push behind hip
    } else if (p < 0.72) {
      const k = (p - 0.26) / 0.46;
      foot.footRollPitch = THREE.MathUtils.lerp(0.02, -0.2, k); // Mid-swing clearance
    } else {
      const k = (p - 0.72) / 0.28;
      foot.footRollPitch = -0.22 * Math.sin((1.0 - k * 0.6) * Math.PI * 0.5); // Grounded heel strike
    }

    // Exact Touchdown Event at p >= 1.0!
    if (p >= 1.0) {
      foot.isStepping = false;
      foot.plantedWorld.copy(foot.stepTargetWorld);
      foot.plantedWorld.y = this._state.getDisplacedSandHeight(
        foot.plantedWorld.x,
        foot.plantedWorld.z
      );
      this._state.getSandNormal(foot.plantedWorld.x, foot.plantedWorld.z, foot.plantedNormal);
      foot.stepCurrentWorld.copy(foot.plantedWorld);
      foot.stepNormal.copy(foot.plantedNormal);
      foot.plantedYaw = this._yaw;
      foot.footRollPitch = -0.05;

      this._spawnFootprint(foot.plantedWorld.x, foot.plantedWorld.z, this._yaw, sideSign);

      if (foot.isDriftStep) {
        this._emitFootstepBurst(foot.plantedWorld.x, foot.plantedWorld.z, 0.24, true);
        this._events.emit('nomad:driftScuff', { intensity: 0.48 });
        this._spPelvisDrop.velocity += 0.14;
      } else {
        const intensity = 0.45 + sprintNorm * 0.55;
        this._emitFootstepBurst(foot.plantedWorld.x, foot.plantedWorld.z, intensity, false);
        this._events.emit('nomad:footstep', {
          intensity: 0.48 + sprintNorm * 0.46,
          sprint: sprintNorm > 0.35,
        });
        // Heavy grounded foot-plant weight transfer impulse
        this._spPelvisDrop.velocity += 0.38 + sprintNorm * 0.72;
        this._seismic = Math.min(1.0, this._seismic + (wantSprint ? 0.23 : 0.1));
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

    const speedNorm = Math.min(1.0, planarSpeed / 7.45);
    const walkNorm = Math.min(1.0, planarSpeed / 3.45);
    const sprintNorm = THREE.MathUtils.clamp((planarSpeed - 3.6) / 3.6, 0, 1);

    const rightX = Math.cos(this._yaw);
    const rightZ = -Math.sin(this._yaw);
    const fwdX = -Math.sin(this._yaw);
    const fwdZ = -Math.cos(this._yaw);

    let lRollPitch = 0;
    let rRollPitch = 0;

    // Grounded baseline: slight athletic micro-bend (~0.026m) at idle so knees never hyperextend
    let targetPelvisDrop = 0.026;
    let targetPelvisSwayX = 0;
    let targetPelvisRoll = 0;
    let targetPelvisYaw = 0;
    let targetSpinePitch = -0.03; // Subtle stoic forward presence even at idle
    let targetSpineRoll = 0;
    let targetSpineYaw = 0;

    let kneelAmount = 0;
    let stakeReachBack = 0;
    let stakeDriveDown = 0;

    // =========================================================================
    // A. RESOLVE WORLD ANKLE POSITIONS BY ACTIVE LOCOMOTION MODE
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

      const lFwd = 0.26 * kneelAmount + 0.03 * (1 - kneelAmount);
      const rFwd = -0.28 * kneelAmount - 0.025 * (1 - kneelAmount);
      const lx = this._pos.x - rightX * 0.135 + fwdX * lFwd;
      const lz = this._pos.z - rightZ * 0.135 + fwdZ * lFwd;
      const rx = this._pos.x + rightX * 0.135 + fwdX * rFwd;
      const rz = this._pos.z + rightZ * 0.135 + fwdZ * rFwd;

      this._vFootWorldL.set(lx, this._state.getDisplacedSandHeight(lx, lz) + cfg.footHeight, lz);
      this._vFootWorldR.set(rx, this._state.getDisplacedSandHeight(rx, rz) + cfg.footHeight, rz);
      this._state.getSandNormal(lx, lz, this._vFootNormalL);
      this._state.getSandNormal(rx, rz, this._vFootNormalR);

      targetPelvisDrop = 0.026 + kneelAmount * 0.34;
      targetSpinePitch = -0.04 - kneelAmount * 0.34 - stakeDriveDown * 0.14;
      targetSpineYaw = stakeReachBack * 0.28 - stakeDriveDown * 0.14;
    } else if (!this._grounded) {
      // Athletic Physical Airborne Pose (ZERO invisible-chair sitting!)
      // Lead knee tucks naturally UNDER the hip while trailing leg extends back/down,
      // then both unfold smoothly beneath the torso for a heavy cushioned landing.
      const isLeadL = this._jumpLeadSide < 0;
      const takeoffExt = Math.max(0, 1.0 - this._airTime / 0.085);
      const descBlend = THREE.MathUtils.smoothstep(-this._vel.y, -0.6, 3.8);

      // Lead foot tucks under-and-slightly-forward (compact athletic stride jump, NOT horizontal thighs!)
      const leadFwd = THREE.MathUtils.lerp(0.11, 0.06, descBlend) * (1.0 - takeoffExt * 0.7);
      const leadLift = THREE.MathUtils.lerp(0.21, 0.05, descBlend) * (1.0 - takeoffExt * 0.85);
      const leadRoll = THREE.MathUtils.lerp(0.12, -0.08, descBlend);

      // Trailing leg extends downward & slightly back with natural ankle push-off
      const trailFwd = THREE.MathUtils.lerp(-0.16, -0.07, descBlend);
      const trailLift = THREE.MathUtils.lerp(0.05, 0.03, descBlend) * (1.0 - takeoffExt * 0.7);
      const trailRoll = THREE.MathUtils.lerp(0.26, -0.05, descBlend);

      const lFwd = isLeadL ? leadFwd : trailFwd;
      const rFwd = isLeadL ? trailFwd : leadFwd;
      const lLift = isLeadL ? leadLift : trailLift;
      const rLift = isLeadL ? trailLift : leadLift;
      lRollPitch = isLeadL ? leadRoll : trailRoll;
      rRollPitch = isLeadL ? trailRoll : leadRoll;

      const lx = this._pos.x - rightX * 0.122 + fwdX * lFwd;
      const lz = this._pos.z - rightZ * 0.122 + fwdZ * lFwd;
      const rx = this._pos.x + rightX * 0.122 + fwdX * rFwd;
      const rz = this._pos.z + rightZ * 0.122 + fwdZ * rFwd;

      this._vFootWorldL.set(lx, this._pos.y + cfg.footHeight + lLift, lz);
      this._vFootWorldR.set(rx, this._pos.y + cfg.footHeight + rLift, rz);
      this._vFootNormalL.copy(this._vUp);
      this._vFootNormalR.copy(this._vUp);

      targetPelvisDrop = 0.035 + 0.03 * descBlend;
      targetSpinePitch = THREE.MathUtils.lerp(-0.16, -0.22, descBlend) - speedNorm * 0.08;
      targetPelvisYaw = this._jumpLeadSide * 0.08 * (1.0 - descBlend);
      targetSpineYaw = -targetPelvisYaw * 1.1;
    } else if (this._slideBlend > 0.05) {
      // Athletic Dune-Slope Surfing Stance
      const sb = this._slideBlend;
      const side = this._slideSide;
      const lFwd = 0.23 * sb;
      const rFwd = -0.21 * sb;
      const lx = this._pos.x - rightX * 0.155 + fwdX * lFwd;
      const lz = this._pos.z - rightZ * 0.155 + fwdZ * lFwd;
      const rx = this._pos.x + rightX * 0.155 + fwdX * rFwd;
      const rz = this._pos.z + rightZ * 0.155 + fwdZ * rFwd;

      this._vFootWorldL.set(lx, this._state.getDisplacedSandHeight(lx, lz) + cfg.footHeight, lz);
      this._vFootWorldR.set(rx, this._state.getDisplacedSandHeight(rx, rz) + cfg.footHeight, rz);
      this._state.getSandNormal(lx, lz, this._vFootNormalL);
      this._state.getSandNormal(rx, rz, this._vFootNormalR);

      targetPelvisDrop = 0.026 + 0.24 * sb;
      targetSpinePitch = -0.04 - 0.22 * sb;
      targetSpineYaw = side * 0.48 * sb;
      targetSpineRoll = -side * 0.09 * sb;
      targetPelvisYaw = side * 0.34 * sb;
    } else {
      // GROUNDED WORLD-SPACE FOOT-LOCKED LOCOMOTION (Idle / Walk / Sprint / Drift-Step / Jump Push)
      if (this._jumpPhase !== 'ANTICIPATION') {
        this._updateWorldSpaceFeet(dt, planarSpeed, walkNorm, sprintNorm, wantSprint);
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

      // Stoic, masculine lateral weight transfer (STRICTLY <= 0.014m sway, <= 1 deg hip roll — ZERO catwalk sway!)
      const lSwingEnv = this._footL.isStepping ? Math.sin(this._footL.stepProgress * Math.PI) : 0;
      const rSwingEnv = this._footR.isStepping ? Math.sin(this._footR.stepProgress * Math.PI) : 0;
      const weightSign = lSwingEnv - rSwingEnv;

      const swayAmp = this._driftStepActive
        ? 0.008
        : THREE.MathUtils.lerp(0.011, 0.006, sprintNorm) * walkNorm;
      targetPelvisSwayX = weightSign * swayAmp;
      targetPelvisRoll = weightSign * (this._driftStepActive ? 0.012 : 0.014 * walkNorm);

      // Subtle heavy bipedal vertical stride cadence
      const swingLiftBounce = -Math.max(lSwingEnv, rSwingEnv) * (0.012 + sprintNorm * 0.018);

      if (this._jumpPhase === 'ANTICIPATION') {
        // Brief crisp 0.06s athletic takeoff push bend
        const antT = Math.min(1.0, this._jumpPhaseTime / 0.06);
        targetPelvisDrop = 0.026 + 0.115 * antT;
        targetSpinePitch = -0.04 - 0.19 * antT;
      } else if (this._driftStepActive) {
        // Grounded Low Desert Stealth Crouch (~0.16m drop, ~14 deg forward lean, centered stoic hips)
        targetPelvisDrop = 0.162 + swingLiftBounce * 0.25;
        targetPelvisYaw = THREE.MathUtils.clamp(strideDeltaZ * 0.16, -0.09, 0.09);
        targetSpineYaw = -targetPelvisYaw * 0.85;
        targetSpinePitch =
          -0.245 - THREE.MathUtils.clamp(this._fwdAccelSmooth * 0.008, -0.05, 0.08); // ~14 deg forward crouch
        targetSpineRoll = THREE.MathUtils.clamp(-this._angVelSmooth * 0.028, -0.11, 0.11);
      } else {
        // Idle: ~0.008m tall grounded stance (~16 deg knee softness);
        // Walk: ~0.046m pelvis drop (soft athletic knees, NEVER straight-leg scissors!)
        // Sprint: ~0.094m athletic crouch drive
        targetPelvisDrop =
          0.008 +
          walkNorm * 0.038 +
          sprintNorm * 0.048 +
          this._hooksBlend * (1.0 - walkNorm * 0.5) * 0.045 +
          swingLiftBounce;

        // Restrained masculine hip yaw countered cleanly by chest (from gait.md: 4.5-8 deg)
        targetPelvisYaw = THREE.MathUtils.clamp(
          strideDeltaZ * 0.2,
          -(0.075 + sprintNorm * 0.055),
          0.075 + sprintNorm * 0.055
        );
        targetSpineYaw = -targetPelvisYaw * 1.18;

        // Natural forward chest lean: ~7 deg walk (-0.122 rad), ~18 deg sprint (-0.315 rad) + subtle accel inertia
        const accelLean = THREE.MathUtils.clamp(-this._fwdAccelSmooth * 0.011, -0.09, 0.07);
        targetSpinePitch =
          -(0.03 + 0.095 * walkNorm + 0.19 * sprintNorm + this._hooksBlend * 0.07) + accelLean;

        // Subtle grounded turn banking
        targetSpineRoll = THREE.MathUtils.clamp(
          -this._angVelSmooth * 0.034 * (0.25 + speedNorm * 0.75),
          -0.16,
          0.16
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
    // B. STEP SECOND-ORDER SPRINGS FOR GROUNDED WEIGHT & MOMENTUM
    // =========================================================================
    const rawPelvisDrop = this._spPelvisDrop.step(targetPelvisDrop + slopeFootDrop, dt);
    const pelvisDrop = THREE.MathUtils.clamp(rawPelvisDrop, 0.005, 0.37);
    this._spPelvisDrop.value = pelvisDrop;
    const pelvisSwayX = THREE.MathUtils.clamp(
      this._spPelvisSwayX.step(targetPelvisSwayX, dt),
      -0.015,
      0.015
    );
    const pelvisRoll = this._spPelvisRoll.step(targetPelvisRoll, dt);
    const pelvisYaw = this._spPelvisYaw.step(targetPelvisYaw, dt);
    const spinePitch = this._spSpinePitch.step(targetSpinePitch, dt);
    const spineRoll = this._spSpineRoll.step(targetSpineRoll, dt);
    const spineYaw = this._spSpineYaw.step(targetSpineYaw, dt);

    const pelvisY = cfg.pelvisRestY - pelvisDrop;
    bones.pelvis.position.set(pelvisSwayX, pelvisY, 0);
    bones.pelvis.rotation.set(0, pelvisYaw, pelvisRoll);

    const breath = Math.sin(this._breathTime * 1.85) * (0.012 + speedNorm * 0.01);
    bones.spineLower.rotation.set(spinePitch * 0.45, spineYaw * 0.45, spineRoll * 0.48 - pelvisRoll * 0.45);
    bones.spineUpper.rotation.set(
      spinePitch * 0.55 + breath,
      spineYaw * 0.55,
      spineRoll * 0.52 - pelvisRoll * 0.35
    );

    // Calm, level head stabilization + subtle look-ahead into turns (<= 9 deg tilt per natural.md)
    const headLookTarget =
      THREE.MathUtils.clamp(this._angVelSmooth * 0.065, -0.28, 0.28) +
      Math.sin(this._breathTime * 0.55) * 0.03 * (1.0 - speedNorm);
    const headYawSmooth = this._spHeadYaw.step(headLookTarget, dt);

    bones.neck.rotation.set(-spinePitch * 0.38, -spineYaw * 0.32 + headYawSmooth * 0.35, -spineRoll * 0.35);
    bones.head.rotation.set(
      -spinePitch * 0.48 - breath * 0.7,
      -spineYaw * 0.48 + headYawSmooth * 0.65,
      -spineRoll * 0.45
    );

    // =========================================================================
    // C. NATURAL SAGITTAL ARMS & CONTACT-RIGGED TOOL GUARD (ZERO PUPPET T-POSE!)
    // =========================================================================
    this._vFootLocalL.copy(this._vFootWorldL).sub(this._pos).applyQuaternion(this._qInvYaw);
    this._vFootLocalR.copy(this._vFootWorldR).sub(this._pos).applyQuaternion(this._qInvYaw);

    // Opposing sagittal arm swing driven smoothly by foot stride (gait.md: ~25-30 deg walk, ~75-95 deg sprint elbows!)
    const strideSwing = THREE.MathUtils.clamp(
      (this._vFootLocalR.z - this._vFootLocalL.z) * (0.95 + sprintNorm * 1.15),
      -0.82,
      0.82
    );
    let targetArmL = -strideSwing - sprintNorm * 0.14;
    let targetArmR = strideSwing - sprintNorm * 0.14;
    // Arms hang close to torso at idle (~+-0.06 rad) & stay tight to ribcage during walk/sprint!
    let targetArmOutL = -0.06 - sprintNorm * 0.028;
    let targetArmOutR = 0.06 + sprintNorm * 0.028;
    let targetArmYawL = -sprintNorm * 0.14;
    let targetArmYawR = sprintNorm * 0.14;
    // Idle: ~0.18 rad gentle bend; Walk: 0.22-0.42 rad; Sprint: 1.38-1.62 rad (79-93 deg!)
    let targetElbowL =
      0.18 + walkNorm * 0.09 + sprintNorm * 1.18 + Math.max(0, targetArmL) * (0.28 + sprintNorm * 0.22);
    let targetElbowR =
      0.18 + walkNorm * 0.09 + sprintNorm * 1.18 + Math.max(0, targetArmR) * (0.28 + sprintNorm * 0.22);

    // Grounded Drift-Step stealth arms: low, bent, close to ribs (ZERO puppet flare!)
    if (this._driftStepActive && this._grounded && !this._sliding && !this._stakeAction) {
      targetArmL = -strideSwing * 0.45 + 0.14;
      targetArmR = strideSwing * 0.45 + 0.14;
      targetArmOutL = -0.105;
      targetArmOutR = 0.105;
      targetArmYawL = -0.12;
      targetArmYawR = 0.12;
      targetElbowL = 0.48;
      targetElbowR = 0.48;
    }

    // Physical Jump & Landing Arms (compact athletic balance — NEVER wide T-pose!)
    if (this._jumpPhase === 'ANTICIPATION') {
      targetArmL = -0.44;
      targetArmR = -0.44;
      targetArmOutL = -0.085;
      targetArmOutR = 0.085;
      targetElbowL = 0.46;
      targetElbowR = 0.46;
    } else if (!this._grounded) {
      const descBlend = THREE.MathUtils.smoothstep(-this._vel.y, -0.5, 3.6);
      targetArmL = THREE.MathUtils.lerp(0.46, 0.22, descBlend);
      targetArmR = THREE.MathUtils.lerp(0.32, 0.22, descBlend);
      targetArmOutL = THREE.MathUtils.lerp(-0.11, -0.16, descBlend);
      targetArmOutR = THREE.MathUtils.lerp(0.11, 0.16, descBlend);
      targetArmYawL = -0.12;
      targetArmYawR = 0.12;
      targetElbowL = THREE.MathUtils.lerp(1.08, 0.62, descBlend);
      targetElbowR = THREE.MathUtils.lerp(0.95, 0.62, descBlend);
    } else if (this._landingArmDip > 0.02) {
      const ld = this._landingArmDip;
      targetArmL = THREE.MathUtils.lerp(targetArmL, -0.16, ld);
      targetArmR = THREE.MathUtils.lerp(targetArmR, -0.16, ld);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.14, ld);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.14, ld);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, 0.56, ld);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, 0.56, ld);
    }

    // Contact-Rigged [F] ScaleHooks Dual-Hand Ready Guard:
    // Elbows bent comfortably near waist/ribs, forearms angled cleanly forward/inward, ZERO horizontal T-pose!
    if (this._hooksBlend > 0.01) {
      const hb = this._hooksBlend;
      targetArmL = THREE.MathUtils.lerp(targetArmL, 0.26 - strideSwing * 0.25, hb);
      targetArmR = THREE.MathUtils.lerp(targetArmR, 0.26 + strideSwing * 0.25, hb);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.105, hb);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.105, hb);
      targetArmYawL = THREE.MathUtils.lerp(targetArmYawL, -0.18, hb);
      targetArmYawR = THREE.MathUtils.lerp(targetArmYawR, 0.18, hb);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, 1.08, hb);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, 1.08, hb);
    }

    // Dune-Sliding athletic counterbalance arms (bent elbows, natural surf stance)
    if (this._slideBlend > 0.01) {
      const sb = this._slideBlend;
      targetArmL = THREE.MathUtils.lerp(targetArmL, 0.24, sb);
      targetArmR = THREE.MathUtils.lerp(targetArmR, -0.12, sb);
      targetArmOutL = THREE.MathUtils.lerp(targetArmOutL, -0.34, sb);
      targetArmOutR = THREE.MathUtils.lerp(targetArmOutR, 0.3, sb);
      targetElbowL = THREE.MathUtils.lerp(targetElbowL, 0.68, sb);
      targetElbowR = THREE.MathUtils.lerp(targetElbowR, 0.62, sb);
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

    const armL = softLimit(this._spArmL.step(targetArmL, dt), -55 * DEG2RAD, 150 * DEG2RAD);
    const armR = softLimit(this._spArmR.step(targetArmR, dt), -55 * DEG2RAD, 150 * DEG2RAD);
    const armOutL = this._spArmOutL.step(targetArmOutL, dt);
    const armOutR = this._spArmOutR.step(targetArmOutR, dt);
    const armYawL = this._spArmYawL.step(targetArmYawL, dt);
    const armYawR = this._spArmYawR.step(targetArmYawR, dt);

    // Delayed natural elbow follow-through (10% stride lag behind shoulder)
    const elbowL = softLimit(
      this._spElbowL.step(targetElbowL + Math.max(0, this._spArmL.velocity * 0.038), dt),
      8 * DEG2RAD,
      135 * DEG2RAD
    );
    const elbowR = softLimit(
      this._spElbowR.step(targetElbowR + Math.max(0, this._spArmR.velocity * 0.038), dt),
      8 * DEG2RAD,
      135 * DEG2RAD
    );

    bones.upperArmL.rotation.set(armL, armYawL, armOutL);
    bones.upperArmR.rotation.set(armR, armYawR, armOutR);
    bones.forearmL.rotation.set(elbowL, 0, 0.04);
    bones.forearmR.rotation.set(elbowR, 0, -0.04);

    // Subtle contact-aligned wrist orientation: relaxed inward at rest, crisp forward grip on ScaleHooks!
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
    } else if (this._driftStepActive) {
      st.nomadState = 'DRIFT_STEP';
    } else if (planarSpeed > 4.6 || (wantSprint && planarSpeed > 2.2)) {
      st.nomadState = 'SPRINT';
    } else if (planarSpeed > 0.35) {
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
