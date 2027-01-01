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

    // Lighting matching Session 1 exactly
    this._sunDir = new THREE.Vector3(0.55, 0.36, -0.75).normalize();
    this._sunLight = null;
    this._sunRight = new THREE.Vector3();
    this._sunUp = new THREE.Vector3();
    this._shadowExtent = 18;
    this._shadowMapSize = 1024;

    // Sculpted steep slip-face dune ridge overlay
    this._duneMesh = null;
    this._duneGeo = null;
    this._duneMat = null;
    this._duneTex = null;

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
    // 1. Renderer (Pure WebGL2, ACESFilmicToneMapping, PCFSoftShadowMap, smart DPR cap 1.5 for locked 60 FPS)
    this._renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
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
    this._sunLight.shadow.bias = -0.0004;
    this._sunLight.shadow.normalBias = 0.042;
    this._scene.add(this._sunLight);
    this._scene.add(this._sunLight.target);

    const hemi = new THREE.HemisphereLight(0x7fa8d4, 0x9c5e2b, 0.92);
    this._scene.add(hemi);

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
      createPulseStake: () => createPulseStakeMesh(),
      spawnPos,
      spawnYaw: 0,
    });

    // Initialize focus & camera immediately
    this.state.focusPosition.copy(this.state.nomadPosition);
    this._updateCamera(0.016);
    this._sandFloor.update(0.016);

    // Listeners
    window.addEventListener('resize', this._onResize);
    this._renderer.domElement.addEventListener('pointerdown', this._onPointerDown);
    window.addEventListener('pointermove', this._onPointerMove);
    window.addEventListener('pointerup', this._onPointerUp);

    // Expose lightweight handle for verification/debugging
    window.__nomadGym = this;

    // Start 60 FPS loop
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

    // Sculpted steep dune ridge mesh covering x in [-56, +56], z in [-52, +32] (72x56 for locked 60 FPS)
    const width = 112;
    const depth = 86;
    const segX = 72;
    const segZ = 56;
    const centerZ = -10;

    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const posAttr = geo.attributes.position;
    for (let i = 0; i < posAttr.count; i++) {
      const wx = posAttr.getX(i);
      const wz = posAttr.getZ(i) + centerZ;
      const offset = getTestDuneOffset(wx, wz);
      // Slight -0.06m tuck strictly at perimeter where offset == 0 so edges feather cleanly beneath SandFloor
      const seamTuck = offset < 0.08 ? (offset / 0.08 - 1.0) * 0.14 : 0.02;
      const wy = baseHeight(wx, wz) + offset + seamTuck;
      posAttr.setXYZ(i, wx, wy, wz);
    }
    geo.computeVertexNormals();
    this._duneGeo = geo;

    const maxAniso = Math.min(this._renderer.capabilities.getMaxAnisotropy(), 4);
    this._duneTex = createDuneOverlayTextures(maxAniso);

    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._duneTex.colorMap,
      bumpMap: this._duneTex.bumpMap,
      bumpScale: 0.14,
      roughness: 0.94,
      metalness: 0.0,
    });

    const uSunDir = { value: this._sunDir.clone() };
    mat.customProgramCacheKey = () => 'erg-test-dune-ridge-v1';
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
          varying vec3 vDuneWorldNormal;`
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
    const speed = this.state.nomadSpeed;
    const sliding = this.state.nomadSliding;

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
    } else {
      // Third-Person Follow with gentle right-shoulder framing highlighting billowing cloak
      this._camYaw -= dx * 0.0042;
      this._camPitch = THREE.MathUtils.clamp(this._camPitch + dy * 0.0036, -0.18, 1.05);
      this._camDistTarget = THREE.MathUtils.clamp(this._camDistTarget + wheel * 1.8, 2.8, 6.2);
      this._camDist += (this._camDistTarget - this._camDist) * (1.0 - Math.exp(-8.0 * dt));

      const dynamicDist = this._camDist + (sliding ? 0.65 : Math.min(0.45, speed * 0.045));
      const shoulderRightX = Math.cos(this._camYaw) * 0.36;
      const shoulderRightZ = -Math.sin(this._camYaw) * 0.36;

      this._vCamTarget.set(
        pos.x + shoulderRightX,
        pos.y + (sliding ? 1.02 : 1.32),
        pos.z + shoulderRightZ
      );

      const cosP = Math.cos(this._camPitch);
      const sinP = Math.sin(this._camPitch);
      this._vCamDesired.set(
        this._vCamTarget.x + Math.sin(this._camYaw) * cosP * dynamicDist,
        this._vCamTarget.y + sinP * dynamicDist,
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
      const followRate = 1.0 - Math.exp(-12.5 * dt);
      this._vCamPos.lerp(this._vCamDesired, followRate);
      this._vCamLookCur.lerp(this._vCamTarget, 1.0 - Math.exp(-16.0 * dt));
    }

    // Speed-reactive FOV shift (calm 50 deg -> sprint 58 deg -> dune-slide 64 deg; tight 44 deg in Inspect)
    const targetFov =
      this._cameraMode === 'INSPECT'
        ? 44
        : sliding
          ? 64
          : 50 + Math.min(8.5, Math.max(0, speed - 3.5) * 1.9);
    if (Math.abs(targetFov - this._fovCurrent) > 0.02) {
      this._fovCurrent += (targetFov - this._fovCurrent) * (1.0 - Math.exp(-6.5 * dt));
      this._camera.fov = this._fovCurrent;
      this._camera.updateProjectionMatrix();
    }

    this._camera.position.copy(this._vCamPos);
    this._camera.lookAt(this._vCamLookCur);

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

    // Sync world focus & camera
    this.state.focusPosition.copy(this.state.nomadPosition);
    this._updateCamera(dt);
    this._updateShadowFrustum();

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
    this._renderer.setSize(w, h);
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
    this._envRT?.dispose();
    this._renderer?.dispose();
    this.events.clear();
  }
}
