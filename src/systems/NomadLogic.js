import * as THREE from 'three';

const FOOTPRINT_POOL = 96;
const DUST_POOL = 180;
const DRIFT_CADENCE = [0.42, 0.86, 0.31, 0.94, 0.51, 0.36, 0.82, 0.46];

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

  // Subtle sunlit displaced sand rim around the boot print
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

  // Heel + forefoot deeper boot impression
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
 * Grounded on-foot Nomad locomotion controller, analytic 2-bone leg IK solver,
 * arhythmic Drift-Step & live seismic signature, steep dune-slope sliding,
 * zero-GC pooled footprint & sand-dust VFX, and interactive PulseStake & ScaleHooks loops.
 *
 * Strictly zero sibling module imports: communicates via GameState, EventBus,
 * and injected rig/factory references in `init(scene, context)`.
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
    this._yaw = 0; // 0 = facing -Z
    this._turnRate = 0;
    this._grounded = true;
    this._airTime = 0;
    this._landingCompress = 0;
    this._landingCompressVel = 0;

    // Gait & Drift-Step state
    this._gaitPhase = 0;
    this._prevStepSign = 1;
    this._driftStepActive = false;
    this._driftTimer = 0;
    this._driftStepIdx = 0;
    this._driftStepSide = 1;
    this._driftStrideBlend = 0;
    this._seismic = 0;

    // Dune-slope sliding state
    this._sliding = false;
    this._slideBlend = 0;
    this._slideSprayAccum = 0;
    this._slideSide = 1; // +1 or -1 surfing stance facing

    // Interactive Gear states
    this._scaleHooksDrawn = false;
    this._hooksBlend = 0;
    this._stakeAction = null; // null | 'PLANT' | 'RETRIEVE'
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

    // Smoothly interpolated IK / Pose values
    this._pelvisDropSmooth = 0;
    this._torsoPitchSmooth = 0;
    this._torsoRollSmooth = 0;
    this._torsoYawSmooth = 0;
    this._breathTime = 0;

    // Pre-allocated zero-GC scratch math objects
    this._vUp = new THREE.Vector3(0, 1, 0);
    this._vZ = new THREE.Vector3(0, 0, 1);
    this._vNormal = new THREE.Vector3(0, 1, 0);
    this._vFootNormalL = new THREE.Vector3(0, 1, 0);
    this._vFootNormalR = new THREE.Vector3(0, 1, 0);
    this._vMoveWish = new THREE.Vector3();
    this._vCamFwd = new THREE.Vector3();
    this._vCamRight = new THREE.Vector3();
    this._vSlopeDown = new THREE.Vector3();
    this._vFootWorldL = new THREE.Vector3();
    this._vFootWorldR = new THREE.Vector3();
    this._vFootLocalL = new THREE.Vector3();
    this._vFootLocalR = new THREE.Vector3();
    this._vHipLocal = new THREE.Vector3();
    this._vTmpA = new THREE.Vector3();
    this._vTmpB = new THREE.Vector3();
    this._vScale = new THREE.Vector3();
    this._qA = new THREE.Quaternion();
    this._qB = new THREE.Quaternion();
    this._qYaw = new THREE.Quaternion();
    this._qInvYaw = new THREE.Quaternion();
    this._m4 = new THREE.Matrix4();
    this._cTint = new THREE.Color();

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
   * @param {THREE.Scene} scene
   * @param {{
   *   state: any,
   *   events: any,
   *   input: any,
   *   rig: any,
   *   createPulseStake: () => any,
   *   spawnPos?: THREE.Vector3,
   *   spawnYaw?: number
   * }} context
   */
  init(scene, context) {
    this._scene = scene;
    this._state = context.state;
    this._events = context.events;
    this._input = context.input;
    this._rig = context.rig;

    if (context.spawnPos) this._spawnPos.copy(context.spawnPos);
    if (typeof context.spawnYaw === 'number') this._spawnYaw = context.spawnYaw;

    // Build world-planted PulseStake instance (hidden until planted)
    if (typeof context.createPulseStake === 'function') {
      this._worldStake = context.createPulseStake();
      this._worldStake.group.visible = false;
      this._scene.add(this._worldStake.group);
    }

    // Build ground seismic shockwave ripple ring for planted PulseStake
    this._buildShockwaveRipple();

    // Build zero-GC pooled footprint & backlit sand-dust InstancedMeshes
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

  reset() {
    this._pos.copy(this._spawnPos);
    const groundY = this._state.getDisplacedSandHeight(this._pos.x, this._pos.z);
    this._pos.y = groundY;
    this._vel.set(0, 0, 0);
    this._yaw = this._spawnYaw;
    this._turnRate = 0;
    this._grounded = true;
    this._airTime = 0;
    this._landingCompress = 0;
    this._landingCompressVel = 0;

    this._gaitPhase = 0;
    this._driftStepActive = false;
    this._driftTimer = 0;
    this._driftStepIdx = 0;
    this._seismic = 0;
    this._sliding = false;
    this._slideBlend = 0;

    this._scaleHooksDrawn = false;
    this._hooksBlend = 0;
    this._stakeAction = null;
    this._stakeActionTime = 0;
    if (this._worldStake) {
      this._worldStake.group.visible = false;
    }
    if (this._rippleMesh) {
      this._rippleMesh.visible = false;
      this._rippleAge = 99;
    }

    // Clear VFX pools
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

  /**
   * Spawns a pooled footprint decal aligned to the exact dune surface normal (zero GC).
   */
  _spawnFootprint(wx, wz, yaw, side) {
    const idx = this._fpCursor;
    this._fpCursor = (this._fpCursor + 1) % FOOTPRINT_POOL;

    const wy = this._state.getDisplacedSandHeight(wx, wz) + 0.018;
    this._state.getSandNormal(wx, wz, this._vTmpA);

    // Align plane normal (+Y) to terrain normal, then rotate around normal by boot yaw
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

  /**
   * Spawns a pooled backlit sand-dust puff particle (zero GC).
   */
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
    const count = isDrift ? 3 : intensity > 0.7 ? 5 : 3;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2.0;
      const spd = (0.45 + Math.random() * 0.95) * (0.65 + intensity * 0.6);
      this._spawnDust(
        wx + (Math.random() - 0.5) * 0.12,
        wy + Math.random() * 0.04,
        wz + (Math.random() - 0.5) * 0.12,
        Math.cos(ang) * spd - this._vel.x * 0.18,
        (0.55 + Math.random() * 0.75) * (isDrift ? 0.65 : 0.75 + intensity * 0.55),
        Math.sin(ang) * spd - this._vel.z * 0.18,
        (0.24 + Math.random() * 0.2) * (0.75 + intensity * 0.4),
        0.55 + Math.random() * 0.4
      );
    }
  }

  _emitLandingRing(impactSpeed) {
    const mag = Math.min(1.5, Math.max(0.5, impactSpeed / 8.0));
    const count = 12;
    const gy = this._pos.y + 0.06;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2.0 + (Math.random() - 0.5) * 0.25;
      const out = (1.1 + Math.random() * 1.4) * mag;
      this._spawnDust(
        this._pos.x + Math.cos(ang) * 0.22,
        gy,
        this._pos.z + Math.sin(ang) * 0.22,
        Math.cos(ang) * out,
        (0.8 + Math.random() * 0.9) * mag,
        Math.sin(ang) * out,
        (0.32 + Math.random() * 0.22) * mag,
        0.65 + Math.random() * 0.42
      );
    }
  }

  /**
   * Analytic 2-bone leg IK solver in pelvis-aligned local space (zero GC).
   * Aligns thigh, shin, and foot flush to terrain normal so boots never float or clip deep on 30 deg dunes!
   *
   * @param {'L' | 'R'} side
   * @param {THREE.Vector3} footLocalTarget Ankle target in NomadRoot local space
   * @param {THREE.Vector3} worldNormal Terrain normal at foot contact point
   * @param {number} pelvisPitch Current pelvis X tilt
   * @param {number} pelvisRoll Current pelvis Z tilt
   * @param {number} footExtraPitch Extra stride toe-off / heel-strike pitch
   * @returns {number} Computed thigh forward pitch for split tunic skirt animation
   */
  _solveLegIK(side, footLocalTarget, worldNormal, pelvisPitch, pelvisRoll, footExtraPitch) {
    const cfg = this._rig.ikConfig;
    const bones = this._rig.bones;
    const pelvis = bones.pelvis;
    const hipOff = side === 'L' ? cfg.hipLocalL : cfg.hipLocalR;

    // Hip position in NomadRoot local space
    const hx = pelvis.position.x + hipOff.x;
    const hy = pelvis.position.y + hipOff.y;
    const hz = pelvis.position.z + hipOff.z;

    const dx = footLocalTarget.x - hx;
    const dy = footLocalTarget.y - hy;
    const dz = footLocalTarget.z - hz;

    const L1 = cfg.thighLen;
    const L2 = cfg.shinLen;
    const maxReach = L1 + L2 - 0.006;
    const rawDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const D = Math.max(0.14, Math.min(maxReach, rawDist));

    // Lateral roll angle of the hip->ankle vector around Z (positive = swings +X right)
    const downLen = Math.max(0.05, Math.sqrt(dy * dy + dz * dz));
    const hipRoll = Math.atan2(dx, downLen);

    // Sagittal pitch of hip->ankle vector in YZ plane:
    // Straight down is (0, -1, 0); forward is -Z -> positive rotation around +X swings leg forward (-Z)!
    const basePitch = Math.atan2(-dz, -dy);

    // Analytic Law of Cosines for triangle (L1, L2, D)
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
    // Knee bends backward (-X rotation on shin so knee points forward -Z)
    const kneeFlex = Math.PI - Math.acos(cosKneeInt);

    const thighPitch = basePitch + hipOffset - pelvisPitch;
    const thighRoll = hipRoll - pelvisRoll;
    const shinPitch = -kneeFlex;

    const thighBone = bones[`thigh${side}`];
    const shinBone = bones[`shin${side}`];
    const footBone = bones[`foot${side}`];

    thighBone.rotation.set(thighPitch, 0, thighRoll);
    shinBone.rotation.set(shinPitch, 0, 0);

    // Align boot sole flush onto sloped dune normal in NomadRoot local space
    this._vTmpB.copy(worldNormal).applyQuaternion(this._qInvYaw);
    const slopePitch = Math.atan2(this._vTmpB.z, Math.max(0.15, this._vTmpB.y));
    const slopeRoll = Math.atan2(-this._vTmpB.x, Math.max(0.15, this._vTmpB.y));

    footBone.rotation.set(
      slopePitch + footExtraPitch - (pelvisPitch + thighPitch + shinPitch),
      0,
      slopeRoll - (pelvisRoll + thighRoll)
    );

    return thighPitch;
  }

  /**
   * Standard module lifecycle: update(dt, cameraYaw).
   * @param {number} dt
   * @param {number} [cameraYaw]
   */
  update(dt, cameraYaw = 0) {
    if (!this._state || !this._rig) return;
    const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));
    this._breathTime += safeDt;

    // 1. Handle Gear & Mode Toggles
    if (this._input.consumeJustPressed('driftStep') && !this._stakeAction) {
      this._driftStepActive = !this._driftStepActive;
      this._state.driftStepActive = this._driftStepActive;
      if (this._driftStepActive) {
        this._driftTimer = 0.12;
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

    if (this._input.consumeJustPressed('stake') && this._grounded && !this._stakeAction && !this._sliding) {
      if (this._state.pulseStakeState === 'BACK_MOUNTED') {
        // Begin kneeling plant sequence
        this._stakeAction = 'PLANT';
        this._stakeActionTime = 0;
        this._stakeHandSwitched = false;
        this._stakeWorldSwitched = false;
        // Stow hooks briefly if drawn so right hand cleanly grips PulseStake
        if (this._scaleHooksDrawn) {
          this._scaleHooksDrawn = false;
          this._state.scaleHooksState = 'BELT_STOWED';
          this._rig.setScaleHooksState('BELT_STOWED');
        }
      } else if (this._state.pulseStakeState === 'PLANTED_IN_WORLD') {
        const dist = this._pos.distanceTo(this._worldStakePos);
        if (dist <= 4.8) {
          // Face stake smoothly and begin retrieval kneel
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

    // 2. Sample terrain under Nomad
    const groundY = this._state.getDisplacedSandHeight(this._pos.x, this._pos.z);
    this._state.getSandNormal(this._pos.x, this._pos.z, this._vNormal);
    const slopeAngle = Math.acos(THREE.MathUtils.clamp(this._vNormal.y, -1, 1));
    this._state.nomadSlopeAngle = slopeAngle;

    // Downhill horizontal unit vector
    const slopeHorizLen = Math.hypot(this._vNormal.x, this._vNormal.z);
    if (slopeHorizLen > 0.001) {
      this._vSlopeDown.set(this._vNormal.x / slopeHorizLen, 0, this._vNormal.z / slopeHorizLen);
    } else {
      this._vSlopeDown.set(0, 0, 0);
    }

    // 3. Movement Input & Physics
    const moveF = (this._input.isDown('forward') ? 1 : 0) - (this._input.isDown('backward') ? 1 : 0);
    const moveR = (this._input.isDown('right') ? 1 : 0) - (this._input.isDown('left') ? 1 : 0);
    const wantSprint = this._input.isDown('sprint') && !this._driftStepActive;
    const wantCrouchSlide = this._input.isDown('crouch');
    const wantJump = this._input.consumeJustPressed('jump');

    // Camera-relative planar forward & right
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

    // Check dune-slope sliding trigger & continuation
    const horizSpeed = Math.hypot(this._vel.x, this._vel.z);
    const downhillDot =
      slopeHorizLen > 0.01 && horizSpeed > 0.25
        ? (this._vel.x * this._vSlopeDown.x + this._vel.z * this._vSlopeDown.z) / horizSpeed
        : hasMoveInput
          ? this._vMoveWish.dot(this._vSlopeDown)
          : 0;

    if (this._grounded && !this._stakeAction) {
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
        // Exit slide once terrain flattens out and speed drops, or user stops sliding uphill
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
      // Decelerate cleanly to standstill during PulseStake kneeling action
      const damp = Math.exp(-12.0 * safeDt);
      this._vel.x *= damp;
      this._vel.z *= damp;
      this._updateStakeAction(safeDt);
    } else if (this._sliding) {
      // Dune-surfing physics: gravity accelerates down steep sand face + lateral carving control!
      const slideAccel = Math.sin(slopeAngle) * 18.5;
      this._vel.x += this._vSlopeDown.x * slideAccel * safeDt;
      this._vel.z += this._vSlopeDown.z * slideAccel * safeDt;

      // Lateral carving steer
      if (hasMoveInput) {
        this._vel.x += this._vMoveWish.x * 7.2 * safeDt;
        this._vel.z += this._vMoveWish.z * 7.2 * safeDt;
      }

      // Sand friction drag
      const slideDrag = Math.exp(-1.15 * safeDt);
      this._vel.x *= slideDrag;
      this._vel.z *= slideDrag;

      // Cap max dune-surf speed smoothly (~13.2 m/s)
      const spd = Math.hypot(this._vel.x, this._vel.z);
      if (spd > 13.2) {
        const sc = 13.2 / spd;
        this._vel.x *= sc;
        this._vel.z *= sc;
      }

      // Face slide travel direction
      if (spd > 0.6) {
        const targetYaw = Math.atan2(-this._vel.x, -this._vel.z);
        this._rotateYawToward(targetYaw, 7.5 * safeDt);
      }

      // Continuous backlit golden sand-spray wake behind boots!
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
      // Standard grounded / airborne locomotion
      const maxSpeed = this._driftStepActive ? 2.45 : wantSprint ? 7.65 : 3.95;
      const accel = this._grounded ? (this._driftStepActive ? 11.0 : 16.5) : 5.2;

      if (hasMoveInput) {
        const targetVx = this._vMoveWish.x * maxSpeed;
        const targetVz = this._vMoveWish.z * maxSpeed;
        const blend = 1.0 - Math.exp(-accel * safeDt);
        this._vel.x += (targetVx - this._vel.x) * blend;
        this._vel.z += (targetVz - this._vel.z) * blend;

        const targetYaw = Math.atan2(-this._vMoveWish.x, -this._vMoveWish.z);
        this._rotateYawToward(targetYaw, (wantSprint ? 10.5 : 9.0) * safeDt);
      } else {
        const stopRate = this._grounded ? 12.5 : 1.4;
        const damp = Math.exp(-stopRate * safeDt);
        this._vel.x *= damp;
        this._vel.z *= damp;
        this._turnRate *= Math.exp(-10.0 * safeDt);
      }
    }

    // Jump impulse
    if (wantJump && this._grounded && !this._stakeAction) {
      this._grounded = false;
      this._sliding = false;
      this._vel.y = 6.5;
      this._airTime = 0;
      this._emitFootstepBurst(this._pos.x, this._pos.z, 0.9, false);
      this._events.emit('nomad:jump');
    }

    // Integrate horizontal & vertical position
    this._pos.x += this._vel.x * safeDt;
    this._pos.z += this._vel.z * safeDt;

    // Gentle mesa obstacle collision (if any published by SandFloor)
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
      // Stick smoothly to dune contour unless walking off a sharp drop
      const drop = this._pos.y - newGroundY;
      if (drop > 0.75) {
        this._grounded = false;
        this._vel.y = -1.2;
      } else {
        this._pos.y = newGroundY;
        this._vel.y = 0;
      }
    } else {
      this._airTime += safeDt;
      this._vel.y -= 18.6 * safeDt;
      this._pos.y += this._vel.y * safeDt;
      if (this._pos.y <= newGroundY) {
        const impactSpeed = Math.abs(this._vel.y);
        this._pos.y = newGroundY;
        this._vel.y = 0;
        this._grounded = true;
        this._landingCompress = Math.min(0.24, impactSpeed * 0.024);
        this._landingCompressVel = 0;
        this._emitLandingRing(impactSpeed);
        this._seismic = Math.min(1.0, this._seismic + Math.min(0.45, impactSpeed * 0.045));
        this._events.emit('nomad:landed', { impactSpeed });
      }
    }

    // Spring recovery for landing knee compression
    const springF = -48.0 * this._landingCompress - 11.5 * this._landingCompressVel;
    this._landingCompressVel += springF * safeDt;
    this._landingCompress = Math.max(0, this._landingCompress + this._landingCompressVel * safeDt);

    // 4. Update World-Planted PulseStake rhythmic thump & shockwave
    this._updateWorldPulseStake(safeDt);

    // 5. Update Seismic Vibration Signature & Locomotion Gait Events
    const planarSpeed = Math.hypot(this._vel.x, this._vel.z);
    this._updateSeismicAndGait(safeDt, planarSpeed, wantSprint);

    // 6. Smooth blend factors
    const targetSlideBlend = this._sliding ? 1.0 : 0.0;
    this._slideBlend += (targetSlideBlend - this._slideBlend) * (1.0 - Math.exp(-10.0 * safeDt));
    const targetHooksBlend = this._scaleHooksDrawn ? 1.0 : 0.0;
    this._hooksBlend += (targetHooksBlend - this._hooksBlend) * (1.0 - Math.exp(-11.0 * safeDt));

    // 7. Pose NomadRig (Pelvis, Spine, Head, Arms, Analytic 2-Bone Leg IK, Cloth)
    this._applyProceduralPoseAndIK(safeDt, planarSpeed, wantSprint);

    // 8. Update Pooled Footprints & Dust VFX
    this._updateFootprints(safeDt);
    this._updateDust(safeDt);

    // 9. Publish shared state to GameState
    this._syncState(planarSpeed, wantSprint);
  }

  _rotateYawToward(targetYaw, maxStep) {
    let diff = targetYaw - this._yaw;
    while (diff > Math.PI) diff -= Math.PI * 2.0;
    while (diff < -Math.PI) diff += Math.PI * 2.0;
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
        // Place world PulseStake cleanly in sand directly in front-right of Nomad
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
          // Slight natural alignment to terrain normal (blended 40% toward vertical so it stands tall)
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
      // Mechanical spring-loaded piston hammer stroke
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

  _updateSeismicAndGait(dt, planarSpeed, wantSprint) {
    if (this._grounded && !this._sliding && !this._stakeAction && planarSpeed > 0.35) {
      if (this._driftStepActive) {
        // Arhythmic non-periodic Drift-Step cadence drains seismic vibration to near zero!
        this._driftTimer -= dt;
        const stepDur = DRIFT_CADENCE[this._driftStepIdx];
        this._driftStrideBlend = 1.0 - THREE.MathUtils.clamp(this._driftTimer / stepDur, 0, 1);

        if (this._driftTimer <= 0) {
          this._driftStepIdx = (this._driftStepIdx + 1) % DRIFT_CADENCE.length;
          this._driftStepSide = -this._driftStepSide;
          this._driftTimer = DRIFT_CADENCE[this._driftStepIdx];
          this._driftStrideBlend = 0;

          const rightX = Math.cos(this._yaw);
          const rightZ = -Math.sin(this._yaw);
          const fx = this._pos.x + rightX * this._driftStepSide * 0.14;
          const fz = this._pos.z + rightZ * this._driftStepSide * 0.14;
          this._spawnFootprint(fx, fz, this._yaw, this._driftStepSide);
          this._emitFootstepBurst(fx, fz, 0.32, true);
          this._events.emit('nomad:driftScuff', { intensity: 0.55 });
        }

        // Smoothly drain seismic signature down near 0.02 (broken rhythm masks footsteps!)
        const targetSeismic = this._state.pulseStakeActive ? 0.32 : 0.025;
        this._seismic += (targetSeismic - this._seismic) * (1.0 - Math.exp(-3.4 * dt));
      } else {
        // Regular rhythmic Walk / Sprint gait
        const sprintT = THREE.MathUtils.clamp((planarSpeed - 3.9) / 3.5, 0, 1);
        const cadence = THREE.MathUtils.lerp(5.8, 10.6, sprintT);
        this._gaitPhase += dt * cadence * (0.55 + 0.45 * Math.min(1.0, planarSpeed / 3.8));
        const sinG = Math.sin(this._gaitPhase);
        const stepSign = sinG >= 0 ? 1 : -1;

        if (stepSign !== this._prevStepSign) {
          this._prevStepSign = stepSign;
          const rightX = Math.cos(this._yaw);
          const rightZ = -Math.sin(this._yaw);
          const fwdX = -Math.sin(this._yaw);
          const fwdZ = -Math.cos(this._yaw);
          const fx = this._pos.x + rightX * stepSign * 0.13 + fwdX * 0.12;
          const fz = this._pos.z + rightZ * stepSign * 0.13 + fwdZ * 0.12;
          this._spawnFootprint(fx, fz, this._yaw, stepSign);
          this._emitFootstepBurst(fx, fz, 0.45 + sprintT * 0.55, false);
          this._events.emit('nomad:footstep', {
            intensity: 0.48 + sprintT * 0.48,
            sprint: sprintT > 0.35,
          });
          // Rhythmic footsteps build seismic vibration steadily (sprinting spikes rapidly to 1.0!)
          this._seismic = Math.min(1.0, this._seismic + (wantSprint ? 0.24 : 0.11));
        }

        const sustainTarget = wantSprint ? 0.92 : 0.44;
        const rate = wantSprint ? 2.4 : 1.1;
        this._seismic += (sustainTarget - this._seismic) * (1.0 - Math.exp(-rate * dt));
      }
    } else if (this._sliding) {
      // Dune-sliding creates steady rushing vibration (~0.62)
      const slideTarget = 0.45 + Math.min(0.42, planarSpeed * 0.032);
      this._seismic += (slideTarget - this._seismic) * (1.0 - Math.exp(-2.8 * dt));
    } else {
      // Idle or airborne decays seismic vibration smoothly
      const floorSeismic = this._state.pulseStakeActive ? 0.16 : 0.0;
      this._seismic += (floorSeismic - this._seismic) * (1.0 - Math.exp(-1.8 * dt));
    }
  }

  _applyProceduralPoseAndIK(dt, planarSpeed, wantSprint) {
    const bones = this._rig.bones;
    const cfg = this._rig.ikConfig;

    // Position & orient rig root
    this._rig.root.position.copy(this._pos);
    this._rig.root.rotation.set(0, this._yaw, 0);
    this._qYaw.setFromAxisAngle(this._vUp, this._yaw);
    this._qInvYaw.copy(this._qYaw).invert();

    const speedNorm = Math.min(1.0, planarSpeed / 7.5);
    const walkNorm = Math.min(1.0, planarSpeed / 3.8);
    const sprintNorm = THREE.MathUtils.clamp((planarSpeed - 3.8) / 3.6, 0, 1);

    // Compute desired world-space foot targets & stride arcs
    const rightX = Math.cos(this._yaw);
    const rightZ = -Math.sin(this._yaw);
    const fwdX = -Math.sin(this._yaw);
    const fwdZ = -Math.cos(this._yaw);

    let lFwd = 0.045; // Upright tall Wayfarer stance (nearly straight legs, ~9-12 deg natural knee bend)
    let rFwd = -0.035;
    let lLat = -0.12;
    let rLat = 0.12;
    let lLift = 0;
    let rLift = 0;
    let lExtraPitch = 0;
    let rExtraPitch = 0;

    let targetPelvisDrop = 0;
    let targetTorsoPitch = 0;
    let targetTorsoRoll = 0;
    let targetTorsoYaw = 0;
    let pelvisBobY = 0;
    let pelvisSwayX = 0;
    let pelvisYaw = 0;

    let kneelAmount = 0;
    let stakeReachBack = 0;
    let stakeDriveDown = 0;

    if (this._stakeAction) {
      // Smooth one-knee kneel to plant or retrieve PulseStake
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

      targetPelvisDrop = kneelAmount * 0.37;
      targetTorsoPitch = -kneelAmount * 0.36 - stakeDriveDown * 0.14;
      targetTorsoYaw = stakeReachBack * 0.32 - stakeDriveDown * 0.16;

      lFwd = 0.28 * kneelAmount + 0.045 * (1 - kneelAmount);
      rFwd = -0.32 * kneelAmount - 0.035 * (1 - kneelAmount);
      lLat = -0.145;
      rLat = 0.145;
    } else if (!this._grounded) {
      // Airborne expressive tuck
      const riseT = THREE.MathUtils.clamp(this._vel.y / 6.5, -1, 1);
      lFwd = 0.18 + riseT * 0.08;
      rFwd = -0.14 - riseT * 0.06;
      lLift = 0.24 + Math.max(0, riseT) * 0.1;
      rLift = 0.14 + Math.max(0, -riseT) * 0.1;
      lExtraPitch = -0.22;
      rExtraPitch = -0.3;
      targetTorsoPitch = -0.16;
    } else if (this._slideBlend > 0.05) {
      // Low crouched sideways dune-surfing stance!
      const sb = this._slideBlend;
      const side = this._slideSide;
      targetPelvisDrop = 0.34 * sb;
      targetTorsoPitch = -0.22 * sb;
      targetTorsoYaw = side * 0.58 * sb;
      targetTorsoRoll = -side * 0.12 * sb;
      pelvisYaw = side * 0.38 * sb;

      lFwd = 0.26 * sb;
      rFwd = -0.24 * sb;
      lLat = -0.175;
      rLat = 0.175;
    } else if (this._driftStepActive && planarSpeed > 0.25) {
      // Low, stealthy arhythmic Drift-Step sand-shuffling gait (intentional low knee bend)
      const phase = this._driftStrideBlend * Math.PI;
      const swing = Math.sin(phase);
      const glide = Math.cos(phase); // +1 -> -1
      const isLeftSwing = this._driftStepSide < 0;

      targetPelvisDrop = 0.16;
      targetTorsoPitch = -0.18;
      pelvisSwayX = this._driftStepSide * 0.032 * Math.sin(phase);
      pelvisYaw = this._driftStepSide * 0.14 * glide;
      targetTorsoYaw = -pelvisYaw * 0.65;

      if (isLeftSwing) {
        lFwd = -glide * 0.26;
        lLift = swing * 0.055; // low gliding sand drag!
        lLat = -0.145 - swing * 0.055;
        rFwd = glide * 0.22;
        rLift = 0;
        rLat = 0.135;
      } else {
        rFwd = -glide * 0.26;
        rLift = swing * 0.055;
        rLat = 0.145 + swing * 0.055;
        lFwd = glide * 0.22;
        lLift = 0;
        lLat = -0.135;
      }
    } else if (planarSpeed > 0.25) {
      // Tall upright Walk -> Athletic forward-leaning Sprint stride
      const strideLen = THREE.MathUtils.lerp(0.3, 0.56, sprintNorm) * walkNorm;
      const strideLift = THREE.MathUtils.lerp(0.095, 0.22, sprintNorm) * walkNorm;

      const sinL = Math.sin(this._gaitPhase);
      const cosL = Math.cos(this._gaitPhase);
      const sinR = Math.sin(this._gaitPhase + Math.PI);
      const cosR = Math.cos(this._gaitPhase + Math.PI);

      lFwd = sinL * strideLen;
      rFwd = sinR * strideLen;
      lLift = Math.max(0, cosL) * strideLift;
      rLift = Math.max(0, cosR) * strideLift;
      lExtraPitch = cosL * 0.2 * walkNorm;
      rExtraPitch = cosR * 0.2 * walkNorm;

      pelvisBobY = Math.abs(Math.cos(this._gaitPhase)) * (0.022 + sprintNorm * 0.03) * walkNorm;
      pelvisSwayX = -sinL * 0.024 * walkNorm;
      pelvisYaw = sinL * (0.09 + sprintNorm * 0.08) * walkNorm;

      // Zero squat during normal WALK; athletic slight drop only in full SPRINT
      targetPelvisDrop = sprintNorm * 0.09;
      targetTorsoPitch = -(0.045 * walkNorm + 0.22 * sprintNorm);
      targetTorsoYaw = -pelvisYaw * 1.3;
      targetTorsoRoll = THREE.MathUtils.clamp(-this._turnRate * 2.1, -0.22, 0.22);
    } else {
      // Idle: tall upright Wayfarer stance; crouch ONLY when ScaleHooks combat stance is active
      targetPelvisDrop = this._hooksBlend * 0.135;
      targetTorsoPitch = -this._hooksBlend * 0.16;
      pelvisSwayX = 0.014 * (1.0 - this._hooksBlend);
      pelvisYaw = -0.06 + this._hooksBlend * 0.12;
      targetTorsoYaw = 0.05 - this._hooksBlend * 0.08;
      if (this._hooksBlend > 0.05) {
        lFwd = 0.045 + 0.135 * this._hooksBlend;
        rFwd = -0.035 - 0.135 * this._hooksBlend;
        lLat = -0.125 - 0.055 * this._hooksBlend;
        rLat = 0.125 + 0.055 * this._hooksBlend;
      }
    }

    // Compute exact world positions for Left & Right feet on the dune surface!
    const lx = this._pos.x + rightX * lLat + fwdX * lFwd;
    const lz = this._pos.z + rightZ * lLat + fwdZ * lFwd;
    const rx = this._pos.x + rightX * rLat + fwdX * rFwd;
    const rz = this._pos.z + rightZ * rLat + fwdZ * rFwd;

    const lGroundY = this._grounded ? this._state.getDisplacedSandHeight(lx, lz) : this._pos.y;
    const rGroundY = this._grounded ? this._state.getDisplacedSandHeight(rx, rz) : this._pos.y;

    if (this._grounded) {
      this._state.getSandNormal(lx, lz, this._vFootNormalL);
      this._state.getSandNormal(rx, rz, this._vFootNormalR);
    } else {
      this._vFootNormalL.copy(this._vUp);
      this._vFootNormalR.copy(this._vUp);
    }

    // Slope-aware pelvis drop ONLY when the downhill foot actually exceeds comfortable leg reach!
    // Keeps flat & gentle-slope stances tall and upright while preventing downhill foot hover on steep dunes.
    let slopeFootDrop = 0;
    if (this._grounded) {
      const lowestFootDelta = Math.min(lGroundY - this._pos.y, rGroundY - this._pos.y);
      if (lowestFootDelta < -0.015) {
        slopeFootDrop = Math.min(0.26, -lowestFootDelta - 0.012);
      }
    }

    const combinedDrop = targetPelvisDrop + slopeFootDrop + this._landingCompress;
    const smoothRate = 1.0 - Math.exp(-14.0 * dt);
    this._pelvisDropSmooth += (combinedDrop - this._pelvisDropSmooth) * smoothRate;
    this._torsoPitchSmooth += (targetTorsoPitch - this._torsoPitchSmooth) * smoothRate;
    this._torsoRollSmooth += (targetTorsoRoll - this._torsoRollSmooth) * smoothRate;
    this._torsoYawSmooth += (targetTorsoYaw - this._torsoYawSmooth) * smoothRate;

    const pelvisY = cfg.pelvisRestY - this._pelvisDropSmooth + pelvisBobY;
    bones.pelvis.position.set(pelvisSwayX, pelvisY, 0);
    bones.pelvis.rotation.set(0, pelvisYaw, 0);

    // Subtle rhythmic breathing chest expansion
    const breath = Math.sin(this._breathTime * 1.95) * (0.018 + speedNorm * 0.016);
    bones.spineLower.rotation.set(this._torsoPitchSmooth * 0.45, this._torsoYawSmooth * 0.45, this._torsoRollSmooth * 0.5);
    bones.spineUpper.rotation.set(
      this._torsoPitchSmooth * 0.55 + breath,
      this._torsoYawSmooth * 0.55,
      this._torsoRollSmooth * 0.5
    );

    // Head stabilization (gently levels gaze against torso pitch & adds subtle desert wind awareness)
    bones.neck.rotation.set(-this._torsoPitchSmooth * 0.35, -this._torsoYawSmooth * 0.3, 0);
    bones.head.rotation.set(
      -this._torsoPitchSmooth * 0.45 - breath * 0.8,
      -this._torsoYawSmooth * 0.45 + Math.sin(this._breathTime * 0.65) * 0.045 * (1.0 - speedNorm),
      -this._torsoRollSmooth * 0.4
    );

    // Arm Pose: Idle / Walk / Sprint / Slide counterweight / ScaleHooks Ready / PulseStake Plant
    const armSwingAmp = THREE.MathUtils.lerp(0.42, 0.92, sprintNorm) * walkNorm * (1.0 - this._slideBlend);
    const swingVal = this._driftStepActive
      ? Math.sin(this._driftStrideBlend * Math.PI) * 0.25 * this._driftStepSide
      : Math.sin(this._gaitPhase) * armSwingAmp;

    let lArmX = -swingVal;
    let rArmX = swingVal;
    let lArmZ = -0.11 - sprintNorm * 0.06;
    let rArmZ = 0.11 + sprintNorm * 0.06;
    let lForearmX = 0.22 + sprintNorm * 0.68 + Math.max(0, -swingVal) * 0.38;
    let rForearmX = 0.22 + sprintNorm * 0.68 + Math.max(0, swingVal) * 0.38;

    // Blend in agile braced ScaleHooks Dual-Hand Ready stance
    if (this._hooksBlend > 0.01) {
      const hb = this._hooksBlend;
      lArmX = THREE.MathUtils.lerp(lArmX, 0.52 - swingVal * 0.35, hb);
      rArmX = THREE.MathUtils.lerp(rArmX, 0.52 + swingVal * 0.35, hb);
      lArmZ = THREE.MathUtils.lerp(lArmZ, -0.34, hb);
      rArmZ = THREE.MathUtils.lerp(rArmZ, 0.34, hb);
      lForearmX = THREE.MathUtils.lerp(lForearmX, 0.92, hb);
      rForearmX = THREE.MathUtils.lerp(rForearmX, 0.92, hb);
    }

    // Blend in Dune-Sliding counterweight arms extended for balance
    if (this._slideBlend > 0.01) {
      const sb = this._slideBlend;
      lArmX = THREE.MathUtils.lerp(lArmX, 0.18, sb);
      rArmX = THREE.MathUtils.lerp(rArmX, -0.14, sb);
      lArmZ = THREE.MathUtils.lerp(lArmZ, -0.88, sb);
      rArmZ = THREE.MathUtils.lerp(rArmZ, 0.82, sb);
      lForearmX = THREE.MathUtils.lerp(lForearmX, 0.32, sb);
      rForearmX = THREE.MathUtils.lerp(rForearmX, 0.38, sb);
    }

    // Override arms during PulseStake kneeling plant/retrieve animation
    if (this._stakeAction) {
      lArmX = 0.35 * kneelAmount;
      lArmZ = -0.22;
      lForearmX = 0.68 * kneelAmount;

      // Right arm reaches up-back to shoulder socket, then drives stake firmly into sand
      rArmX = 0.25 * kneelAmount + stakeReachBack * 2.15 + stakeDriveDown * 0.82;
      rArmZ = 0.18 + stakeReachBack * 0.28 - stakeDriveDown * 0.16;
      rForearmX = 0.32 + stakeReachBack * 1.15 + stakeDriveDown * 0.45;
    }

    bones.upperArmL.rotation.set(lArmX, 0, lArmZ);
    bones.upperArmR.rotation.set(rArmX, 0, rArmZ);
    bones.forearmL.rotation.set(lForearmX, 0, 0.06);
    bones.forearmR.rotation.set(rForearmX, 0, -0.06);

    // Solve Analytic 2-Bone Leg IK for Left and Right Legs (zero GC!)
    this._vFootWorldL.set(lx, lGroundY + cfg.footHeight + lLift, lz);
    this._vFootWorldR.set(rx, rGroundY + cfg.footHeight + rLift, rz);

    // Transform world ankle targets into NomadRoot local space
    this._vFootLocalL.copy(this._vFootWorldL).sub(this._pos).applyQuaternion(this._qInvYaw);
    this._vFootLocalR.copy(this._vFootWorldR).sub(this._pos).applyQuaternion(this._qInvYaw);

    const leftThighPitch = this._solveLegIK(
      'L',
      this._vFootLocalL,
      this._vFootNormalL,
      0,
      0,
      lExtraPitch
    );
    const rightThighPitch = this._solveLegIK(
      'R',
      this._vFootLocalR,
      this._vFootNormalR,
      0,
      0,
      rExtraPitch
    );

    // Update NomadRig Verlet Cloth, Split Tunic Skirt & Shaders (zero GC!)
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
      // Gradually fills back in with wind-blown sand over the second half of its lifetime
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

    // Publish world hand positions (zero GC)
    if (this._rig && this._rig.sockets) {
      this._rig.sockets.leftHand.getWorldPosition(st.nomadHandLeft);
      this._rig.sockets.rightHand.getWorldPosition(st.nomadHandRight);
    }

    // Determine canonical locomotion state badge
    if (this._stakeAction === 'PLANT') {
      st.nomadState = 'PLANT_STAKE';
    } else if (this._stakeAction === 'RETRIEVE') {
      st.nomadState = 'RETRIEVE_STAKE';
    } else if (!this._grounded) {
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
