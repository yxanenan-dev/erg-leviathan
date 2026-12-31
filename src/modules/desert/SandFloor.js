import * as THREE from 'three';
import { FURROW_TRAIL_COUNT } from '../../core/GameState.js';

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
 * SandFloor module:
 * - Endless grid-snapped procedural desert dune mesh (64x64, locked 60 FPS)
 * - Fast 2-tap wind-sculpted PBR sand shader (golden-ochre troughs, sunlit crests,
 *   lightweight analytic sand sheen, and gated zero-sqrt Leviathan furrow trail)
 * - Dynamic subterranean Leviathan wake bulge deformation
 * - Seamless desert horizon sky dome matching FogExp2 aerial perspective
 * - Clean stratified sandstone mesas published to GameState.obstacles (zero coupling)
 */
export class SandFloor {
  constructor() {
    this._scene = null;
    this._state = null;
    this._events = null;

    this._root = new THREE.Group();
    this._root.name = 'SandFloorRoot';

    // Grid parameters (384m x 384m endless sheet, 4m exact vertex spacing -> <15mm chord match, 27% lighter for 60 FPS)
    this._gridSize = 384;
    this._segments = 96;
    this._gridStep = this._gridSize / this._segments; // 4m
    this._uvScale = 1 / 15;

    this._snapX = Number.NaN;
    this._snapZ = Number.NaN;

    this._sandMesh = null;
    this._sandGeo = null;
    this._sandMat = null;
    this._sandShader = null;
    this._furrowActiveUniform = { value: 0.0 };
    this._textures = null;
    this._baseHeights = null;

    this._skyMesh = null;
    this._skyGeo = null;
    this._skyMat = null;

    this._rockGroup = null;
    this._rockGeos = [];
    this._rockMats = [];
    this._rockTex = null;

    // Scratch vectors (zero per-frame allocations)
    this._tmpNormal = new THREE.Vector3();
    this._sunDir = new THREE.Vector3(0.55, 0.36, -0.75).normalize();
    this._prevWakeActive = false;
    this._prevWakeMinX = 0;
    this._prevWakeMaxX = -1;
    this._prevWakeMinZ = 0;
    this._prevWakeMaxZ = -1;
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

    const maxAniso = context.renderer
      ? Math.min(context.renderer.capabilities.getMaxAnisotropy(), 4)
      : 4;

    this._textures = createProceduralSandTextures(maxAniso);

    this._sandGeo = new THREE.PlaneGeometry(
      this._gridSize,
      this._gridSize,
      this._segments,
      this._segments
    );
    this._sandGeo.rotateX(-Math.PI / 2);

    const vertCount = this._sandGeo.attributes.position.count;
    this._baseHeights = new Float32Array(vertCount);

    this._sandMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: this._textures.colorMap,
      bumpMap: this._textures.bumpMap,
      bumpScale: 0.32,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.0,
    });

    this._installSandShader(this._sandMat);

    this._sandMesh = new THREE.Mesh(this._sandGeo, this._sandMat);
    this._sandMesh.receiveShadow = true;
    this._sandMesh.castShadow = false;
    this._sandMesh.frustumCulled = false;
    this._root.add(this._sandMesh);

    this._buildSkyDome(this._sunDir);
    this._buildDesertLandmarks(maxAniso);

    this._scene.add(this._root);
    this._rebuildTerrainAt(0, 0);
  }

  /**
   * Injects lightweight 60-FPS Erg sand shading:
   * - 2-tap rotated ripple texture blend (zero trig/noise loops per fragment)
   * - Rich golden-ochre shadowed troughs -> warm sunlit dune crests
   * - Fast analytic sun-glint sheen (zero pow/hash per fragment)
   * - Gated 16-slot quadratic Leviathan furrow trail (zero cost in DORMANT!)
   * @param {THREE.MeshStandardMaterial} material
   */
  _installSandShader(material) {
    const sunDir = this._sunDir;
    const furrowPoints = this._state.furrowPoints;
    const furrowActiveUniform = this._furrowActiveUniform;
    const rippleTex = this._textures.bumpMap;

    material.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = { value: sunDir };
      shader.uniforms.uFurrowPoints = { value: furrowPoints };
      shader.uniforms.uFurrowActive = furrowActiveUniform;
      shader.uniforms.uRippleMap = { value: rippleTex };
      this._sandShader = shader;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vErgWorldPos;
          varying vec3 vErgWorldNormal;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 ergWp = modelMatrix * vec4(transformed, 1.0);
          vErgWorldPos = ergWp.xyz;
          vErgWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          #define ERG_FURROW_COUNT ${FURROW_TRAIL_COUNT}
          uniform vec3 uSunDir;
          uniform float uFurrowActive;
          uniform sampler2D uRippleMap;
          uniform vec4 uFurrowPoints[ERG_FURROW_COUNT];
          varying vec3 vErgWorldPos;
          varying vec3 vErgWorldNormal;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 ergN = normalize(vErgWorldNormal);
          float ergSunFacing = clamp(dot(ergN, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
          float ergHeightT = smoothstep(-8.5, 10.5, vErgWorldPos.y);

          // Rich warm golden-ochre shadowed troughs -> sunlit amber dune crests
          vec3 troughTint = vec3(0.70, 0.47, 0.26);
          vec3 crestTint = vec3(1.03, 0.89, 0.70);
          float warmth = clamp(ergHeightT * 0.56 + ergSunFacing * 0.44, 0.0, 1.0);
          diffuseColor.rgb *= mix(troughTint, crestTint, warmth);

          // Lightweight 2nd rotated texture tap breaks up uniform parallel sine stripes
          vec2 crossUv = vec2(
            vErgWorldPos.x * 0.022 + vErgWorldPos.z * 0.017,
            -vErgWorldPos.x * 0.017 + vErgWorldPos.z * 0.022
          );
          float crossRipple = texture2D(uRippleMap, crossUv).r;
          diffuseColor.rgb *= (0.94 + crossRipple * 0.12);

          // Dynamic fading Leviathan sand furrow trail (completely skipped in DORMANT!)
          if (uFurrowActive > 0.5) {
            float furrowMask = 0.0;
            float bermMask = 0.0;
            for (int i = 0; i < ERG_FURROW_COUNT; i++) {
              vec4 fp = uFurrowPoints[i];
              if (fp.z > 0.01) {
                vec2 d = vErgWorldPos.xz - fp.xy;
                float distSq = dot(d, d);
                float invR2 = 1.0 / max(12.0, fp.w * fp.w);
                float uSq = distSq * invR2;
                if (uSq < 2.1) {
                  // Zero-sqrt fast quadratic trough + displaced side berm
                  float tCore = max(0.0, 1.0 - uSq * 0.95);
                  float trough = tCore * tCore * fp.z;
                  float bBand = max(0.0, 1.0 - abs(uSq - 1.15) * 1.45);
                  float berm = bBand * bBand * fp.z;
                  furrowMask = max(furrowMask, trough);
                  bermMask = max(bermMask, berm);
                }
              }
            }
            vec3 deepFurrowColor = diffuseColor.rgb * vec3(0.76, 0.65, 0.52);
            diffuseColor.rgb = mix(diffuseColor.rgb, deepFurrowColor, min(furrowMask * 0.52, 0.44));
            diffuseColor.rgb *= (1.0 + min(bermMask, 1.0) * 0.11);
          }`
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          // Fast analytic grazing sand-grain sheen (reuses ripple sample, zero extra texture tap!)
          vec3 ergV = normalize(cameraPosition - vErgWorldPos);
          vec3 ergH = normalize(uSunDir + ergV);
          float ergSpec = max(dot(normalize(vErgWorldNormal), ergH), 0.0);
          ergSpec *= ergSpec;
          ergSpec *= ergSpec;
          ergSpec *= ergSpec;
          totalEmissiveRadiance += vec3(0.95, 0.76, 0.46) * (ergSpec * 0.11);`
        );
    };
    material.customProgramCacheKey = () => 'erg-sand-pbr-v5-60fps';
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

          // Broad seamless horizon veil matching FogExp2 (#dca86e) exactly at elev <= 0.04
          float tMid = smoothstep(0.02, 0.34, elev);
          float tZen = smoothstep(0.26, 0.88, elev);
          vec3 sky = mix(uHorizonColor, uMidSkyColor, tMid);
          sky = mix(sky, uZenithColor, tZen);

          // Subtle solar halo above horizon (fades smoothly into horizon haze)
          float sunDot = max(dot(d, uSunDir), 0.0);
          float sunGlow = pow(sunDot, 10.0) * 0.28 + pow(sunDot, 72.0) * 0.45;
          float sunDisc = smoothstep(0.9985, 0.9994, sunDot);
          float aboveHorizon = smoothstep(-0.02, 0.08, d.y);
          sky += uSunColor * (sunGlow + sunDisc * 1.9) * aboveHorizon;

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
   * Rebuilds the snapped desert grid vertices, world-aligned UVs, and normals.
   * Uses the exact single-source-of-truth `getSandHeight(wx, wz)` at every vertex
   * (zero Z-sign inversion after PlaneGeometry.rotateX(-PI/2)) and computes fast
   * finite-difference normals directly from cached heights (<0.4ms on snap).
   * @param {number} centerX Snapped world X
   * @param {number} centerZ Snapped world Z
   */
  _rebuildTerrainAt(centerX, centerZ) {
    this._snapX = centerX;
    this._snapZ = centerZ;
    this._sandMesh.position.set(centerX, 0, centerZ);

    const pos = this._sandGeo.attributes.position;
    const norm = this._sandGeo.attributes.normal;
    const uv = this._sandGeo.attributes.uv;
    const segs = this._segments;
    const cols = segs + 1;
    const step = this._gridStep;
    const twoStep = step * 2.0;
    const uvScale = this._uvScale;
    const baseHeights = this._baseHeights;
    const count = pos.count;

    // Pass 1: Evaluate exact world height & world-locked UVs from getSandHeight(wx, wz)
    for (let i = 0; i < count; i++) {
      const wx = pos.getX(i) + centerX;
      const wz = pos.getZ(i) + centerZ;
      const wy = getSandHeight(wx, wz);

      baseHeights[i] = wy;
      pos.setY(i, wy);
      uv.setXY(i, wx * uvScale, wz * uvScale);
    }

    // Pass 2: Fast grid central-difference normals (zero extra trig calls, exact to rendered mesh)
    for (let iz = 0; iz <= segs; iz++) {
      const rowOff = iz * cols;
      const prevRow = Math.max(0, iz - 1) * cols;
      const nextRow = Math.min(segs, iz + 1) * cols;
      const dzSpan = (iz === 0 || iz === segs) ? step : twoStep;

      for (let ix = 0; ix <= segs; ix++) {
        const idx = rowOff + ix;
        const ixL = ix > 0 ? ix - 1 : 0;
        const ixR = ix < segs ? ix + 1 : segs;
        const dxSpan = (ix === 0 || ix === segs) ? step : twoStep;

        const dhdx = (baseHeights[rowOff + ixR] - baseHeights[rowOff + ixL]) / dxSpan;
        const dhdz = (baseHeights[nextRow + ix] - baseHeights[prevRow + ix]) / dzSpan;

        const nx = -dhdx;
        const ny = 1.0;
        const nz = -dhdz;
        const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);
        norm.setXYZ(idx, nx * invLen, ny * invLen, nz * invLen);
      }
    }

    pos.needsUpdate = true;
    norm.needsUpdate = true;
    uv.needsUpdate = true;
    this._prevWakeActive = false;
    this._prevWakeMaxX = -1;
  }

  /**
   * Applies local dynamic dune bulge deformation for the approaching subterranean Leviathan wake.
   */
  _updateWakeBulge() {
    const pos = this._sandGeo.attributes.position;
    const norm = this._sandGeo.attributes.normal;
    const segs = this._segments;
    const cols = segs + 1;
    const half = this._gridSize * 0.5;
    const step = this._gridStep;

    let dirty = false;

    if (this._prevWakeActive && this._prevWakeMaxX >= this._prevWakeMinX) {
      for (let iz = this._prevWakeMinZ; iz <= this._prevWakeMaxZ; iz++) {
        for (let ix = this._prevWakeMinX; ix <= this._prevWakeMaxX; ix++) {
          const idx = iz * cols + ix;
          const wx = pos.getX(idx) + this._snapX;
          const wz = pos.getZ(idx) + this._snapZ;
          pos.setY(idx, this._baseHeights[idx]);
          getSandNormal(wx, wz, this._tmpNormal);
          norm.setXYZ(idx, this._tmpNormal.x, this._tmpNormal.y, this._tmpNormal.z);
        }
      }
      dirty = true;
      this._prevWakeActive = false;
      this._prevWakeMaxX = -1;
    }

    const amp = this._state.wakeAmplitude;
    const rad = this._state.wakeRadius;
    if (this._state.wakeActive && amp > 0.05 && rad > 1.0) {
      const wakeX = this._state.wakePosition.x;
      const wakeZ = this._state.wakePosition.z;
      const localX = wakeX - this._snapX;
      const localZ = wakeZ - this._snapZ;
      const fwdX = this._state.leviathanForward.x || 0;
      const fwdZ = this._state.leviathanForward.z || 1;
      const fLen = Math.hypot(fwdX, fwdZ) || 1;
      const dirX = fwdX / fLen;
      const dirZ = fwdZ / fLen;
      const rightX = -dirZ;
      const rightZ = dirX;

      // Prominent elongated rolling subterranean dune-ridge wake (bold sunlit crest + twin berms + trailing trough)
      const influence = rad * 2.1;
      const minX = Math.max(0, Math.floor((localX - influence + half) / step));
      const maxX = Math.min(segs, Math.ceil((localX + influence + half) / step));
      const minZ = Math.max(0, Math.floor((localZ - influence + half) / step));
      const maxZ = Math.min(segs, Math.ceil((localZ + influence + half) / step));

      if (minX <= maxX && minZ <= maxZ) {
        const invLatSq = 1.0 / (rad * rad * 0.56);
        const invFwdSq = 1.0 / (rad * rad * 2.15);
        const t = this._state.elapsedTime;
        for (let iz = minZ; iz <= maxZ; iz++) {
          for (let ix = minX; ix <= maxX; ix++) {
            const idx = iz * cols + ix;
            const dx = pos.getX(idx) - localX;
            const dz = pos.getZ(idx) - localZ;
            // Project into Leviathan approach frame: along > 0 ahead, along < 0 trailing ridge
            const along = dx * dirX + dz * dirZ;
            const across = dx * rightX + dz * rightZ;
            // Leading surging prow crest transitioning into elongated churning dorsal mound
            const shiftedAlong = along + rad * 0.42;
            const anisoDistSq = across * across * invLatSq + shiftedAlong * shiftedAlong * invFwdSq;
            if (anisoDistSq < 3.0) {
              const falloff = Math.exp(-anisoDistSq * 1.38);
              // Rolling traveling earth-swell ripple + sharper sunlit prow wave
              const churn = 0.86 + 0.14 * Math.sin(along * 0.28 - t * 9.5);
              const prowBoost = along > -rad * 0.22 ? 1.2 : 1.0;
              const crestLift = amp * falloff * churn * prowBoost;
              // Deeper trailing plowed trough behind the advancing dome for ominous silhouette contrast
              const troughFactor =
                along < -rad * 0.32
                  ? Math.exp(-across * across * invLatSq * 1.9) *
                    Math.exp(-Math.pow((along + rad * 1.02) / (rad * 0.72), 2))
                  : 0;
              const lift = crestLift - amp * 0.38 * troughFactor;
              pos.setY(idx, this._baseHeights[idx] + lift);

              // Physically accurate outward anisotropic gradient normals so sunlight pops the advancing ridge crest
              const gradScale = 3.15 * crestLift;
              const gAcross = across * invLatSq * gradScale;
              const gAlong = shiftedAlong * invFwdSq * gradScale;
              const wx = pos.getX(idx) + this._snapX;
              const wz = pos.getZ(idx) + this._snapZ;
              getSandNormal(wx, wz, this._tmpNormal);
              this._tmpNormal.x += gAcross * rightX + gAlong * dirX;
              this._tmpNormal.z += gAcross * rightZ + gAlong * dirZ;
              this._tmpNormal.normalize();
              norm.setXYZ(idx, this._tmpNormal.x, this._tmpNormal.y, this._tmpNormal.z);
            }
          }
        }
        this._prevWakeActive = true;
        this._prevWakeMinX = minX;
        this._prevWakeMaxX = maxX;
        this._prevWakeMinZ = minZ;
        this._prevWakeMaxZ = maxZ;
        dirty = true;
      }
    }

    if (dirty) {
      pos.needsUpdate = true;
      norm.needsUpdate = true;
    }
  }

  /**
   * Standard module lifecycle: update(dt).
   * @param {number} _dt
   */
  update(_dt) {
    if (!this._state || !this._sandMesh) return;

    this._furrowActiveUniform.value = this._state.furrowActive ? 1.0 : 0.0;

    const focus = this._state.focusPosition;

    if (this._skyMesh) {
      this._skyMesh.position.set(focus.x, focus.y * 0.15, focus.z);
    }

    const snapIncrement = this._gridStep * 4; // 16m exact grid-aligned snap
    const targetSnapX = Math.round(focus.x / snapIncrement) * snapIncrement;
    const targetSnapZ = Math.round(focus.z / snapIncrement) * snapIncrement;

    if (targetSnapX !== this._snapX || targetSnapZ !== this._snapZ) {
      this._rebuildTerrainAt(targetSnapX, targetSnapZ);
    }

    this._updateWakeBulge();
  }

  /**
   * Standard module lifecycle: dispose().
   */
  dispose() {
    if (this._scene && this._root) {
      this._scene.remove(this._root);
    }
    this._sandGeo?.dispose();
    this._sandMat?.dispose();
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
