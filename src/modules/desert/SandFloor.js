import * as THREE from 'three';
import { PLOW_TRAIL_COUNT } from '../../core/GameState.js';

/**
 * Deterministic layered sine/cosine dune height field for The Erg.
 * Produces smooth, sweeping desert dunes with 6m–13.5m amplitude.
 * @param {number} x World X in meters
 * @param {number} z World Z in meters
 * @returns {number} World Y height in meters
 */
export function getSandHeight(x, z) {
  // Primary wind-sculpted dune ridges (oriented obliquely across the erg)
  const p1 = x * 0.0115 + z * 0.0085;
  const warp1 = Math.sin(x * 0.006 - z * 0.009) * 1.15;
  const ridge1 = Math.sin(p1 + warp1);
  // Subtle ridge crest sharpening (windward gentle, leeward slightly steeper)
  const primary = (ridge1 + 0.16 * Math.sin(2.0 * (p1 + warp1))) * 5.8;

  // Secondary cross-erg swells
  const p2 = x * 0.0072 - z * 0.0145 + Math.cos(x * 0.0045 + z * 0.0055) * 0.85;
  const secondary = Math.cos(p2) * 3.4;

  // Broad basin undulation for macro horizon relief
  const macro =
    Math.sin(x * 0.0038 + 0.6) * Math.cos(z * 0.0041 - 0.4) * 2.9;

  // Medium rolling drift contours
  const drift =
    Math.sin(x * 0.026 + z * 0.019) * 0.65 +
    Math.cos(x * 0.018 - z * 0.028) * 0.45;

  return primary + secondary + macro + drift;
}

/**
 * Computes the analytical/central-difference surface normal of the dunes.
 * Zero heap allocation: writes into `out`.
 * @param {number} x
 * @param {number} z
 * @param {THREE.Vector3} out
 * @returns {THREE.Vector3}
 */
export function getSandNormal(x, z, out) {
  const eps = 0.75;
  const hL = getSandHeight(x - eps, z);
  const hR = getSandHeight(x + eps, z);
  const hD = getSandHeight(x, z - eps);
  const hU = getSandHeight(x, z + eps);
  return out.set(hL - hR, 2.0 * eps, hD - hU).normalize();
}

/**
 * Generates warm golden-ochre procedural wind-rippled desert sand textures.
 * Varied meandering ripple frequencies break up uniform parallel stripes while
 * staying lightweight (256x256) for locked 60 FPS GPU sampling.
 * @param {number} maxAnisotropy
 */
function createProceduralSandTextures(maxAnisotropy) {
  const size = 256;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const cImg = cCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const cData = cImg.data;
  const bData = bImg.data;

  const hash = (ix, iy) => {
    const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  for (let y = 0; y < size; y++) {
    const vRad = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const uRad = (x / size) * Math.PI * 2;

      // Meandering multi-angle wind drift warp so ripples branch & vary naturally
      const warpA =
        Math.sin(uRad * 2 + vRad * 1) * 0.65 +
        Math.cos(uRad * 3 - vRad * 2) * 0.42 +
        Math.sin(uRad * 1 - vRad * 3) * 0.25;
      const warpB = Math.cos(uRad * 2 + vRad * 2) * 0.55;

      // Primary asymmetric wind-sculpted ripples
      const p1 = vRad * 9 + uRad * 2 + warpA * 2.1;
      const r1 = Math.pow(Math.sin(p1) * 0.5 + 0.5, 1.35);

      // Cross-drifting finer secondary ripples modulated by warpB
      const p2 = vRad * 19 - uRad * 4 + warpB * 2.6;
      const r2 = Math.sin(p2) * 0.5 + 0.5;
      const crossWeight = 0.22 + 0.14 * (Math.sin(uRad + vRad * 2) * 0.5 + 0.5);
      const combined = r1 * (1 - crossWeight) + r2 * crossWeight;

      const grain = hash(x, y);

      // Rich warm golden-ochre desert sand base (less pale cream)
      const rCol = Math.min(255, Math.round(202 + combined * 30 + (grain - 0.5) * 14));
      const gCol = Math.min(255, Math.round(150 + combined * 28 + (grain - 0.5) * 11));
      const bCol = Math.min(255, Math.round(92 + combined * 22 + (grain - 0.5) * 9));

      const idx = (y * size + x) * 4;
      cData[idx] = rCol;
      cData[idx + 1] = gCol;
      cData[idx + 2] = bCol;
      cData[idx + 3] = 255;

      const bumpVal = Math.min(255, Math.max(0, Math.round(combined * 212 + grain * 42)));
      bData[idx] = bumpVal;
      bData[idx + 1] = bumpVal;
      bData[idx + 2] = bumpVal;
      bData[idx + 3] = 255;
    }
  }

  cCtx.putImageData(cImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap };
}

/**
 * Generates clean horizontal stratified desert sandstone texture (no grid/plaid artifacts).
 * @param {number} maxAnisotropy
 */
function createSandstoneTexture(maxAnisotropy) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ad794b';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y++) {
    const strata =
      Math.sin(y * 0.13) * 18 +
      Math.sin(y * 0.34 + 1.1) * 10 +
      Math.cos(y * 0.05) * 15;
    const r = Math.min(238, Math.max(92, Math.round(178 + strata)));
    const g = Math.min(204, Math.max(66, Math.round(128 + strata * 0.82)));
    const b = Math.min(168, Math.max(44, Math.round(86 + strata * 0.62)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, size, 1);
  }

  for (let i = 0; i < 360; i++) {
    const x = (i * 89) % size;
    const y = (i * 151) % size;
    const w = 18 + (i % 34);
    ctx.fillStyle =
      i % 3 === 0 ? 'rgba(236, 194, 142, 0.16)' : 'rgba(86, 52, 28, 0.14)';
    ctx.fillRect(x, y, w, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Builds a single clean, watertight, non-self-intersecting stratified sandstone mesa
 * with a wide flared sand-drift skirt at its base and vertex-colored sediment bands.
 * @param {number} seed
 * @returns {THREE.BufferGeometry}
 */
function createCleanMesaGeometry(seed) {
  const radialSegs = 28;
  const tiers = [
    { y: -0.06, r: 1.62, sandBlend: 1.0, bandShade: 1.02 },
    { y: 0.03, r: 1.38, sandBlend: 0.9, bandShade: 1.0 },
    { y: 0.11, r: 1.16, sandBlend: 0.58, bandShade: 0.95 },
    { y: 0.2, r: 0.98, sandBlend: 0.16, bandShade: 0.88 },
    { y: 0.34, r: 0.9, sandBlend: 0.0, bandShade: 0.94 },
    { y: 0.42, r: 0.78, sandBlend: 0.0, bandShade: 0.84 },
    { y: 0.58, r: 0.72, sandBlend: 0.0, bandShade: 0.96 },
    { y: 0.66, r: 0.62, sandBlend: 0.0, bandShade: 0.82 },
    { y: 0.84, r: 0.54, sandBlend: 0.0, bandShade: 0.92 },
    { y: 0.95, r: 0.46, sandBlend: 0.0, bandShade: 0.98 },
    { y: 1.0, r: 0.38, sandBlend: 0.0, bandShade: 1.0 },
  ];

  const tierCount = tiers.length;
  const cols = radialSegs + 1;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  const sandCol = new THREE.Color('#d8a46b');
  const rockCol = new THREE.Color('#c28858');
  const bandCol = new THREE.Color();

  const lobeAt = (ang, yNorm) => {
    const a1 = Math.sin(ang * 2.0 + seed * 1.7) * 0.14;
    const a2 = Math.cos(ang * 3.0 - seed * 2.3 + yNorm * 0.45) * 0.09;
    const a3 = Math.sin(ang * 5.0 + seed * 0.9) * 0.035;
    return 1.0 + a1 + a2 + a3;
  };

  for (let t = 0; t < tierCount; t++) {
    const tier = tiers[t];
    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const ang = u * Math.PI * 2;
      const rad = tier.r * lobeAt(ang, tier.y);
      const px = Math.cos(ang) * rad;
      const pz = Math.sin(ang) * rad;
      const py = tier.y + (t === tierCount - 1 ? Math.sin(ang * 2.0 + seed) * 0.015 : 0);

      positions.push(px, py, pz);
      uvs.push(u * 3.0, tier.y * 2.2);

      bandCol.copy(rockCol).multiplyScalar(tier.bandShade);
      bandCol.lerp(sandCol, tier.sandBlend);
      colors.push(bandCol.r, bandCol.g, bandCol.b);
    }
  }

  for (let t = 0; t < tierCount - 1; t++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = t * cols + s;
      const b = a + 1;
      const c = (t + 1) * cols + s;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const topCenterIdx = positions.length / 3;
  positions.push(0, 1.01, 0);
  uvs.push(0.5, 1.0);
  bandCol.copy(rockCol).lerp(sandCol, 0.3);
  colors.push(bandCol.r, bandCol.g, bandCol.b);

  const lastRowStart = (tierCount - 1) * cols;
  for (let s = 0; s < radialSegs; s++) {
    indices.push(topCenterIdx, lastRowStart + s + 1, lastRowStart + s);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a soft powdery golden-ochre radial sand puff texture for on-foot boot kicks
 * and landing puffs (strictly warm desert sand hues: #d69b54, #b97735, #6e411d — zero white/grey).
 * @returns {THREE.CanvasTexture}
 */
function createBootSandTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 2, size * 0.5, size * 0.5, size * 0.48);
  g.addColorStop(0.0, 'rgba(214, 155, 84, 0.90)'); // #d69b54
  g.addColorStop(0.42, 'rgba(185, 119, 53, 0.68)'); // #b97735
  g.addColorStop(0.75, 'rgba(146, 89, 38, 0.28)');
  g.addColorStop(1.0, 'rgba(110, 65, 29, 0.0)'); // #6e411d
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Loose granular sand flecks inside the puff
  for (let i = 0; i < 44; i++) {
    const a = (i * 2.39996) % (Math.PI * 2);
    const r = Math.sqrt((i + 0.5) / 44) * size * 0.38;
    const gx = size * 0.5 + Math.cos(a) * r;
    const gy = size * 0.5 + Math.sin(a) * r;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(214, 155, 84, 0.62)' : 'rgba(110, 65, 29, 0.52)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a tapered powdery golden-ochre sand-streak texture for Layer 3 foreground
 * high-speed wind-blasted desert sand rushing past the rider and near-camera space.
 * @returns {THREE.CanvasTexture}
 */
function createForegroundSandStreakTexture() {
  const w = 32;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, 'rgba(232, 190, 126, 0.0)');
  g.addColorStop(0.24, 'rgba(232, 190, 126, 0.42)'); // #e8be7e
  g.addColorStop(0.52, 'rgba(219, 166, 98, 0.56)'); // #dba662
  g.addColorStop(0.82, 'rgba(202, 148, 82, 0.22)');
  g.addColorStop(1.0, 'rgba(186, 132, 68, 0.0)');

  ctx.save();
  ctx.scale(1, 2);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.25, w * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Soft sunlit golden-ochre sand grains along the rushing wind streak
  for (let i = 0; i < 20; i++) {
    const t = (i + 0.5) / 20;
    const py = 8 + t * (h - 16);
    const px = w * 0.5 + Math.sin(i * 4.7) * (w * 0.2) * Math.sin(t * Math.PI);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(236, 196, 134, 0.48)' : 'rgba(212, 158, 92, 0.36)';
    ctx.fillRect(px, py, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * SandFloor module:
 * - High-density GPU vertex-displaced moving action sand grid (180x180 over 260m x 260m)
 *   seamlessly blended into a 96x96 outer horizon desert sheet (920m x 920m)
 * - Real-time GPU 3D sand plowing: deep carved trench (-3.2m..-4.4m), massive heaving side berms
 *   (+4.2m..+5.8m), churning live bow-wall (+4.5m..+6.4m), and 250m approaching dune tsunami (+9.5m..+12.5m)
 * - Single-pass analytical normal recomputation in vertex shader -> sunlit golden-ochre crests
 *   (#d69b54), warm dune amber midtones (#b97735), deep sienna trench shadows (#6e411d), ZERO white foam
 * - Layer 3A Foreground Airborne Sand Streaks & Layer 3B On-Foot Boot Sand Kicks (zero coupling, 0 GC)
 * - Seamless desert horizon sky dome & clean stratified sandstone mesas
 */
export class SandFloor {
  constructor() {
    this._scene = null;
    this._state = null;
    this._events = null;

    this._root = new THREE.Group();
    this._root.name = 'SandFloorRoot';

    // High-density action sand grid (260m x 260m, 180x180 = 1.44m spacing for crisp 3D trenches & berms!)
    this._gridSize = 260;
    this._segments = 180;
    this._gridStep = this._gridSize / this._segments;
    this._horizonSize = 920;
    this._horizonSegments = 96;
    this._uvScale = 1 / 15;

    this._snapX = Number.NaN;
    this._snapZ = Number.NaN;

    this._sandMesh = null;
    this._sandGeo = null;
    this._horizonMesh = null;
    this._horizonGeo = null;
    this._sandMat = null;
    this._horizonMat = null;
    this._sandShader = null;
    this._horizonShader = null;
    this._textures = null;

    // Live GPU shader uniforms (zero per-frame allocations!)
    this._uPlowActive = { value: 0.0 };
    this._uTime = { value: 0.0 };
    this._uWakeTsunami = { value: new THREE.Vector4(0, 0, 34, 0) };
    this._uWakeDir = { value: new THREE.Vector2(0, 1) };

    this._skyMesh = null;
    this._skyGeo = null;
    this._skyMat = null;

    this._rockGroup = null;
    this._rockGeos = [];
    this._rockMats = [];
    this._rockTex = null;

    // Scratch vectors & quaternions (zero per-frame allocations)
    this._tmpNormal = new THREE.Vector3();
    this._vA = new THREE.Vector3();
    this._vScale = new THREE.Vector3();
    this._vCamRight = new THREE.Vector3();
    this._vCamUp = new THREE.Vector3();
    this._vCamFwd = new THREE.Vector3();
    this._vZAxis = new THREE.Vector3(0, 0, 1);
    this._qSpin = new THREE.Quaternion();
    this._qAlign = new THREE.Quaternion();
    this._m4 = new THREE.Matrix4();
    this._sunDir = new THREE.Vector3(0.55, 0.36, -0.75).normalize();

    // Layer 3A: Foreground Airborne Sand Streaks (48 InstancedMesh, high-speed RIDING / R-Turn / DIVING)
    this._maxFgSand = 48;
    this._fgSandMesh = null;
    this._fgSandGeo = null;
    this._fgSandMat = null;
    this._fgSandTex = null;
    this._fgPos = new Float32Array(this._maxFgSand * 3);
    this._fgVel = new Float32Array(this._maxFgSand * 3);
    this._fgAge = new Float32Array(this._maxFgSand);
    this._fgLife = new Float32Array(this._maxFgSand);
    this._fgWidth = new Float32Array(this._maxFgSand);
    this._fgLen = new Float32Array(this._maxFgSand);
    this._fgCursor = 0;
    this._fgEmitTimer = 0;
    this._hadActiveFgSand = false;

    // Layer 3B: On-Foot Boot Sand Kicks & Landing Puffs (64 InstancedMesh, reading GameState purely)
    this._maxBootSand = 64;
    this._bootSandMesh = null;
    this._bootSandGeo = null;
    this._bootSandMat = null;
    this._bootSandTex = null;
    this._bootPos = new Float32Array(this._maxBootSand * 3);
    this._bootVel = new Float32Array(this._maxBootSand * 3);
    this._bootAge = new Float32Array(this._maxBootSand);
    this._bootLife = new Float32Array(this._maxBootSand);
    this._bootScale = new Float32Array(this._maxBootSand);
    this._bootSpin = new Float32Array(this._maxBootSand);
    this._bootCursor = 0;
    this._bootStrideAccum = 0;
    this._bootSide = 1;
    this._bootPrevGrounded = true;
    this._bootPrevVelY = 0;
    this._bootDriftTimer = 0;
    this._hadActiveBootSand = false;
  }

  /**
   * Standard module lifecycle: init(scene, context).
   * @param {THREE.Scene} scene
   * @param {{ events: any, state: any, renderer?: THREE.WebGLRenderer, sunDirection?: THREE.Vector3 }} context
   */
  init(scene, context) {
    this._scene = scene;
    this._events = context.events;
    this._state = context.state;
    if (context.sunDirection) {
      this._sunDir.copy(context.sunDirection).normalize();
    }

    // Register terrain queries into GameState so sibling modules stay decoupled
    this._state.getSandHeight = getSandHeight;
    this._state.getSandNormal = getSandNormal;
    this._state.getDisplacedSandHeight = (x, z) => this.getDisplacedSandHeight(x, z);

    const maxAniso = context.renderer
      ? Math.min(context.renderer.capabilities.getMaxAnisotropy(), 4)
      : 4;

    this._textures = createProceduralSandTextures(maxAniso);

    // 1. High-density 180x180 moving action grid (260m x 260m, 1.44m spacing)
    this._sandGeo = new THREE.PlaneGeometry(
      this._gridSize,
      this._gridSize,
      this._segments,
      this._segments
    );
    this._sandGeo.rotateX(-Math.PI / 2);

    // 2. Seamless 96x96 outer horizon desert sheet (920m x 920m):
    //    Omit all interior triangles inside the active 248m x 248m zone so coarse horizon geometry
    //    NEVER occludes the -4.25m carved trench, and build a clean perimeter skirt dropping to
    //    -10.5m beneath _sandMesh while blending smoothly from -0.48m at 129m to 0m at 134m.
    this._horizonGeo = new THREE.PlaneGeometry(
      this._horizonSize,
      this._horizonSize,
      this._horizonSegments,
      this._horizonSegments
    );
    this._horizonGeo.rotateX(-Math.PI / 2);
    const hPos = this._horizonGeo.attributes.position;
    const hIdx = this._horizonGeo.index;
    const hStep = this._horizonSize / this._horizonSegments; // ~9.5833m
    const ring12 = hStep * 12; // 115.0m
    const ring13 = hStep * 13; // 124.583m

    // Remove interior triangles strictly inside ring 12 so zero horizon polygons exist inside ±124.5m
    if (hIdx) {
      const src = hIdx.array;
      const kept = [];
      for (let t = 0; t < src.length; t += 3) {
        const i0 = src[t];
        const i1 = src[t + 1];
        const i2 = src[t + 2];
        const d0 = Math.max(Math.abs(hPos.getX(i0)), Math.abs(hPos.getZ(i0)));
        const d1 = Math.max(Math.abs(hPos.getX(i1)), Math.abs(hPos.getZ(i1)));
        const d2 = Math.max(Math.abs(hPos.getX(i2)), Math.abs(hPos.getZ(i2)));
        if (d0 >= ring12 - 0.5 && d1 >= ring12 - 0.5 && d2 >= ring12 - 0.5) {
          kept.push(i0, i1, i2);
        }
      }
      this._horizonGeo.setIndex(kept);
    }

    // Remap inner skirt rings rectilinearly: ring12 -> ±124.5m (y = -10.5m), ring13 -> ±129.0m (y = -0.48m)
    const remapAxis = (v) => {
      const av = Math.abs(v);
      const s = v >= 0 ? 1 : -1;
      if (Math.abs(av - ring12) < 0.6) return s * 124.5;
      if (Math.abs(av - ring13) < 0.6) return s * 129.0;
      return v;
    };
    for (let i = 0; i < hPos.count; i++) {
      const rx = remapAxis(hPos.getX(i));
      const rz = remapAxis(hPos.getZ(i));
      const distEdge = Math.max(Math.abs(rx), Math.abs(rz));
      let yOff = 0.0;
      if (distEdge <= 125.0) {
        yOff = -10.5;
      } else if (distEdge <= 129.6) {
        yOff = -0.48;
      }
      hPos.setXYZ(i, rx, yOff, rz);
    }
    hPos.needsUpdate = true;

    this._sandMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._textures.colorMap,
      bumpMap: this._textures.bumpMap,
      bumpScale: 0.36,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.0,
      side: THREE.DoubleSide,
    });
    this._installSandShader(this._sandMat, true);

    // Lightweight outer horizon material: keeps ergBaseHeight + uWakeTsunami + desert lighting/haze,
    // skips the 48-slot uPlowTrail loop completely for locked 60 FPS GPU efficiency!
    this._horizonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._textures.colorMap,
      bumpMap: this._textures.bumpMap,
      bumpScale: 0.28,
      roughness: 0.96,
      metalness: 0.0,
      envMapIntensity: 0.0,
      side: THREE.DoubleSide,
    });
    this._installSandShader(this._horizonMat, false);

    this._sandMesh = new THREE.Mesh(this._sandGeo, this._sandMat);
    this._sandMesh.receiveShadow = true;
    this._sandMesh.castShadow = false;
    this._sandMesh.frustumCulled = false;
    this._root.add(this._sandMesh);

    this._horizonMesh = new THREE.Mesh(this._horizonGeo, this._horizonMat);
    this._horizonMesh.receiveShadow = false;
    this._horizonMesh.castShadow = false;
    this._horizonMesh.frustumCulled = false;
    this._root.add(this._horizonMesh);

    this._buildSandLayers();
    this._buildSkyDome(this._sunDir);
    this._buildDesertLandmarks(maxAniso);

    this._scene.add(this._root);
    this._snapGridTo(0, 0);
  }

  /**
   * Computes the clamped broad rolling approaching wave peak amplitude (8.5–10.5m max,
   * smoothly collapsing to 0 on breach) shared identically by GPU shader & CPU hitbox.
   * @returns {number}
   */
  _computeWakePeakAmp() {
    if (!this._state || !this._state.wakeActive || this._state.wakeAmplitude <= 0.05) {
      return 0.0;
    }
    const farFactor = Math.min(1.0, (this._state.approachDistance || 0) / 185.0);
    return Math.min(10.5, this._state.wakeAmplitude * (0.86 + farFactor * 0.14));
  }

  /**
   * Zero-allocation single-source-of-truth CPU mirror of the GPU vertex shader's
   * `ergBaseHeight + ergEvalPlowAndWake`: includes 48-slot carved trenches (-4.25m) &
   * heaving side berms (+5.15m), live churning bow-wall/dive mound, and approaching sand wave.
   * Guarantees Nomad footsteps & camera clearance match the rendered sand mesh to the millimeter.
   * @param {number} x World X in meters
   * @param {number} z World Z in meters
   * @returns {number} True displaced world Y height in meters
   */
  getDisplacedSandHeight(x, z) {
    const baseH = getSandHeight(x, z);
    const st = this._state;
    if (!st) return baseH;

    let trenchH = 0.0;
    let bermH = 0.0;

    // 1. Exact mirror of 48-slot Carved Trench (-4.25m) & Displaced Side Berms (+5.15m)
    const trail = st.plowTrailPosRad;
    if (st.plowTrailActive && trail) {
      for (let i = 0; i < PLOW_TRAIL_COUNT; i++) {
        const tr = trail[i];
        const w = tr.w;
        if (w > 0.01) {
          const dx = x - tr.x;
          const dz = z - tr.y;
          const r = tr.z > 4.0 ? tr.z : 4.0;
          const distSq = dx * dx + dz * dz;
          const maxR = r * 2.45;
          if (distSq < maxR * maxR) {
            const dist = Math.sqrt(distSq > 0.01 ? distSq : 0.01);
            const nd = dist / r;
            if (nd < 1.15) {
              const u = 1.0 - nd / 1.15;
              const hT = -4.25 * u * u * w;
              if (hT < trenchH) trenchH = hT;
            }
            const bDelta = (nd - 1.38) / 0.44;
            const hB = 5.15 * Math.exp(-bDelta * bDelta) * w;
            if (hB > bermH) bermH = hB;
          }
        }
      }
    }

    let extraH = 0.0;
    const time = st.elapsedTime || 0.0;

    // 2. Exact mirror of Live Churning 3D Bow-Wall & Diving Sand Mound
    const ph = st.plowHead;
    const pd = st.plowDir;
    if (ph && pd && ph.w > 0.05) {
      const dxH = x - ph.x;
      const dzH = z - ph.y;
      const rH = ph.z > 5.0 ? ph.z : 5.0;
      const distSqH = dxH * dxH + dzH * dzH;
      const maxRH = rH * 2.65;
      if (distSqH < maxRH * maxRH) {
        const fxRaw = pd.x + 0.0001;
        const fzRaw = pd.y;
        const fLen = Math.hypot(fxRaw, fzRaw) || 1.0;
        const fx = fxRaw / fLen;
        const fz = fzRaw / fLen;
        const rx = -fz;
        const rz = fx;
        const along = dxH * fx + dzH * fz;
        const across = dxH * rx + dzH * rz;
        const churn = 0.88 + 0.12 * Math.sin(across * 0.34 + time * 7.5);
        const bowAmp = (4.6 + pd.z * 1.45 + pd.w * 1.65) * ph.w;

        const aShift = (along - rH * 0.62) / (rH * 0.78);
        const cShift = across / (rH * 1.32);
        const bowEnv = Math.exp(-(aShift * aShift + cShift * cShift));
        const hBow = bowAmp * bowEnv * churn;
        if (hBow > 0.02) {
          extraH += hBow;
        }

        if (pd.w > 0.05) {
          const distH = Math.sqrt(distSqH > 0.01 ? distSqH : 0.01);
          const ndH = distH / rH;
          const dRing = (ndH - 1.25) / 0.52;
          const rEnv = Math.exp(-dRing * dRing);
          // Suppress rear corridor directly behind the rider so no sand wall blocks the trailing camera,
          // while bow & both lateral flanks heave dramatically and rear trail carves open as a clear trough!
          const rearT = Math.max(0.0, Math.min(1.0, (rH * 0.15 - along) / (rH * 1.0)));
          const rearSmooth = rearT * rearT * (3.0 - 2.0 * rearT);
          const rearLat = across / (rH * 1.18);
          const rearCorridor = rearSmooth * Math.exp(-(rearLat * rearLat));
          const hDive = 5.4 * pd.w * rEnv * churn * (1.0 - rearCorridor);
          if (hDive > 0.02) {
            extraH += hDive;
          }
          const rtShift = (along + rH * 1.15) / (rH * 1.25);
          const hRearTrough = -2.8 * pd.w * rearCorridor * Math.exp(-(rtShift * rtShift));
          if (hRearTrough < -0.02) {
            extraH += hRearTrough;
          }
        }
      }
    }

    // 3. Exact mirror of Broad Rolling Approaching Sand Wave (8.5–10.5m max, collapses in 0.25s on breach)
    const wakeAmp = this._computeWakePeakAmp();
    if (wakeAmp > 0.05) {
      const dxW = x - st.wakePosition.x;
      const dzW = z - st.wakePosition.z;
      const rW = Math.max(24.0, st.wakeRadius || 34.0);
      const maxRW = rW * 2.85;
      if (dxW * dxW + dzW * dzW < maxRW * maxRW) {
        const wfxRaw = (st.leviathanForward.x || 0.0) + 0.0001;
        const wfzRaw = st.leviathanForward.z || 1.0;
        const wfLen = Math.hypot(wfxRaw, wfzRaw) || 1.0;
        const wfx = wfxRaw / wfLen;
        const wfz = wfzRaw / wfLen;
        const wrx = -wfz;
        const wrz = wfx;
        const along = dxW * wfx + dzW * wfz;
        const across = dxW * wrx + dzW * wrz;
        const invLat = 1.0 / (rW * 1.05);
        const invFwd = 1.0 / (rW * 1.55);
        const sAlong = along + rW * 0.35;
        const uA = across * invLat;
        const uF = sAlong * invFwd;
        const q = uA * uA + uF * uF;
        if (q < 3.6) {
          const env = Math.exp(-q * 1.25);
          const ripple = 0.88 + 0.12 * Math.sin(along * 0.18 - time * 9.0);
          const prowSharp = 1.0 + 0.08 * Math.exp(-uA * uA * 3.0);
          const hCrest = wakeAmp * env * ripple * prowSharp;

          const tAlong = (along + rW * 1.28) / (rW * 0.78);
          const tAcross = across / (rW * 0.65);
          const tEnv = along < -rW * 0.25 ? Math.exp(-(tAlong * tAlong + tAcross * tAcross)) : 0.0;
          const hTrough = -wakeAmp * 0.38 * tEnv;
          extraH += hCrest + hTrough;
        }
      }
    }

    return baseH + trenchH + bermH + extraH;
  }

  /**
   * Installs True GPU Vertex-Displaced Sand Plowing & Matte Desert PBR Shading:
   * - Exact GPU dune height field matching JS `getSandHeight(x, z)` (0 CPU rebuild cost on snap!)
   * - Active sand sheet (`includePlow=true`): 48-slot GPU Plow Trail (-4.25m canyon trenches, +5.15m
   *   twin side berms) + live churning 3D Bow-Wall & bow/flank dive swell with clear rear corridor
   * - Outer horizon sheet (`includePlow=false`): skips the 48-slot plow loop completely for GPU savings
   * - Broad natural 250m Approaching Rolling Sand Wave (8.5–10.5m max, smooth 0.25s breach collapse)
   * - Directional sun in-scattering aerial haze + ultra-subtle dry golden quartz crest micro-sparkle (#f7cf86)
   * @param {THREE.MeshStandardMaterial} material
   * @param {boolean} [includePlow=true]
   */
  _installSandShader(material, includePlow = true) {
    const sunDir = this._sunDir;
    const plowTrail = this._state.plowTrailPosRad;
    const plowHead = this._state.plowHead;
    const plowDir = this._state.plowDir;
    const uPlowActive = this._uPlowActive;
    const uTime = this._uTime;
    const uWakeTsunami = this._uWakeTsunami;
    const uWakeDir = this._uWakeDir;
    const rippleTex = this._textures.bumpMap;
    const uvScale = this._uvScale;

    const plowUniformDecls = includePlow
      ? `#define ERG_PLOW_COUNT ${PLOW_TRAIL_COUNT}
          uniform vec4 uPlowTrail[ERG_PLOW_COUNT];
          uniform float uPlowActive;
          uniform vec4 uPlowHead;
          uniform vec4 uPlowDir;`
      : '';

    const plowEvalBlock = includePlow
      ? `// 1. 48-slot Carved Trench (-3.2m..-4.25m) + Massive Displaced Side Berms (+4.2m..+5.15m)
            if (uPlowActive > 0.5) {
              for (int i = 0; i < ERG_PLOW_COUNT; i++) {
                vec4 tr = uPlowTrail[i];
                if (tr.w > 0.01) {
                  vec2 d = p - tr.xy;
                  float r = max(4.0, tr.z);
                  float distSq = dot(d, d);
                  float maxR = r * 2.45;
                  if (distSq < maxR * maxR) {
                    float dist = sqrt(max(distSq, 0.01));
                    vec2 dirR = d / dist;
                    float nd = dist / r;

                    // Deep carved canyon trench along Leviathan centerline (nd < 1.15)
                    if (nd < 1.15) {
                      float u = 1.0 - nd / 1.15;
                      float hT = -4.25 * u * u * tr.w;
                      if (hT < trenchH) {
                        trenchH = hT;
                        float dHdr = (8.5 * u * tr.w) / (1.15 * r);
                        trenchGrad = dirR * dHdr;
                        trenchMask = max(trenchMask, u * u * tr.w);
                      }
                    }

                    // Massive asymmetric heaving side sand berms along both flanks (1.02R..2.15R, peak @ 1.38R)
                    float bDelta = (nd - 1.38) / 0.44;
                    float bExp = exp(-bDelta * bDelta);
                    float hB = 5.15 * bExp * tr.w;
                    if (hB > bermH) {
                      bermH = hB;
                      float dHdr = (-2.0 * bDelta / (0.44 * r)) * hB;
                      bermGrad = dirR * dHdr;
                      bermMask = max(bermMask, bExp * tr.w);
                    }
                  }
                }
              }
            }

            // 2. Live Churning 3D Bow-Wall (+4.5m..+6.4m) & Bow/Flank Dive Swell with Clear Rear Corridor
            if (uPlowHead.w > 0.05) {
              vec2 dH = p - uPlowHead.xy;
              float rH = max(5.0, uPlowHead.z);
              float distSqH = dot(dH, dH);
              float maxRH = rH * 2.65;
              if (distSqH < maxRH * maxRH) {
                vec2 fDir = normalize(uPlowDir.xy + vec2(0.0001, 0.0));
                vec2 rDir = vec2(-fDir.y, fDir.x);
                float along = dot(dH, fDir);
                float across = dot(dH, rDir);
                float churn = 0.88 + 0.12 * sin(across * 0.34 + uTime * 7.5);
                float bowAmp = (4.6 + uPlowDir.z * 1.45 + uPlowDir.w * 1.65) * uPlowHead.w;

                // Forward heaving bow-wave wall right ahead of the prow
                float aShift = (along - rH * 0.62) / (rH * 0.78);
                float cShift = across / (rH * 1.32);
                float bowEnv = exp(-(aShift * aShift + cShift * cShift));
                float hBow = bowAmp * bowEnv * churn;
                if (hBow > 0.02) {
                  extraH += hBow;
                  float dAlong = (-2.0 * aShift / (rH * 0.78)) * hBow;
                  float dAcross = (-2.0 * cShift / (rH * 1.32)) * hBow;
                  extraGrad += fDir * dAlong + rDir * dAcross;
                  bermMask = max(bermMask, bowEnv * 0.95);
                }

                // Bow & lateral flank dive swell during SPACE dives, keeping rear corridor cleanly carved open!
                if (uPlowDir.w > 0.05) {
                  float distH = sqrt(max(distSqH, 0.01));
                  float ndH = distH / rH;
                  float dRing = (ndH - 1.25) / 0.52;
                  float rEnv = exp(-dRing * dRing);
                  float rearT = clamp((rH * 0.15 - along) / (rH * 1.0), 0.0, 1.0);
                  float rearSmooth = rearT * rearT * (3.0 - 2.0 * rearT);
                  float rearLat = across / (rH * 1.18);
                  float rearCorridor = rearSmooth * exp(-(rearLat * rearLat));
                  float hDive = 5.4 * uPlowDir.w * rEnv * churn * (1.0 - rearCorridor);
                  if (hDive > 0.02) {
                    extraH += hDive;
                    extraGrad += (dH / distH) * ((-2.0 * dRing / (0.52 * rH)) * hDive);
                    bermMask = max(bermMask, rEnv * uPlowDir.w * (1.0 - rearCorridor));
                  }
                  float rtShift = (along + rH * 1.15) / (rH * 1.25);
                  float hRearTrough = -2.8 * uPlowDir.w * rearCorridor * exp(-(rtShift * rtShift));
                  if (hRearTrough < -0.02) {
                    extraH += hRearTrough;
                    extraGrad += rDir * ((-2.0 * rearLat / (rH * 1.18)) * hRearTrough);
                    trenchMask = max(trenchMask, rearCorridor * uPlowDir.w * 0.85);
                  }
                }
              }
            }`
      : '';

    material.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = { value: sunDir };
      if (includePlow) {
        shader.uniforms.uPlowTrail = { value: plowTrail };
        shader.uniforms.uPlowActive = uPlowActive;
        shader.uniforms.uPlowHead = { value: plowHead };
        shader.uniforms.uPlowDir = { value: plowDir };
      }
      shader.uniforms.uWakeTsunami = uWakeTsunami;
      shader.uniforms.uWakeDir = uWakeDir;
      shader.uniforms.uTime = uTime;
      shader.uniforms.uUvScale = { value: uvScale };
      shader.uniforms.uRippleMap = { value: rippleTex };
      if (includePlow) {
        this._sandShader = shader;
      } else {
        this._horizonShader = shader;
      }

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          ${plowUniformDecls}
          uniform vec4 uWakeTsunami;
          uniform vec2 uWakeDir;
          uniform float uTime;
          uniform float uUvScale;
          varying vec3 vErgWorldPos;
          varying vec3 vErgWorldNormal;
          varying float vErgTrench;
          varying float vErgBerm;

          float ergBaseHeight(vec2 p) {
            float p1 = p.x * 0.0115 + p.y * 0.0085;
            float warp1 = sin(p.x * 0.006 - p.y * 0.009) * 1.15;
            float ridge1 = sin(p1 + warp1);
            float primary = (ridge1 + 0.16 * sin(2.0 * (p1 + warp1))) * 5.8;
            float p2 = p.x * 0.0072 - p.y * 0.0145 + cos(p.x * 0.0045 + p.y * 0.0055) * 0.85;
            float secondary = cos(p2) * 3.4;
            float macro = sin(p.x * 0.0038 + 0.6) * cos(p.y * 0.0041 - 0.4) * 2.9;
            float drift = sin(p.x * 0.026 + p.y * 0.019) * 0.65 + cos(p.x * 0.018 - p.y * 0.028) * 0.45;
            return primary + secondary + macro + drift;
          }

          // Single-pass GPU sand displacement + analytical gradient (dh/dx, dh/dz) for 60 FPS!
          void ergEvalPlowAndWake(vec2 p, out float outH, out vec2 outGrad, out float outTrench, out float outBerm) {
            float trenchH = 0.0;
            vec2 trenchGrad = vec2(0.0);
            float bermH = 0.0;
            vec2 bermGrad = vec2(0.0);
            float trenchMask = 0.0;
            float bermMask = 0.0;
            float extraH = 0.0;
            vec2 extraGrad = vec2(0.0);

            ${plowEvalBlock}

            // 3. Broad Natural Approaching Sand-Dune Wave (8.5–10.5m rolling dune crest, collapses smoothly on breach)
            if (uWakeTsunami.w > 0.05) {
              vec2 dW = p - uWakeTsunami.xy;
              float rW = max(18.0, uWakeTsunami.z);
              float maxRW = rW * 2.85;
              if (dot(dW, dW) < maxRW * maxRW) {
                vec2 wFwd = normalize(uWakeDir + vec2(0.0001, 0.0));
                vec2 wRight = vec2(-wFwd.y, wFwd.x);
                float along = dot(dW, wFwd);
                float across = dot(dW, wRight);
                float invLat = 1.0 / (rW * 1.05);
                float invFwd = 1.0 / (rW * 1.55);
                float sAlong = along + rW * 0.35;
                float uA = across * invLat;
                float uF = sAlong * invFwd;
                float q = uA * uA + uF * uF;
                if (q < 3.6) {
                  float env = exp(-q * 1.25);
                  float ripple = 0.88 + 0.12 * sin(along * 0.18 - uTime * 9.0);
                  float prowSharp = 1.0 + 0.08 * exp(-uA * uA * 3.0);
                  float hCrest = uWakeTsunami.w * env * ripple * prowSharp;

                  // Trailing plowed canyon behind the surging subterranean dune swell
                  float tAlong = (along + rW * 1.28) / (rW * 0.78);
                  float tAcross = across / (rW * 0.65);
                  float tEnv = along < -rW * 0.25 ? exp(-(tAlong * tAlong + tAcross * tAcross)) : 0.0;
                  float hTrough = -uWakeTsunami.w * 0.38 * tEnv;

                  extraH += hCrest + hTrough;
                  float dCrestAcross = (-2.5 * uA * invLat) * hCrest;
                  float dCrestAlong = (-2.5 * uF * invFwd) * hCrest;
                  extraGrad += wRight * dCrestAcross + wFwd * dCrestAlong;
                  bermMask = max(bermMask, env * 1.0);
                  trenchMask = max(trenchMask, tEnv * 0.92);
                }
              }
            }

            // Combine trench + berms + live bow/tsunami smoothly (trench dominates interior, berms heave flanks!)
            outH = trenchH + bermH + extraH;
            outGrad = trenchGrad + bermGrad + extraGrad;
            outTrench = clamp(trenchMask, 0.0, 1.0);
            outBerm = clamp(bermMask, 0.0, 1.0);
          }`
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
          vec2 ergUvWorld = (modelMatrix * vec4(position, 1.0)).xz * uUvScale;
          #ifdef USE_MAP
            vMapUv = ergUvWorld;
          #endif
          #ifdef USE_BUMPMAP
            vBumpMapUv = ergUvWorld;
          #endif`
        )
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          vec2 ergWorldXZ = (modelMatrix * vec4(position, 1.0)).xz;
          float ergEps = 0.75;
          float ergBaseH = ergBaseHeight(ergWorldXZ);
          float ergBaseHX = ergBaseHeight(ergWorldXZ + vec2(ergEps, 0.0));
          float ergBaseHZ = ergBaseHeight(ergWorldXZ + vec2(0.0, ergEps));
          vec2 ergBaseGrad = vec2((ergBaseHX - ergBaseH) / ergEps, (ergBaseHZ - ergBaseH) / ergEps);

          float ergDispH = 0.0;
          vec2 ergDispGrad = vec2(0.0);
          float ergTrenchM = 0.0;
          float ergBermM = 0.0;
          ergEvalPlowAndWake(ergWorldXZ, ergDispH, ergDispGrad, ergTrenchM, ergBermM);

          vec2 ergTotalGrad = ergBaseGrad + ergDispGrad;
          vec3 ergNormal = normalize(vec3(-ergTotalGrad.x, 1.0, -ergTotalGrad.y));
          objectNormal = ergNormal;
          vErgTrench = ergTrenchM;
          vErgBerm = ergBermM;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          transformed.y += ergBaseH + ergDispH;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vErgWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vErgWorldNormal = ergNormal;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uSunDir;
          uniform sampler2D uRippleMap;
          varying vec3 vErgWorldPos;
          varying vec3 vErgWorldNormal;
          varying float vErgTrench;
          varying float vErgBerm;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 ergN = normalize(vErgWorldNormal);
          float ergSunFacing = clamp(dot(ergN, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
          float ergHeightT = smoothstep(-9.0, 12.0, vErgWorldPos.y);

          // Rich warm matte desert sand palette (ZERO white/grey foam glare!):
          // deep shadow sienna (#6e411d) -> warm dune amber (#b97735) -> sunlit golden-ochre (#d69b54)
          vec3 shadowSienna = vec3(0.56, 0.35, 0.17);
          vec3 warmAmber = vec3(0.84, 0.58, 0.30);
          vec3 sunlitOchre = vec3(0.98, 0.78, 0.49);
          float warmth = clamp(ergHeightT * 0.48 + ergSunFacing * 0.52, 0.0, 1.0);
          vec3 sandTint = mix(shadowSienna, warmAmber, smoothstep(0.0, 0.55, warmth));
          sandTint = mix(sandTint, sunlitOchre, smoothstep(0.45, 1.0, warmth));
          diffuseColor.rgb *= sandTint;

          // Lightweight 2nd rotated texture tap breaks up uniform parallel sine stripes
          vec2 crossUv = vec2(
            vErgWorldPos.x * 0.022 + vErgWorldPos.z * 0.017,
            -vErgWorldPos.x * 0.017 + vErgWorldPos.z * 0.022
          );
          float crossRipple = texture2D(uRippleMap, crossUv).r;
          diffuseColor.rgb *= (0.93 + crossRipple * 0.14);

          // Deep carved 3D trench: rich shadowed sienna sand interior (newly overturned damp/deep sand)
          if (vErgTrench > 0.01) {
            vec3 trenchCol = diffuseColor.rgb * vec3(0.56, 0.42, 0.28);
            diffuseColor.rgb = mix(diffuseColor.rgb, trenchCol, min(vErgTrench * 0.84, 0.74));
          }

          // Heaving 3D berm & 250m tsunami crest: sunlit golden-ochre sunward slope, deep sienna leeward shadow
          if (vErgBerm > 0.01) {
            float bermSun = clamp(dot(ergN, uSunDir), 0.0, 1.0);
            float leeShadow = smoothstep(0.52, 0.04, bermSun);
            vec3 bermTint = mix(vec3(0.50, 0.30, 0.14), vec3(1.12, 0.91, 0.58), smoothstep(0.06, 0.84, bermSun));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * bermTint, min(vErgBerm * 0.86, 0.78));
            diffuseColor.rgb *= mix(1.0, 0.74, leeShadow * min(vErgBerm, 1.0));
          }`
        )
        .replace(
          '#include <opaque_fragment>',
          `// Ultra-subtle dry golden quartz micro-sparkle (#f7cf86) strictly on high sun-facing dune crests
          // Masked OFF inside carved trenches and faded smoothly with distance — never white or wet!
          vec3 ergToCam = cameraPosition - vErgWorldPos;
          float ergCamDist = length(ergToCam);
          float ergQuartzDist = smoothstep(92.0, 14.0, ergCamDist);
          float ergCrestMask = smoothstep(0.56, 0.92, ergHeightT)
            * smoothstep(0.46, 0.86, dot(ergN, uSunDir))
            * (1.0 - smoothstep(0.02, 0.22, vErgTrench))
            * ergQuartzDist;
          if (ergCrestMask > 0.005) {
            vec2 qCell = floor(vErgWorldPos.xz * 7.5);
            float qH1 = fract(sin(dot(qCell, vec2(127.1, 311.7))) * 43758.5453);
            float qH2 = fract(sin(dot(qCell, vec2(269.5, 183.3))) * 43758.5453);
            float qGate = step(0.84, fract(qH1 * 17.3 + qH2 * 9.1));
            vec3 qMicroN = normalize(ergN + vec3((qH1 - 0.5) * 0.58, 0.0, (qH2 - 0.5) * 0.58));
            vec3 ergHalf = normalize(uSunDir + ergToCam / max(ergCamDist, 0.001));
            float qGlint = pow(max(dot(qMicroN, ergHalf), 0.0), 42.0) * qGate;
            outgoingLight += vec3(0.93, 0.63, 0.24) * qGlint * ergCrestMask * 0.34;
          }
          #include <opaque_fragment>`
        )
        .replace(
          '#include <fog_fragment>',
          `#ifdef USE_FOG
            #ifdef FOG_EXP2
              float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
            #else
              float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
            #endif
            // Directional desert aerial perspective: warmer golden-amber sun in-scattering toward uSunDir,
            // cooler dusty ochre away from sun for 200m monumental depth
            vec3 ergViewRay = normalize(vErgWorldPos - cameraPosition);
            float ergSunScatter = pow(max(dot(ergViewRay, uSunDir), 0.0), 2.5);
            vec3 ergAntiSunFog = fogColor * vec3(0.95, 0.94, 0.97);
            vec3 ergSunInScatterFog = fogColor * vec3(1.10, 1.03, 0.88);
            vec3 ergDirectionalFog = mix(ergAntiSunFog, ergSunInScatterFog, ergSunScatter);
            gl_FragColor.rgb = mix( gl_FragColor.rgb, ergDirectionalFog, fogFactor );
          #endif`
        );
    };
    material.customProgramCacheKey = () =>
      includePlow ? 'erg-sand-gpu-plow-v7-60fps' : 'erg-horizon-gpu-wake-v7-60fps';
  }

  /**
   * Builds procedural atmospheric sky dome whose lower horizon color (#dca86e)
   * matches scene.fog identically so distant dunes and mesas dissolve seamlessly
   * into warm sunlit desert haze with zero hard horizon seam.
   * @param {THREE.Vector3} sunDir
   */
  _buildSkyDome(sunDir) {
    this._skyGeo = new THREE.SphereGeometry(920, 24, 16);
    this._skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uSunDir: { value: sunDir.clone().normalize() },
        uZenithColor: { value: new THREE.Color('#4a6f92') },
        uMidSkyColor: { value: new THREE.Color('#c8ae90') },
        uHorizonColor: { value: new THREE.Color('#dca86e') },
        uSunColor: { value: new THREE.Color('#fff4d8') },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uZenithColor;
        uniform vec3 uMidSkyColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;

        void main() {
          vec3 d = normalize(vWorldDir);
          float elev = max(d.y, 0.0);

          // Broad seamless horizon veil matching directional desert in-scattering haze at elev <= 0.04
          float sunDot = max(dot(d, uSunDir), 0.0);
          float sunScatter = pow(sunDot, 2.5);
          vec3 directionalHorizon = mix(
            uHorizonColor * vec3(0.92, 0.90, 0.94),
            uHorizonColor * vec3(1.16, 1.04, 0.82),
            sunScatter
          );
          float tMid = smoothstep(0.02, 0.34, elev);
          float tZen = smoothstep(0.26, 0.88, elev);
          vec3 sky = mix(directionalHorizon, uMidSkyColor, tMid);
          sky = mix(sky, uZenithColor, tZen);

          // Subtle solar halo above horizon (fades smoothly into horizon haze)
          float sunGlow = pow(sunDot, 10.0) * 0.24 + pow(sunDot, 72.0) * 0.42;
          float sunDisc = smoothstep(0.9985, 0.9994, sunDot);
          float aboveHorizon = smoothstep(-0.02, 0.08, d.y);
          sky += uSunColor * (sunGlow + sunDisc * 1.85) * aboveHorizon;

          gl_FragColor = vec4(sky, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });

    this._skyMesh = new THREE.Mesh(this._skyGeo, this._skyMat);
    this._skyMesh.frustumCulled = false;
    this._skyMesh.renderOrder = -10;
    this._root.add(this._skyMesh);
  }

  /**
   * Builds clean watertight stratified sandstone mesas with flared sand-drift skirts,
   * publishes their collision footprints into GameState.obstacles, and places trail cairns.
   * @param {number} maxAnisotropy
   */
  _buildDesertLandmarks(maxAnisotropy) {
    this._rockGroup = new THREE.Group();
    this._rockTex = createSandstoneTexture(maxAnisotropy);
    this._rockTex.repeat.set(1, 2);

    const sandstoneMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._rockTex,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.0,
    });
    const cairnStoneMat = new THREE.MeshStandardMaterial({
      color: 0x8f6b4b,
      roughness: 0.88,
      metalness: 0.04,
    });
    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0x453931,
      roughness: 0.62,
      metalness: 0.3,
    });
    const bannerClothMat = new THREE.MeshStandardMaterial({
      color: 0xb64a27,
      roughness: 0.85,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    this._rockMats.push(sandstoneMat, cairnStoneMat, darkIronMat, bannerClothMat);

    // Wide panoramic distribution of clean, non-self-intersecting desert mesas
    const mesaSpecs = [
      { x: 96, z: -215, h: 62, rx: 40, rz: 28, yaw: 0.35, seed: 1.1 },
      { x: -125, z: -190, h: 48, rx: 46, rz: 30, yaw: -0.5, seed: 2.4 },
      { x: 245, z: -110, h: 56, rx: 44, rz: 32, yaw: 0.9, seed: 3.7 },
      { x: -235, z: -45, h: 52, rx: 38, rz: 28, yaw: -0.25, seed: 4.9 },
      { x: -140, z: 195, h: 46, rx: 44, rz: 28, yaw: 1.2, seed: 6.1 },
      { x: 165, z: 185, h: 60, rx: 48, rz: 34, yaw: -0.8, seed: 7.3 },
    ];

    // Publish mesa obstacle bounds into GameState.obstacles (zero module coupling)
    this._state.obstacles.length = 0;

    for (let i = 0; i < mesaSpecs.length; i++) {
      const spec = mesaSpecs[i];
      const mesaGeo = createCleanMesaGeometry(spec.seed);
      this._rockGeos.push(mesaGeo);

      const yBase = getSandHeight(spec.x, spec.z) - 2.2;
      const mesaMesh = new THREE.Mesh(mesaGeo, sandstoneMat);
      mesaMesh.position.set(spec.x, yBase, spec.z);
      mesaMesh.scale.set(spec.rx, spec.h, spec.rz);
      mesaMesh.rotation.y = spec.yaw;
      mesaMesh.castShadow = false;
      mesaMesh.receiveShadow = false;
      this._rockGroup.add(mesaMesh);

      // Tight tiered elliptical sandstone cliff footprint (preserves radius for Leviathan + elliptical bounds for Nomad)
      this._state.obstacles.push({
        x: spec.x,
        z: spec.z,
        radius: Math.max(spec.rx, spec.rz) * 1.12,
        rx: spec.rx * 1.06,
        rz: spec.rz * 1.06,
        yaw: spec.yaw,
        height: spec.h,
      });
    }

    // Near-field weathered Nomad wayfinder cairns (composite 4-part landmarks along spawn vista)
    const cairnBaseGeo = new THREE.CylinderGeometry(0.48, 0.78, 0.62, 8);
    const cairnMidGeo = new THREE.DodecahedronGeometry(0.44, 0);
    const poleGeo = new THREE.CylinderGeometry(0.035, 0.045, 3.1, 6);
    const pennantGeo = new THREE.PlaneGeometry(0.95, 0.34, 4, 1);
    this._rockGeos.push(cairnBaseGeo, cairnMidGeo, poleGeo, pennantGeo);

    const cairnCoords = [
      { x: 11, z: -22 },
      { x: -18, z: -48 },
      { x: 24, z: -72 },
    ];

    for (let i = 0; i < cairnCoords.length; i++) {
      const c = cairnCoords[i];
      const groundY = getSandHeight(c.x, c.z);
      const cairn = new THREE.Group();
      cairn.position.set(c.x, groundY - 0.14, c.z);

      const base = new THREE.Mesh(cairnBaseGeo, cairnStoneMat);
      base.position.y = 0.31;
      base.castShadow = true;
      base.receiveShadow = false;
      cairn.add(base);

      const mid = new THREE.Mesh(cairnMidGeo, darkIronMat);
      mid.position.set(0.05, 0.84, -0.04);
      mid.scale.set(1.0, 0.72, 0.92);
      mid.castShadow = false;
      cairn.add(mid);

      const pole = new THREE.Mesh(poleGeo, darkIronMat);
      pole.position.set(-0.08, 1.55, 0.04);
      pole.rotation.z = 0.08;
      pole.castShadow = true;
      cairn.add(pole);

      const pennant = new THREE.Mesh(pennantGeo, bannerClothMat);
      pennant.position.set(0.32, 2.78, 0.04);
      pennant.rotation.y = 0.25 + i * 0.15;
      cairn.add(pennant);

      this._rockGroup.add(cairn);
    }

    this._root.add(this._rockGroup);
  }

  /**
   * Snaps both the high-density 180x180 action grid and 96x96 outer horizon sheet
   * to exact grid-step multiples around focusPosition (0.001ms CPU — all height,
   * plowing, and analytical normals execute in the GPU vertex shader!).
   * @param {number} centerX Snapped world X
   * @param {number} centerZ Snapped world Z
   */
  _snapGridTo(centerX, centerZ) {
    this._snapX = centerX;
    this._snapZ = centerZ;
    this._sandMesh.position.set(centerX, 0, centerZ);
    if (this._horizonMesh) {
      this._horizonMesh.position.set(centerX, 0, centerZ);
    }
  }

  /**
   * Builds Layer 3A (Foreground Airborne Sand Streaks) and Layer 3B (On-Foot Boot Sand Kicks)
   * using 100% warm ochre/amber/sienna InstancedMesh pools (zero shadows, zero white foam, zero GC).
   */
  _buildSandLayers() {
    // Layer 3A: Foreground Airborne Sand Streaks (RIDING / R-Turn / DIVING near-camera golden sand rush)
    this._fgSandTex = createForegroundSandStreakTexture();
    this._fgSandGeo = new THREE.PlaneGeometry(1, 1);
    this._fgSandMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this._fgSandTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this._fgSandMesh = new THREE.InstancedMesh(this._fgSandGeo, this._fgSandMat, this._maxFgSand);
    this._fgSandMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._fgSandMesh.frustumCulled = false;
    this._fgSandMesh.castShadow = false;
    this._fgSandMesh.receiveShadow = false;
    this._fgSandMesh.visible = false;
    this._root.add(this._fgSandMesh);

    // Layer 3B: On-Foot Boot Sand Kicks & Landing Puffs (soft powdery dunes underfoot)
    this._bootSandTex = createBootSandTexture();
    this._bootSandGeo = new THREE.PlaneGeometry(1, 1);
    this._bootSandMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: this._bootSandTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this._bootSandMesh = new THREE.InstancedMesh(
      this._bootSandGeo,
      this._bootSandMat,
      this._maxBootSand
    );
    this._bootSandMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this._bootSandMesh.frustumCulled = false;
    this._bootSandMesh.castShadow = false;
    this._bootSandMesh.receiveShadow = false;
    this._bootSandMesh.visible = false;
    this._root.add(this._bootSandMesh);

    // Initialize zero-scale matrices
    this._m4.makeScale(0, 0, 0);
    for (let i = 0; i < this._maxFgSand; i++) {
      this._fgSandMesh.setMatrixAt(i, this._m4);
    }
    for (let i = 0; i < this._maxBootSand; i++) {
      this._bootSandMesh.setMatrixAt(i, this._m4);
    }
  }

  /**
   * Emits a single Layer 3A foreground airborne golden sand streak rushing past rider/camera.
   */
  _emitForegroundSand(x, y, z, vx, vy, vz, life, width, length) {
    const idx = this._fgCursor;
    this._fgCursor = (this._fgCursor + 1) % this._maxFgSand;
    const i3 = idx * 3;
    this._fgPos[i3] = x;
    this._fgPos[i3 + 1] = y;
    this._fgPos[i3 + 2] = z;
    this._fgVel[i3] = vx;
    this._fgVel[i3 + 1] = vy;
    this._fgVel[i3 + 2] = vz;
    this._fgAge[idx] = 0;
    this._fgLife[idx] = life;
    this._fgWidth[idx] = width;
    this._fgLen[idx] = length;
  }

  /**
   * Updates Layer 3A Foreground Airborne Sand Streaks during high-speed RIDING / R-Turn / DIVING.
   * Zero allocations, skips matrix upload when idle.
   * @param {number} dt
   */
  _updateForegroundSand(dt) {
    if (!this._fgSandMesh) return;
    const st = this._state;
    const riding = st.leviathanState === 'RIDING';
    const speed = st.leviathanSpeed || 0;
    const carve = st.leviathanCarveFactor || 0;
    const carveSigned = st.leviathanCarveSigned || 0;
    const diveBoost = st.leviathanDivePhase === 'DIVING' ? 1.0 : st.sandSubmersion || 0;

    if (riding && (speed > 15.0 || carve > 0.12 || diveBoost > 0.1)) {
      const intensity = Math.min(1.8, Math.max(0.25, (speed - 14.0) / 16.0) + carve * 0.85 + diveBoost * 0.9);
      const interval = Math.max(0.016, 0.048 - intensity * 0.019);
      this._fgEmitTimer += dt;
      if (this._fgEmitTimer >= interval) {
        this._fgEmitTimer = 0;
        const camPos = st.cameraPosition;
        const camQ = st.cameraQuaternion;
        this._vCamRight.set(1, 0, 0).applyQuaternion(camQ);
        this._vCamUp.set(0, 1, 0).applyQuaternion(camQ);
        this._vCamFwd.set(0, 0, -1).applyQuaternion(camQ);

        const fwdX = st.leviathanForward.x || 0;
        const fwdZ = st.leviathanForward.z || 1;
        const rightX = -fwdZ;
        const rightZ = fwdX;
        const outSide = carveSigned >= 0 ? -1 : 1;

        const spawnCount = carve > 0.35 || diveBoost > 0.3 ? 3 : 2;
        for (let k = 0; k < spawnCount; k++) {
          const depth = 2.6 + Math.random() * 9.5;
          const spreadX = (Math.random() - 0.5) * (5.2 + depth * 0.65);
          const spreadY = (Math.random() - 0.42) * (3.2 + depth * 0.35);
          const sx =
            camPos.x +
            this._vCamFwd.x * depth +
            this._vCamRight.x * spreadX +
            this._vCamUp.x * spreadY;
          const sy =
            camPos.y +
            this._vCamFwd.y * depth +
            this._vCamRight.y * spreadX +
            this._vCamUp.y * spreadY;
          const sz =
            camPos.z +
            this._vCamFwd.z * depth +
            this._vCamRight.z * spreadX +
            this._vCamUp.z * spreadY;

          const rushSpd = speed * (0.95 + Math.random() * 0.55) + carve * 14.0;
          const crossSpd = carve * (9.5 + Math.random() * 8.0) * outSide;
          this._emitForegroundSand(
            sx,
            sy,
            sz,
            -fwdX * rushSpd + rightX * crossSpd + (Math.random() - 0.5) * 3.2,
            -1.4 + (Math.random() - 0.35) * 3.5 + carve * 3.2,
            -fwdZ * rushSpd + rightZ * crossSpd + (Math.random() - 0.5) * 3.2,
            0.22 + Math.random() * 0.22,
            0.055 + Math.random() * 0.065 + diveBoost * 0.04,
            0.75 + Math.random() * 1.15 + carve * 0.65
          );
        }
      }
    }

    const maxF = this._maxFgSand;
    const camQ = st.cameraQuaternion;
    let activeCount = 0;
    for (let i = 0; i < maxF; i++) {
      if (this._fgAge[i] < this._fgLife[i] && this._fgLife[i] > 0) activeCount++;
    }

    if (activeCount > 0 || this._hadActiveFgSand) {
      this._hadActiveFgSand = activeCount > 0;
      this._fgSandMesh.visible = activeCount > 0;
      if (activeCount > 0) {
        this._vCamRight.set(1, 0, 0).applyQuaternion(camQ);
        this._vCamUp.set(0, 1, 0).applyQuaternion(camQ);
        for (let i = 0; i < maxF; i++) {
          const life = this._fgLife[i];
          const age = this._fgAge[i];
          if (age >= life || life <= 0) {
            this._vScale.set(0, 0, 0);
            this._m4.compose(this._vA.set(0, -500, 0), camQ, this._vScale);
            this._fgSandMesh.setMatrixAt(i, this._m4);
            continue;
          }
          const nextAge = age + dt;
          this._fgAge[i] = nextAge;
          const u = Math.min(1, nextAge / life);
          const i3 = i * 3;
          const vx = this._fgVel[i3];
          const vy = this._fgVel[i3 + 1];
          const vz = this._fgVel[i3 + 2];
          this._fgPos[i3] += vx * dt;
          this._fgPos[i3 + 1] += vy * dt;
          this._fgPos[i3 + 2] += vz * dt;

          const vScreenX = vx * this._vCamRight.x + vy * this._vCamRight.y + vz * this._vCamRight.z;
          const vScreenY = vx * this._vCamUp.x + vy * this._vCamUp.y + vz * this._vCamUp.z;
          const screenSpd = Math.hypot(vScreenX, vScreenY);
          const velAngle = screenSpd > 0.25 ? Math.atan2(vScreenX, vScreenY) : 0;

          const env = Math.sin(u * Math.PI);
          const w = this._fgWidth[i] * env;
          const len = this._fgLen[i] * Math.min(1.6, 0.65 + screenSpd * 0.03) * env;
          this._vA.set(this._fgPos[i3], this._fgPos[i3 + 1], this._fgPos[i3 + 2]);
          this._qSpin.setFromAxisAngle(this._vZAxis, -velAngle);
          this._qAlign.copy(camQ).multiply(this._qSpin);
          this._vScale.set(w, len, 1);
          this._m4.compose(this._vA, this._qAlign, this._vScale);
          this._fgSandMesh.setMatrixAt(i, this._m4);
        }
        this._fgSandMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  /**
   * Emits a single Layer 3B on-foot boot golden sand puff / kick grain.
   */
  _emitBootSand(x, y, z, vx, vy, vz, life, scale) {
    const idx = this._bootCursor;
    this._bootCursor = (this._bootCursor + 1) % this._maxBootSand;
    const i3 = idx * 3;
    this._bootPos[i3] = x;
    this._bootPos[i3 + 1] = y;
    this._bootPos[i3 + 2] = z;
    this._bootVel[i3] = vx;
    this._bootVel[i3 + 1] = vy;
    this._bootVel[i3 + 2] = vz;
    this._bootAge[idx] = 0;
    this._bootLife[idx] = life;
    this._bootScale[idx] = scale;
    this._bootSpin[idx] = Math.random() * Math.PI * 2;
  }

  /**
   * Updates Layer 3B On-Foot Boot Sand Kicks & Landing Puffs purely from GameState coordinates/velocity
   * (zero coupling to Nomad mesh or animations!). Makes dunes feel soft and powdery underfoot.
   * @param {number} dt
   */
  _updateBootSand(dt) {
    if (!this._bootSandMesh) return;
    const st = this._state;
    const onFoot =
      st.leviathanState !== 'RIDING' && st.leviathanState !== 'MOUNTING';

    if (onFoot) {
      const pos = st.nomadPosition;
      const vel = st.nomadVelocity;
      const spd = st.nomadSpeed || Math.hypot(vel.x, vel.z);
      const grounded = Boolean(st.nomadGrounded);
      const gY = getSandHeight(pos.x, pos.z);
      const nearSand = pos.y - gY < 0.75;

      // 1. Crisp jump takeoff sand kick
      if (this._bootPrevGrounded && !grounded && vel.y > 1.5 && nearSand) {
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
          const out = 1.2 + Math.random() * 1.4;
          this._emitBootSand(
            pos.x + Math.cos(ang) * 0.24,
            gY + 0.08,
            pos.z + Math.sin(ang) * 0.24,
            Math.cos(ang) * out - vel.x * 0.25,
            1.6 + Math.random() * 1.4,
            Math.sin(ang) * out - vel.z * 0.25,
            0.38 + Math.random() * 0.22,
            0.28 + Math.random() * 0.18
          );
        }
      }

      // 2. Soft powdery landing impact ring
      if (!this._bootPrevGrounded && grounded && nearSand) {
        const impact = Math.min(1.6, Math.max(0.5, Math.abs(this._bootPrevVelY) / 8.5));
        const count = Math.round(9 + impact * 4);
        for (let k = 0; k < count; k++) {
          const ang = (k / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
          const out = (1.6 + Math.random() * 1.9) * impact;
          this._emitBootSand(
            pos.x + Math.cos(ang) * 0.28,
            gY + 0.09,
            pos.z + Math.sin(ang) * 0.28,
            Math.cos(ang) * out,
            (1.1 + Math.random() * 1.4) * impact,
            Math.sin(ang) * out,
            0.44 + Math.random() * 0.28,
            (0.32 + Math.random() * 0.22) * Math.min(1.35, impact)
          );
        }
      }

      // 3. Stride-paced walking / sprinting boot sand kicks
      if (grounded && nearSand && spd > 0.75) {
        const sprintBlend = Math.min(1.0, Math.max(0, (spd - 5.2) / 4.0));
        const strideLen = 1.08 - sprintBlend * 0.24;
        this._bootStrideAccum += spd * dt;
        if (this._bootStrideAccum >= strideLen) {
          this._bootStrideAccum %= strideLen;
          this._bootSide = -this._bootSide;
          const dirX = vel.x / spd;
          const dirZ = vel.z / spd;
          const rightX = -dirZ;
          const rightZ = dirX;
          const bx = pos.x + rightX * this._bootSide * 0.22;
          const bz = pos.z + rightZ * this._bootSide * 0.22;
          const by = getSandHeight(bx, bz) + 0.06;

          const puffs = sprintBlend > 0.4 ? 4 : 3;
          for (let k = 0; k < puffs; k++) {
            const kickBack = (1.2 + Math.random() * 1.6) * (0.7 + sprintBlend * 0.75);
            const kickLat = (Math.random() - 0.5) * 1.2 + this._bootSide * 0.35;
            this._emitBootSand(
              bx + (Math.random() - 0.5) * 0.16,
              by + Math.random() * 0.06,
              bz + (Math.random() - 0.5) * 0.16,
              -dirX * kickBack + rightX * kickLat,
              (1.05 + Math.random() * 1.25) * (0.75 + sprintBlend * 0.6),
              -dirZ * kickBack + rightZ * kickLat,
              0.34 + Math.random() * 0.24,
              (0.2 + Math.random() * 0.16) * (0.85 + sprintBlend * 0.45)
            );
          }
        }

        // Extra fine sand spray while Drift-Stepping
        if (st.driftStepActive) {
          this._bootDriftTimer += dt;
          if (this._bootDriftTimer >= 0.06) {
            this._bootDriftTimer = 0;
            this._emitBootSand(
              pos.x + (Math.random() - 0.5) * 0.32,
              gY + 0.07,
              pos.z + (Math.random() - 0.5) * 0.32,
              -vel.x * 0.28 + (Math.random() - 0.5) * 0.9,
              0.9 + Math.random() * 0.85,
              -vel.z * 0.28 + (Math.random() - 0.5) * 0.9,
              0.36 + Math.random() * 0.2,
              0.24 + Math.random() * 0.14
            );
          }
        }
      }

      this._bootPrevGrounded = grounded;
      this._bootPrevVelY = vel.y;
    } else {
      this._bootPrevGrounded = true;
      this._bootPrevVelY = 0;
    }

    const maxB = this._maxBootSand;
    const camQ = st.cameraQuaternion;
    let activeCount = 0;
    for (let i = 0; i < maxB; i++) {
      if (this._bootAge[i] < this._bootLife[i] && this._bootLife[i] > 0) activeCount++;
    }

    if (activeCount > 0 || this._hadActiveBootSand) {
      this._hadActiveBootSand = activeCount > 0;
      this._bootSandMesh.visible = activeCount > 0;
      if (activeCount > 0) {
        for (let i = 0; i < maxB; i++) {
          const life = this._bootLife[i];
          const age = this._bootAge[i];
          if (age >= life || life <= 0) {
            this._vScale.set(0, 0, 0);
            this._m4.compose(this._vA.set(0, -500, 0), camQ, this._vScale);
            this._bootSandMesh.setMatrixAt(i, this._m4);
            continue;
          }
          const nextAge = age + dt;
          this._bootAge[i] = nextAge;
          const u = Math.min(1, nextAge / life);
          const i3 = i * 3;

          this._bootVel[i3 + 1] -= 9.8 * dt;
          const damp = Math.max(0.2, 1 - dt * 2.2);
          this._bootVel[i3] *= damp;
          this._bootVel[i3 + 2] *= damp;

          let px = this._bootPos[i3] + this._bootVel[i3] * dt;
          let py = this._bootPos[i3 + 1] + this._bootVel[i3 + 1] * dt;
          let pz = this._bootPos[i3 + 2] + this._bootVel[i3 + 2] * dt;
          const floorY = getSandHeight(px, pz) + 0.04;
          if (py < floorY) {
            py = floorY;
            this._bootVel[i3 + 1] = 0;
          }
          this._bootPos[i3] = px;
          this._bootPos[i3 + 1] = py;
          this._bootPos[i3 + 2] = pz;
          this._bootSpin[i] += dt * 1.6;

          const env = (1 - u) * Math.min(1, u * 6.0);
          const s = this._bootScale[i] * (0.75 + u * 1.15) * env;
          this._vA.set(px, py, pz);
          this._qSpin.setFromAxisAngle(this._vZAxis, this._bootSpin[i]);
          this._qAlign.copy(camQ).multiply(this._qSpin);
          this._vScale.set(s, s * 0.82, 1);
          this._m4.compose(this._vA, this._qAlign, this._vScale);
          this._bootSandMesh.setMatrixAt(i, this._m4);
        }
        this._bootSandMesh.instanceMatrix.needsUpdate = true;
      }
    }
  }

  /**
   * Standard module lifecycle: update(dt).
   * @param {number} dt
   */
  update(dt) {
    if (!this._state || !this._sandMesh) return;
    const safeDt = Math.min(0.05, Math.max(0.001, dt || 0.016));

    // Sync GPU vertex-displacement uniforms (zero allocations!)
    this._uPlowActive.value = this._state.plowTrailActive ? 1.0 : 0.0;
    this._uTime.value = this._state.elapsedTime;

    const peakAmp = this._computeWakePeakAmp();
    if (peakAmp > 0.05) {
      this._uWakeTsunami.value.set(
        this._state.wakePosition.x,
        this._state.wakePosition.z,
        Math.max(24.0, this._state.wakeRadius || 34.0),
        peakAmp
      );
      const fx = this._state.leviathanForward.x || 0;
      const fz = this._state.leviathanForward.z || 1;
      const fl = Math.hypot(fx, fz) || 1;
      this._uWakeDir.value.set(fx / fl, fz / fl);
    } else {
      this._uWakeTsunami.value.w = 0.0;
    }

    const focus = this._state.focusPosition;

    if (this._skyMesh) {
      this._skyMesh.position.set(focus.x, focus.y * 0.15, focus.z);
    }

    // Snap high-density 180x180 grid in 8-cell increments (~11.55m) for zero vertex crawl
    const snapIncrement = this._gridStep * 8;
    const targetSnapX = Math.round(focus.x / snapIncrement) * snapIncrement;
    const targetSnapZ = Math.round(focus.z / snapIncrement) * snapIncrement;

    if (targetSnapX !== this._snapX || targetSnapZ !== this._snapZ) {
      this._snapGridTo(targetSnapX, targetSnapZ);
    }

    this._updateForegroundSand(safeDt);
    this._updateBootSand(safeDt);
  }

  /**
   * Standard module lifecycle: dispose().
   */
  dispose() {
    if (this._scene && this._root) {
      this._scene.remove(this._root);
    }
    this._sandGeo?.dispose();
    this._horizonGeo?.dispose();
    this._sandMat?.dispose();
    this._horizonMat?.dispose();
    this._fgSandGeo?.dispose();
    this._fgSandMat?.dispose();
    this._fgSandTex?.dispose();
    this._bootSandGeo?.dispose();
    this._bootSandMat?.dispose();
    this._bootSandTex?.dispose();
    this._textures?.colorMap.dispose();
    this._textures?.bumpMap.dispose();
    this._rockTex?.dispose();
    this._skyGeo?.dispose();
    this._skyMat?.dispose();
    for (const g of this._rockGeos) g.dispose();
    for (const m of this._rockMats) m.dispose();
    this._rockGeos.length = 0;
    this._rockMats.length = 0;
  }
}
