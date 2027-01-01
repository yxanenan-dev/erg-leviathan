import * as THREE from 'three';

/**
 * Deterministic periodic 2D hash in [0, 1] for seamless tileable procedural PBR maps.
 * @param {number} ix
 * @param {number} iy
 * @param {number} period
 * @param {number} seed
 * @returns {number}
 */
function periodicHash2D(ix, iy, period, seed) {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  const h = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
  return h - Math.floor(h);
}

/**
 * Smooth periodic 2D value noise in [0, 1] with exact tile wrapping at `period`.
 * @param {number} u
 * @param {number} v
 * @param {number} period
 * @param {number} seed
 * @returns {number}
 */
function periodicValueNoise(u, v, period, seed) {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3.0 - 2.0 * fx);
  const sy = fy * fy * (3.0 - 2.0 * fy);

  const n00 = periodicHash2D(ix, iy, period, seed);
  const n10 = periodicHash2D(ix + 1, iy, period, seed);
  const n01 = periodicHash2D(ix, iy + 1, period, seed);
  const n11 = periodicHash2D(ix + 1, iy + 1, period, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * Periodic 2D Worley / cellular distance in [0, 1] for pebbled cracked leather & hammered bronze dimples.
 * @param {number} u
 * @param {number} v
 * @param {number} cells
 * @param {number} seed
 * @returns {{ f1: number, f2: number }}
 */
function periodicCellular(u, v, cells, seed) {
  const x = u * cells;
  const y = v * cells;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 4.0;
  let f2 = 4.0;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const ox = 0.14 + 0.72 * periodicHash2D(cx, cy, cells, seed);
      const oy = 0.14 + 0.72 * periodicHash2D(cx, cy, cells, seed + 19.3);
      const px = cx + ox - x;
      const py = cy + oy - y;
      const d = Math.sqrt(px * px + py * py);
      if (d < f1) {
        f2 = f1;
        f1 = d;
      } else if (d < f2) {
        f2 = d;
      }
    }
  }
  return { f1, f2 };
}

/**
 * Converts a tileable heightfield Float32Array into a tangent-space normal CanvasTexture
 * via a 3x3 periodic Sobel filter, and a roughness Float32Array into a linear roughness CanvasTexture.
 * @param {number} size
 * @param {Float32Array} heightField
 * @param {Float32Array} roughField
 * @param {number} normalStrength
 * @param {number} repeatX
 * @param {number} repeatY
 * @returns {{ normalMap: THREE.CanvasTexture, roughnessMap: THREE.CanvasTexture }}
 */
function buildNormalAndRoughnessPair(size, heightField, roughField, normalStrength, repeatX, repeatY) {
  const mask = size - 1;

  const nCanvas = document.createElement('canvas');
  nCanvas.width = size;
  nCanvas.height = size;
  const nCtx = nCanvas.getContext('2d');
  const nImg = nCtx.createImageData(size, size);
  const nData = nImg.data;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d');
  const rImg = rCtx.createImageData(size, size);
  const rData = rImg.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    const rowM = ym * size;
    const row0 = y * size;
    const rowP = yp * size;

    for (let x = 0; x < size; x++) {
      const xm = (x - 1) & mask;
      const xp = (x + 1) & mask;

      const hNW = heightField[rowM + xm];
      const hN = heightField[rowM + x];
      const hNE = heightField[rowM + xp];
      const hW = heightField[row0 + xm];
      const hE = heightField[row0 + xp];
      const hSW = heightField[rowP + xm];
      const hS = heightField[rowP + x];
      const hSE = heightField[rowP + xp];

      // 3x3 Sobel gradient
      const gx = -hNW - 2.0 * hW - hSW + hNE + 2.0 * hE + hSE;
      const gy = -hNW - 2.0 * hN - hNE + hSW + 2.0 * hS + hSE;

      const nx = -gx * normalStrength;
      const ny = -gy * normalStrength;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);

      const idx = (row0 + x) * 4;
      nData[idx] = Math.max(0, Math.min(255, Math.round((nx * invLen * 0.5 + 0.5) * 255)));
      nData[idx + 1] = Math.max(0, Math.min(255, Math.round((ny * invLen * 0.5 + 0.5) * 255)));
      nData[idx + 2] = Math.max(0, Math.min(255, Math.round((nz * invLen * 0.5 + 0.5) * 255)));
      nData[idx + 3] = 255;

      const rv = Math.max(0, Math.min(255, Math.round(roughField[row0 + x] * 255)));
      rData[idx] = rv;
      rData[idx + 1] = rv;
      rData[idx + 2] = rv;
      rData[idx + 3] = 255;
    }
  }

  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const normalMap = new THREE.CanvasTexture(nCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(repeatX, repeatY);
  normalMap.anisotropy = 4;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.anisotropy = 4;
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

/**
 * Generates the procedural 512x512 tileable PBR texture suite once on NomadRig construction:
 * 1) Woven Desert Linen / Heavy Wool (warp/weft threads + slubs + macro creases + abrasion)
 * 2) Cracked Oiled Desert Leather (cellular grain + flex creases + stitched strap grooves)
 * 3) Hammered & Brushed Antique Bronze (forged dimples + fine brush streaks + patina crevices)
 * Zero external files; all textures returned in `textures` array for clean disposal.
 */
function createProceduralPBRMaps() {
  if (typeof document === 'undefined') {
    return {
      linenNormal: null,
      linenRoughness: null,
      leatherNormal: null,
      leatherRoughness: null,
      bronzeNormal: null,
      bronzeRoughness: null,
      textures: [],
    };
  }

  const SIZE = 512;
  const N = SIZE * SIZE;
  const TAU = Math.PI * 2.0;

  // --- 1. Woven Desert Linen / Heavy Wool (512x512) ---
  const linenH = new Float32Array(N);
  const linenR = new Float32Array(N);
  const threadCount = 64.0;
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    const rowOff = y * SIZE;
    const vy = v * threadCount;
    const iy = Math.floor(vy);
    const fy = vy - iy;
    const weftArc = Math.sin(fy * Math.PI);
    const weftSlub = 0.85 + 0.3 * periodicValueNoise(v * 0.5, iy / threadCount, 16, 3.1);

    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const ux = u * threadCount;
      const ix = Math.floor(ux);
      const fx = ux - ix;
      const warpArc = Math.sin(fx * Math.PI);
      const warpSlub = 0.85 + 0.3 * periodicValueNoise(ix / threadCount, u * 0.5, 16, 7.4);

      // 2x1 twill-linen over/under weave parity
      const twill = ((ix + iy) & 1) === 0 ? 1.0 : 0.0;
      const overWarp = warpArc * warpSlub * (0.68 + 0.32 * Math.sin((vy + 0.5) * Math.PI));
      const overWeft = weftArc * weftSlub * (0.68 + 0.32 * Math.sin((ux + 0.5) * Math.PI));
      const threadH = twill > 0.5 ? Math.max(overWarp, overWeft * 0.55) : Math.max(overWeft, overWarp * 0.55);

      // Macro cloth creases & sand abrasion grain
      const crease =
        Math.sin(u * TAU * 3.0 + Math.sin(v * TAU * 2.0) * 1.45) * 0.14 +
        Math.cos(v * TAU * 4.0 - u * TAU * 2.0) * 0.09;
      const macroNoise = periodicValueNoise(u, v, 8, 11.2) * 0.22;
      const abrasion = periodicValueNoise(u, v, 48, 29.7) * 0.12;

      const h = threadH * 0.62 + crease + macroNoise + abrasion;
      linenH[rowOff + x] = h;
      // Roughness 0.84..0.98: raised thread crowns slightly smoother, deep sand-dusted crevices ultra-matte
      const rough = 0.975 - Math.max(0, Math.min(1, threadH)) * 0.105 - macroNoise * 0.12;
      linenR[rowOff + x] = Math.max(0.84, Math.min(0.98, rough));
    }
  }
  const linenPair = buildNormalAndRoughnessPair(SIZE, linenH, linenR, 1.55, 3.5, 3.5);

  // --- 2. Cracked Oiled Desert Leather (512x512) ---
  const leatherH = new Float32Array(N);
  const leatherR = new Float32Array(N);
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    const rowOff = y * SIZE;
    // Periodic stitched strap seam channels along v ≈ 0.08 & v ≈ 0.92
    const seamDistA = Math.abs(v - 0.085);
    const seamDistB = Math.abs(v - 0.915);
    const seamDist = Math.min(seamDistA, seamDistB);
    const seamGroove = seamDist < 0.016 ? -Math.cos((seamDist / 0.016) * Math.PI * 0.5) * 0.34 : 0.0;

    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      // Multi-scale pebbled hide cellular grain
      const cMacro = periodicCellular(u, v, 14, 41.3);
      const cFine = periodicCellular(u, v, 36, 53.7);
      const edgeMacro = Math.min(1.0, (cMacro.f2 - cMacro.f1) * 3.4);
      const edgeFine = Math.min(1.0, (cFine.f2 - cFine.f1) * 4.2);
      const pebble = Math.pow(edgeMacro, 0.55) * 0.55 + Math.pow(edgeFine, 0.65) * 0.28;

      // Fine leather flex cracks & stitch punctures along seam grooves
      const flexWave = Math.sin(u * TAU * 5.0 + periodicValueNoise(u, v, 10, 61.1) * 4.2);
      const crack = flexWave < -0.78 ? (flexWave + 0.78) * 1.45 : 0.0;
      const stitchHole =
        seamDist < 0.008 && Math.sin(u * TAU * 28.0) > 0.72 ? -0.22 : 0.0;
      const wear = periodicValueNoise(u, v, 12, 73.5);

      leatherH[rowOff + x] = pebble + crack + seamGroove + stitchHole + wear * 0.14;
      // Roughness 0.52..0.80: oiled raised hide sheen vs matte dry cracks & grooves
      const crackPenalty = crack < 0 ? 0.14 : 0.0;
      const groovePenalty = seamGroove < -0.05 ? 0.1 : 0.0;
      const rough = 0.76 - pebble * 0.22 + crackPenalty + groovePenalty + (wear - 0.5) * 0.08;
      leatherR[rowOff + x] = Math.max(0.52, Math.min(0.8, rough));
    }
  }
  const leatherPair = buildNormalAndRoughnessPair(SIZE, leatherH, leatherR, 1.85, 2.2, 2.2);

  // --- 3. Hammered & Brushed Antique Bronze (512x512) ---
  const bronzeH = new Float32Array(N);
  const bronzeR = new Float32Array(N);
  for (let y = 0; y < SIZE; y++) {
    const v = y / SIZE;
    const rowOff = y * SIZE;
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      // Forged hammer dimples via smooth cellular bowls
      const cDimple = periodicCellular(u, v, 12, 89.2);
      const dimple = Math.min(1.0, cDimple.f1 * 1.55);
      const hammered = dimple * dimple * 0.48;

      // Directional fine metal brush streaks + subtle hammered patina pitting
      const brush =
        periodicValueNoise(u * 0.25, v, 48, 97.1) * 0.18 +
        Math.sin(v * TAU * 42.0 + periodicValueNoise(u, v, 8, 103.5) * 2.5) * 0.05;
      const patina = periodicValueNoise(u, v, 18, 113.4);

      bronzeH[rowOff + x] = hammered + brush + patina * 0.12;
      // Roughness 0.26..0.52: shiny burnished hammered ridges vs tarnished oxidized hollows
      const rough = 0.49 - hammered * 0.42 + (patina - 0.5) * 0.11;
      bronzeR[rowOff + x] = Math.max(0.26, Math.min(0.52, rough));
    }
  }
  const bronzePair = buildNormalAndRoughnessPair(SIZE, bronzeH, bronzeR, 1.45, 2.0, 2.0);

  const textures = [
    linenPair.normalMap,
    linenPair.roughnessMap,
    leatherPair.normalMap,
    leatherPair.roughnessMap,
    bronzePair.normalMap,
    bronzePair.roughnessMap,
  ];

  return {
    linenNormal: linenPair.normalMap,
    linenRoughness: linenPair.roughnessMap,
    leatherNormal: leatherPair.normalMap,
    leatherRoughness: leatherPair.roughnessMap,
    bronzeNormal: bronzePair.normalMap,
    bronzeRoughness: bronzePair.roughnessMap,
    textures,
  };
}

/**
 * Custom WebGL2 weathered desert fabric shader enhancement on MeshStandardMaterial.
 * Preserves Three.js r170 lighting, PCFSoftShadowMap shadows, ACES tone mapping,
 * procedural 512x512 tangent-space normal/roughness maps, and Session 1 directional
 * desert aerial perspective while adding:
 * - Procedural woven linen/wool micro-weave & macro slub/crease weathering
 * - Soft cloth wrap-lighting / grazing velvet sheen + warm backlit sun translucency
 * - Optional double-sided muted rust-red inner lining via gl_FrontFacing
 * - Optional procedural tattered/ragged hem alpha cutout
 * - Height-based golden desert sand-dust weathering gradient
 *
 * @param {object} opts
 * @param {object} sharedUniforms
 * @returns {THREE.MeshStandardMaterial}
 */
function createWeatheredFabricMaterial(opts, sharedUniforms) {
  const hasBackColor = opts.backColor !== undefined;
  const useVertexColors = Boolean(opts.vertexColors);
  const matParams = {
    color: opts.color,
    roughness: opts.roughnessMap ? 1.0 : (opts.roughness ?? 0.9),
    metalness: opts.metalness ?? 0.02,
    vertexColors: useVertexColors,
    side: opts.doubleSide || hasBackColor ? THREE.DoubleSide : THREE.FrontSide,
  };

  if (opts.normalMap) {
    matParams.normalMap = opts.normalMap;
    const ns = opts.normalScale ?? 0.85;
    matParams.normalScale = new THREE.Vector2(ns, ns);
  }
  if (opts.roughnessMap) {
    matParams.roughnessMap = opts.roughnessMap;
  }

  const mat = new THREE.MeshStandardMaterial(matParams);

  if (opts.shadowDoubleSide) {
    mat.shadowSide = THREE.DoubleSide;
  }

  const backCol = new THREE.Color(hasBackColor ? opts.backColor : opts.color);
  const rimCol = new THREE.Color(opts.rimColor ?? 0xf2c885);
  const dustCol = new THREE.Color(opts.dustColor ?? 0xcfa064);
  const transCol = new THREE.Color(opts.translucencyColor ?? 0xc96938);

  const localUniforms = {
    uBackColor: { value: backCol },
    uHasBackColor: { value: hasBackColor ? 1.0 : 0.0 },
    uWeaveScale: { value: opts.weaveScale ?? 48.0 },
    uWeaveStrength: { value: opts.weaveStrength ?? 0.16 },
    uRimColor: { value: rimCol },
    uRimStrength: { value: opts.rimStrength ?? 0.24 },
    uTranslucencyColor: { value: transCol },
    uTranslucencyStrength: { value: opts.translucencyStrength ?? 0.0 },
    uDustColor: { value: dustCol },
    uDustStrength: { value: opts.dustStrength ?? 0.45 },
    uDustHeight: { value: opts.dustHeight ?? 0.72 },
    uTatter: { value: opts.tatter ? 1.0 : 0.0 },
    uGroundY: sharedUniforms.uGroundY,
    uSunDir: sharedUniforms.uSunDir,
  };

  mat.userData.nomadUniforms = localUniforms;

  const cacheKey = `nomad-fabric-v3-${hasBackColor ? 'ds' : 'ss'}-${opts.tatter ? 'tat' : 'sol'}-${useVertexColors ? 'vc' : 'nvc'}-${opts.normalMap ? 'nm' : 'nnm'}`;
  mat.customProgramCacheKey = () => cacheKey;

  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, localUniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vNomadWorldPos;
        varying vec2 vNomadUv;`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vNomadUv = uv;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 nomadWp = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          nomadWp = instanceMatrix * nomadWp;
        #endif
        nomadWp = modelMatrix * nomadWp;
        vNomadWorldPos = nomadWp.xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uBackColor;
        uniform float uHasBackColor;
        uniform float uWeaveScale;
        uniform float uWeaveStrength;
        uniform vec3 uRimColor;
        uniform float uRimStrength;
        uniform vec3 uTranslucencyColor;
        uniform float uTranslucencyStrength;
        uniform vec3 uDustColor;
        uniform float uDustStrength;
        uniform float uDustHeight;
        uniform float uTatter;
        uniform float uGroundY;
        uniform vec3 uSunDir;
        varying vec3 vNomadWorldPos;
        varying vec2 vNomadUv;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (uTatter > 0.5) {
          float tx = vNomadUv.x;
          float notch = sin(tx * 21.0 + 0.4) * 0.025
            + sin(tx * 47.0 - 1.3) * 0.018
            + cos(tx * 89.0 + 2.1) * 0.013
            + sin(tx * 163.0) * 0.007;
          float edgeWear = pow(abs(tx * 2.0 - 1.0), 3.0) * 0.03;
          float hemEdge = 0.94 + notch - edgeWear;
          if (vNomadUv.y > hemEdge) {
            discard;
          }
          float frayBand = smoothstep(hemEdge - 0.06, hemEdge, vNomadUv.y);
          diffuseColor.rgb *= mix(1.0, 0.74, frayBand);
        }

        if (uHasBackColor > 0.5 && !gl_FrontFacing) {
          diffuseColor.rgb = uBackColor;
        }

        // Procedural woven desert linen / wool micro-weave + macro slub/crease weathering
        vec2 wUv = vNomadUv * uWeaveScale;
        float warp = sin(wUv.x * 6.2831853) * 0.5 + 0.5;
        float weft = sin(wUv.y * 6.2831853) * 0.5 + 0.5;
        float parity = step(0.5, fract((floor(wUv.x) + floor(wUv.y)) * 0.5));
        float weave = mix(warp, weft, parity);
        float slub = sin(wUv.x * 0.37 + sin(wUv.y * 0.29) * 2.2) * 0.5 + 0.5;
        float macroCrease = sin(vNomadUv.x * 19.0 + sin(vNomadUv.y * 11.0) * 1.8) * 0.5 + 0.5;
        float sunFade = cos(vNomadUv.y * 9.5 - vNomadUv.x * 7.2) * 0.5 + 0.5;
        float threadMod =
          (weave - 0.5) * uWeaveStrength +
          (slub - 0.5) * (uWeaveStrength * 0.55) +
          (macroCrease - 0.5) * (uWeaveStrength * 0.42) +
          (sunFade - 0.5) * (uWeaveStrength * 0.28);
        diffuseColor.rgb *= (1.0 + threadMod);

        // World-height golden desert sand-dust weathering coating lower hems & boots
        float hAboveGround = max(0.0, vNomadWorldPos.y - uGroundY);
        float dustGrad = (1.0 - smoothstep(0.02, uDustHeight, hAboveGround)) * uDustStrength;
        float dustNoise = 0.78 + 0.22 * sin(vNomadWorldPos.x * 8.7 + vNomadWorldPos.z * 7.3 + vNomadUv.x * 13.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, uDustColor, clamp(dustGrad * dustNoise, 0.0, 0.72));`
      )
      .replace(
        '#include <opaque_fragment>',
        `// Soft cloth wrap-lighting / grazing velvet sheen + warm backlit sun translucency
        vec3 nomadViewDir = normalize(vViewPosition);
        float nomadNdotV = clamp(abs(dot(normalize(normal), nomadViewDir)), 0.0, 1.0);
        float nomadVelvetSheen = pow(1.0 - nomadNdotV, 2.45);
        vec3 nomadWorldView = normalize(cameraPosition - vNomadWorldPos);
        float nomadSunSide = 0.44 + 0.56 * clamp(dot(nomadWorldView, -uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        // Subtle soft cloth wrap-scatter lifting deep shadow folds slightly with warm desert bounce
        outgoingLight += diffuseColor.rgb * vec3(0.085, 0.068, 0.048) * (0.35 + 0.65 * nomadVelvetSheen);
        outgoingLight += uRimColor * nomadVelvetSheen * uRimStrength * nomadSunSide;
        if (uTranslucencyStrength > 0.001) {
          float backLit = pow(clamp(dot(nomadWorldView, -uSunDir), 0.0, 1.0), 2.8);
          float edgeScatter = 0.35 + 0.65 * nomadVelvetSheen;
          outgoingLight += uTranslucencyColor * backLit * edgeScatter * uTranslucencyStrength;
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
          vec3 ergViewRay = normalize(vNomadWorldPos - cameraPosition);
          float ergSunScatter = pow(max(dot(ergViewRay, uSunDir), 0.0), 2.5);
          vec3 ergAntiSunFog = fogColor * vec3(0.95, 0.94, 0.97);
          vec3 ergSunInScatterFog = fogColor * vec3(1.10, 1.03, 0.88);
          vec3 ergDirectionalFog = mix(ergAntiSunFog, ergSunInScatterFog, ergSunScatter);
          gl_FragColor.rgb = mix( gl_FragColor.rgb, ergDirectionalFog, fogFactor );
        #endif`
      );
  };

  return mat;
}

/**
 * Shell 2 of the 4-shell concentric head stack:
 * Sculpted lower desert cloth face-wrap (r = 0.104..0.110 around head core r = 0.098)
 * with diagonal pleated linen ridges and nose-bridge crest baked continuously into the mesh.
 * @returns {THREE.BufferGeometry}
 */
function createFaceWrapGeometry() {
  const segs = 28;
  const rings = [
    { y: -0.042, rx: 0.086, rz: 0.09 },
    { y: -0.014, rx: 0.1, rz: 0.104 },
    { y: 0.014, rx: 0.105, rz: 0.108 },
    { y: 0.04, rx: 0.107, rz: 0.11 },
    { y: 0.064, rx: 0.106, rz: 0.11 },
    { y: 0.084, rx: 0.104, rz: 0.108 },
    { y: 0.098, rx: 0.101, rz: 0.105 },
  ];

  const ringCount = rings.length;
  const cols = segs + 1;
  const positions = new Float32Array(ringCount * cols * 3);
  const colors = new Float32Array(ringCount * cols * 3);
  const uvs = new Float32Array(ringCount * cols * 2);
  const indices = [];

  for (let r = 0; r < ringCount; r++) {
    const cfg = rings[r];
    const v = r / (ringCount - 1);
    const ridgeEnv = Math.sin(v * Math.PI);
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const theta = u * Math.PI * 2.0;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta); // +1 front (-Z), -1 back (+Z)

      const diagPhase = v * 16.5 + sinT * 1.7;
      const pleatWave = Math.sin(diagPhase);
      const pleat = pleatWave * 0.0038 * ridgeEnv;
      const noseBridgeLift = Math.pow(Math.max(0, cosT), 3.0) * 0.0085 * v * v;

      const px = sinT * (cfg.rx + pleat);
      const pz = 0.003 - cosT * (cfg.rz + pleat);
      const py = cfg.y + noseBridgeLift;

      const creaseShade = 0.85 + pleatWave * 0.17 * ridgeEnv - (1.0 - v) * 0.12;
      const frontHighlight = 0.94 + Math.max(0, cosT) * 0.08;
      const shade = THREE.MathUtils.clamp(creaseShade * frontHighlight, 0.6, 1.08);

      const vi = r * cols + s;
      positions[vi * 3] = px;
      positions[vi * 3 + 1] = py;
      positions[vi * 3 + 2] = pz;
      colors[vi * 3] = shade;
      colors[vi * 3 + 1] = shade * 0.97;
      colors[vi * 3 + 2] = shade * 0.93;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = v;
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Shell 4 of the 4-shell concentric head stack:
 * Reshaped, grounded arched desert cowl hood ("Silent Wayfarer") with:
 * - Natural lowered skull crown (max y ≈ 0.236m — eliminates tall tubular side profile!)
 * - Draped pointed rear fold resting downward onto the rear neck cowl (y ≈ 0.148m, z ≈ 0.168m)
 * - Real 3D ~10mm rolled-hem inward return cuff along the front face-opening arch
 * - >= 24mm air gap keeping deep shadow recess, nose-bridge wrap & glowing amber slits clear.
 * @returns {THREE.BufferGeometry}
 */
function createPointedHoodGeometry() {
  const segs = 34;
  // Lowered, naturally draped desert cowl profile matching "Silent Wayfarer" front & back silhouettes
  const rings = [
    { y: -0.054, z: 0.008, rx: 0.135, rz: 0.135, frontCut: 0.28, brow: 0.0, rearPt: 0.0, fold: 0.005 },
    { y: -0.004, z: 0.009, rx: 0.142, rz: 0.142, frontCut: 0.44, brow: 0.0, rearPt: 0.006, fold: 0.006 },
    { y: 0.056, z: 0.01, rx: 0.147, rz: 0.146, frontCut: 0.51, brow: 0.004, rearPt: 0.015, fold: 0.007 },
    { y: 0.124, z: 0.01, rx: 0.149, rz: 0.147, frontCut: 0.52, brow: 0.01, rearPt: 0.026, fold: 0.007 },
    { y: 0.186, z: 0.012, rx: 0.136, rz: 0.142, frontCut: 0.26, brow: 0.016, rearPt: 0.04, fold: 0.006 },
    // Natural rounded skull crown peak (lowered from 0.284 -> 0.236!)
    { y: 0.228, z: 0.026, rx: 0.104, rz: 0.128, frontCut: 0.0, brow: 0.007, rearPt: 0.054, fold: 0.005 },
    // Softly draping rear hood fold curving downward toward the back neck cowl
    { y: 0.226, z: 0.072, rx: 0.068, rz: 0.088, frontCut: 0.0, brow: 0.0, rearPt: 0.058, fold: 0.004 },
    { y: 0.194, z: 0.124, rx: 0.036, rz: 0.046, frontCut: 0.0, brow: 0.0, rearPt: 0.042, fold: 0.003 },
    // Draped pointed rear tip resting organically above rear shoulder cowl
    { y: 0.148, z: 0.166, rx: 0.006, rz: 0.009, frontCut: 0.0, brow: 0.0, rearPt: 0.008, fold: 0.0 },
  ];

  const ringCount = rings.length;
  const cols = segs + 1;
  // Extra 2 columns on left & right of front aperture for real 3D ~10mm rolled inward return cuff!
  const shellVerts = ringCount * cols;
  const lipRings = 6; // rings 0..5 trace the entire front arch up to the peak brow
  const lipCols = 3; // 0 = outer rim, 1 = rolled crest, 2 = inward return lip
  const lipVertsPerSide = lipRings * lipCols;
  const totalVerts = shellVerts + lipVertsPerSide * 2;

  const positions = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const indices = [];

  for (let r = 0; r < ringCount; r++) {
    const cfg = rings[r];
    const v = r / (ringCount - 1);
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const halfOpen = cfg.frontCut * Math.PI * 0.5;
      const theta = halfOpen + u * (Math.PI * 2.0 - halfOpen * 2.0);

      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta); // +1 front (-Z), -1 back (+Z)

      const foldWave =
        Math.sin(theta * 5.0 + v * 4.2) + Math.cos(theta * 3.0 - v * 2.9) * 0.58;
      const fold = foldWave * cfg.fold;

      const frontBrow = Math.pow(Math.max(0, cosT), 2.2) * cfg.brow;
      const rearSpine = Math.pow(Math.max(0, -cosT), 2.6) * cfg.rearPt;

      const rimProx = Math.exp(-Math.pow(Math.min(u, 1.0 - u) / 0.095, 2.0)) * (cfg.frontCut > 0 ? 1.0 : 0.0);
      const rimThick = rimProx * 0.0052;

      const px = sinT * (cfg.rx + fold + rimThick);
      const pz = cfg.z - cosT * (cfg.rz + fold + frontBrow + rimThick) + rearSpine;
      const browArchPeak =
        Math.pow(Math.max(0, cosT), 2.4) * (r === 4 ? 0.012 : r === 5 ? 0.008 : 0.0);
      // Slight downward drape on the rear point so it settles naturally onto the neck scarf
      const rearDrapeDip = Math.pow(Math.max(0, -cosT), 2.0) * (r >= 6 ? -0.012 : 0.0);
      const py = cfg.y + browArchPeak + rearDrapeDip;

      const valleyShade = 0.86 + foldWave * 0.095;
      const crownLift = 0.92 + Math.sin(v * Math.PI) * 0.13;
      const collarAO = 0.72 + THREE.MathUtils.smoothstep(v, 0.0, 0.24) * 0.28;
      const rimDark = 1.0 - rimProx * 0.14;
      const shade = THREE.MathUtils.clamp(valleyShade * crownLift * collarAO * rimDark, 0.54, 1.06);

      const vi = r * cols + s;
      positions[vi * 3] = px;
      positions[vi * 3 + 1] = py;
      positions[vi * 3 + 2] = pz;
      colors[vi * 3] = shade;
      colors[vi * 3 + 1] = shade * 0.98;
      colors[vi * 3 + 2] = shade * 0.95;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = v;
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  // Real 3D ~10mm rolled inward return cuff along both sides of the front arch (rings 0..5)
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const baseOffset = shellVerts + sideIdx * lipVertsPerSide;
    const edgeS = sideIdx === 0 ? 0 : segs;
    for (let r = 0; r < lipRings; r++) {
      const edgeVi = r * cols + edgeS;
      const ex = positions[edgeVi * 3];
      const ey = positions[edgeVi * 3 + 1];
      const ez = positions[edgeVi * 3 + 2];

      // Inward radial unit vector pointing toward head center (0, ey, 0.01)
      const dx = -ex;
      const dz = 0.01 - ez;
      const len = Math.max(1e-4, Math.hypot(dx, dz));
      const inX = dx / len;
      const inZ = dz / len;

      // 3-step rounded lip profile: outer edge -> rolled rounded front lip -> 10mm inward inner return
      const lipOffsets = [
        { inD: 0.0, fwdZ: 0.0, shade: 0.84 },
        { inD: 0.0055, fwdZ: -0.0045, shade: 0.72 },
        { inD: 0.0125, fwdZ: 0.0085, shade: 0.44 },
      ];

      for (let k = 0; k < lipCols; k++) {
        const lp = lipOffsets[k];
        const vi = baseOffset + r * lipCols + k;
        positions[vi * 3] = ex + inX * lp.inD;
        positions[vi * 3 + 1] = ey - (r === 5 ? lp.inD * 0.45 : 0.0);
        positions[vi * 3 + 2] = ez + inZ * lp.inD + lp.fwdZ;
        colors[vi * 3] = lp.shade;
        colors[vi * 3 + 1] = lp.shade * 0.94;
        colors[vi * 3 + 2] = lp.shade * 0.88;
        uvs[vi * 2] = sideIdx === 0 ? k * 0.03 : 1.0 - k * 0.03;
        uvs[vi * 2 + 1] = r / (ringCount - 1);
      }
    }

    for (let r = 0; r < lipRings - 1; r++) {
      for (let k = 0; k < lipCols - 1; k++) {
        const a = baseOffset + r * lipCols + k;
        const b = a + 1;
        const c = baseOffset + (r + 1) * lipCols + k;
        const d = c + 1;
        if (sideIdx === 0) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Single clean sculpted crossed-kimono desert tunic torso in `spineUpper` local space.
 * Integrates the anatomical tapered chest/waist silhouette AND overlapping diagonal
 * V-fold lapels + dark-umber seam shading directly into vertex positions and vertex colors.
 * @returns {THREE.BufferGeometry}
 */
function createKimonoTorsoGeometry() {
  const segs = 36;
  const profile = [
    { y: -0.195, rx: 0.132, rz: 0.102 },
    { y: -0.135, rx: 0.142, rz: 0.109 },
    { y: -0.065, rx: 0.162, rz: 0.118 },
    { y: 0.005, rx: 0.18, rz: 0.126 },
    { y: 0.075, rx: 0.195, rz: 0.133 },
    { y: 0.145, rx: 0.204, rz: 0.136 },
    { y: 0.205, rx: 0.184, rz: 0.124 },
    { y: 0.255, rx: 0.112, rz: 0.102 },
  ];

  const ringCount = profile.length;
  const cols = segs + 1;
  const positions = new Float32Array(ringCount * cols * 3);
  const colors = new Float32Array(ringCount * cols * 3);
  const uvs = new Float32Array(ringCount * cols * 2);
  const indices = [];

  for (let r = 0; r < ringCount; r++) {
    const cfg = profile[r];
    const v = r / (ringCount - 1);
    const reliefEnv =
      THREE.MathUtils.smoothstep(cfg.y, -0.13, -0.05) *
      THREE.MathUtils.smoothstep(cfg.y, 0.245, 0.175);

    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const theta = u * Math.PI * 2.0;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      let rx = cfg.rx;
      let rz = cfg.rz;
      let shadeR = 1.0;
      let shadeG = 1.0;
      let shadeB = 1.0;

      const frontMask = THREE.MathUtils.smoothstep(cosT, 0.05, 0.55) * reliefEnv;
      if (frontMask > 0.001) {
        const baseX = sinT * rx;
        const lineL = baseX + 0.54 * (cfg.y - 0.025);
        const lineR = -baseX + 0.54 * (cfg.y - 0.025);

        const leftPanelLift = THREE.MathUtils.smoothstep(lineL, 0.016, -0.022);
        const primaryHem = Math.exp(-Math.pow((lineL + 0.004) / 0.02, 2.0));
        const rightExposed = THREE.MathUtils.smoothstep(lineL, -0.005, 0.028);
        const secondaryHem =
          rightExposed * Math.exp(-Math.pow((lineR + 0.004) / 0.02, 2.0));
        const seamTrough = Math.exp(-Math.pow((lineL - 0.014) / 0.011, 2.0));
        const innerVShadow =
          rightExposed * THREE.MathUtils.smoothstep(lineR, -0.012, 0.024);

        const radialRelief =
          frontMask *
          (leftPanelLift * 0.012 +
            primaryHem * 0.0076 +
            secondaryHem * 0.0062 -
            seamTrough * 0.0056);

        rz += radialRelief;
        rx += radialRelief * 0.48;

        const trimBand = Math.min(1.0, (primaryHem * 0.98 + secondaryHem * 0.85) * frontMask);
        const shadowDip = Math.min(1.0, (seamTrough * 0.88 + innerVShadow * 0.52) * frontMask);
        const warmLift = leftPanelLift * 0.075 * frontMask;

        shadeR = (1.0 + warmLift) * (1.0 - trimBand * 0.44 - shadowDip * 0.39);
        shadeG = (1.0 + warmLift * 0.85) * (1.0 - trimBand * 0.48 - shadowDip * 0.42);
        shadeB = (1.0 + warmLift * 0.65) * (1.0 - trimBand * 0.52 - shadowDip * 0.45);
      }

      const waistEnv =
        THREE.MathUtils.smoothstep(cfg.y, 0.08, -0.11) *
        THREE.MathUtils.smoothstep(cfg.y, -0.19, -0.125);
      const pleatWave = Math.sin(theta * 9.0 + cfg.y * 8.0);
      const waistPleat = pleatWave * 0.0058 * waistEnv;
      const pleatAO = 1.0 - (0.5 - 0.5 * pleatWave) * 0.28 * waistEnv;
      const underShawlAO = 1.0 - THREE.MathUtils.smoothstep(cfg.y, 0.06, 0.19) * 0.31;

      const px = sinT * (rx + waistPleat);
      const pz = -cosT * (rz + waistPleat);

      const vi = r * cols + s;
      positions[vi * 3] = px;
      positions[vi * 3 + 1] = cfg.y;
      positions[vi * 3 + 2] = pz;

      colors[vi * 3] = THREE.MathUtils.clamp(shadeR * pleatAO * underShawlAO, 0.35, 1.06);
      colors[vi * 3 + 1] = THREE.MathUtils.clamp(shadeG * pleatAO * underShawlAO, 0.33, 1.04);
      colors[vi * 3 + 2] = THREE.MathUtils.clamp(shadeB * pleatAO * underShawlAO, 0.31, 1.02);

      uvs[vi * 2] = u * 2.0;
      uvs[vi * 2 + 1] = v;
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Unified, organically sculpted neck-cowl & asymmetric shoulder shawl in `spineUpper` local space:
 * - Deepened 3-roll wrapped desert scarf folds around the collar (rich radial relief + crease AO)
 * - Inward-turned lower hem return lip (real ~9mm heavy wool edge thickness!)
 * - Refined diagonal tattered front-left terracotta-rust lining reveal matching the concept art
 * - Side arm arches clearing outer deltoids cleanly.
 * @returns {THREE.BufferGeometry}
 */
function createShoulderShawlGeometry() {
  const segs = 40;
  const rings = [
    // Deepened 3-roll sculpted neck-cowl scarf wraps (clears hood base >= 15mm everywhere)
    { y: 0.288, rx: 0.15, rz: 0.149, zOff: 0.002, fold: 0.005, asym: 0.0, sideLift: 0.0, roll: 0.96, hem: 0 },
    { y: 0.273, rx: 0.194, rz: 0.18, zOff: 0.002, fold: 0.008, asym: 0.006, sideLift: 0.0, roll: 1.07, hem: 0 },
    { y: 0.254, rx: 0.156, rz: 0.151, zOff: 0.003, fold: 0.005, asym: 0.01, sideLift: 0.0, roll: 0.56, hem: 0 },
    { y: 0.232, rx: 0.228, rz: 0.188, zOff: 0.004, fold: 0.01, asym: 0.018, sideLift: 0.0, roll: 1.07, hem: 0 },
    { y: 0.212, rx: 0.196, rz: 0.163, zOff: 0.004, fold: 0.007, asym: 0.023, sideLift: 0.008, roll: 0.58, hem: 0 },
    { y: 0.19, rx: 0.282, rz: 0.192, zOff: 0.005, fold: 0.012, asym: 0.029, sideLift: 0.02, roll: 1.05, hem: 0 },
    // Broad heroic shoulder mantle crown
    { y: 0.154, rx: 0.304, rz: 0.193, zOff: 0.005, fold: 0.014, asym: 0.038, sideLift: 0.048, roll: 0.98, hem: 0 },
    { y: 0.112, rx: 0.292, rz: 0.187, zOff: 0.005, fold: 0.015, asym: 0.05, sideLift: 0.078, roll: 0.91, hem: 0 },
    { y: 0.07, rx: 0.272, rz: 0.178, zOff: 0.005, fold: 0.013, asym: 0.06, sideLift: 0.104, roll: 0.87, hem: 0 },
    // Outer asymmetric tattered hem edge
    { y: 0.028, rx: 0.248, rz: 0.171, zOff: 0.006, fold: 0.011, asym: 0.07, sideLift: 0.13, roll: 0.82, hem: 1 },
    // Inward-turned rolled wool hem thickness (~9mm return lip!)
    { y: 0.026, rx: 0.238, rz: 0.162, zOff: 0.006, fold: 0.009, asym: 0.069, sideLift: 0.13, roll: 0.62, hem: 2 },
    { y: 0.044, rx: 0.234, rz: 0.158, zOff: 0.006, fold: 0.007, asym: 0.065, sideLift: 0.128, roll: 0.48, hem: 2 },
  ];

  const ringCount = rings.length;
  const cols = segs + 1;
  const positions = new Float32Array(ringCount * cols * 3);
  const colors = new Float32Array(ringCount * cols * 3);
  const uvs = new Float32Array(ringCount * cols * 2);
  const indices = [];

  for (let r = 0; r < ringCount; r++) {
    const cfg = rings[r];
    const v = Math.min(1.0, r / 9.0);
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const ang = u * Math.PI * 2.0;
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang); // +1 front (-Z), -1 back (+Z)

      const waveA = Math.sin(ang * 4.0 + v * 4.2);
      const waveB = Math.cos(ang * 7.0 - v * 2.6);
      const drapeWave = (waveA * 0.5 + 0.5) * cfg.fold + (waveB * 0.5 + 0.5) * (cfg.fold * 0.45);
      const sideArch = Math.pow(Math.abs(sinA), 2.5) * cfg.sideLift;

      // Subtle organic scalloped hem wear on lower mantle rings
      const hemTatter =
        cfg.hem > 0
          ? (Math.sin(ang * 13.0 + 0.5) * 0.0055 + Math.cos(ang * 23.0 - 0.8) * 0.0032)
          : 0.0;

      const asymDrop =
        (1.0 - Math.pow(Math.abs(sinA), 2.2)) *
        ((-sinA * 0.62 - cosA * 0.25) * cfg.asym - Math.max(0, -cosA) * cfg.asym * 0.24);

      const px = sinA * (cfg.rx + drapeWave);
      const pz = cfg.zOff - cosA * (cfg.rz + drapeWave * 0.82);
      const py = cfg.y + sideArch + asymDrop + hemTatter;

      const pleatShade = 0.84 + waveA * 0.11 + waveB * 0.055;
      const baseShade = THREE.MathUtils.clamp(cfg.roll * pleatShade, 0.46, 1.07);
      let cr = baseShade;
      let cg = baseShade * 0.99;
      let cb = baseShade * 0.96;

      // Diagonal worn terracotta-rust inner lining peeking cleanly along lower front-left shawl edge
      const frontLeftMask =
        THREE.MathUtils.smoothstep(v, 0.68, 0.96) *
        THREE.MathUtils.smoothstep(cosA, 0.1, 0.78) *
        THREE.MathUtils.smoothstep(-sinA, -0.2, 0.58);
      if (frontLeftMask > 0.001) {
        const rustBlend = cfg.hem === 2 ? Math.min(1.0, frontLeftMask * 1.15) : frontLeftMask * 0.92;
        cr = THREE.MathUtils.lerp(cr, 0.82, rustBlend);
        cg = THREE.MathUtils.lerp(cg, 0.31, rustBlend);
        cb = THREE.MathUtils.lerp(cb, 0.24, rustBlend);
      }

      const vi = r * cols + s;
      positions[vi * 3] = px;
      positions[vi * 3 + 1] = py;
      positions[vi * 3 + 2] = pz;
      colors[vi * 3] = cr;
      colors[vi * 3 + 1] = cg;
      colors[vi * 3 + 2] = cb;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = v;
    }
  }

  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const a = r * cols + s;
      const b = a + 1;
      const c = (r + 1) * cols + s;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a fitted diagonal leather back-harness baldric strap wrapping cleanly around `spineUpper`
 * (upper-right shoulder across chest/back to lower-left ribs, outside torso and tucked inside shawl)
 * so the back-mounted PulseStake sits visibly secured to real leather & bronze hardware.
 * @param {THREE.Material} leatherMat
 * @param {THREE.Material} bronzeMat
 * @param {Array<THREE.BufferGeometry>} disposeList
 * @returns {THREE.Group}
 */
function createBaldricHarnessGroup(leatherMat, bronzeMat, disposeList) {
  const g = new THREE.Group();
  g.name = 'BaldricHarness';

  // Closed oval ribbon path hugging outside createKimonoTorsoGeometry() (+9mm radial clearance)
  const segs = 44;
  const halfBand = 0.022;
  const strapThick = 0.007;
  const positions = new Float32Array((segs + 1) * 4 * 3);
  const uvs = new Float32Array((segs + 1) * 4 * 2);
  const indices = [];

  // Sample closed loop in spineUpper local space: right-shoulder (+X,+Y) <-> left-lower-ribs (-X,-Y)
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const ang = u * Math.PI * 2.0; // 0 = front (-Z), PI/2 = right (+X), PI = back (+Z), 3PI/2 = left (-X)
    const sinA = Math.sin(ang);
    const cosA = Math.cos(ang);

    // Diagonal height along strap: highest at right-shoulder (+X, +0.165), lowest at left-waist (-X, -0.11)
    const yCenter = 0.028 + sinA * 0.145;
    const tY = THREE.MathUtils.clamp((yCenter + 0.14) / 0.34, 0, 1);
    const rx = THREE.MathUtils.lerp(0.156, 0.214, Math.sin(tY * Math.PI * 0.85)) + 0.008;
    const rz = THREE.MathUtils.lerp(0.122, 0.149, Math.sin(tY * Math.PI * 0.85)) + 0.01;

    const cx = sinA * rx;
    const cz = -cosA * rz;
    const nx = sinA;
    const nz = -cosA;

    // 4-point ribbon cross-section (top-in, top-out, bot-out, bot-in)
    const pts = [
      { dy: halfBand, out: 0.0, v: 0.0 },
      { dy: halfBand, out: strapThick, v: 0.33 },
      { dy: -halfBand, out: strapThick, v: 0.67 },
      { dy: -halfBand, out: 0.0, v: 1.0 },
    ];
    for (let k = 0; k < 4; k++) {
      const vi = i * 4 + k;
      positions[vi * 3] = cx + nx * pts[k].out;
      positions[vi * 3 + 1] = yCenter + pts[k].dy;
      positions[vi * 3 + 2] = cz + nz * pts[k].out;
      uvs[vi * 2] = u * 4.0;
      uvs[vi * 2 + 1] = pts[k].v;
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let k = 0; k < 3; k++) {
      const a = i * 4 + k;
      const b = a + 1;
      const c = (i + 1) * 4 + k;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const strapGeo = new THREE.BufferGeometry();
  strapGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  strapGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  strapGeo.setIndex(indices);
  strapGeo.computeVertexNormals();
  disposeList.push(strapGeo);

  const strapMesh = new THREE.Mesh(strapGeo, leatherMat);
  strapMesh.castShadow = true;
  strapMesh.receiveShadow = true;
  g.add(strapMesh);

  // Antique-bronze front-chest clasp buckle sitting cleanly on diagonal strap
  const buckleFrameGeo = new THREE.BoxGeometry(0.036, 0.046, 0.012);
  disposeList.push(buckleFrameGeo);
  const frontBuckle = new THREE.Mesh(buckleFrameGeo, bronzeMat);
  frontBuckle.position.set(0.042, 0.056, -0.152);
  frontBuckle.rotation.set(0.04, -0.22, -0.44);
  frontBuckle.castShadow = true;
  g.add(frontBuckle);

  // Rear bronze PulseStake cradle rings seated at upper-back baldric junction
  const rearRingGeo = new THREE.TorusGeometry(0.038, 0.0065, 8, 16);
  disposeList.push(rearRingGeo);
  const rearRingTop = new THREE.Mesh(rearRingGeo, bronzeMat);
  rearRingTop.position.set(0.055, 0.142, 0.168);
  rearRingTop.rotation.set(Math.PI * 0.5, 0.48, 0);
  rearRingTop.castShadow = true;
  g.add(rearRingTop);

  const rearRingBot = new THREE.Mesh(rearRingGeo, bronzeMat);
  rearRingBot.position.set(-0.028, -0.02, 0.156);
  rearRingBot.rotation.set(Math.PI * 0.5, 0.48, 0);
  rearRingBot.castShadow = true;
  g.add(rearRingBot);

  return g;
}

/**
 * Builds a weathered desert leather belt pouch / canteen flask mounted on a secondary swing pivot.
 * @param {THREE.Material} leatherMat
 * @param {THREE.Material} wrapMat
 * @param {THREE.Material} bronzeMat
 * @param {Array<THREE.BufferGeometry>} disposeList
 * @returns {THREE.Group}
 */
function createBeltPouchGroup(leatherMat, wrapMat, bronzeMat, disposeList) {
  const g = new THREE.Group();
  g.name = 'BeltPouch';

  // Belt attachment loop
  const loopGeo = new THREE.BoxGeometry(0.028, 0.034, 0.022);
  loopGeo.translate(0, -0.008, 0);
  disposeList.push(loopGeo);
  const loop = new THREE.Mesh(loopGeo, wrapMat);
  loop.castShadow = true;
  g.add(loop);

  // Sculpted rounded desert leather pouch body
  const bodyGeo = new THREE.BoxGeometry(0.092, 0.115, 0.048, 3, 3, 2);
  const posAttr = bodyGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const bulge = 1.0 + 0.16 * (1.0 - (y / 0.06) * (y / 0.06));
    posAttr.setXYZ(i, x * (0.94 + 0.06 * bulge), y, z * bulge);
  }
  bodyGeo.translate(0, -0.072, 0.008);
  bodyGeo.computeVertexNormals();
  disposeList.push(bodyGeo);
  const body = new THREE.Mesh(bodyGeo, leatherMat);
  body.castShadow = true;
  body.receiveShadow = true;
  g.add(body);

  // Overlapping leather closure flap
  const flapGeo = new THREE.BoxGeometry(0.096, 0.052, 0.054);
  flapGeo.rotateX(-0.08);
  flapGeo.translate(0, -0.042, 0.011);
  disposeList.push(flapGeo);
  const flap = new THREE.Mesh(flapGeo, wrapMat);
  flap.castShadow = true;
  g.add(flap);

  // Antique-bronze clasp stud
  const studGeo = new THREE.CylinderGeometry(0.009, 0.011, 0.012, 10);
  studGeo.rotateX(Math.PI * 0.5);
  studGeo.translate(0, -0.064, 0.039);
  disposeList.push(studGeo);
  const stud = new THREE.Mesh(studGeo, bronzeMat);
  g.add(stud);

  return g;
}

/**
 * Builds a multi-strand twisted braided rope belt circling cleanly outside the waist cummerbund.
 * @param {number} rx
 * @param {number} rz
 * @param {number} tubeRadius
 * @returns {THREE.BufferGeometry}
 */
function createBraidedRopeBeltGeometry(rx, rz, tubeRadius) {
  const segs = 56;
  const radial = 8;
  const positions = new Float32Array((segs + 1) * (radial + 1) * 3);
  const uvs = new Float32Array((segs + 1) * (radial + 1) * 2);
  const indices = [];

  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const t = u * Math.PI * 2.0;
    const cx = Math.cos(t) * rx;
    const cz = Math.sin(t) * rz;
    const nx = Math.cos(t);
    const nz = Math.sin(t);
    const twistPhase = u * Math.PI * 26.0;

    for (let j = 0; j <= radial; j++) {
      const v = j / radial;
      const a = v * Math.PI * 2.0;
      const braidRidge = 1.0 + 0.2 * Math.sin(a * 3.0 + twistPhase);
      const r = tubeRadius * braidRidge;
      const out = Math.cos(a) * r;
      const up = Math.sin(a) * r;

      const vi = i * (radial + 1) + j;
      positions[vi * 3] = cx + nx * out;
      positions[vi * 3 + 1] = up + Math.sin(t * 2.0) * 0.005;
      positions[vi * 3 + 2] = cz + nz * out;
      uvs[vi * 2] = u * 8.0;
      uvs[vi * 2 + 1] = v;
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + 1;
      const c = (i + 1) * (radial + 1) + j;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sculpted layered leather desert boot with reinforced dune-sliding sole.
 * Pivot at ankle (0, 0, 0); sole bottom sits at y = -0.095m, toe points toward -Z.
 * @returns {THREE.Group}
 */
function createDesertBootGroup(bootMat, wrapMat, soleMat, disposeList) {
  const g = new THREE.Group();

  const cuffGeo = new THREE.CylinderGeometry(0.053, 0.059, 0.082, 12);
  cuffGeo.translate(0, -0.025, 0.01);
  disposeList.push(cuffGeo);
  const cuff = new THREE.Mesh(cuffGeo, wrapMat);
  cuff.castShadow = true;
  cuff.receiveShadow = true;
  g.add(cuff);

  const footGeo = new THREE.CapsuleGeometry(0.047, 0.145, 6, 12);
  footGeo.rotateX(Math.PI / 2);
  footGeo.scale(1.04, 0.78, 1.0);
  footGeo.translate(0, -0.056, -0.042);
  disposeList.push(footGeo);
  const foot = new THREE.Mesh(footGeo, bootMat);
  foot.castShadow = true;
  foot.receiveShadow = true;
  g.add(foot);

  const soleShape = new THREE.Shape();
  soleShape.moveTo(-0.048, 0.068);
  soleShape.quadraticCurveTo(-0.058, -0.03, -0.044, -0.148);
  soleShape.quadraticCurveTo(0, -0.175, 0.044, -0.148);
  soleShape.quadraticCurveTo(0.058, -0.03, 0.048, 0.068);
  soleShape.quadraticCurveTo(0, 0.084, -0.048, 0.068);

  const soleGeo = new THREE.ExtrudeGeometry(soleShape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  soleGeo.rotateX(Math.PI / 2);
  soleGeo.translate(0, -0.068, 0.01);
  disposeList.push(soleGeo);
  const sole = new THREE.Mesh(soleGeo, soleMat);
  sole.castShadow = true;
  sole.receiveShadow = true;
  g.add(sole);

  const strapGeo = new THREE.TorusGeometry(0.051, 0.0085, 6, 14);
  strapGeo.scale(1.04, 0.85, 1.0);
  strapGeo.rotateX(0.32);
  strapGeo.translate(0, -0.042, -0.028);
  disposeList.push(strapGeo);
  const strap = new THREE.Mesh(strapGeo, wrapMat);
  strap.castShadow = false;
  strap.receiveShadow = false;
  g.add(strap);

  return g;
}

/**
 * Builds a reusable detailed procedural PulseStake (weathered cylindrical bronze seismic stake
 * with spiral sand auger, glowing amber emitter slits, leather grip, and spring-loaded thumper cap).
 * Origin is at the mid-grip point; length ~0.92m along +Y (cap at +0.46, tip at -0.46).
 * @param {object} [mats]
 * @returns {{ group: THREE.Group, capGroup: THREE.Group, glowMat: THREE.MeshStandardMaterial, dispose: () => void }}
 */
export function createPulseStakeMesh(mats = {}) {
  const disposeGeos = [];
  const ownMats = [];

  const bronzeMat =
    mats.bronzeMat ||
    new THREE.MeshStandardMaterial({
      color: 0xa67c46,
      roughness: 0.36,
      metalness: 0.78,
    });
  const darkMetalMat =
    mats.darkMetalMat ||
    new THREE.MeshStandardMaterial({
      color: 0x3b2f24,
      roughness: 0.48,
      metalness: 0.68,
    });
  const leatherMat =
    mats.leatherMat ||
    new THREE.MeshStandardMaterial({
      color: 0x523722,
      roughness: 0.78,
      metalness: 0.05,
    });
  const glowMat = new THREE.MeshStandardMaterial({
    color: 0xffaa33,
    emissive: 0xff941a,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.1,
  });

  if (!mats.bronzeMat) ownMats.push(bronzeMat);
  if (!mats.darkMetalMat) ownMats.push(darkMetalMat);
  if (!mats.leatherMat) ownMats.push(leatherMat);
  ownMats.push(glowMat);

  const group = new THREE.Group();
  group.name = 'PulseStake';

  const bodyGeo = new THREE.CylinderGeometry(0.032, 0.028, 0.52, 16);
  disposeGeos.push(bodyGeo);
  const body = new THREE.Mesh(bodyGeo, bronzeMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const spikeGeo = new THREE.ConeGeometry(0.028, 0.26, 14);
  spikeGeo.rotateX(Math.PI);
  spikeGeo.translate(0, -0.39, 0);
  disposeGeos.push(spikeGeo);
  const spike = new THREE.Mesh(spikeGeo, darkMetalMat);
  spike.castShadow = true;
  group.add(spike);

  const gripGeo = new THREE.CylinderGeometry(0.0355, 0.034, 0.18, 14);
  gripGeo.translate(0, -0.05, 0);
  disposeGeos.push(gripGeo);
  const grip = new THREE.Mesh(gripGeo, leatherMat);
  grip.castShadow = true;
  group.add(grip);

  const ringOffsets = [0.11, 0.175];
  for (let i = 0; i < ringOffsets.length; i++) {
    const ringGeo = new THREE.TorusGeometry(0.0335, 0.0055, 8, 18);
    ringGeo.rotateX(Math.PI / 2);
    ringGeo.translate(0, ringOffsets[i], 0);
    disposeGeos.push(ringGeo);
    const ring = new THREE.Mesh(ringGeo, glowMat);
    group.add(ring);
  }

  const collarGeo = new THREE.CylinderGeometry(0.044, 0.038, 0.055, 14);
  collarGeo.translate(0, 0.245, 0);
  disposeGeos.push(collarGeo);
  const collar = new THREE.Mesh(collarGeo, darkMetalMat);
  collar.castShadow = true;
  group.add(collar);

  const capGroup = new THREE.Group();
  capGroup.position.set(0, 0.28, 0);
  group.add(capGroup);

  const pistonGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.11, 12);
  pistonGeo.translate(0, 0.055, 0);
  disposeGeos.push(pistonGeo);
  const piston = new THREE.Mesh(pistonGeo, darkMetalMat);
  piston.castShadow = true;
  capGroup.add(piston);

  const capGeo = new THREE.CylinderGeometry(0.052, 0.042, 0.075, 14);
  capGeo.translate(0, 0.125, 0);
  disposeGeos.push(capGeo);
  const cap = new THREE.Mesh(capGeo, bronzeMat);
  cap.castShadow = true;
  capGroup.add(cap);

  return {
    group,
    capGroup,
    glowMat,
    dispose() {
      for (const g of disposeGeos) g.dispose();
      for (const m of ownMats) m.dispose();
    },
  };
}

/**
 * Builds a single curved forged-bronze ScaleHook climbing/grappling hook.
 * Origin at palm grip center; shaft runs along +Y, curved hook arcs toward -Z.
 */
function createScaleHookMesh(bronzeMat, leatherMat, darkMetalMat, disposeList) {
  const g = new THREE.Group();

  const handleGeo = new THREE.CylinderGeometry(0.015, 0.017, 0.145, 10);
  disposeList.push(handleGeo);
  const handle = new THREE.Mesh(handleGeo, leatherMat);
  handle.castShadow = true;
  g.add(handle);

  const pommelGeo = new THREE.TorusGeometry(0.017, 0.0055, 6, 12);
  pommelGeo.translate(0, -0.082, 0);
  disposeList.push(pommelGeo);
  const pommel = new THREE.Mesh(pommelGeo, bronzeMat);
  pommel.castShadow = true;
  g.add(pommel);

  const guardGeo = new THREE.CylinderGeometry(0.025, 0.021, 0.024, 10);
  guardGeo.translate(0, 0.078, 0);
  disposeList.push(guardGeo);
  const guard = new THREE.Mesh(guardGeo, darkMetalMat);
  guard.castShadow = true;
  g.add(guard);

  const hookShape = new THREE.Shape();
  hookShape.moveTo(-0.014, 0.082);
  hookShape.lineTo(0.016, 0.082);
  hookShape.quadraticCurveTo(0.028, 0.175, -0.012, 0.238);
  hookShape.quadraticCurveTo(-0.064, 0.286, -0.132, 0.252);
  hookShape.quadraticCurveTo(-0.156, 0.236, -0.168, 0.198);
  hookShape.quadraticCurveTo(-0.122, 0.228, -0.078, 0.222);
  hookShape.quadraticCurveTo(-0.032, 0.2, -0.016, 0.14);
  hookShape.closePath();

  const hookGeo = new THREE.ExtrudeGeometry(hookShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.0045,
    bevelSize: 0.0035,
    bevelSegments: 2,
  });
  hookGeo.translate(0, 0, -0.008);
  hookGeo.rotateY(-Math.PI / 2);
  disposeList.push(hookGeo);
  const blade = new THREE.Mesh(hookGeo, bronzeMat);
  blade.castShadow = true;
  blade.receiveShadow = true;
  g.add(blade);

  const spurGeo = new THREE.ConeGeometry(0.011, 0.052, 6);
  spurGeo.rotateX(0.95);
  spurGeo.translate(0, 0.205, 0.026);
  disposeList.push(spurGeo);
  const spur = new THREE.Mesh(spurGeo, darkMetalMat);
  spur.castShadow = true;
  g.add(spur);

  return g;
}

/**
 * Reusable, standalone procedural AAA Nomad character rig ("Silent Wayfarer", ~1.82m tall).
 *
 * Features:
 * - Procedural 512x512 tileable PBR normal & roughness maps (woven linen, cracked oiled leather, hammered bronze)
 * - Soft cloth wrap-lighting / velvet sheen + warm backlit sun translucency
 * - Reshaped arched hood with real 3D rolled-hem lip, deep 3-roll shoulder cowl with hem return,
 *   diagonal leather baldric harness, belt pouch/flask, forearm strap tabs & glowing amber goggle slits
 * - Multi-cloth zero-GC world-space Verlet simulation:
 *   * High-res 11 x 14 (154 verts) aerodynamic wool cloak (3 substeps, 5 constraint iterations,
 *     surface-normal wind/drag pressure, full torso/glute/thigh/calf capsule collision)
 *   * 4 live world-space mini-Verlet split tunic coat-tail panels (5x7 front/back, 4x6 left/right)
 */
export class NomadRig {
  /**
   * @param {{ sunDirection?: THREE.Vector3 }} [options]
   */
  constructor(options = {}) {
    this._disposeGeos = [];
    this._disposeMats = [];
    this._disposeTextures = [];
    this._disposeExtras = [];

    this._sharedUniforms = {
      uGroundY: { value: 0 },
      uSunDir: {
        value: (options.sunDirection
          ? options.sunDirection.clone()
          : new THREE.Vector3(0.55, 0.36, -0.75)
        ).normalize(),
      },
    };

    // Core hierarchy
    this.root = new THREE.Group();
    this.root.name = 'NomadRoot';

    this.ikConfig = {
      thighLen: 0.435,
      shinLen: 0.425,
      footHeight: 0.095,
      pelvisRestY: 0.972,
      hipLocalL: new THREE.Vector3(-0.102, -0.02, 0),
      hipLocalR: new THREE.Vector3(0.102, -0.02, 0),
    };

    this.bones = {};
    this.sockets = {};

    this._pulseStakeState = 'BACK_MOUNTED';
    this._scaleHooksState = 'BELT_STOWED';

    // Procedural 512x512 tileable PBR normal/roughness maps + sun-weathered materials
    this._pbrMaps = createProceduralPBRMaps();
    this._disposeTextures.push(...this._pbrMaps.textures);
    this._mats = this._createMaterials();

    // Build full zero-clipping concentric anatomical + garment rig
    this._buildSkeletonAndMeshes();

    // Build multi-cloth simulations: high-res 11x14 aerodynamic cloak + 4 live Verlet tunic panels
    this._initCloakCloth();
    this._initSkirtPanelsCloth();

    // Pre-allocated zero-GC scratch objects for update()
    this._vA = new THREE.Vector3();
    this._vB = new THREE.Vector3();
    this._vWind = new THREE.Vector3();
    this._vHipL = new THREE.Vector3();
    this._vKneeL = new THREE.Vector3();
    this._vAnkleL = new THREE.Vector3();
    this._vHipR = new THREE.Vector3();
    this._vKneeR = new THREE.Vector3();
    this._vAnkleR = new THREE.Vector3();
    this._vTorsoBot = new THREE.Vector3();
    this._vTorsoTop = new THREE.Vector3();
    this._vGlute = new THREE.Vector3();
    this._vPelvisWorld = new THREE.Vector3();
    this._invRootMat = new THREE.Matrix4();
    this._clothInitialized = false;
    this._time = 0;

    // Secondary spring state for belt pouch & rope tail (zero GC)
    this._pouchPitch = 0;
    this._pouchPitchVel = 0;
    this._pouchRoll = 0;
    this._pouchRollVel = 0;

    // Initial equipment attachment
    this.setPulseStakeState('BACK_MOUNTED');
    this.setScaleHooksState('BELT_STOWED');
  }

  _createMaterials() {
    const u = this._sharedUniforms;
    const pbr = this._pbrMaps;

    // Heavy weathered warm sand-umber outer wool cloak with rich dried-terracotta inner lining (#632018)
    const cloakMat = createWeatheredFabricMaterial(
      {
        color: 0x6f5940,
        backColor: 0x632018,
        roughness: 0.93,
        normalMap: pbr.linenNormal,
        normalScale: 0.98,
        roughnessMap: pbr.linenRoughness,
        weaveScale: 58.0,
        weaveStrength: 0.24,
        rimStrength: 0.22,
        translucencyStrength: 0.28,
        translucencyColor: 0xcf6a36,
        dustStrength: 0.44,
        dustHeight: 0.85,
        doubleSide: true,
        shadowDoubleSide: true,
        tatter: true,
      },
      u
    );

    // Sculpted arched hood & unified wrapped cowl shawl (warm weathered sandstone-umber #7d6549)
    const shawlMat = createWeatheredFabricMaterial(
      {
        color: 0x7d6549,
        backColor: 0x24120e,
        roughness: 0.93,
        normalMap: pbr.linenNormal,
        normalScale: 0.92,
        roughnessMap: pbr.linenRoughness,
        weaveScale: 60.0,
        weaveStrength: 0.24,
        rimStrength: 0.2,
        translucencyStrength: 0.16,
        translucencyColor: 0xd47d45,
        dustStrength: 0.22,
        dustHeight: 0.55,
        doubleSide: true,
        tatter: false,
        vertexColors: true,
      },
      u
    );

    // Crossed kimono desert tunic torso (rich sun-baked desert khaki-linen #8c7355)
    const torsoTunicMat = createWeatheredFabricMaterial(
      {
        color: 0x8c7355,
        roughness: 0.92,
        normalMap: pbr.linenNormal,
        normalScale: 0.86,
        roughnessMap: pbr.linenRoughness,
        weaveScale: 58.0,
        weaveStrength: 0.23,
        rimStrength: 0.16,
        dustStrength: 0.38,
        dustHeight: 0.78,
        doubleSide: false,
        tatter: false,
        vertexColors: true,
      },
      u
    );

    // Tapered arm sleeves matching rich sun-baked desert khaki-linen tunic
    const tunicMat = createWeatheredFabricMaterial(
      {
        color: 0x8c7355,
        roughness: 0.92,
        normalMap: pbr.linenNormal,
        normalScale: 0.84,
        roughnessMap: pbr.linenRoughness,
        weaveScale: 58.0,
        weaveStrength: 0.23,
        rimStrength: 0.16,
        dustStrength: 0.38,
        dustHeight: 0.78,
        doubleSide: false,
        tatter: false,
      },
      u
    );

    // 4 live Verlet split tunic coat-tails (sun-baked sandy-umber #7b6347 outer / #594633 inner + tattered hem)
    const skirtPanelMat = createWeatheredFabricMaterial(
      {
        color: 0x7b6347,
        backColor: 0x594633,
        roughness: 0.93,
        normalMap: pbr.linenNormal,
        normalScale: 0.94,
        roughnessMap: pbr.linenRoughness,
        weaveScale: 54.0,
        weaveStrength: 0.24,
        rimStrength: 0.19,
        translucencyStrength: 0.18,
        translucencyColor: 0xc97b42,
        dustStrength: 0.5,
        dustHeight: 0.82,
        doubleSide: true,
        shadowDoubleSide: true,
        tatter: true,
        vertexColors: true,
      },
      u
    );

    // Sculpted layered diagonal linen face wrap inside shadowed hood (#66523d)
    const faceWrapMat = createWeatheredFabricMaterial(
      {
        color: 0x66523d,
        roughness: 0.94,
        normalMap: pbr.linenNormal,
        normalScale: 0.78,
        roughnessMap: pbr.linenRoughness,
        weaveScale: 68.0,
        weaveStrength: 0.24,
        rimStrength: 0.12,
        dustStrength: 0.12,
        dustHeight: 0.4,
        vertexColors: true,
      },
      u
    );

    // Baggy pleated trousers (deep dusty desert umber #34281f)
    const trouserMat = createWeatheredFabricMaterial(
      {
        color: 0x34281f,
        roughness: 0.93,
        normalMap: pbr.linenNormal,
        normalScale: 0.82,
        roughnessMap: pbr.linenRoughness,
        weaveScale: 50.0,
        weaveStrength: 0.19,
        rimStrength: 0.14,
        dustStrength: 0.56,
        dustHeight: 0.72,
      },
      u
    );

    // Forearm bracers, upper-arm pauldrons, shin puttees, baldric & cummerbund (cracked oiled leather #3e2b1d)
    const wrapMat = createWeatheredFabricMaterial(
      {
        color: 0x3e2b1d,
        roughness: 0.7,
        metalness: 0.06,
        normalMap: pbr.leatherNormal,
        normalScale: 0.92,
        roughnessMap: pbr.leatherRoughness,
        weaveScale: 64.0,
        weaveStrength: 0.1,
        rimStrength: 0.16,
        dustStrength: 0.46,
        dustHeight: 0.62,
      },
      u
    );

    // Braided hemp rope sash (#664c31)
    const ropeMat = createWeatheredFabricMaterial(
      {
        color: 0x664c31,
        roughness: 0.93,
        normalMap: pbr.linenNormal,
        normalScale: 1.08,
        roughnessMap: pbr.linenRoughness,
        weaveScale: 74.0,
        weaveStrength: 0.26,
        rimStrength: 0.15,
        dustStrength: 0.2,
        dustHeight: 0.5,
      },
      u
    );

    // Leather boots, gloves, pouch & weapon grips (dark oiled desert leather #2d1f15)
    const bootMat = createWeatheredFabricMaterial(
      {
        color: 0x2d1f15,
        roughness: 0.64,
        metalness: 0.08,
        normalMap: pbr.leatherNormal,
        normalScale: 0.88,
        roughnessMap: pbr.leatherRoughness,
        weaveScale: 34.0,
        weaveStrength: 0.06,
        rimStrength: 0.15,
        dustStrength: 0.58,
        dustHeight: 0.34,
      },
      u
    );

    const soleMat = new THREE.MeshStandardMaterial({
      color: 0x241a13,
      roughness: 0.84,
      metalness: 0.05,
    });

    // Deep matte-dark shadowed head core (#140f0c, zero specular/IBL bounce)
    const hoodInteriorMat = new THREE.MeshStandardMaterial({
      color: 0x140f0c,
      roughness: 0.99,
      metalness: 0.0,
      envMapIntensity: 0.04,
      side: THREE.FrontSide,
    });

    // Hammered & brushed antique forged desert bronze (#9e7a47) for ScaleHooks, PulseStake & buckles
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0xa37e49,
      roughness: pbr.bronzeRoughness ? 1.0 : 0.36,
      metalness: 0.8,
      normalMap: pbr.bronzeNormal,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: pbr.bronzeRoughness,
    });

    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x2b2017,
      roughness: pbr.bronzeRoughness ? 1.0 : 0.46,
      metalness: 0.68,
      normalMap: pbr.bronzeNormal,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughnessMap: pbr.bronzeRoughness,
    });

    // Unmistakable glowing warm amber goggle slits (#ffbe3b, toneMapped: false so ACES keeps crisp glow!)
    const goggleGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd26a,
      emissive: 0xffbe3b,
      emissiveIntensity: 3.4,
      roughness: 0.14,
      metalness: 0.04,
      toneMapped: false,
    });

    const all = [
      cloakMat,
      shawlMat,
      torsoTunicMat,
      tunicMat,
      skirtPanelMat,
      faceWrapMat,
      trouserMat,
      wrapMat,
      ropeMat,
      bootMat,
      soleMat,
      hoodInteriorMat,
      bronzeMat,
      darkMetalMat,
      goggleGlowMat,
    ];
    this._disposeMats.push(...all);

    return {
      cloakMat,
      shawlMat,
      torsoTunicMat,
      tunicMat,
      skirtPanelMat,
      faceWrapMat,
      trouserMat,
      wrapMat,
      ropeMat,
      bootMat,
      soleMat,
      hoodInteriorMat,
      bronzeMat,
      darkMetalMat,
      goggleGlowMat,
    };
  }

  _buildSkeletonAndMeshes() {
    const m = this._mats;
    const geos = this._disposeGeos;

    // =========================================================================
    // 1. PELVIS, STRICT RADIAL WAIST TIERS, BELT POUCH & SKIRT ANCHOR PIVOTS
    // =========================================================================
    const pelvis = new THREE.Group();
    pelvis.name = 'Pelvis';
    pelvis.position.set(0, this.ikConfig.pelvisRestY, 0);
    this.root.add(pelvis);
    this.bones.pelvis = pelvis;

    // Tier 1: Pelvis under-core (strictly <= rx=0.145, rz=0.118)
    const hipCoreGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.078, -0.095),
        new THREE.Vector2(0.138, -0.045),
        new THREE.Vector2(0.141, 0.015),
        new THREE.Vector2(0.128, 0.085),
      ],
      18
    );
    hipCoreGeo.scale(1.028, 1.0, 0.837);
    geos.push(hipCoreGeo);
    const hipCore = new THREE.Mesh(hipCoreGeo, m.trouserMat);
    hipCore.castShadow = true;
    hipCore.receiveShadow = true;
    pelvis.add(hipCore);

    // Tier 2: Wide folded waist cummerbund
    const sashGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.158, 0.014),
        new THREE.Vector2(0.162, 0.036),
        new THREE.Vector2(0.158, 0.078),
        new THREE.Vector2(0.161, 0.122),
        new THREE.Vector2(0.157, 0.16),
      ],
      24
    );
    sashGeo.scale(1.0, 1.0, 0.815);
    geos.push(sashGeo);
    const sashMesh = new THREE.Mesh(sashGeo, m.wrapMat);
    sashMesh.castShadow = true;
    sashMesh.receiveShadow = true;
    pelvis.add(sashMesh);

    // Tier 3: Double-wrapped braided hemp rope belt + bronze clasp hardware
    const rope1Geo = createBraidedRopeBeltGeometry(0.172, 0.142, 0.012);
    geos.push(rope1Geo);
    const rope1 = new THREE.Mesh(rope1Geo, m.ropeMat);
    rope1.position.y = 0.072;
    rope1.rotation.z = 0.035;
    rope1.castShadow = true;
    pelvis.add(rope1);

    const rope2Geo = createBraidedRopeBeltGeometry(0.171, 0.141, 0.011);
    geos.push(rope2Geo);
    const rope2 = new THREE.Mesh(rope2Geo, m.ropeMat);
    rope2.position.y = 0.1;
    rope2.rotation.z = -0.03;
    rope2.castShadow = true;
    pelvis.add(rope2);

    // Antique-bronze waist-sash clasp rings securing the front-hip hook mounts
    const sashRingGeo = new THREE.TorusGeometry(0.017, 0.0045, 7, 14);
    geos.push(sashRingGeo);
    for (const sgn of [-1, 1]) {
      const sRing = new THREE.Mesh(sashRingGeo, m.bronzeMat);
      sRing.position.set(sgn * 0.152, 0.084, -0.106);
      sRing.rotation.set(0.22, -sgn * 0.62, 0);
      sRing.castShadow = true;
      pelvis.add(sRing);
    }

    // Hanging knotted rope cord tail on outer front-left of rope belt
    const ropeKnotGeo = new THREE.DodecahedronGeometry(0.021, 1);
    geos.push(ropeKnotGeo);
    const ropeKnot = new THREE.Mesh(ropeKnotGeo, m.ropeMat);
    ropeKnot.position.set(-0.135, 0.072, -0.118);
    ropeKnot.castShadow = false;
    ropeKnot.receiveShadow = false;
    pelvis.add(ropeKnot);

    this._ropeTailSegs = [];
    let tailParent = pelvis;
    for (let i = 0; i < 4; i++) {
      const segPivot = new THREE.Group();
      if (i === 0) {
        segPivot.position.set(-0.142, 0.056, -0.128);
      } else {
        segPivot.position.set(0, -0.092, 0);
      }
      tailParent.add(segPivot);
      const segGeo = new THREE.CylinderGeometry(
        0.011 - i * 0.0012,
        0.0095 - i * 0.0009,
        0.094,
        8
      );
      segGeo.translate(0, -0.046, 0);
      geos.push(segGeo);
      const segMesh = new THREE.Mesh(segGeo, m.ropeMat);
      segMesh.castShadow = true;
      segPivot.add(segMesh);
      this._ropeTailSegs.push(segPivot);
      tailParent = segPivot;
    }

    // Compact weathered desert leather belt pouch / canteen flask on rear-left hip (secondary swing!)
    const beltPouchPivot = createBeltPouchGroup(m.bootMat, m.wrapMat, m.bronzeMat, geos);
    beltPouchPivot.position.set(-0.156, 0.058, 0.092);
    beltPouchPivot.rotation.set(0.05, -0.82, -0.08);
    pelvis.add(beltPouchPivot);
    this.bones.beltPouch = beltPouchPivot;

    // Tier 4: Belt sockets for stowed ScaleHooks tucked cleanly along front-hip rope belt
    const beltHookL = new THREE.Group();
    beltHookL.name = 'SocketBeltHookL';
    beltHookL.position.set(-0.158, 0.072, -0.102);
    beltHookL.rotation.set(0.18, 0.55, 0.16);
    pelvis.add(beltHookL);
    this.sockets.beltHookL = beltHookL;

    const beltHookR = new THREE.Group();
    beltHookR.name = 'SocketBeltHookR';
    beltHookR.position.set(0.158, 0.072, -0.102);
    beltHookR.rotation.set(0.18, -0.55, -0.16);
    pelvis.add(beltHookR);
    this.sockets.beltHookR = beltHookR;

    // Tier 5: 4 Anchor Pivots for the 4 Live World-Space Verlet Split Tunic Coat-Tail Panels
    // (Preserves exact `this.bones.skirtFront/Back/L/R` API while cloth vertices simulate freely in world space!)
    const skirtFrontPivot = new THREE.Group();
    skirtFrontPivot.name = 'SkirtAnchorFront';
    skirtFrontPivot.position.set(0, 0.02, -0.144);
    pelvis.add(skirtFrontPivot);
    this.bones.skirtFront = skirtFrontPivot;

    const skirtBackPivot = new THREE.Group();
    skirtBackPivot.name = 'SkirtAnchorBack';
    skirtBackPivot.position.set(0, 0.02, 0.144);
    skirtBackPivot.rotation.y = Math.PI;
    pelvis.add(skirtBackPivot);
    this.bones.skirtBack = skirtBackPivot;

    const skirtLPivot = new THREE.Group();
    skirtLPivot.name = 'SkirtAnchorL';
    skirtLPivot.position.set(-0.174, 0.02, 0.0);
    skirtLPivot.rotation.y = Math.PI * 0.5;
    pelvis.add(skirtLPivot);
    this.bones.skirtL = skirtLPivot;

    const skirtRPivot = new THREE.Group();
    skirtRPivot.name = 'SkirtAnchorR';
    skirtRPivot.position.set(0.174, 0.02, 0.0);
    skirtRPivot.rotation.y = -Math.PI * 0.5;
    pelvis.add(skirtRPivot);
    this.bones.skirtR = skirtRPivot;

    // =========================================================================
    // 2. SPINE, SCULPTED KIMONO TORSO, DIAGONAL BALDRIC HARNESS & SHOULDER SHAWL
    // =========================================================================
    const spineLower = new THREE.Group();
    spineLower.name = 'SpineLower';
    spineLower.position.set(0, 0.11, 0);
    pelvis.add(spineLower);
    this.bones.spineLower = spineLower;

    const spineUpper = new THREE.Group();
    spineUpper.name = 'SpineUpper';
    spineUpper.position.set(0, 0.18, 0);
    spineLower.add(spineUpper);
    this.bones.spineUpper = spineUpper;

    const torsoGeo = createKimonoTorsoGeometry();
    geos.push(torsoGeo);
    const torsoMesh = new THREE.Mesh(torsoGeo, m.torsoTunicMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    spineUpper.add(torsoMesh);

    // Fitted diagonal leather back-harness baldric strap + bronze hardware securing PulseStake
    const baldricGroup = createBaldricHarnessGroup(m.wrapMat, m.bronzeMat, geos);
    spineUpper.add(baldricGroup);

    // Unified organically sculpted 3-roll neck-cowl & asymmetric shoulder shawl with hem thickness
    const shawlGeo = createShoulderShawlGeometry();
    geos.push(shawlGeo);
    const shawlMesh = new THREE.Mesh(shawlGeo, m.shawlMat);
    shawlMesh.castShadow = true;
    shawlMesh.receiveShadow = true;
    spineUpper.add(shawlMesh);

    // Back socket for PulseStake nestled diagonally against rear baldric rings & shawl
    const backStake = new THREE.Group();
    backStake.name = 'SocketBackStake';
    backStake.position.set(0.062, 0.162, 0.198);
    backStake.rotation.set(0.04, 0.06, -0.48);
    spineUpper.add(backStake);
    this.sockets.backStake = backStake;

    // =========================================================================
    // 3. NECK & HEAD — 4 CLEAN CONCENTRIC NON-INTERSECTING SHELLS
    // =========================================================================
    const neck = new THREE.Group();
    neck.name = 'Neck';
    neck.position.set(0, 0.255, -0.006);
    spineUpper.add(neck);
    this.bones.neck = neck;

    const head = new THREE.Group();
    head.name = 'Head';
    head.position.set(0, 0.055, 0);
    neck.add(head);
    this.bones.head = head;

    // Shell 1: Inner shadowed head core + throat column
    const headCoreGeo = new THREE.SphereGeometry(0.098, 18, 14);
    headCoreGeo.scale(0.94, 1.06, 0.96);
    geos.push(headCoreGeo);
    const headCoreMesh = new THREE.Mesh(headCoreGeo, m.hoodInteriorMat);
    headCoreMesh.position.set(0, 0.102, 0.004);
    headCoreMesh.castShadow = false;
    headCoreMesh.receiveShadow = false;
    head.add(headCoreMesh);

    const neckCoreGeo = new THREE.CylinderGeometry(0.066, 0.072, 0.09, 12);
    geos.push(neckCoreGeo);
    const neckCoreMesh = new THREE.Mesh(neckCoreGeo, m.hoodInteriorMat);
    neckCoreMesh.position.set(0, -0.015, 0.004);
    neckCoreMesh.castShadow = false;
    neckCoreMesh.receiveShadow = false;
    head.add(neckCoreMesh);

    // Shell 2: Sculpted layered cloth face-wrap with nose-bridge crest
    const faceWrapGeo = createFaceWrapGeometry();
    geos.push(faceWrapGeo);
    const faceWrapMesh = new THREE.Mesh(faceWrapGeo, m.faceWrapMat);
    faceWrapMesh.castShadow = true;
    faceWrapMesh.receiveShadow = true;
    head.add(faceWrapMesh);

    // Shell 3: Recessed dark eye visor band + bronze bezel + crisp glowing amber slits
    const goggleStripGeo = new THREE.CylinderGeometry(
      0.11,
      0.11,
      0.032,
      20,
      1,
      true,
      Math.PI * 0.7,
      Math.PI * 0.6
    );
    geos.push(goggleStripGeo);
    const goggleStripMesh = new THREE.Mesh(goggleStripGeo, m.darkMetalMat);
    goggleStripMesh.position.set(0, 0.128, 0.002);
    head.add(goggleStripMesh);

    const goggleBezelGeo = new THREE.CylinderGeometry(
      0.1122,
      0.1122,
      0.0185,
      18,
      1,
      true,
      Math.PI * 0.74,
      Math.PI * 0.52
    );
    geos.push(goggleBezelGeo);
    const goggleBezelMesh = new THREE.Mesh(goggleBezelGeo, m.bronzeMat);
    goggleBezelMesh.position.set(0, 0.128, 0.002);
    head.add(goggleBezelMesh);

    const slitLGeo = new THREE.CylinderGeometry(
      0.1155,
      0.1155,
      0.0112,
      10,
      1,
      true,
      Math.PI + 0.095,
      0.32
    );
    geos.push(slitLGeo);
    const slitL = new THREE.Mesh(slitLGeo, m.goggleGlowMat);
    slitL.position.set(0, 0.129, 0.002);
    slitL.rotation.z = -0.055;
    head.add(slitL);

    const slitRGeo = new THREE.CylinderGeometry(
      0.1155,
      0.1155,
      0.0112,
      10,
      1,
      true,
      Math.PI - 0.415,
      0.32
    );
    geos.push(slitRGeo);
    const slitR = new THREE.Mesh(slitRGeo, m.goggleGlowMat);
    slitR.position.set(0, 0.129, 0.002);
    slitR.rotation.z = 0.055;
    head.add(slitR);

    // Shell 4: Reshaped arched desert cowl hood with real 3D rolled-hem lip
    const hoodGeo = createPointedHoodGeometry();
    geos.push(hoodGeo);
    const hoodMesh = new THREE.Mesh(hoodGeo, m.shawlMat);
    hoodMesh.castShadow = true;
    hoodMesh.receiveShadow = true;
    head.add(hoodMesh);

    // =========================================================================
    // 4. ARMS: SLEEVES, PAULDRONS, ELBOW GUSSETS, BRACER STRAP TABS & GLOVED HANDS
    // =========================================================================
    const upperSleeveGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.305),
        new THREE.Vector2(0.052, -0.295),
        new THREE.Vector2(0.064, -0.255),
        new THREE.Vector2(0.059, -0.155),
        new THREE.Vector2(0.058, -0.045),
        new THREE.Vector2(0.054, 0.015),
        new THREE.Vector2(0.0, 0.036),
      ],
      14
    );
    geos.push(upperSleeveGeo);

    const pauldronGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.064, -0.112),
        new THREE.Vector2(0.071, -0.102),
        new THREE.Vector2(0.067, -0.088),
        new THREE.Vector2(0.07, -0.06),
        new THREE.Vector2(0.066, -0.036),
        new THREE.Vector2(0.059, -0.032),
      ],
      14
    );
    geos.push(pauldronGeo);

    // Cohesive elbow cloth/leather cuff gusset sealing elbow joint cleanly during sharp bends
    const elbowGussetGeo = new THREE.SphereGeometry(0.052, 12, 10);
    elbowGussetGeo.scale(0.95, 1.05, 0.98);
    geos.push(elbowGussetGeo);

    const forearmPts = [new THREE.Vector2(0.0, -0.272)];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const y = -0.266 + t * 0.302;
      const baseR = THREE.MathUtils.lerp(0.038, 0.053, Math.min(1, t * 1.1));
      const capTaper = t > 0.86 ? 1.0 - ((t - 0.86) / 0.14) * 0.3 : 1.0;
      const wrapRidge = Math.sin(t * Math.PI * 10.0) * 0.004;
      forearmPts.push(new THREE.Vector2(baseR * capTaper + wrapRidge, y));
    }
    forearmPts.push(new THREE.Vector2(0.0, 0.045));
    const forearmGeo = new THREE.LatheGeometry(forearmPts, 14);
    geos.push(forearmGeo);

    // Overhanging wrapped leather bracer strap-end tabs + tiny bronze rivet
    const strapTabGeo = new THREE.BoxGeometry(0.011, 0.052, 0.022);
    strapTabGeo.rotateZ(0.14);
    geos.push(strapTabGeo);

    // Sculpted wrist leather cuff wrap
    const wristCuffGeo = new THREE.CylinderGeometry(0.036, 0.033, 0.028, 12);
    wristCuffGeo.translate(0, -0.004, 0);
    geos.push(wristCuffGeo);

    const palmGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.082),
        new THREE.Vector2(0.024, -0.078),
        new THREE.Vector2(0.032, -0.055),
        new THREE.Vector2(0.031, -0.024),
        new THREE.Vector2(0.026, -0.002),
        new THREE.Vector2(0.0, 0.008),
      ],
      10
    );
    palmGeo.scale(0.66, 1.0, 1.04);
    palmGeo.translate(0, 0, -0.004);
    geos.push(palmGeo);

    const fingerCurlGeo = new THREE.CapsuleGeometry(0.0145, 0.036, 4, 8);
    fingerCurlGeo.rotateX(0.32);
    fingerCurlGeo.scale(0.86, 1.0, 1.15);
    fingerCurlGeo.translate(0, -0.084, -0.014);
    geos.push(fingerCurlGeo);

    const thumbGeo = new THREE.CapsuleGeometry(0.0095, 0.032, 4, 8);
    thumbGeo.rotateX(-0.62);
    geos.push(thumbGeo);

    for (const side of ['L', 'R']) {
      const sign = side === 'L' ? -1 : 1;

      const shoulder = new THREE.Group();
      shoulder.name = `Shoulder${side}`;
      shoulder.position.set(sign * 0.222, 0.18, 0.004);
      spineUpper.add(shoulder);
      this.bones[`shoulder${side}`] = shoulder;

      const upperArm = new THREE.Group();
      upperArm.name = `UpperArm${side}`;
      shoulder.add(upperArm);
      this.bones[`upperArm${side}`] = upperArm;

      const sleeveMesh = new THREE.Mesh(upperSleeveGeo, m.tunicMat);
      sleeveMesh.castShadow = true;
      sleeveMesh.receiveShadow = true;
      upperArm.add(sleeveMesh);

      const pauldronMesh = new THREE.Mesh(pauldronGeo, m.wrapMat);
      pauldronMesh.castShadow = true;
      pauldronMesh.receiveShadow = true;
      upperArm.add(pauldronMesh);

      const forearm = new THREE.Group();
      forearm.name = `Forearm${side}`;
      forearm.position.set(0, -0.285, 0);
      upperArm.add(forearm);
      this.bones[`forearm${side}`] = forearm;

      const elbowGusset = new THREE.Mesh(elbowGussetGeo, m.tunicMat);
      elbowGusset.position.set(0, 0.005, 0.002);
      forearm.add(elbowGusset);

      const bracerMesh = new THREE.Mesh(forearmGeo, m.wrapMat);
      bracerMesh.castShadow = true;
      bracerMesh.receiveShadow = true;
      forearm.add(bracerMesh);

      // Overhanging leather strap-end tab on outer bracer
      const tabMesh = new THREE.Mesh(strapTabGeo, m.bootMat);
      tabMesh.position.set(sign * 0.047, -0.155, 0.008);
      tabMesh.rotation.z = -sign * 0.16;
      tabMesh.castShadow = true;
      forearm.add(tabMesh);

      const hand = new THREE.Group();
      hand.name = `Hand${side}`;
      hand.position.set(0, -0.265, 0);
      forearm.add(hand);
      this.bones[`hand${side}`] = hand;

      const wristCuff = new THREE.Mesh(wristCuffGeo, m.wrapMat);
      wristCuff.castShadow = true;
      hand.add(wristCuff);

      const palm = new THREE.Mesh(palmGeo, m.bootMat);
      palm.castShadow = true;
      hand.add(palm);

      const fingers = new THREE.Mesh(fingerCurlGeo, m.bootMat);
      fingers.position.set(-sign * 0.008, 0.006, 0.004);
      fingers.castShadow = true;
      hand.add(fingers);

      const thumb = new THREE.Mesh(thumbGeo, m.bootMat);
      thumb.position.set(-sign * 0.022, -0.044, -0.028);
      thumb.rotation.z = sign * 0.32;
      hand.add(thumb);

      const handSocket = new THREE.Group();
      handSocket.name = side === 'L' ? 'SocketLeftHand' : 'SocketRightHand';
      handSocket.position.set(-sign * 0.011, -0.058, -0.008);
      handSocket.rotation.set(-Math.PI * 0.5, 0, 0);
      hand.add(handSocket);
      this.sockets[side === 'L' ? 'leftHand' : 'rightHand'] = handSocket;
    }

    // =========================================================================
    // 5. LEGS: PLEATED TROUSERS, SHIN PUTTEES & DESERT BOOTS
    // =========================================================================
    const thighPts = [
      new THREE.Vector2(0.0, -0.478),
      new THREE.Vector2(0.058, -0.468),
      new THREE.Vector2(0.078, -0.425),
      new THREE.Vector2(0.085, -0.32),
      new THREE.Vector2(0.088, -0.175),
      new THREE.Vector2(0.084, -0.04),
      new THREE.Vector2(0.068, 0.03),
      new THREE.Vector2(0.0, 0.055),
    ];
    const thighGeo = new THREE.LatheGeometry(thighPts, 16);
    geos.push(thighGeo);

    const shinPts = [new THREE.Vector2(0.0, -0.435)];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const y = -0.428 + t * 0.495;
      const rBase = THREE.MathUtils.lerp(0.05, 0.068, Math.min(1, Math.pow(t, 0.6)));
      const topDome = t > 0.85 ? Math.cos(((t - 0.85) / 0.15) * Math.PI * 0.48) : 1.0;
      const putteeFold = Math.sin(t * Math.PI * 13.0) * 0.004 * topDome;
      shinPts.push(new THREE.Vector2(Math.max(0.004, rBase * topDome + putteeFold), y));
    }
    shinPts.push(new THREE.Vector2(0.0, 0.075));
    const shinGeo = new THREE.LatheGeometry(shinPts, 14);
    geos.push(shinGeo);

    for (const side of ['L', 'R']) {
      const hip = new THREE.Group();
      hip.name = `Hip${side}`;
      hip.position.copy(side === 'L' ? this.ikConfig.hipLocalL : this.ikConfig.hipLocalR);
      pelvis.add(hip);
      this.bones[`hip${side}`] = hip;

      const thigh = new THREE.Group();
      thigh.name = `Thigh${side}`;
      hip.add(thigh);
      this.bones[`thigh${side}`] = thigh;

      const thighMesh = new THREE.Mesh(thighGeo, m.trouserMat);
      thighMesh.castShadow = true;
      thighMesh.receiveShadow = true;
      thigh.add(thighMesh);

      const shin = new THREE.Group();
      shin.name = `Shin${side}`;
      shin.position.set(0, -this.ikConfig.thighLen, 0);
      thigh.add(shin);
      this.bones[`shin${side}`] = shin;

      const shinMesh = new THREE.Mesh(shinGeo, m.wrapMat);
      shinMesh.castShadow = true;
      shinMesh.receiveShadow = true;
      shin.add(shinMesh);

      const foot = new THREE.Group();
      foot.name = `Foot${side}`;
      foot.position.set(0, -this.ikConfig.shinLen, 0);
      shin.add(foot);
      this.bones[`foot${side}`] = foot;

      const bootGroup = createDesertBootGroup(m.bootMat, m.wrapMat, m.soleMat, geos);
      foot.add(bootGroup);
    }

    // =========================================================================
    // 6. EQUIPMENT INSTANCES (PulseStake & Twin ScaleHooks)
    // =========================================================================
    this._pulseStakeRig = createPulseStakeMesh({
      bronzeMat: m.bronzeMat,
      darkMetalMat: m.darkMetalMat,
      leatherMat: m.bootMat,
    });
    this._disposeExtras.push(this._pulseStakeRig);

    this._scaleHookL = createScaleHookMesh(m.bronzeMat, m.bootMat, m.darkMetalMat, geos);
    this._scaleHookR = createScaleHookMesh(m.bronzeMat, m.bootMat, m.darkMetalMat, geos);
  }

  /**
   * Builds the high-res 11 x 14 (154 verts) double-sided heavy desert wool cloak with
   * pre-allocated typed arrays for zero-GC aerodynamic world-space Verlet simulation:
   * - Structural vertical (1.0) & horizontal (0.90) constraints
   * - Diagonal shear constraints (0.22) + 2-hop bending constraints (0.14)
   * - Per-row mass weighting (1.0..1.48) + world-space surface normals for aerodynamic wind/drag pressure.
   */
  _initCloakCloth() {
    const COLS = 11;
    const ROWS = 14;
    const vertCount = COLS * ROWS;

    this._clothCols = COLS;
    this._clothRows = ROWS;
    this._clothVertCount = vertCount;

    // Pre-allocated typed arrays (strictly zero per-frame heap allocations!)
    this._clothPos = new Float32Array(vertCount * 3);
    this._clothPrev = new Float32Array(vertCount * 3);
    this._clothNorm = new Float32Array(vertCount * 3);
    this._clothAnchorLocal = new Float32Array(COLS * 3);
    this._clothRestLocal = new Float32Array(vertCount * 3);
    this._clothInvMass = new Float32Array(vertCount);
    this._clothRestH = new Float32Array((COLS - 1) * ROWS);
    this._clothRestV = new Float32Array(COLS * (ROWS - 1));
    this._clothRestD1 = new Float32Array((COLS - 1) * (ROWS - 1));
    this._clothRestD2 = new Float32Array((COLS - 1) * (ROWS - 1));
    this._clothRestBendV = new Float32Array(COLS * (ROWS - 2));
    this._clothRestBendH = new Float32Array((COLS - 2) * ROWS);

    const localPositions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = [];

    const restLength = 1.24;

    for (let r = 0; r < ROWS; r++) {
      const v = r / (ROWS - 1);
      const halfW = THREE.MathUtils.lerp(0.268, 0.65, Math.pow(v, 0.8));
      const rowMass = 1.0 + v * 0.48;
      for (let c = 0; c < COLS; c++) {
        const u = c / (COLS - 1);
        const nx = u * 2.0 - 1.0; // -1 (left) .. +1 (right)
        const asymLen = restLength * (1.05 - nx * 0.06);
        const shoulderArch = 0.176 - nx * nx * 0.044;
        const y = shoulderArch - v * asymLen;
        // Center anchored at z = 0.172 (tucked cleanly underneath rear shawl lip & inside backStake)
        const cupZ =
          0.172 -
          nx * nx * 0.048 * (1.0 - v * 0.72) +
          v * 0.14;
        const x = nx * halfW - v * 0.045;

        const vi = r * COLS + c;
        localPositions[vi * 3] = x;
        localPositions[vi * 3 + 1] = y;
        localPositions[vi * 3 + 2] = cupZ;
        this._clothRestLocal[vi * 3] = x;
        this._clothRestLocal[vi * 3 + 1] = y;
        this._clothRestLocal[vi * 3 + 2] = cupZ;

        uvs[vi * 2] = u;
        uvs[vi * 2 + 1] = v;

        this._clothInvMass[vi] = r === 0 ? 0.0 : 1.0 / rowMass;

        if (r === 0) {
          this._clothAnchorLocal[c * 3] = x;
          this._clothAnchorLocal[c * 3 + 1] = y;
          this._clothAnchorLocal[c * 3 + 2] = cupZ;
        }
      }
    }

    const dist = (i, j) => {
      const dx = localPositions[i * 3] - localPositions[j * 3];
      const dy = localPositions[i * 3 + 1] - localPositions[j * 3 + 1];
      const dz = localPositions[i * 3 + 2] - localPositions[j * 3 + 2];
      return Math.hypot(dx, dy, dz);
    };

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS - 1; c++) {
        this._clothRestH[r * (COLS - 1) + c] = dist(r * COLS + c, r * COLS + c + 1);
      }
    }
    for (let r = 0; r < ROWS - 1; r++) {
      for (let c = 0; c < COLS; c++) {
        this._clothRestV[r * COLS + c] = dist(r * COLS + c, (r + 1) * COLS + c);
      }
    }
    for (let r = 0; r < ROWS - 1; r++) {
      for (let c = 0; c < COLS - 1; c++) {
        const idx = r * (COLS - 1) + c;
        this._clothRestD1[idx] = dist(r * COLS + c, (r + 1) * COLS + c + 1);
        this._clothRestD2[idx] = dist(r * COLS + c + 1, (r + 1) * COLS + c);
      }
    }
    for (let r = 0; r < ROWS - 2; r++) {
      for (let c = 0; c < COLS; c++) {
        this._clothRestBendV[r * COLS + c] = dist(r * COLS + c, (r + 2) * COLS + c);
      }
    }
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS - 2; c++) {
        this._clothRestBendH[r * (COLS - 2) + c] = dist(r * COLS + c, r * COLS + c + 2);
      }
    }

    for (let r = 0; r < ROWS - 1; r++) {
      for (let c = 0; c < COLS - 1; c++) {
        const a = r * COLS + c;
        const b = a + 1;
        const d = (r + 1) * COLS + c;
        const e = d + 1;
        indices.push(a, d, b, b, d, e);
      }
    }

    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(localPositions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    this._disposeGeos.push(geo);

    this._cloakGeo = geo;
    this._cloakPosAttr = posAttr;
    this._cloakMesh = new THREE.Mesh(geo, this._mats.cloakMat);
    this._cloakMesh.name = 'NomadDoubleSidedCloak';
    this._cloakMesh.castShadow = true;
    this._cloakMesh.receiveShadow = true;
    this._cloakMesh.frustumCulled = false;
    this.root.add(this._cloakMesh);
  }

  /**
   * Builds 4 live world-space mini-Verlet cloth strips for ALL 4 split tunic coat-tails:
   * - Front & Back panels: 5 x 7 (35 verts each)
   * - Left & Right panels: 4 x 6 (24 verts each)
   * Row 0 pins directly to each panel's waist anchor pivot on `pelvis`; rows 1..N-1 simulate
   * freely with wind, momentum, and full thigh/shin/sand capsule collisions!
   */
  _initSkirtPanelsCloth() {
    const configs = [
      {
        name: 'SkirtClothFront',
        anchor: this.bones.skirtFront,
        cols: 5,
        rows: 7,
        topW: 0.195,
        botW: 0.26,
        len: 0.54,
        curveR: 0.22,
        outLocalZ: -1,
      },
      {
        name: 'SkirtClothBack',
        anchor: this.bones.skirtBack,
        cols: 5,
        rows: 7,
        topW: 0.195,
        botW: 0.27,
        len: 0.58,
        curveR: 0.22,
        outLocalZ: -1,
      },
      {
        name: 'SkirtClothL',
        anchor: this.bones.skirtL,
        cols: 4,
        rows: 6,
        topW: 0.148,
        botW: 0.21,
        len: 0.55,
        curveR: 0.2,
        outLocalZ: -1,
      },
      {
        name: 'SkirtClothR',
        anchor: this.bones.skirtR,
        cols: 4,
        rows: 6,
        topW: 0.148,
        botW: 0.21,
        len: 0.55,
        curveR: 0.2,
        outLocalZ: -1,
      },
    ];

    this._skirtSims = [];

    for (let p = 0; p < configs.length; p++) {
      const cfg = configs[p];
      const COLS = cfg.cols;
      const ROWS = cfg.rows;
      const vertCount = COLS * ROWS;

      const pos = new Float32Array(vertCount * 3);
      const prev = new Float32Array(vertCount * 3);
      const restLocal = new Float32Array(vertCount * 3);
      const anchorLocal = new Float32Array(COLS * 3);
      const invMass = new Float32Array(vertCount);
      const restH = new Float32Array((COLS - 1) * ROWS);
      const restV = new Float32Array(COLS * (ROWS - 1));
      const restD1 = new Float32Array((COLS - 1) * (ROWS - 1));
      const restD2 = new Float32Array((COLS - 1) * (ROWS - 1));
      const restBendV = new Float32Array(COLS * (ROWS - 2));

      const localPositions = new Float32Array(vertCount * 3);
      const colors = new Float32Array(vertCount * 3);
      const uvs = new Float32Array(vertCount * 2);
      const indices = [];

      for (let r = 0; r < ROWS; r++) {
        const v = r / (ROWS - 1);
        const w = THREE.MathUtils.lerp(cfg.topW, cfg.botW, Math.pow(v, 0.85));
        const y = -v * cfg.len;
        const flare = v * 0.044 + v * v * 0.016;
        const rowMass = 1.0 + v * 0.35;

        for (let c = 0; c < COLS; c++) {
          const u = c / (COLS - 1);
          const nx = u * 2.0 - 1.0;
          const pleatWave = Math.sin(u * Math.PI * 3.0) + Math.cos(u * Math.PI * 5.0) * 0.32;
          const pleat = pleatWave * 0.0075 * v;
          const rad = cfg.curveR + flare + pleat;
          const arcAngle = (nx * w * 0.5) / rad;
          const px = Math.sin(arcAngle) * rad;
          const pz = -(Math.cos(arcAngle) * rad - cfg.curveR);

          const vi = r * COLS + c;
          localPositions[vi * 3] = px;
          localPositions[vi * 3 + 1] = y;
          localPositions[vi * 3 + 2] = pz;
          restLocal[vi * 3] = px;
          restLocal[vi * 3 + 1] = y;
          restLocal[vi * 3 + 2] = pz;

          if (r === 0) {
            anchorLocal[c * 3] = px;
            anchorLocal[c * 3 + 1] = y;
            anchorLocal[c * 3 + 2] = pz;
          }

          invMass[vi] = r === 0 ? 0.0 : 1.0 / rowMass;

          const beltAO = 0.74 + THREE.MathUtils.smoothstep(v, 0.0, 0.24) * 0.26;
          const pleatAO = 0.9 + pleatWave * 0.08 * v;
          const hemWear = 1.0 - THREE.MathUtils.smoothstep(v, 0.76, 1.0) * 0.14;
          const shade = THREE.MathUtils.clamp(beltAO * pleatAO * hemWear, 0.56, 1.06);
          colors[vi * 3] = shade;
          colors[vi * 3 + 1] = shade * 0.98;
          colors[vi * 3 + 2] = shade * 0.95;

          uvs[vi * 2] = u;
          uvs[vi * 2 + 1] = v;
        }
      }

      const dist = (i, j) => {
        const dx = restLocal[i * 3] - restLocal[j * 3];
        const dy = restLocal[i * 3 + 1] - restLocal[j * 3 + 1];
        const dz = restLocal[i * 3 + 2] - restLocal[j * 3 + 2];
        return Math.hypot(dx, dy, dz);
      };

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS - 1; c++) {
          restH[r * (COLS - 1) + c] = dist(r * COLS + c, r * COLS + c + 1);
        }
      }
      for (let r = 0; r < ROWS - 1; r++) {
        for (let c = 0; c < COLS; c++) {
          restV[r * COLS + c] = dist(r * COLS + c, (r + 1) * COLS + c);
        }
      }
      for (let r = 0; r < ROWS - 1; r++) {
        for (let c = 0; c < COLS - 1; c++) {
          const idx = r * (COLS - 1) + c;
          restD1[idx] = dist(r * COLS + c, (r + 1) * COLS + c + 1);
          restD2[idx] = dist(r * COLS + c + 1, (r + 1) * COLS + c);
        }
      }
      for (let r = 0; r < ROWS - 2; r++) {
        for (let c = 0; c < COLS; c++) {
          restBendV[r * COLS + c] = dist(r * COLS + c, (r + 2) * COLS + c);
        }
      }

      for (let r = 0; r < ROWS - 1; r++) {
        for (let c = 0; c < COLS - 1; c++) {
          const a = r * COLS + c;
          const b = a + 1;
          const d = (r + 1) * COLS + c;
          const e = d + 1;
          indices.push(a, b, d, b, e, d);
        }
      }

      const geo = new THREE.BufferGeometry();
      const posAttr = new THREE.BufferAttribute(localPositions, 3);
      posAttr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('position', posAttr);
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      this._disposeGeos.push(geo);

      const mesh = new THREE.Mesh(geo, this._mats.skirtPanelMat);
      mesh.name = cfg.name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);

      this._skirtSims.push({
        name: cfg.name,
        anchor: cfg.anchor,
        cols: COLS,
        rows: ROWS,
        vertCount,
        pos,
        prev,
        restLocal,
        anchorLocal,
        invMass,
        restH,
        restV,
        restD1,
        restD2,
        restBendV,
        geo,
        posAttr,
        mesh,
      });
    }
  }

  /**
   * Syncs PulseStake visual mount state cleanly across back mount, hand grip, and world-planted states.
   * @param {'BACK_MOUNTED' | 'IN_HAND' | 'PLANTED_IN_WORLD'} state
   */
  setPulseStakeState(state) {
    this._pulseStakeState = state;
    const stake = this._pulseStakeRig.group;
    if (state === 'BACK_MOUNTED') {
      stake.visible = true;
      this.sockets.backStake.add(stake);
      stake.position.set(0, 0.085, 0);
      stake.rotation.set(0, 0, 0);
      stake.scale.set(1, 1, 1);
      this._pulseStakeRig.glowMat.emissiveIntensity = 0.55;
    } else if (state === 'IN_HAND') {
      stake.visible = true;
      this.sockets.rightHand.add(stake);
      stake.position.set(0, 0.05, 0);
      stake.rotation.set(0, 0, 0);
      stake.scale.set(1, 1, 1);
      this._pulseStakeRig.glowMat.emissiveIntensity = 1.4;
    } else {
      stake.visible = false;
    }
  }

  /**
   * Syncs twin curved bronze ScaleHooks between belt stowage and contact-aligned dual-hand ready stance.
   * @param {'BELT_STOWED' | 'DUAL_HAND_READY'} state
   */
  setScaleHooksState(state) {
    this._scaleHooksState = state;
    if (state === 'BELT_STOWED') {
      this.sockets.beltHookL.add(this._scaleHookL);
      this._scaleHookL.position.set(0, -0.068, -0.012);
      this._scaleHookL.rotation.set(Math.PI, -0.35, 0.14);
      this._scaleHookL.scale.set(0.84, 0.84, 0.84);

      this.sockets.beltHookR.add(this._scaleHookR);
      this._scaleHookR.position.set(0, -0.068, -0.012);
      this._scaleHookR.rotation.set(Math.PI, 0.35, -0.14);
      this._scaleHookR.scale.set(0.84, 0.84, 0.84);
    } else {
      this.sockets.leftHand.add(this._scaleHookL);
      this._scaleHookL.position.set(0, 0.008, 0);
      this._scaleHookL.rotation.set(0.18, 0.14, 0.08);
      this._scaleHookL.scale.set(0.92, 0.92, 0.92);

      this.sockets.rightHand.add(this._scaleHookR);
      this._scaleHookR.position.set(0, 0.008, 0);
      this._scaleHookR.rotation.set(0.18, -0.14, -0.08);
      this._scaleHookR.scale.set(0.92, 0.92, 0.92);
    }
  }

  /**
   * Snaps cloak AND all 4 live Verlet split tunic coat-tail panels directly to current world-space rest pose.
   */
  resetCloth() {
    this.root.updateWorldMatrix(true, true);
    const spineMat = this.bones.spineUpper.matrixWorld;
    const count = this._clothVertCount;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      this._vA
        .set(
          this._clothRestLocal[i3],
          this._clothRestLocal[i3 + 1],
          this._clothRestLocal[i3 + 2]
        )
        .applyMatrix4(spineMat);
      this._clothPos[i3] = this._vA.x;
      this._clothPos[i3 + 1] = this._vA.y;
      this._clothPos[i3 + 2] = this._vA.z;
      this._clothPrev[i3] = this._vA.x;
      this._clothPrev[i3 + 1] = this._vA.y;
      this._clothPrev[i3 + 2] = this._vA.z;
    }

    // Snap all 4 split tunic coat-tail Verlet panels cleanly to their waist anchors
    for (let p = 0; p < this._skirtSims.length; p++) {
      const sim = this._skirtSims[p];
      const anchorMat = sim.anchor.matrixWorld;
      for (let i = 0; i < sim.vertCount; i++) {
        const i3 = i * 3;
        this._vA
          .set(sim.restLocal[i3], sim.restLocal[i3 + 1], sim.restLocal[i3 + 2])
          .applyMatrix4(anchorMat);
        sim.pos[i3] = this._vA.x;
        sim.pos[i3 + 1] = this._vA.y;
        sim.pos[i3 + 2] = this._vA.z;
        sim.prev[i3] = this._vA.x;
        sim.prev[i3 + 1] = this._vA.y;
        sim.prev[i3 + 2] = this._vA.z;
      }
    }

    this._clothInitialized = true;
    this._writeAllClothToMeshes();
  }

  /**
   * Mass-weighted distance constraint projection between particles idxA and idxB (zero GC).
   */
  _solveConstraint(pos, invMass, idxA, idxB, restLen, stiffness) {
    const wA = invMass[idxA];
    const wB = invMass[idxB];
    const wSum = wA + wB;
    if (wSum <= 0) return;

    const a3 = idxA * 3;
    const b3 = idxB * 3;
    const dx = pos[b3] - pos[a3];
    const dy = pos[b3 + 1] - pos[a3 + 1];
    const dz = pos[b3 + 2] - pos[a3 + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d <= 1e-5) return;

    const corr = ((d - restLen) / d) * (stiffness / wSum);
    if (wA > 0) {
      const sA = corr * wA;
      pos[a3] += dx * sA;
      pos[a3 + 1] += dy * sA;
      pos[a3 + 2] += dz * sA;
    }
    if (wB > 0) {
      const sB = corr * wB;
      pos[b3] -= dx * sB;
      pos[b3 + 1] -= dy * sB;
      pos[b3 + 2] -= dz * sB;
    }
  }

  /**
   * Pushes a world-space point smoothly outside a capsule segment [A, B] of radius R (zero GC).
   */
  _resolveCapsule(posArr, i3, capA, capB, radius) {
    const px = posArr[i3];
    const py = posArr[i3 + 1];
    const pz = posArr[i3 + 2];

    const abx = capB.x - capA.x;
    const aby = capB.y - capA.y;
    const abz = capB.z - capA.z;
    const abLenSq = abx * abx + aby * aby + abz * abz;
    let t = 0;
    if (abLenSq > 1e-6) {
      t = ((px - capA.x) * abx + (py - capA.y) * aby + (pz - capA.z) * abz) / abLenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }

    const cx = capA.x + abx * t;
    const cy = capA.y + aby * t;
    const cz = capA.z + abz * t;

    const dx = px - cx;
    const dy = py - cy;
    const dz = pz - cz;
    const distSq = dx * dx + dy * dy + dz * dz;
    if (distSq < radius * radius) {
      const dist = Math.sqrt(distSq);
      if (dist > 1e-5) {
        const push = (radius - dist) / dist;
        posArr[i3] = px + dx * push;
        posArr[i3 + 1] = py + dy * push;
        posArr[i3 + 2] = pz + dz * push;
      } else {
        posArr[i3 + 2] = pz + radius;
      }
    }
  }

  /**
   * Computes fast per-vertex world-space unit normals on the 11 x 14 cloak grid for real
   * surface-normal aerodynamic wind & drag pressure (zero GC).
   */
  _computeCloakWorldNormals() {
    const COLS = this._clothCols;
    const ROWS = this._clothRows;
    const pos = this._clothPos;
    const norm = this._clothNorm;

    for (let r = 0; r < ROWS; r++) {
      const rUp = r > 0 ? r - 1 : 0;
      const rDn = r < ROWS - 1 ? r + 1 : ROWS - 1;
      for (let c = 0; c < COLS; c++) {
        const cL = c > 0 ? c - 1 : 0;
        const cR = c < COLS - 1 ? c + 1 : COLS - 1;

        const iL = (r * COLS + cL) * 3;
        const iR = (r * COLS + cR) * 3;
        const iU = (rUp * COLS + c) * 3;
        const iD = (rDn * COLS + c) * 3;

        const ux = pos[iR] - pos[iL];
        const uy = pos[iR + 1] - pos[iL + 1];
        const uz = pos[iR + 2] - pos[iL + 2];

        const vx = pos[iD] - pos[iU];
        const vy = pos[iD + 1] - pos[iU + 1];
        const vz = pos[iD + 2] - pos[iU + 2];

        // Cross product (right x down) gives outward cloak normal
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        const i3 = (r * COLS + c) * 3;
        if (len > 1e-6) {
          const invL = 1.0 / len;
          norm[i3] = nx * invL;
          norm[i3 + 1] = ny * invL;
          norm[i3 + 2] = nz * invL;
        } else {
          norm[i3] = 0;
          norm[i3 + 1] = 0;
          norm[i3 + 2] = 1;
        }
      }
    }
  }

  /**
   * Transforms simulated world-space cloak and all 4 split tunic panel positions back into
   * NomadRoot local space and updates vertex normals in-place (zero heap allocations).
   */
  _writeAllClothToMeshes() {
    this._invRootMat.copy(this.root.matrixWorld).invert();

    // 1. Cloak
    const out = this._cloakPosAttr.array;
    const pos = this._clothPos;
    const count = this._clothVertCount;
    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      this._vA.set(pos[i3], pos[i3 + 1], pos[i3 + 2]).applyMatrix4(this._invRootMat);
      out[i3] = this._vA.x;
      out[i3 + 1] = this._vA.y;
      out[i3 + 2] = this._vA.z;
    }
    this._cloakPosAttr.needsUpdate = true;
    this._cloakGeo.computeVertexNormals();

    // 2. All 4 split tunic coat-tail panels
    for (let p = 0; p < this._skirtSims.length; p++) {
      const sim = this._skirtSims[p];
      const sOut = sim.posAttr.array;
      const sPos = sim.pos;
      const sCount = sim.vertCount;
      for (let i = 0; i < sCount; i++) {
        const i3 = i * 3;
        this._vA.set(sPos[i3], sPos[i3 + 1], sPos[i3 + 2]).applyMatrix4(this._invRootMat);
        sOut[i3] = this._vA.x;
        sOut[i3 + 1] = this._vA.y;
        sOut[i3 + 2] = this._vA.z;
      }
      sim.posAttr.needsUpdate = true;
      sim.geo.computeVertexNormals();
    }
  }

  /**
   * Zero-GC per-frame update of:
   * - High-res 11 x 14 aerodynamic heavy wool Verlet cloak (3 substeps, 5 iterations)
   * - 4 live world-space mini-Verlet split tunic coat-tail panels (2 substeps, 3 iterations)
   * - Secondary damped swing on belt pouch & knotted rope tail
   * - Weathering shader uniforms & subtle amber goggle breathing pulse
   */
  update(dt, params = null) {
    const safeDt = Math.min(0.033, Math.max(0.001, dt || 0.016));
    this._time += safeDt;

    // Sync weathering ground height uniform (zero GC)
    this._sharedUniforms.uGroundY.value =
      params && typeof params.groundY === 'number' ? params.groundY : this.root.position.y;

    // Subtle warm amber breathing pulse on glowing goggle slits
    this._mats.goggleGlowMat.emissiveIntensity = 3.3 + Math.sin(this._time * 2.1) * 0.24;

    // Ensure full rig world matrices are up to date for exact cloth anchors & capsule colliders
    this.root.updateWorldMatrix(true, true);

    if (!this._clothInitialized) {
      this.resetCloth();
      return;
    }

    const speed = params ? params.speed || 0 : 0;
    const speedNorm = Math.min(1.0, speed / 7.5);
    const lThigh = params ? params.leftThighPitch || 0 : 0;
    const rThigh = params ? params.rightThighPitch || 0 : 0;
    const turnRate = params ? params.turnRate || 0 : 0;
    const sliding = params ? Boolean(params.sliding) : false;

    const maxForwardLeg = Math.max(0, lThigh, rThigh);

    // 1. Secondary damped swing on knotted rope cord tail & weathered belt pouch
    const tailSwayX = 0.09 + maxForwardLeg * 0.45 + speedNorm * 0.26 + (sliding ? 0.24 : 0);
    for (let i = 0; i < this._ropeTailSegs.length; i++) {
      const seg = this._ropeTailSegs[i];
      const lag = i * 0.52;
      seg.rotation.x =
        tailSwayX * 0.42 + Math.sin(this._time * 2.5 - lag) * (0.035 + speedNorm * 0.055);
      seg.rotation.z =
        -0.06 + Math.cos(this._time * 2.1 - lag) * (0.03 + speedNorm * 0.04) - turnRate * 0.04;
    }

    // Damped pendulum spring on rear-left hip leather belt pouch
    const pouchTargetPitch =
      0.05 + speedNorm * 0.24 + Math.max(0, -lThigh) * 0.22 + (sliding ? 0.18 : 0);
    const pouchTargetRoll =
      -0.08 - Math.max(-0.35, Math.min(0.35, turnRate * 0.08)) + Math.sin(this._time * 2.6) * 0.018;
    const pStiff = 68.0;
    const pDamp = 9.5;
    this._pouchPitchVel += ((pouchTargetPitch - this._pouchPitch) * pStiff - this._pouchPitchVel * pDamp) * safeDt;
    this._pouchPitch = Math.max(-0.22, Math.min(0.58, this._pouchPitch + this._pouchPitchVel * safeDt));
    this._pouchRollVel += ((pouchTargetRoll - this._pouchRoll) * pStiff - this._pouchRollVel * pDamp) * safeDt;
    this._pouchRoll = Math.max(-0.45, Math.min(0.28, this._pouchRoll + this._pouchRollVel * safeDt));
    if (this.bones.beltPouch) {
      this.bones.beltPouch.rotation.x = this._pouchPitch;
      this.bones.beltPouch.rotation.z = this._pouchRoll;
    }

    // Sample shared world-space anatomical capsule colliders (torso, glute, thighs AND calves!)
    this.bones.pelvis.getWorldPosition(this._vPelvisWorld);
    this._vTorsoBot.copy(this._vPelvisWorld);
    this._vTorsoBot.y -= 0.04;
    this.bones.spineUpper.getWorldPosition(this._vTorsoTop);
    this._vTorsoTop.y += 0.12;
    this._vGlute.set(0, -0.04, 0.068).applyMatrix4(this.bones.pelvis.matrixWorld);

    this.bones.hipL.getWorldPosition(this._vHipL);
    this.bones.shinL.getWorldPosition(this._vKneeL);
    this.bones.footL.getWorldPosition(this._vAnkleL);
    this.bones.hipR.getWorldPosition(this._vHipR);
    this.bones.shinR.getWorldPosition(this._vKneeR);
    this.bones.footR.getWorldPosition(this._vAnkleR);

    // Desert ambient breeze & opposing airflow vector
    const windStr = params && params.windStrength !== undefined ? params.windStrength : 1.0;
    if (params && params.windDir) {
      this._vWind.copy(params.windDir);
    } else {
      this._vWind.set(0.76, 0, 0.65).normalize();
    }
    const baseWindMag =
      (2.15 + Math.sin(this._time * 1.65) * 0.42 + Math.sin(this._time * 2.85 + 1.1) * 0.18) *
      windStr;

    let charVx = 0;
    let charVy = 0;
    let charVz = 0;
    if (params && params.velocity) {
      charVx = params.velocity.x;
      charVy = params.velocity.y;
      charVz = params.velocity.z;
    }

    const getGroundHeight = params ? params.getGroundHeight : null;

    // =========================================================================
    // 2. HIGH-RES 11 x 14 AERODYNAMIC HEAVY WOOL CLOAK (3 substeps, 5 iters)
    // =========================================================================
    const COLS = this._clothCols;
    const ROWS = this._clothRows;
    const pos = this._clothPos;
    const prev = this._clothPrev;
    const norm = this._clothNorm;
    const invMass = this._clothInvMass;
    const restV = this._clothRestV;
    const restH = this._clothRestH;
    const restD1 = this._clothRestD1;
    const restD2 = this._clothRestD2;
    const restBendV = this._clothRestBendV;
    const restBendH = this._clothRestBendH;

    const spineMat = this.bones.spineUpper.matrixWorld;
    this._invRootMat.copy(this.root.matrixWorld).invert();

    const cloakSubsteps = 3;
    const subDt = safeDt / cloakSubsteps;
    const subDtSq = subDt * subDt;
    const invSubDt = 1.0 / subDt;
    // Frame-rate independent uniform isotropic damping (heavy wool, zero paper float!)
    const cloakDamp = Math.pow(0.968, subDt / 0.0166667);
    const gravityY = -22.2;
    const tWave1Base = this._time * 1.85;
    const tWave2Base = this._time * 3.15;
    const tTravelBase = this._time * (2.8 + speedNorm * 4.8);

    // Precompute world airflow vector (ambient wind minus character motion, capped softly)
    const airXBase = this._vWind.x * baseWindMag - charVx * 0.82;
    const airYBase = -charVy * 0.35;
    const airZBase = this._vWind.z * baseWindMag - charVz * 0.82;

    for (let step = 0; step < cloakSubsteps; step++) {
      // Pin row 0 directly to shoulder shawl anchors
      for (let c = 0; c < COLS; c++) {
        const a3 = c * 3;
        this._vA
          .set(
            this._clothAnchorLocal[a3],
            this._clothAnchorLocal[a3 + 1],
            this._clothAnchorLocal[a3 + 2]
          )
          .applyMatrix4(spineMat);
        pos[a3] = this._vA.x;
        pos[a3 + 1] = this._vA.y;
        pos[a3 + 2] = this._vA.z;
        prev[a3] = this._vA.x;
        prev[a3 + 1] = this._vA.y;
        prev[a3 + 2] = this._vA.z;
      }

      // Compute current world-space cloak vertex normals for true surface-normal aerodynamics
      this._computeCloakWorldNormals();

      for (let r = 1; r < ROWS; r++) {
        const vNorm = r / (ROWS - 1);
        const aeroWeight = 0.48 + vNorm * 0.82;

        for (let c = 0; c < COLS; c++) {
          const vi = r * COLS + c;
          const i3 = vi * 3;
          const x = pos[i3];
          const y = pos[i3 + 1];
          const z = pos[i3 + 2];

          let vx = (x - prev[i3]) * cloakDamp;
          let vy = (y - prev[i3 + 1]) * cloakDamp;
          let vz = (z - prev[i3 + 2]) * cloakDamp;

          // Anti-teleport impulse guard
          const velSq = vx * vx + vy * vy + vz * vz;
          if (velSq > 0.25) {
            const sc = 0.5 / Math.sqrt(velSq);
            vx *= sc;
            vy *= sc;
            vz *= sc;
          }

          prev[i3] = x;
          prev[i3 + 1] = y;
          prev[i3 + 2] = z;

          // Travelling organic S-curve desert gusts & vortex turbulence
          const wave1 = Math.sin(tWave1Base - vNorm * 4.5 + c * 0.42);
          const wave2 = Math.cos(tWave2Base - vNorm * 6.0 - c * 0.52);
          const travelWave = Math.sin(tTravelBase - vNorm * 6.8 + (c - 5) * 0.36);

          const gustScale = 1.0 + wave1 * 0.28 + wave2 * 0.14;
          const crossTurbulence =
            (wave1 * 0.55 + wave2 * 0.25 + travelWave * (0.45 + speedNorm * 1.4)) *
            (0.65 + speedNorm * 0.72) *
            vNorm;

          // Particle velocity in m/s
          const pvx = vx * invSubDt;
          const pvy = vy * invSubDt;
          const pvz = vz * invSubDt;

          // Relative local wind vector hitting this cloth patch
          const relX = airXBase * gustScale - this._vWind.z * crossTurbulence - pvx;
          const relY = airYBase + travelWave * speedNorm * vNorm * 0.85 - pvy;
          const relZ = airZBase * gustScale + this._vWind.x * crossTurbulence - pvz;

          // True surface-normal aerodynamic pressure F_aero = k * dot(vRel, n) * n + mild skin drag
          const nx = norm[i3];
          const ny = norm[i3 + 1];
          const nz = norm[i3 + 2];
          const vn = relX * nx + relY * ny + relZ * nz;
          const kAero = 1.85 * aeroWeight;
          const kTang = 0.62 * aeroWeight;

          let fx = nx * (vn * kAero) + relX * kTang;
          let fy = ny * (vn * kAero * 0.55) + relY * (kTang * 0.35);
          let fz = nz * (vn * kAero) + relZ * kTang;

          // Clamp aerodynamic acceleration cleanly so extreme sprints/jumps stay sculptural & stable
          const fMagSq = fx * fx + fy * fy + fz * fz;
          if (fMagSq > 196.0) {
            const sc = 14.0 / Math.sqrt(fMagSq);
            fx *= sc;
            fy *= sc;
            fz *= sc;
          }

          const invM = invMass[vi];
          pos[i3] = x + vx + fx * invM * subDtSq;
          pos[i3 + 1] = y + vy + (gravityY + fy * invM) * subDtSq;
          pos[i3 + 2] = z + vz + fz * invM * subDtSq;
        }
      }

      // 5 Constraint Relaxation Iterations: Structural V(1.0), H(0.90), Shear(0.22), 2-Hop Bend(0.14)
      for (let iter = 0; iter < 5; iter++) {
        for (let r = 0; r < ROWS - 1; r++) {
          for (let c = 0; c < COLS; c++) {
            this._solveConstraint(pos, invMass, r * COLS + c, (r + 1) * COLS + c, restV[r * COLS + c], 1.0);
          }
        }
        for (let r = 1; r < ROWS; r++) {
          for (let c = 0; c < COLS - 1; c++) {
            this._solveConstraint(pos, invMass, r * COLS + c, r * COLS + c + 1, restH[r * (COLS - 1) + c], 0.9);
          }
        }
        for (let r = 0; r < ROWS - 1; r++) {
          for (let c = 0; c < COLS - 1; c++) {
            const dIdx = r * (COLS - 1) + c;
            this._solveConstraint(pos, invMass, r * COLS + c, (r + 1) * COLS + c + 1, restD1[dIdx], 0.22);
            this._solveConstraint(pos, invMass, r * COLS + c + 1, (r + 1) * COLS + c, restD2[dIdx], 0.22);
          }
        }
        for (let r = 0; r < ROWS - 2; r++) {
          for (let c = 0; c < COLS; c++) {
            this._solveConstraint(pos, invMass, r * COLS + c, (r + 2) * COLS + c, restBendV[r * COLS + c], 0.14);
          }
        }
        for (let r = 1; r < ROWS; r++) {
          for (let c = 0; c < COLS - 2; c++) {
            this._solveConstraint(pos, invMass, r * COLS + c, r * COLS + c + 2, restBendH[r * (COLS - 2) + c], 0.14);
          }
        }
      }

      // Full-body capsule collision: torso, glutes, BOTH thighs AND upper calves + soft sand friction
      for (let r = 1; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const i3 = (r * COLS + c) * 3;
          this._resolveCapsule(pos, i3, this._vTorsoBot, this._vTorsoTop, 0.218);
          this._resolveCapsule(pos, i3, this._vGlute, this._vTorsoBot, 0.208);
          this._resolveCapsule(pos, i3, this._vHipL, this._vKneeL, 0.142);
          this._resolveCapsule(pos, i3, this._vHipR, this._vKneeR, 0.142);
          this._resolveCapsule(pos, i3, this._vKneeL, this._vAnkleL, 0.105);
          this._resolveCapsule(pos, i3, this._vKneeR, this._vAnkleR, 0.105);

          // Gentle back-plane guard so sharp 180-deg spins never wrap cloak through chest
          this._vB.set(pos[i3], pos[i3 + 1], pos[i3 + 2]).applyMatrix4(this._invRootMat);
          const minBackZ = 0.125;
          if (this._vB.z < minBackZ && Math.abs(this._vB.x) < 0.28 && this._vB.y > 0.34) {
            this._vB.z += (minBackZ - this._vB.z) * 0.72;
            this._vB.applyMatrix4(this.root.matrixWorld);
            pos[i3] = this._vB.x;
            pos[i3 + 1] = this._vB.y;
            pos[i3 + 2] = this._vB.z;
          }

          if (getGroundHeight) {
            const minY = getGroundHeight(pos[i3], pos[i3 + 2]) + 0.055;
            if (pos[i3 + 1] < minY) {
              pos[i3 + 1] = minY;
              prev[i3] += (pos[i3] - prev[i3]) * 0.38;
              prev[i3 + 2] += (pos[i3 + 2] - prev[i3 + 2]) * 0.38;
            }
          }
        }
      }
    }

    // =========================================================================
    // 3. LIVE WORLD-SPACE MINI-VERLET FOR ALL 4 SPLIT TUNIC COAT-TAIL PANELS
    //    (2 substeps, 3 constraint iterations, thigh + shin + hip + sand collisions!)
    // =========================================================================
    const skirtSubsteps = 2;
    const sDt = safeDt / skirtSubsteps;
    const sDtSq = sDt * sDt;
    const skirtDamp = Math.pow(0.955, sDt / 0.0166667);
    const skirtGravY = -24.0;

    for (let p = 0; p < this._skirtSims.length; p++) {
      const sim = this._skirtSims[p];
      const sCols = sim.cols;
      const sRows = sim.rows;
      const sPos = sim.pos;
      const sPrev = sim.prev;
      const sInvM = sim.invMass;
      const anchorMat = sim.anchor.matrixWorld;

      for (let step = 0; step < skirtSubsteps; step++) {
        // Pin row 0 to waist-belt anchor pivot
        for (let c = 0; c < sCols; c++) {
          const a3 = c * 3;
          this._vA
            .set(sim.anchorLocal[a3], sim.anchorLocal[a3 + 1], sim.anchorLocal[a3 + 2])
            .applyMatrix4(anchorMat);
          sPos[a3] = this._vA.x;
          sPos[a3 + 1] = this._vA.y;
          sPos[a3 + 2] = this._vA.z;
          sPrev[a3] = this._vA.x;
          sPrev[a3 + 1] = this._vA.y;
          sPrev[a3 + 2] = this._vA.z;
        }

        // Integrate free rows 1..sRows-1
        for (let r = 1; r < sRows; r++) {
          const vNorm = r / (sRows - 1);
          const windMul = (0.38 + vNorm * 0.68) * baseWindMag;
          for (let c = 0; c < sCols; c++) {
            const vi = r * sCols + c;
            const i3 = vi * 3;
            const x = sPos[i3];
            const y = sPos[i3 + 1];
            const z = sPos[i3 + 2];

            let vx = (x - sPrev[i3]) * skirtDamp;
            let vy = (y - sPrev[i3 + 1]) * skirtDamp;
            let vz = (z - sPrev[i3 + 2]) * skirtDamp;

            const vSq = vx * vx + vy * vy + vz * vz;
            if (vSq > 0.2) {
              const sc = 0.45 / Math.sqrt(vSq);
              vx *= sc;
              vy *= sc;
              vz *= sc;
            }

            sPrev[i3] = x;
            sPrev[i3 + 1] = y;
            sPrev[i3 + 2] = z;

            const flutter = Math.sin(this._time * (2.6 + speedNorm * 3.2) - vNorm * 4.2 + p * 1.7 + c * 0.6);
            const fx =
              this._vWind.x * windMul * (0.85 + flutter * 0.25) -
              charVx * (0.48 + vNorm * 0.55);
            const fz =
              this._vWind.z * windMul * (0.85 + flutter * 0.25) -
              charVz * (0.48 + vNorm * 0.55);

            const invM = sInvM[vi];
            sPos[i3] = x + vx + fx * invM * sDtSq;
            sPos[i3 + 1] = y + vy + skirtGravY * sDtSq;
            sPos[i3 + 2] = z + vz + fz * invM * sDtSq;
          }
        }

        // 3 Constraint iterations per substep
        for (let iter = 0; iter < 3; iter++) {
          for (let r = 0; r < sRows - 1; r++) {
            for (let c = 0; c < sCols; c++) {
              this._solveConstraint(sPos, sInvM, r * sCols + c, (r + 1) * sCols + c, sim.restV[r * sCols + c], 1.0);
            }
          }
          for (let r = 1; r < sRows; r++) {
            for (let c = 0; c < sCols - 1; c++) {
              this._solveConstraint(sPos, sInvM, r * sCols + c, r * sCols + c + 1, sim.restH[r * (sCols - 1) + c], 0.88);
            }
          }
          for (let r = 0; r < sRows - 1; r++) {
            for (let c = 0; c < sCols - 1; c++) {
              const dIdx = r * (sCols - 1) + c;
              this._solveConstraint(sPos, sInvM, r * sCols + c, (r + 1) * sCols + c + 1, sim.restD1[dIdx], 0.22);
              this._solveConstraint(sPos, sInvM, r * sCols + c + 1, (r + 1) * sCols + c, sim.restD2[dIdx], 0.22);
            }
          }
          for (let r = 0; r < sRows - 2; r++) {
            for (let c = 0; c < sCols; c++) {
              this._solveConstraint(sPos, sInvM, r * sCols + c, (r + 2) * sCols + c, sim.restBendV[r * sCols + c], 0.2);
            }
          }
        }

        // Full leg & hip capsule collision so split coat-tails billow & wrap dynamically over thighs and knees!
        for (let r = 1; r < sRows; r++) {
          for (let c = 0; c < sCols; c++) {
            const i3 = (r * sCols + c) * 3;
            this._resolveCapsule(sPos, i3, this._vPelvisWorld, this._vTorsoBot, 0.165);
            this._resolveCapsule(sPos, i3, this._vHipL, this._vKneeL, 0.116);
            this._resolveCapsule(sPos, i3, this._vHipR, this._vKneeR, 0.116);
            this._resolveCapsule(sPos, i3, this._vKneeL, this._vAnkleL, 0.095);
            this._resolveCapsule(sPos, i3, this._vKneeR, this._vAnkleR, 0.095);

            if (getGroundHeight) {
              const minY = getGroundHeight(sPos[i3], sPos[i3 + 2]) + 0.05;
              if (sPos[i3 + 1] < minY) {
                sPos[i3 + 1] = minY;
                sPrev[i3] += (sPos[i3] - sPrev[i3]) * 0.35;
                sPrev[i3 + 2] += (sPos[i3 + 2] - sPrev[i3 + 2]) * 0.35;
              }
            }
          }
        }
      }
    }

    this._writeAllClothToMeshes();
  }

  dispose() {
    for (const g of this._disposeGeos) g.dispose();
    for (const m of this._disposeMats) m.dispose();
    for (const t of this._disposeTextures) t.dispose();
    for (const ex of this._disposeExtras) ex.dispose();
    this._disposeGeos.length = 0;
    this._disposeMats.length = 0;
    this._disposeTextures.length = 0;
    this._disposeExtras.length = 0;
  }
}
