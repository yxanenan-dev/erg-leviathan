import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EventBus } from '../core/EventBus.js';
import { GameState, AppMode } from '../core/GameState.js';
import { InputManager } from '../core/InputManager.js';
import { SandFloor } from '../modules/desert/SandFloor.js';
import { DesertAudio } from '../modules/audio/DesertAudio.js';
import { NomadRig, createPulseStakeMesh } from '../systems/NomadRig.js';
import { NomadLogic } from '../systems/NomadLogic.js';

/**
 * Computes the height offset (>= 0) of the sculpted asymmetric steep slip-face test dune
 * layered seamlessly atop Session 1's SandFloor.
 *
 * Geometry profile:
 * - Crest ridge along z ≈ -12m (curved gently like a real barchan dune)
 * - Gentle climbable windward slope on +Z side (z = +24 -> -12, ~12–15 deg)
 * - Long dramatic sunlit leeward slip face on -Z side (z = -12 -> -46, ~27–31 deg)
 * - Smoothly feathers to 0 at perimeter so it merges seamlessly into SandFloor with zero seam.
 *
 * @param {number} x
 * @param {number} z
 * @returns {number}
 */
function getTestDuneOffset(x, z) {
  // Subtle crescent curvature along the ridge crest
  const crestZ = -12.0 + Math.sin(x * 0.032) * 3.8 + (x * x) * 0.0028;
  const dz = z - crestZ; // >0 windward (+Z), <0 leeward slip face (-Z)

  // Smooth lateral envelope fading cleanly to 0 by |x| = 54m
  const ax = Math.abs(x) / 54.0;
  if (ax >= 1.0) return 0;
  const latEnv = 1.0 - ax * ax * (3.0 - 2.0 * ax);

  // Asymmetric longitudinal envelope: gentle windward (+38m), steep slip face (-34m)
  let longProfile = 0;
  if (dz >= 0) {
    if (dz >= 38.0) return 0;
    const t = dz / 38.0;
    const s = 1.0 - t * t * (3.0 - 2.0 * t);
    longProfile = Math.pow(s, 1.18);
  } else {
    const adz = -dz;
    if (adz >= 34.0) return 0;
    const t = adz / 34.0;
    // Crisp wind-carved slip face curve (~28–31 deg mid-face slope for ideal dune-surfing & IK!)
    const s = 1.0 - t * t * (3.0 - 2.0 * t);
    longProfile = Math.pow(s, 1.48);
  }

  // Subtle organic wind-drift secondary ridge undulation
  const ripple = 1.0 + 0.045 * Math.sin(x * 0.09 + z * 0.06);
  return 13.4 * latEnv * longProfile * ripple;
}

/**
 * Generates matching golden-ochre wind-rippled desert sand CanvasTexture for the test dune ridge
 * so it merges seamlessly with SandFloor.js (zero external assets).
 * @param {number} maxAnisotropy
 */
function createDuneOverlayTextures(maxAnisotropy) {
  const size = 256;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');
  const cImg = cCtx.createImageData(size, size);
  const cData = cImg.data;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');
  const bImg = bCtx.createImageData(size, size);
  const bData = bImg.data;

  for (let y = 0; y < size; y++) {
    const vRad = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const uRad = (x / size) * Math.PI * 2;
      const warpA =
        Math.sin(uRad * 2 + vRad) * 0.65 +
        Math.cos(uRad * 3 - vRad * 2) * 0.42;
      const r1 = Math.pow(Math.sin(vRad * 9 + uRad * 2 + warpA * 2.1) * 0.5 + 0.5, 1.35);
      const r2 = Math.sin(vRad * 19 - uRad * 4 + Math.cos(uRad * 2 + vRad * 2) * 1.4) * 0.5 + 0.5;
      const combined = r1 * 0.72 + r2 * 0.28;
      const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      const grain = n - Math.floor(n);

      const idx = (y * size + x) * 4;
      cData[idx] = Math.min(255, Math.round(202 + combined * 30 + (grain - 0.5) * 14));
      cData[idx + 1] = Math.min(255, Math.round(150 + combined * 28 + (grain - 0.5) * 11));
      cData[idx + 2] = Math.min(255, Math.round(92 + combined * 22 + (grain - 0.5) * 9));
      cData[idx + 3] = 255;

      const bv = Math.min(255, Math.max(0, Math.round(combined * 212 + grain * 42)));
      bData[idx] = bv;
      bData[idx + 1] = bv;
      bData[idx + 2] = bv;
      bData[idx + 3] = 255;
    }
  }
  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(20, 16);
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(20, 16);
  bumpMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap };
}

/**
 * Session 2 Sandbox Orchestrator: `02_nomad_gym.html`.
 * Integrates Session 1's `SandFloor` & `DesertAudio` with `NomadRig` ("Silent Wayfarer"),
 * `NomadLogic` (2-bone IK, Drift-Step, dune-sliding, PulseStake & ScaleHooks),
 * dual camera modes (Third-Person Follow + [V] Inspect / Turntable), and zero-GC update loop.
 */
export class NomadGymEngine {
  /**
   * @param {{
   *   container: HTMLElement,
   *   onHudUpdate?: (snap: any) => void
   * }} options
   */
  constructor(options) {
    this._container = options.container;
    this._onHudUpdate = options.onHudUpdate || null;

    this.events = new EventBus();
    this.state = new GameState();
    this.state.appMode = AppMode.PLAYING;

    this._renderer = null;
    this._scene = null;
    this._camera = null;
    this._envRT = null;
    this._input = null;

    this._sandFloor = new SandFloor();
    this._audio = new DesertAudio();
    this._nomadRig = null;
    this._nomadLogic = new NomadLogic();

    // Lighting matching Session 1 + warm desert sand ground-bounce fill
    this._sunDir = new THREE.Vector3(0.55, 0.36, -0.75).normalize();
    this._sunLight = null;
    this._bounceLight = null;
    this._sunRight = new THREE.Vector3();
    this._sunUp = new THREE.Vector3();
    this._shadowExtent = 14;
    this._shadowMapSize = 2048;

    // Sculpted steep slip-face dune ridge overlay
    this._duneMesh = null;
    this._duneGeo = null;
    this._duneMat = null;
    this._duneTex = null;

    // Ambient wind-blown desert dust motes (zero-GC pre-allocated Points volume)
    this._dustCount = 260;
    this._dustHalfSpan = 11.0;
    this._dustPoints = null;
    this._dustGeo = null;
    this._dustMat = null;
    this._dustPositions = null;
    this._dustRelY = null;
    this._dustPhases = null;
    this._dustSpeeds = null;

    // Dual Camera State (Third-Person + [V] Inspect/Turntable)
    this._cameraMode = 'THIRD_PERSON'; // 'THIRD_PERSON' | 'INSPECT'
    this._camYaw = 0.22; // Slight 3/4 framing behind Nomad on start
    this._camPitch = 0.24;
    this._camDist = 4.0;
    this._camDistTarget = 4.0;
    this._inspectYaw = 2.65; // Front-3/4 hero angle to immediately inspect hood, goggles, shawl & cloak!
    this._inspectPitch = 0.14;
    this._inspectDist = 2.45;
    this._fovCurrent = 50;

    // Cinematic camera inertia & trauma micro-shake scalars (zero GC)
    this._camSpeedLag = 0;
    this._camSpeedLagVel = 0;
    this._camLatShift = 0;
    this._camVertLag = 0;
    this._camTrauma = 0;
    this._shakeTime = 0;

    // Drag-to-orbit fallback when pointer is not locked (works seamlessly alongside Pointer Lock)
    this._isDragging = false;
    this._dragLastX = 0;
    this._dragLastY = 0;
    this._dragDeltaX = 0;
    this._dragDeltaY = 0;

    // Frame timing & FPS tracker
    this._clock = new THREE.Clock();
    this._rafId = 0;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._hudTimer = 0;
    this._disposed = false;

    // Pre-allocated zero-GC scratch objects
    this._vUp = new THREE.Vector3(0, 1, 0);
    this._vCamPos = new THREE.Vector3();
    this._vCamDesired = new THREE.Vector3();
    this._vCamTarget = new THREE.Vector3();
    this._vCamLookCur = new THREE.Vector3();
    this._vLookTemp = new THREE.Vector3();
    this._vShakeOff = new THREE.Vector3();
    this._vShadowCenter = new THREE.Vector3();
    this._vNormalScratch = new THREE.Vector3();
    this._lookDelta = { x: 0, y: 0 };
    this._camInitialized = false;

    // Pre-allocated HUD snapshot object (zero per-frame GC!)
    this._hudSnap = {
      nomadState: 'IDLE',
      driftStepActive: false,
      scaleHooksState: 'BELT_STOWED',
      pulseStakeState: 'BACK_MOUNTED',
      cameraMode: 'THIRD_PERSON',
      seismicSignature: 0,
      speed: 0,
      slopeDeg: 0,
      fps: 60,
      muted: false,
      pointerLocked: false,
    };

    this._onResize = this._onResize.bind(this);
    this._onPointerDown = this._onPointerDown.bind(this);
    this._onPointerMove = this._onPointerMove.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
    this._tick = this._tick.bind(this);
  }

  init() {
    // 1. Renderer (Pure WebGL2, ACESFilmicToneMapping, PCFSoftShadowMap, crisp retina DPR 2.0)
    this._renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.0));
    this._renderer.setSize(this._container.clientWidth || window.innerWidth, this._container.clientHeight || window.innerHeight);
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = 1.08;
    this._renderer.shadowMap.enabled = true;
    this._renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this._container.appendChild(this._renderer.domElement);

    // 2. Scene, Fog & IBL matching Session 1
    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color('#dca86e');
    this._scene.fog = new THREE.FogExp2('#dca86e', 0.0029);

    const pmrem = new THREE.PMREMGenerator(this._renderer);
    this._envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this._scene.environment = this._envRT.texture;
    this._scene.environmentIntensity = 0.55;
    pmrem.dispose();

    // 3. Camera
    const aspect =
      (this._container.clientWidth || window.innerWidth) /
      Math.max(1, this._container.clientHeight || window.innerHeight);
    this._camera = new THREE.PerspectiveCamera(50, aspect, 0.12, 1100);

    // 4. Lighting matching Session 1
    this._sunRight.crossVectors(this._vUp, this._sunDir).normalize();
    this._sunUp.crossVectors(this._sunDir, this._sunRight).normalize();

    this._sunLight = new THREE.DirectionalLight(0xffe8c2, 3.05);
    this._sunLight.position.copy(this._sunDir).multiplyScalar(120);
    this._sunLight.castShadow = true;
    this._sunLight.shadow.mapSize.width = this._shadowMapSize;
    this._sunLight.shadow.mapSize.height = this._shadowMapSize;
    this._sunLight.shadow.camera.near = 20;
    this._sunLight.shadow.camera.far = 230;
    const d = this._shadowExtent;
    this._sunLight.shadow.camera.left = -d;
    this._sunLight.shadow.camera.right = d;
    this._sunLight.shadow.camera.top = d;
    this._sunLight.shadow.camera.bottom = -d;
    this._sunLight.shadow.bias = -0.0003;
    this._sunLight.shadow.normalBias = 0.032;
    this._scene.add(this._sunLight);
    this._scene.add(this._sunLight.target);

    const hemi = new THREE.HemisphereLight(0x7fa8d4, 0x9c5e2b, 0.92);
    this._scene.add(hemi);

    // Warm desert sand ground-bounce light catching underside of hood, shawl cuff & cloak lining
    this._bounceLight = new THREE.DirectionalLight(0xd99b56, 0.55);
    this._bounceLight.position.set(-0.45, -0.52, 0.72).normalize().multiplyScalar(60);
    this._bounceLight.castShadow = false;
    this._scene.add(this._bounceLight);

    // 5. Input Manager (pointer lock enabled + seamless drag-orbit fallback for Inspect/turntable)
    this._input = new InputManager(this._renderer.domElement);
    this._input.setPointerLockEnabled(false); // Click-drag works smoothly right away; double-click or button enables pointer lock!

    // 6. Initialize Session 1 SandFloor & Audio
    this._sandFloor.init(this._scene, {
      events: this.events,
      state: this.state,
      renderer: this._renderer,
      sunDirection: this._sunDir,
    });
    this._audio.init(this._scene, {
      events: this.events,
      state: this.state,
    });

    // 7. Build seamless Steep Slip-Face Dune Ridge & wrap GameState terrain queries cleanly
    this._buildSteepDuneRidge();

    // 8. Create NomadRig ("Silent Wayfarer") & NomadLogic
    this._nomadRig = new NomadRig({ sunDirection: this._sunDir });
    this._scene.add(this._nomadRig.root);

    // Spawn Nomad near the sunlit windward shoulder overlooking the steep slip-face crest (-Z)
    const spawnPos = new THREE.Vector3(0, 0, 2.5);
    this._nomadLogic.init(this._scene, {
      state: this.state,
      events: this.events,
      input: this._input,
      rig: this._nomadRig,
      createPulseStake: () =>
        createPulseStakeMesh({
          bronzeMat: this._nomadRig._mats.bronzeMat,
          darkMetalMat: this._nomadRig._mats.darkMetalMat,
          leatherMat: this._nomadRig._mats.bootMat,
        }),
      spawnPos,
      spawnYaw: 0,
    });

    // 9. Ambient wind-blown desert dust motes volume around Nomad
    this._buildDustMotes();

    // 10. Subscribe camera trauma micro-shake & impact cushion to physical gameplay events
    this.events.on('nomad:landed', ({ impactSpeed = 0, tier = 'LIGHT' } = {}) => {
      const add =
        tier === 'HEAVY' || impactSpeed >= 10.5
          ? 0.72
          : tier === 'MEDIUM' || impactSpeed >= 5.5
            ? 0.36
            : 0.16;
      this._addCameraTrauma(add);
      this._camVertLag = Math.max(-0.28, this._camVertLag - add * 0.24);
    });
    this.events.on('nomad:brakeSkid', ({ intensity = 1.0 } = {}) => {
      this._addCameraTrauma(0.24 * Math.min(1.25, intensity));
    });
    this.events.on('nomad:stakeImpact', ({ intensity = 1.0 } = {}) => {
      this._addCameraTrauma(0.55 * Math.min(1.25, intensity));
      this._camVertLag = Math.max(-0.28, this._camVertLag - 0.12);
    });
    this.events.on('pulseStake:thump', ({ intensity = 1.0, position = null } = {}) => {
      let atten = 1.0;
      if (position) {
        const dist = position.distanceTo(this.state.nomadPosition);
        atten = Math.max(0, 1.0 - dist / 28.0);
      }
      if (atten > 0.02) {
        this._addCameraTrauma(0.24 * Math.min(1.2, intensity) * atten);
      }
    });

    // Initialize focus, dust motes & camera immediately
    this.state.focusPosition.copy(this.state.nomadPosition);
    this._updateCamera(0.016);
    this._updateDustMotes(0.016);
    this._sandFloor.update(0.016);

    // Listeners
    window.addEventListener('resize', this._onResize);
    this._renderer.domElement.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);

    // Expose lightweight handle for verification/debugging
    window.__nomadGym = this;

    // Start render loop
    this._clock.start();
    this._rafId = requestAnimationFrame(this._tick);
  }

  /**
   * Builds the sculpted asymmetric steep slip-face dune ridge seamlessly layered over SandFloor
   * and wraps GameState's terrain queries so IK, sliding, footprints, dust, and camera all share it.
   */
  _buildSteepDuneRidge() {
    const baseHeight = this.state.getSandHeight;
    const baseDisplaced = this.state.getDisplacedSandHeight;

    // Combined terrain queries (zero GC!)
    const combinedHeight = (x, z) => baseHeight(x, z) + getTestDuneOffset(x, z);
    const combinedDisplaced = (x, z) => baseDisplaced(x, z) + getTestDuneOffset(x, z);
    const combinedNormal = (x, z, out) => {
      const eps = 0.55;
      const hL = combinedDisplaced(x - eps, z);
      const hR = combinedDisplaced(x + eps, z);
      const hD = combinedDisplaced(x, z - eps);
      const hU = combinedDisplaced(x, z + eps);
      return out.set(hL - hR, 2.0 * eps, hD - hU).normalize();
    };

    this.state.getSandHeight = combinedHeight;
    this.state.getDisplacedSandHeight = combinedDisplaced;
    this.state.getSandNormal = combinedNormal;

    // High-resolution sculpted steep dune ridge mesh covering x in [-56, +56], z in [-52, +32]
    const width = 112;
    const depth = 86;
    const segX = 112;
    const segZ = 86;
    const centerZ = -10;

    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const posAttr = geo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const wx = posAttr.getX(i);
      const wz = posAttr.getZ(i) + centerZ;
      const offset = getTestDuneOffset(wx, wz);
      // Slight tuck strictly at perimeter where offset == 0 so edges feather cleanly beneath SandFloor
      const seamTuck = offset < 0.08 ? (offset / 0.08 - 1.0) * 0.14 : 0.02;
      const wy = baseHeight(wx, wz) + offset + seamTuck;
      posAttr.setXYZ(i, wx, wy, wz);
    }
    geo.computeVertexNormals();
    this._duneGeo = geo;

    const maxAniso = Math.min(this._renderer.capabilities.getMaxAnisotropy(), 8);
    this._duneTex = createDuneOverlayTextures(maxAniso);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._duneTex.colorMap,
      bumpMap: this._duneTex.bumpMap,
      bumpScale: 0.15,
      roughness: 0.93,
      metalness: 0.0,
    });

    const uSunDir = { value: this._sunDir.clone() };
    mat.customProgramCacheKey = () => 'erg-test-dune-ridge-v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = uSunDir;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vDuneWorldPos;
          varying vec3 vDuneWorldNormal;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 dWp = modelMatrix * vec4(transformed, 1.0);
          vDuneWorldPos = dWp.xyz;
          vDuneWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uSunDir;
          varying vec3 vDuneWorldPos;
          varying vec3 vDuneWorldNormal;
          vec3 ergQuartzHash3(vec2 p) {
            vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
            p3 += dot(p3, p3.yxz + 33.33);
            return fract((p3.xxy + p3.yzz) * p3.zyx);
          }`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 ergN = normalize(vDuneWorldNormal);
          float ergSunFacing = clamp(dot(ergN, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
          float ergHeightT = smoothstep(-9.0, 16.0, vDuneWorldPos.y);
          vec3 shadowSienna = vec3(0.56, 0.35, 0.17);
          vec3 warmAmber = vec3(0.84, 0.58, 0.30);
          vec3 sunlitOchre = vec3(0.98, 0.78, 0.49);
          float warmth = clamp(ergHeightT * 0.48 + ergSunFacing * 0.52, 0.0, 1.0);
          vec3 sandTint = mix(shadowSienna, warmAmber, smoothstep(0.0, 0.55, warmth));
          sandTint = mix(sandTint, sunlitOchre, smoothstep(0.45, 1.0, warmth));
          diffuseColor.rgb *= sandTint;`
        )
        .replace(
          '#include <opaque_fragment>',
          `#include <opaque_fragment>
          {
            vec3 qN = normalize(vDuneWorldNormal);
            vec3 qToCam = cameraPosition - vDuneWorldPos;
            float qDist = length(qToCam);
            float qDistFade = 1.0 - smoothstep(4.5, 36.0, qDist);
            float qSunMask = smoothstep(0.06, 0.44, dot(qN, uSunDir));
            if (qDistFade * qSunMask > 0.005) {
              vec3 qViewDir = qToCam / max(0.001, qDist);
              vec3 qHalf = normalize(uSunDir + qViewDir);
              vec2 qCellA = floor(vDuneWorldPos.xz * 26.0);
              vec3 qHashA = ergQuartzHash3(qCellA);
              vec3 qFacetA = normalize(qN + vec3(qHashA.x - 0.5, 0.32, qHashA.y - 0.5) * 0.62);
              float qGlintA = pow(max(dot(qFacetA, qHalf), 0.0), 130.0) * smoothstep(0.56, 0.96, qHashA.z);

              vec2 qCellB = floor(vDuneWorldPos.xz * 48.0 + vec2(17.3, 9.1));
              vec3 qHashB = ergQuartzHash3(qCellB);
              vec3 qFacetB = normalize(qN + vec3(qHashB.x - 0.5, 0.28, qHashB.y - 0.5) * 0.68);
              float qGlintB = pow(max(dot(qFacetB, qHalf), 0.0), 165.0) * smoothstep(0.62, 0.97, qHashB.z);

              float qSparkle = (qGlintA + qGlintB * 0.85) * qSunMask * qDistFade;
              gl_FragColor.rgb += vec3(1.58, 1.34, 0.88) * (qSparkle * 0.88);
            }
          }`
        )
        .replace(
          '#include <fog_fragment>',
          `#ifdef USE_FOG
            #ifdef FOG_EXP2
              float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
            #else
              float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
            #endif
            vec3 ergViewRay = normalize(vDuneWorldPos - cameraPosition);
            float ergSunScatter = pow(max(dot(ergViewRay, uSunDir), 0.0), 2.5);
            vec3 ergAntiSunFog = fogColor * vec3(0.95, 0.94, 0.97);
            vec3 ergSunInScatterFog = fogColor * vec3(1.10, 1.03, 0.88);
            vec3 ergDirectionalFog = mix(ergAntiSunFog, ergSunInScatterFog, ergSunScatter);
            gl_FragColor.rgb = mix( gl_FragColor.rgb, ergDirectionalFog, fogFactor );
          #endif`
        );
    };

    this._duneMat = mat;
    this._duneMesh = new THREE.Mesh(geo, mat);
    this._duneMesh.name = 'SculptedSteepDuneRidge';
    this._duneMesh.receiveShadow = true;
    this._scene.add(this._duneMesh);
  }

  /**
   * Builds a zero-GC ambient wind-blown golden desert dust mote volume (~260 particles)
   * wrapping seamlessly around Nomad with backlit sun scatter.
   */
  _buildDustMotes() {
    const count = this._dustCount;
    const span = this._dustHalfSpan * 2.0;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const speeds = new Float32Array(count);
    const relY = new Float32Array(count);

    const origin = this.state.nomadPosition;
    // Deterministic pseudo-random seeding so particle distribution is crisp & repeatable
    let seed = 133791;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i++) {
      const px = origin.x + (rand() - 0.5) * span;
      const pz = origin.z + (rand() - 0.5) * span;
      const ry = 0.14 + Math.pow(rand(), 1.35) * 6.35;
      const groundY = this.state.getSandHeight(px, pz);

      positions[i * 3] = px;
      positions[i * 3 + 1] = groundY + ry;
      positions[i * 3 + 2] = pz;

      relY[i] = ry;
      sizes[i] = 0.85 + Math.pow(rand(), 1.6) * 1.65;
      phases[i] = rand() * Math.PI * 2.0;
      speeds[i] = 0.65 + rand() * 0.85;
    }

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this._renderer.getPixelRatio() },
        uSunDir: { value: this._sunDir.clone() },
        uFocusPos: { value: origin.clone() },
        uHalfSpan: { value: this._dustHalfSpan },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        uniform vec3 uSunDir;
        uniform vec3 uFocusPos;
        uniform float uHalfSpan;
        varying float vAlpha;
        varying float vSunGlow;

        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vec4 mvPosition = viewMatrix * worldPos;
          float viewDist = max(0.8, -mvPosition.z);

          vec2 dXZ = worldPos.xz - uFocusPos.xz;
          float edgeDist = max(abs(dXZ.x), abs(dXZ.y));
          float edgeFade = 1.0 - smoothstep(uHalfSpan * 0.68, uHalfSpan * 0.98, edgeDist);
          float nearFade = smoothstep(0.65, 2.2, viewDist);

          vec3 viewRay = normalize(worldPos.xyz - cameraPosition);
          vSunGlow = pow(max(dot(viewRay, uSunDir), 0.0), 3.0);

          float twinkle = 0.72 + 0.28 * sin(uTime * 1.9 + aPhase * 3.1);
          vAlpha = edgeFade * nearFade * twinkle * (0.28 + vSunGlow * 0.42);

          gl_PointSize = clamp(aSize * uPixelRatio * (19.0 / viewDist), 1.4, 10.5);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying float vSunGlow;

        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c);
          if (r > 0.5) discard;
          float soft = smoothstep(0.5, 0.06, r);
          soft *= soft;
          vec3 col = mix(vec3(0.95, 0.77, 0.48), vec3(1.0, 0.95, 0.76), vSunGlow);
          gl_FragColor = vec4(col, soft * vAlpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const points = new THREE.Points(geo, mat);
    points.name = 'DesertAmbientDustMotes';
    points.frustumCulled = false;
    this._scene.add(points);

    this._dustPositions = positions;
    this._dustRelY = relY;
    this._dustPhases = phases;
    this._dustSpeeds = speeds;
    this._dustGeo = geo;
    this._dustMat = mat;
    this._dustPoints = points;
  }

  /**
   * Advances ambient desert dust motes along live wind vector with zero allocations.
   * @param {number} dt
   */
  _updateDustMotes(dt) {
    if (!this._dustPositions || !this._dustGeo || !this._dustMat) return;
    const pos = this._dustPositions;
    const relY = this._dustRelY;
    const phases = this._dustPhases;
    const speeds = this._dustSpeeds;
    const count = this._dustCount;
    const half = this._dustHalfSpan;
    const span = half * 2.0;

    const focus = this.state.nomadPosition;
    const fx = focus.x;
    const fz = focus.z;
    const wDir = this.state.windDirection;
    const wSpd = this.state.windStrength * 1.55;
    const wx = wDir.x * wSpd;
    const wz = wDir.z * wSpd;
    const crossX = -wDir.z;
    const crossZ = wDir.x;
    const t = this.state.elapsedTime;
    const getH = this.state.getSandHeight;

    for (let i = 0; i < count; i++) {
      const idx = i * 3;
      const spd = speeds[i];
      const ph = phases[i];
      const eddy = Math.sin(t * 0.85 + ph) * 0.28 * spd;

      let px = pos[idx] + (wx * spd + crossX * eddy) * dt;
      let pz = pos[idx + 2] + (wz * spd + crossZ * eddy) * dt;
      let ry = relY[i] + Math.sin(t * 0.62 + ph * 1.7) * 0.16 * dt;

      // Seamless toroidal volume wrap around Nomad
      const dx = px - fx;
      if (dx > half) px -= span;
      else if (dx < -half) px += span;

      const dz = pz - fz;
      if (dz > half) pz -= span;
      else if (dz < -half) pz += span;

      if (ry < 0.12) ry = 6.45;
      else if (ry > 6.55) ry = 0.16;

      relY[i] = ry;
      pos[idx] = px;
      pos[idx + 1] = getH(px, pz) + ry;
      pos[idx + 2] = pz;
    }

    this._dustGeo.attributes.position.needsUpdate = true;
    this._dustMat.uniforms.uTime.value = t;
    this._dustMat.uniforms.uFocusPos.value.copy(focus);
  }

  _addCameraTrauma(amount) {
    this._camTrauma = Math.min(1.0, this._camTrauma + amount);
  }

  _onPointerDown(e) {
    if (e.button !== 0) return;
    this._isDragging = true;
    this._dragLastX = e.clientX;
    this._dragLastY = e.clientY;
  }

  _onPointerMove(e) {
    if (!this._isDragging || this._input.isPointerLocked()) return;
    const dx = Math.max(-120, Math.min(120, e.clientX - this._dragLastX));
    const dy = Math.max(-120, Math.min(120, e.clientY - this._dragLastY));
    this._dragLastX = e.clientX;
    this._dragLastY = e.clientY;
    this._dragDeltaX += dx;
    this._dragDeltaY += dy;
  }

  _onPointerUp() {
    this._isDragging = false;
  }

  toggleCameraMode() {
    if (this._cameraMode === 'THIRD_PERSON') {
      this._cameraMode = 'INSPECT';
      // Frame a dramatic 3/4 front-left hero view showing hood, goggles, shawl, rope belt & cloak lining
      this._inspectYaw = this.state.nomadYaw + Math.PI - 0.52;
      this._inspectPitch = 0.14;
      this._inspectDist = 2.45;
    } else {
      this._cameraMode = 'THIRD_PERSON';
      this._camYaw = this.state.nomadYaw + 0.15;
      this._camPitch = 0.24;
    }
    this.state.cameraMode = this._cameraMode;
  }

  toggleMute() {
    this.state.muted = !this.state.muted;
    this.events.emit('audio:muteChanged', { muted: this.state.muted });
  }

  reset() {
    this._nomadLogic.reset();
    this._cameraMode = 'THIRD_PERSON';
    this.state.cameraMode = 'THIRD_PERSON';
    this._camYaw = 0.22;
    this._camPitch = 0.24;
    this._camDist = 4.0;
    this._camDistTarget = 4.0;
    this._camSpeedLag = 0;
    this._camSpeedLagVel = 0;
    this._camLatShift = 0;
    this._camVertLag = 0;
    this._camTrauma = 0;
    this._camInitialized = false;
  }

  /**
   * Keeps the directional sun shadow frustum centered on Nomad, snapped to exact
   * light-space texel increments to prevent shadow swimming (zero GC).
   */
  _updateShadowFrustum() {
    const focus = this.state.nomadPosition;
    const texelSize = (this._shadowExtent * 2) / this._shadowMapSize;

    const projR = Math.round(focus.dot(this._sunRight) / texelSize) * texelSize;
    const projU = Math.round(focus.dot(this._sunUp) / texelSize) * texelSize;
    const projD = focus.dot(this._sunDir);

    this._vShadowCenter
      .set(0, 0, 0)
      .addScaledVector(this._sunRight, projR)
      .addScaledVector(this._sunUp, projU)
      .addScaledVector(this._sunDir, projD);

    this._sunLight.target.position.copy(this._vShadowCenter);
    this._sunLight.position
      .copy(this._vShadowCenter)
      .addScaledVector(this._sunDir, 120);
    this._sunLight.target.updateMatrixWorld();
  }

  _updateCamera(dt) {
    // Combine Pointer Lock raw look delta + smooth drag-orbit delta (zero GC)
    this._input.consumeLookDelta(this._lookDelta);
    const dx = this._lookDelta.x + this._dragDeltaX;
    const dy = this._lookDelta.y + this._dragDeltaY;
    this._dragDeltaX = 0;
    this._dragDeltaY = 0;
    const wheel = this._input.consumeWheelDelta();

    const pos = this.state.nomadPosition;
    const vel = this.state.nomadVelocity;
    const speed = this.state.nomadSpeed;
    const sliding = this.state.nomadSliding;
    const grounded = this.state.nomadGrounded;
    const nomadState = this.state.nomadState;
    const driftActive = this.state.driftStepActive;

    // Second-order spring pull-back lag for sprinting & steep dune-surfing
    const targetSpeedLag =
      this._cameraMode === 'INSPECT'
        ? 0
        : sliding
          ? 0.84
          : Math.min(0.62, Math.max(0, speed - 2.4) * 0.12);
    const lagForce = (targetSpeedLag - this._camSpeedLag) * 26.0 - this._camSpeedLagVel * 9.8;
    this._camSpeedLagVel += lagForce * dt;
    this._camSpeedLag = THREE.MathUtils.clamp(this._camSpeedLag + this._camSpeedLagVel * dt, -0.15, 1.05);

    // Subtle vertical jump anticipation & landing/kneel cushion
    const targetVertLag =
      this._cameraMode === 'INSPECT'
        ? 0
        : !grounded
          ? THREE.MathUtils.clamp(-vel.y * 0.022, -0.18, 0.16)
          : nomadState === 'HEAVY_LAND'
            ? -0.18
            : nomadState === 'PLANT_STAKE'
              ? -0.14
              : 0;
    this._camVertLag += (targetVertLag - this._camVertLag) * (1.0 - Math.exp(-6.2 * dt));

    if (this._cameraMode === 'INSPECT') {
      // Close 360-degree turntable / inspect orbit around Nomad
      this._inspectYaw -= dx * 0.0062;
      this._inspectPitch = THREE.MathUtils.clamp(this._inspectPitch + dy * 0.0048, -0.35, 1.05);
      this._inspectDist = THREE.MathUtils.clamp(this._inspectDist + wheel * 1.4, 1.35, 4.4);

      const cosP = Math.cos(this._inspectPitch);
      const sinP = Math.sin(this._inspectPitch);
      this._vCamTarget.set(pos.x, pos.y + 1.08, pos.z);
      this._vCamDesired.set(
        this._vCamTarget.x + Math.sin(this._inspectYaw) * cosP * this._inspectDist,
        this._vCamTarget.y + sinP * this._inspectDist,
        this._vCamTarget.z + Math.cos(this._inspectYaw) * cosP * this._inspectDist
      );
      this._camLatShift *= Math.exp(-8.0 * dt);
    } else {
      // Third-Person Follow with organic right-shoulder + lateral carving/Drift-Step framing inertia
      this._camYaw -= dx * 0.0042;
      this._camPitch = THREE.MathUtils.clamp(this._camPitch + dy * 0.0036, -0.18, 1.05);
      this._camDistTarget = THREE.MathUtils.clamp(this._camDistTarget + wheel * 1.8, 2.8, 6.2);
      this._camDist += (this._camDistTarget - this._camDist) * (1.0 - Math.exp(-8.0 * dt));

      const camRightX = Math.cos(this._camYaw);
      const camRightZ = -Math.sin(this._camYaw);
      const latVel = vel.x * camRightX + vel.z * camRightZ;
      const latScale = sliding ? 0.068 : driftActive ? 0.085 : 0.052;
      const targetLatShift = THREE.MathUtils.clamp(latVel * latScale, -0.38, 0.38);
      this._camLatShift += (targetLatShift - this._camLatShift) * (1.0 - Math.exp(-4.6 * dt));

      const dynamicDist = this._camDist + this._camSpeedLag;
      const totalRightOffset = 0.36 + this._camLatShift;
      const shoulderRightX = camRightX * totalRightOffset;
      const shoulderRightZ = camRightZ * totalRightOffset;

      this._vCamTarget.set(
        pos.x + shoulderRightX,
        pos.y + (sliding ? 1.02 : 1.32) + this._camVertLag,
        pos.z + shoulderRightZ
      );

      const cosP = Math.cos(this._camPitch);
      const sinP = Math.sin(this._camPitch);
      this._vCamDesired.set(
        this._vCamTarget.x + Math.sin(this._camYaw) * cosP * dynamicDist,
        this._vCamTarget.y + sinP * dynamicDist + this._camVertLag * 0.35,
        this._vCamTarget.z + Math.cos(this._camYaw) * cosP * dynamicDist
      );
    }

    // Automatic terrain clearance using combined getDisplacedSandHeight
    const camGroundY = this.state.getDisplacedSandHeight(this._vCamDesired.x, this._vCamDesired.z);
    if (this._vCamDesired.y < camGroundY + 0.42) {
      this._vCamDesired.y = camGroundY + 0.42;
    }

    if (!this._camInitialized) {
      this._vCamPos.copy(this._vCamDesired);
      this._vCamLookCur.copy(this._vCamTarget);
      this._camInitialized = true;
    } else {
      const followRate = 1.0 - Math.exp(-(this._cameraMode === 'INSPECT' ? 14.0 : 11.5) * dt);
      this._vCamPos.lerp(this._vCamDesired, followRate);
      this._vCamLookCur.lerp(this._vCamTarget, 1.0 - Math.exp(-15.5 * dt));
    }

    // Speed-reactive FOV shift (calm 50 deg -> sprint 59 deg -> dune-slide 65 deg; tight 44 deg in Inspect)
    const targetFov =
      this._cameraMode === 'INSPECT'
        ? 44
        : sliding
          ? 65
          : 50 + Math.min(9.0, Math.max(0, speed - 3.3) * 1.95);
    if (Math.abs(targetFov - this._fovCurrent) > 0.02) {
      this._fovCurrent += (targetFov - this._fovCurrent) * (1.0 - Math.exp(-6.5 * dt));
      this._camera.fov = this._fovCurrent;
      this._camera.updateProjectionMatrix();
    }

    // Quadratic trauma micro-shake (landings, sand-braking skids, PulseStake thrust & seismic thumps)
    this._camTrauma = Math.max(0, this._camTrauma - 2.1 * dt);
    const shakeAmt = this._camTrauma * this._camTrauma * (this._cameraMode === 'INSPECT' ? 0.25 : 1.0);
    if (shakeAmt > 0.0004) {
      this._shakeTime += dt * 42.0;
      const st = this._shakeTime;
      this._vShakeOff.set(
        (Math.sin(st * 1.17) + Math.cos(st * 2.41) * 0.45) * 0.085 * shakeAmt,
        (Math.cos(st * 1.73) + Math.sin(st * 2.93) * 0.4) * 0.105 * shakeAmt,
        Math.sin(st * 0.91) * 0.06 * shakeAmt
      );
      this._camera.position.copy(this._vCamPos).add(this._vShakeOff);
      this._vLookTemp.copy(this._vCamLookCur).addScaledVector(this._vShakeOff, 0.45);
      this._camera.lookAt(this._vLookTemp);
    } else {
      this._camera.position.copy(this._vCamPos);
      this._camera.lookAt(this._vCamLookCur);
    }

    this.state.cameraPosition.copy(this._camera.position);
    this.state.cameraQuaternion.copy(this._camera.quaternion);
    this.state.pointerLocked = this._input.isPointerLocked();
  }

  _tick() {
    if (this._disposed) return;
    this._rafId = requestAnimationFrame(this._tick);

    const dt = Math.min(this._clock.getDelta(), 0.05);
    this.state.elapsedTime += dt;

    // FPS meter
    this._fpsFrames++;
    this._fpsAccum += dt;
    if (this._fpsAccum >= 0.35) {
      this.state.fps = Math.round(this._fpsFrames / this._fpsAccum);
      this._fpsFrames = 0;
      this._fpsAccum = 0;
    }

    // Global hotkeys
    if (this._input.consumeJustPressed('cameraMode')) {
      this.toggleCameraMode();
    }
    if (this._input.consumeJustPressed('mute')) {
      this.toggleMute();
    }
    if (this._input.consumeJustPressed('reset')) {
      this.reset();
    }

    // Animate subtle desert wind swell direction
    const wAngle = 0.72 + Math.sin(this.state.elapsedTime * 0.22) * 0.22;
    this.state.windDirection.set(Math.cos(wAngle), 0, Math.sin(wAngle));
    this.state.windStrength = 0.92 + Math.sin(this.state.elapsedTime * 0.68) * 0.22;

    // Movement yaw reference: Third-Person uses camera yaw; Inspect uses current third-person yaw so WASD stays intuitive
    const moveYaw = this._cameraMode === 'INSPECT' ? this._camYaw : this._camYaw;

    // Update Nomad locomotion, 2-bone IK, cloth, VFX & gear
    this._nomadLogic.update(dt, moveYaw);

    // Sync world focus, camera, shadows & ambient desert dust motes
    this.state.focusPosition.copy(this.state.nomadPosition);
    this._updateCamera(dt);
    this._updateShadowFrustum();
    this._updateDustMotes(dt);

    // Update SandFloor & DesertAudio
    this._sandFloor.update(dt);
    this._audio.update(dt);

    // Render frame
    this._renderer.render(this._scene, this._camera);

    // Clear edge triggers
    this._input.endFrame();

    // Throttled HUD updates (~20 Hz, zero GC!)
    this._hudTimer += dt;
    if (this._onHudUpdate && this._hudTimer >= 0.05) {
      this._hudTimer = 0;
      const snap = this._hudSnap;
      snap.nomadState = this.state.nomadState;
      snap.driftStepActive = this.state.driftStepActive;
      snap.scaleHooksState = this.state.scaleHooksState;
      snap.pulseStakeState = this.state.pulseStakeState;
      snap.cameraMode = this._cameraMode;
      snap.seismicSignature = this.state.seismicSignature;
      snap.speed = Math.round(this.state.nomadSpeed * 10) / 10;
      snap.slopeDeg = Math.round((this.state.nomadSlopeAngle * 180) / Math.PI);
      snap.fps = this.state.fps;
      snap.muted = this.state.muted;
      snap.pointerLocked = this.state.pointerLocked;
      this._onHudUpdate(snap);
    }
  }

  _onResize() {
    if (!this._renderer || !this._camera) return;
    const w = this._container.clientWidth || window.innerWidth;
    const h = Math.max(1, this._container.clientHeight || window.innerHeight);
    this._camera.aspect = w / h;
    this._camera.updateProjectionMatrix();
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.0));
    this._renderer.setSize(w, h);
    if (this._dustMat) {
      this._dustMat.uniforms.uPixelRatio.value = this._renderer.getPixelRatio();
    }
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('pointermove', this._onPointerMove);
    window.removeEventListener('pointerup', this._onPointerUp);
    if (this._renderer && this._renderer.domElement) {
      this._renderer.domElement.removeEventListener('pointerdown', this._onPointerDown);
    }

    this._input?.dispose();
    this._nomadLogic?.dispose();
    this._nomadRig?.dispose();
    this._sandFloor?.dispose();
    this._audio?.dispose();
    this._duneGeo?.dispose();
    this._duneMat?.dispose();
    this._duneTex?.colorMap.dispose();
    this._duneTex?.bumpMap.dispose();
    this._dustGeo?.dispose();
    this._dustMat?.dispose();
    this._envRT?.dispose();
    this._renderer?.dispose();
    this.events.clear();
  }
}
