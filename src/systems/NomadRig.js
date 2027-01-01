import * as THREE from 'three';

/**
 * Custom WebGL2 weathered desert fabric shader enhancement on MeshStandardMaterial.
 * Preserves Three.js r170 lighting, PCFSoftShadowMap shadows, ACES tone mapping,
 * and Session 1 directional desert aerial perspective while adding:
 * - Procedural woven linen/wool micro-weave (zero external image textures)
 * - Soft directional grazing Fresnel / velvet cloth rim-light
 * - Optional double-sided muted rust-red inner lining via gl_FrontFacing
 * - Optional procedural tattered/ragged hem alpha cutout
 * - Height-based golden desert sand-dust weathering gradient
 *
 * @param {object} opts
 * @param {number} opts.color
 * @param {number} [opts.backColor]
 * @param {number} [opts.roughness]
 * @param {number} [opts.metalness]
 * @param {number} [opts.weaveScale]
 * @param {number} [opts.weaveStrength]
 * @param {number} [opts.rimStrength]
 * @param {number} [opts.dustStrength]
 * @param {number} [opts.dustHeight]
 * @param {boolean} [opts.doubleSide]
 * @param {boolean} [opts.tatter]
 * @param {boolean} [opts.vertexColors]
 * @param {object} sharedUniforms
 * @returns {THREE.MeshStandardMaterial}
 */
function createWeatheredFabricMaterial(opts, sharedUniforms) {
  const hasBackColor = opts.backColor !== undefined;
  const useVertexColors = Boolean(opts.vertexColors);
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color,
    roughness: opts.roughness ?? 0.9,
    metalness: opts.metalness ?? 0.02,
    vertexColors: useVertexColors,
    side: opts.doubleSide || hasBackColor ? THREE.DoubleSide : THREE.FrontSide,
  });

  if (opts.shadowDoubleSide) {
    mat.shadowSide = THREE.DoubleSide;
  }

  const backCol = new THREE.Color(hasBackColor ? opts.backColor : opts.color);
  const rimCol = new THREE.Color(opts.rimColor ?? 0xf0c27d);
  const dustCol = new THREE.Color(opts.dustColor ?? 0xcfa064);

  const localUniforms = {
    uBackColor: { value: backCol },
    uHasBackColor: { value: hasBackColor ? 1.0 : 0.0 },
    uWeaveScale: { value: opts.weaveScale ?? 48.0 },
    uWeaveStrength: { value: opts.weaveStrength ?? 0.16 },
    uRimColor: { value: rimCol },
    uRimStrength: { value: opts.rimStrength ?? 0.24 },
    uDustColor: { value: dustCol },
    uDustStrength: { value: opts.dustStrength ?? 0.45 },
    uDustHeight: { value: opts.dustHeight ?? 0.72 },
    uTatter: { value: opts.tatter ? 1.0 : 0.0 },
    uGroundY: sharedUniforms.uGroundY,
    uSunDir: sharedUniforms.uSunDir,
  };

  mat.userData.nomadUniforms = localUniforms;

  const cacheKey = `nomad-fabric-v2-${hasBackColor ? 'ds' : 'ss'}-${opts.tatter ? 'tat' : 'sol'}-${useVertexColors ? 'vc' : 'nvc'}`;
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
          float notch = sin(tx * 21.0 + 0.4) * 0.024
            + sin(tx * 47.0 - 1.3) * 0.017
            + cos(tx * 89.0 + 2.1) * 0.012
            + sin(tx * 163.0) * 0.006;
          float edgeWear = pow(abs(tx * 2.0 - 1.0), 3.0) * 0.028;
          float hemEdge = 0.94 + notch - edgeWear;
          if (vNomadUv.y > hemEdge) {
            discard;
          }
          float frayBand = smoothstep(hemEdge - 0.055, hemEdge, vNomadUv.y);
          diffuseColor.rgb *= mix(1.0, 0.78, frayBand);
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
        `// Soft grazing Fresnel velvet cloth rim-light tinted by warm desert sun
        vec3 nomadViewDir = normalize(vViewPosition);
        float nomadRim = pow(1.0 - clamp(abs(dot(normalize(normal), nomadViewDir)), 0.0, 1.0), 2.7);
        vec3 nomadWorldView = normalize(cameraPosition - vNomadWorldPos);
        float nomadSunSide = 0.42 + 0.58 * clamp(dot(nomadWorldView, -uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        outgoingLight += uRimColor * nomadRim * uRimStrength * nomadSunSide;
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
 * Sculpted lower desert cloth face-wrap (r = 0.104..0.108 around head core r = 0.098)
 * with diagonal pleated linen ridges baked continuously into the mesh — zero separate toruses.
 * Coordinates are in `head` local space centered on z = 0.004.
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

      // Layered diagonal wrapped desert linen bandage folds with crisp crease shading
      const diagPhase = v * 15.5 + sinT * 1.65;
      const pleatWave = Math.sin(diagPhase);
      const pleat = pleatWave * 0.0034 * ridgeEnv;
      // Sculpted nose-bridge crest right beneath the dark goggle band
      const noseBridgeLift = Math.pow(Math.max(0, cosT), 3.0) * 0.008 * v * v;

      const px = sinT * (cfg.rx + pleat);
      const pz = 0.003 - cosT * (cfg.rz + pleat);
      const py = cfg.y + noseBridgeLift;

      // Baked fold-valley ambient occlusion so diagonal linen wraps read crisply inside hood shadow
      const creaseShade = 0.86 + pleatWave * 0.16 * ridgeEnv - (1.0 - v) * 0.12;
      const frontHighlight = 0.94 + Math.max(0, cosT) * 0.08;
      const shade = THREE.MathUtils.clamp(creaseShade * frontHighlight, 0.62, 1.08);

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
 * Sculpted arched desert cowl hood ("Silent Wayfarer", r = 0.134..0.150) with an open,
 * crisp pointed front arch so the recessed dark visor and glowing amber goggle slits
 * gleam cleanly from front and 3/4 angles while maintaining >= 24mm air gap everywhere.
 * Coordinates are in `head` local space.
 * @returns {THREE.BufferGeometry}
 */
function createPointedHoodGeometry() {
  const segs = 32;
  const rings = [
    // Collar base nested cleanly inside the outer neck-cowl rim (shawl collar >= 0.150)
    { y: -0.056, z: 0.008, rx: 0.134, rz: 0.134, frontCut: 0.28, brow: 0.0, rearPt: 0.0, fold: 0.005 },
    { y: -0.004, z: 0.009, rx: 0.141, rz: 0.141, frontCut: 0.44, brow: 0.0, rearPt: 0.006, fold: 0.006 },
    // Cheek/jaw framing: wide enough for clear 3/4 view of layered face-wrap
    { y: 0.058, z: 0.01, rx: 0.146, rz: 0.146, frontCut: 0.51, brow: 0.004, rearPt: 0.014, fold: 0.007 },
    // Eye-level arched opening exposing glowing amber goggle slits unobstructed from front & 3/4
    { y: 0.126, z: 0.01, rx: 0.149, rz: 0.147, frontCut: 0.52, brow: 0.009, rearPt: 0.025, fold: 0.007 },
    // Sculpted arched peak brow clearing above the glowing eye band (zero brow occlusion!)
    { y: 0.194, z: 0.012, rx: 0.138, rz: 0.143, frontCut: 0.28, brow: 0.014, rearPt: 0.042, fold: 0.006 },
    // Sculpted desert crown ridge clearing inner skull by >= 32mm
    { y: 0.244, z: 0.028, rx: 0.106, rz: 0.134, frontCut: 0.0, brow: 0.008, rearPt: 0.058, fold: 0.005 },
    // Tapered nomad rear crown spine
    { y: 0.272, z: 0.064, rx: 0.064, rz: 0.095, frontCut: 0.0, brow: 0.0, rearPt: 0.066, fold: 0.004 },
    { y: 0.284, z: 0.11, rx: 0.028, rz: 0.048, frontCut: 0.0, brow: 0.0, rearPt: 0.048, fold: 0.002 },
    // Draped pointed rear crown tip
    { y: 0.274, z: 0.154, rx: 0.004, rz: 0.008, frontCut: 0.0, brow: 0.0, rearPt: 0.01, fold: 0.0 },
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
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const halfOpen = cfg.frontCut * Math.PI * 0.5;
      const theta = halfOpen + u * (Math.PI * 2.0 - halfOpen * 2.0);

      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta); // +1 front (-Z), -1 back (+Z)

      // Sculpted cloth folds radiating cleanly back from hood rim
      const foldWave =
        Math.sin(theta * 5.0 + v * 4.0) + Math.cos(theta * 3.0 - v * 2.8) * 0.55;
      const fold = foldWave * cfg.fold;

      const frontBrow = Math.pow(Math.max(0, cosT), 2.2) * cfg.brow;
      const rearSpine = Math.pow(Math.max(0, -cosT), 2.8) * cfg.rearPt;

      // Subtle rolled cloth hem lip along the front aperture edge (u near 0 or 1)
      const rimProx = Math.exp(-Math.pow(Math.min(u, 1.0 - u) / 0.09, 2.0)) * (cfg.frontCut > 0 ? 1.0 : 0.0);
      const rimThick = rimProx * 0.0045;

      const px = sinT * (cfg.rx + fold + rimThick);
      const pz = cfg.z - cosT * (cfg.rz + fold + frontBrow + rimThick) + rearSpine;
      // Subtle gothic/desert arch peak at the upper brow instead of drooping over eyes
      const browArchPeak =
        Math.pow(Math.max(0, cosT), 2.4) * (r === 4 ? 0.009 : r === 5 ? 0.006 : 0.0);
      const py = cfg.y + browArchPeak + rearSpine * 0.12;

      // Deepened vertex-color fold-valley AO + subtle sunlit top crown + weathered hem edge darkening
      const valleyShade = 0.87 + foldWave * 0.088;
      const crownLift = 0.92 + v * 0.13;
      const collarAO = 0.74 + THREE.MathUtils.smoothstep(v, 0.0, 0.24) * 0.26;
      const rimDark = 1.0 - rimProx * 0.15;
      const shade = THREE.MathUtils.clamp(valleyShade * crownLift * collarAO * rimDark, 0.56, 1.06);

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
 * Integrates the anatomical tapered chest/waist silhouette AND the overlapping diagonal
 * V-fold lapels + dark-umber seam shading directly into vertex positions and vertex colors
 * (zero separate intersecting BoxGeometry lapel slabs or chest sling toruses).
 *
 * Strictly clears inside the waist cummerbund (`sashMesh` rx=0.158, rz=0.128) at lower waist
 * (`rx=0.134..0.142, rz=0.104..0.110`) and strictly clears inside the shoulder shawl (`+14mm+`).
 * @returns {THREE.BufferGeometry}
 */
function createKimonoTorsoGeometry() {
  const segs = 36;
  const profile = [
    // Tucked inside waist cummerbund (pelvis y = 0.095..0.155 -> spineUpper y = -0.195..-0.135)
    { y: -0.195, rx: 0.132, rz: 0.102 },
    { y: -0.135, rx: 0.142, rz: 0.109 },
    // Lower ribs & mid-torso
    { y: -0.065, rx: 0.162, rz: 0.118 },
    { y: 0.005, rx: 0.18, rz: 0.126 },
    { y: 0.075, rx: 0.195, rz: 0.133 },
    // Upper athletic chest
    { y: 0.145, rx: 0.204, rz: 0.136 },
    { y: 0.205, rx: 0.184, rz: 0.124 },
    // Collar base inside neck cowl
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
    // Keep waist tuck strictly sleek inside sashMesh; ramp diagonal kimono relief across chest
    const reliefEnv =
      THREE.MathUtils.smoothstep(cfg.y, -0.13, -0.05) *
      THREE.MathUtils.smoothstep(cfg.y, 0.245, 0.175);

    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const theta = u * Math.PI * 2.0;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta); // +1 front (-Z), -1 back (+Z)

      let rx = cfg.rx;
      let rz = cfg.rz;
      let shadeR = 1.0;
      let shadeG = 1.0;
      let shadeB = 1.0;

      const frontMask = THREE.MathUtils.smoothstep(cosT, 0.05, 0.55) * reliefEnv;
      if (frontMask > 0.001) {
        const baseX = sinT * rx;
        // Left-over-right primary kimono crossover line from left shoulder (-X,+Y) to right waist (+X,-Y)
        const lineL = baseX + 0.54 * (cfg.y - 0.025);
        // Right-under-left secondary kimono edge from right shoulder (+X,+Y) to center-left
        const lineR = -baseX + 0.54 * (cfg.y - 0.025);

        // Smooth step elevation of the left-over-right outer cloth panel
        const leftPanelLift = THREE.MathUtils.smoothstep(lineL, 0.016, -0.022);
        // Sculpted rolled lapel hem band along primary crossover
        const primaryHem = Math.exp(-Math.pow((lineL + 0.004) / 0.02, 2.0));
        // Secondary under-lapel fold on upper right chest
        const rightExposed = THREE.MathUtils.smoothstep(lineL, -0.005, 0.028);
        const secondaryHem =
          rightExposed * Math.exp(-Math.pow((lineR + 0.004) / 0.02, 2.0));
        // Crisp recessed shadow crease directly under the overlapping lapel edge
        const seamTrough = Math.exp(-Math.pow((lineL - 0.014) / 0.011, 2.0));
        const innerVShadow =
          rightExposed * THREE.MathUtils.smoothstep(lineR, -0.012, 0.024);

        const radialRelief =
          frontMask *
          (leftPanelLift * 0.0115 +
            primaryHem * 0.0072 +
            secondaryHem * 0.0058 -
            seamTrough * 0.0052);

        rz += radialRelief;
        rx += radialRelief * 0.48;

        // Stronger woven contrast: sunlit overlapping fold, dark-umber stitched lapel trim, crisp under-shadow
        const trimBand = Math.min(1.0, (primaryHem * 0.98 + secondaryHem * 0.85) * frontMask);
        const shadowDip = Math.min(1.0, (seamTrough * 0.88 + innerVShadow * 0.5) * frontMask);
        const warmLift = leftPanelLift * 0.07 * frontMask;

        shadeR = (1.0 + warmLift) * (1.0 - trimBand * 0.44 - shadowDip * 0.39);
        shadeG = (1.0 + warmLift * 0.85) * (1.0 - trimBand * 0.48 - shadowDip * 0.42);
        shadeB = (1.0 + warmLift * 0.65) * (1.0 - trimBand * 0.52 - shadowDip * 0.45);
      }

      // Sculpted diagonal cloth gathering toward the cinched rope waist + deepened pleat AO
      const waistEnv =
        THREE.MathUtils.smoothstep(cfg.y, 0.08, -0.11) *
        THREE.MathUtils.smoothstep(cfg.y, -0.19, -0.125);
      const pleatWave = Math.sin(theta * 9.0 + cfg.y * 8.0);
      const waistPleat = pleatWave * 0.0056 * waistEnv;
      const pleatAO = 1.0 - (0.5 - 0.5 * pleatWave) * 0.27 * waistEnv;
      // Deeper under-shawl top shadow so chest tunic sits naturally beneath the shawl overhang
      const underShawlAO = 1.0 - THREE.MathUtils.smoothstep(cfg.y, 0.06, 0.19) * 0.29;

      const px = sinT * (rx + waistPleat);
      const pz = -cosT * (rz + waistPleat);

      const vi = r * cols + s;
      positions[vi * 3] = px;
      positions[vi * 3 + 1] = cfg.y;
      positions[vi * 3 + 2] = pz;

      colors[vi * 3] = THREE.MathUtils.clamp(shadeR * pleatAO * underShawlAO, 0.36, 1.06);
      colors[vi * 3 + 1] = THREE.MathUtils.clamp(shadeG * pleatAO * underShawlAO, 0.34, 1.04);
      colors[vi * 3 + 2] = THREE.MathUtils.clamp(shadeB * pleatAO * underShawlAO, 0.32, 1.02);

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
 * Unified, organically sculpted neck-cowl & asymmetric shoulder shawl in `spineUpper` local space.
 * Sculpted as ONE continuous BufferGeometry (zero separate colliding torus rings!):
 * - Upper rings (0..5) sculpt 3 distinct heavy wrapped desert scarf/cowl rolls clearing hood base >= 14mm.
 * - Mid/lower rings (6..11) drape organically with baked fold-valley AO and subtle terracotta-rust
 *   lower front-left lining accent matching the "Silent Wayfarer" concept silhouette.
 * - Side arm arches lift gracefully over the outer deltoids so arm swing never pokes through.
 * @returns {THREE.BufferGeometry}
 */
function createShoulderShawlGeometry() {
  const segs = 38;
  const rings = [
    // Continuous 3-tier sculpted neck-cowl scarf rolls (strictly outside hood collar r=0.134 by >= 15mm)
    { y: 0.286, rx: 0.15, rz: 0.149, zOff: 0.002, fold: 0.005, asym: 0.0, sideLift: 0.0, roll: 0.98 },
    { y: 0.272, rx: 0.184, rz: 0.172, zOff: 0.002, fold: 0.007, asym: 0.006, sideLift: 0.0, roll: 1.06 },
    { y: 0.254, rx: 0.16, rz: 0.153, zOff: 0.003, fold: 0.005, asym: 0.01, sideLift: 0.0, roll: 0.65 },
    { y: 0.232, rx: 0.218, rz: 0.18, zOff: 0.004, fold: 0.009, asym: 0.017, sideLift: 0.0, roll: 1.06 },
    { y: 0.212, rx: 0.202, rz: 0.166, zOff: 0.004, fold: 0.007, asym: 0.022, sideLift: 0.008, roll: 0.67 },
    { y: 0.19, rx: 0.274, rz: 0.186, zOff: 0.005, fold: 0.011, asym: 0.028, sideLift: 0.02, roll: 1.04 },
    // Broad heroic shoulder mantle crown covering athletic ±0.222 shoulder pivots cleanly
    { y: 0.154, rx: 0.3, rz: 0.19, zOff: 0.005, fold: 0.013, asym: 0.036, sideLift: 0.048, roll: 0.98 },
    // Draped mid-mantle sculpted diagonal folds tapering cleanly toward waist V-silhouette
    { y: 0.114, rx: 0.288, rz: 0.185, zOff: 0.005, fold: 0.014, asym: 0.048, sideLift: 0.078, roll: 0.91 },
    { y: 0.074, rx: 0.268, rz: 0.176, zOff: 0.005, fold: 0.012, asym: 0.058, sideLift: 0.104, roll: 0.87 },
    // Asymmetric lower hem: drapes lower across left chest & upper back, lifted cleanly over arms
    { y: 0.032, rx: 0.246, rz: 0.169, zOff: 0.006, fold: 0.01, asym: 0.068, sideLift: 0.13, roll: 0.81 },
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
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const ang = u * Math.PI * 2.0;
      const sinA = Math.sin(ang);
      const cosA = Math.cos(ang); // +1 front (-Z), -1 back (+Z)

      // Sculpted organic desert-wool pleats (positive-biased so inner clearance never shrinks)
      const waveA = Math.sin(ang * 4.0 + v * 4.2);
      const waveB = Math.cos(ang * 7.0 - v * 2.5);
      const drapeWave = (waveA * 0.5 + 0.5) * cfg.fold + (waveB * 0.5 + 0.5) * (cfg.fold * 0.42);

      // Tailored side capelet arch over both outer arms so arm swings stay 100% clip-free
      const sideArch = Math.pow(Math.abs(sinA), 2.5) * cfg.sideLift;

      // Asymmetric desert wrap drop (deeper on front-left chest and upper back)
      const asymDrop =
        (1.0 - Math.pow(Math.abs(sinA), 2.2)) *
        ((-sinA * 0.58 - cosA * 0.24) * cfg.asym - Math.max(0, -cosA) * cfg.asym * 0.22);

      const px = sinA * (cfg.rx + drapeWave);
      const pz = cfg.zOff - cosA * (cfg.rz + drapeWave * 0.82);
      const py = cfg.y + sideArch + asymDrop;

      // Deepened fold-valley AO across cowl creases & mantle pleats for bright noon sun readability
      const pleatShade = 0.85 + waveA * 0.1 + waveB * 0.05;
      const baseShade = THREE.MathUtils.clamp(cfg.roll * pleatShade, 0.54, 1.06);
      let cr = baseShade;
      let cg = baseShade * 0.99;
      let cb = baseShade * 0.96;

      // Subtle worn terracotta-rust inner edge peeking along lower front-left shawl hem (matches concept art!)
      const frontLeftMask =
        THREE.MathUtils.smoothstep(v, 0.72, 0.96) *
        THREE.MathUtils.smoothstep(cosA, 0.15, 0.75) *
        THREE.MathUtils.smoothstep(-sinA, -0.15, 0.55);
      if (frontLeftMask > 0.001) {
        cr = THREE.MathUtils.lerp(cr, 0.84, frontLeftMask * 0.88);
        cg = THREE.MathUtils.lerp(cg, 0.34, frontLeftMask * 0.88);
        cb = THREE.MathUtils.lerp(cb, 0.28, frontLeftMask * 0.88);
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
 * Builds a single sculpted curved tunic coat-tail panel (front, back, left, or right)
 * with tailored heavy-linen hang (+0.048m gentle flare instead of stiff cone flare),
 * organic vertical pleats, and baked fold-valley vertex-color AO so panels drape naturally.
 * @param {number} topWidth
 * @param {number} bottomWidth
 * @param {number} length
 * @param {number} curveRadius
 * @returns {THREE.BufferGeometry}
 */
function createTunicPanelGeometry(topWidth, bottomWidth, length, curveRadius) {
  const cols = 8;
  const rows = 10;
  const positions = new Float32Array(cols * rows * 3);
  const colors = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices = [];

  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const w = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.85));
    const y = -v * length;
    // Heavy weathered desert linen hang: gentle +0.048m drape (avoids stiff cardboard cone look)
    const flare = v * 0.036 + v * v * 0.012;
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const nx = u * 2.0 - 1.0; // -1..+1
      const pleatWave = Math.sin(u * Math.PI * 3.0) + Math.cos(u * Math.PI * 5.0) * 0.35;
      const pleat = pleatWave * 0.0085 * v;
      // Softly curl panel corners slightly inward along gravity line
      const edgeTuck = nx * nx * 0.008 * v;
      const rad = curveRadius + flare + pleat - edgeTuck;
      const arcAngle = (nx * w * 0.5) / rad;
      const px = Math.sin(arcAngle) * rad;
      const pz = -(Math.cos(arcAngle) * rad - curveRadius);

      // Baked fold-valley AO + shadowed waist tuck beneath braided rope belt + weathered darker hem
      const beltAO = 0.76 + THREE.MathUtils.smoothstep(v, 0.0, 0.22) * 0.24;
      const pleatAO = 0.9 + pleatWave * 0.08 * v;
      const hemWear = 1.0 - THREE.MathUtils.smoothstep(v, 0.76, 1.0) * 0.14;
      const shade = THREE.MathUtils.clamp(beltAO * pleatAO * hemWear, 0.58, 1.06);

      const vi = r * cols + c;
      positions[vi * 3] = px;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = pz;
      colors[vi * 3] = shade;
      colors[vi * 3 + 1] = shade * 0.98;
      colors[vi * 3 + 2] = shade * 0.95;
      uvs[vi * 2] = u;
      uvs[vi * 2 + 1] = v;
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, b, d, b, e, d);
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
      roughness: 0.38,
      metalness: 0.72,
    });
  const darkMetalMat =
    mats.darkMetalMat ||
    new THREE.MeshStandardMaterial({
      color: 0x3b2f24,
      roughness: 0.5,
      metalness: 0.65,
    });
  const leatherMat =
    mats.leatherMat ||
    new THREE.MeshStandardMaterial({
      color: 0x523722,
      roughness: 0.82,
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

  const bodyGeo = new THREE.CylinderGeometry(0.032, 0.028, 0.52, 14);
  disposeGeos.push(bodyGeo);
  const body = new THREE.Mesh(bodyGeo, bronzeMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const spikeGeo = new THREE.ConeGeometry(0.028, 0.26, 12);
  spikeGeo.rotateX(Math.PI);
  spikeGeo.translate(0, -0.39, 0);
  disposeGeos.push(spikeGeo);
  const spike = new THREE.Mesh(spikeGeo, darkMetalMat);
  spike.castShadow = true;
  group.add(spike);

  const gripGeo = new THREE.CylinderGeometry(0.0355, 0.034, 0.18, 12);
  gripGeo.translate(0, -0.05, 0);
  disposeGeos.push(gripGeo);
  const grip = new THREE.Mesh(gripGeo, leatherMat);
  grip.castShadow = true;
  group.add(grip);

  const ringOffsets = [0.11, 0.175];
  for (let i = 0; i < ringOffsets.length; i++) {
    const ringGeo = new THREE.TorusGeometry(0.0335, 0.0055, 8, 16);
    ringGeo.rotateX(Math.PI / 2);
    ringGeo.translate(0, ringOffsets[i], 0);
    disposeGeos.push(ringGeo);
    const ring = new THREE.Mesh(ringGeo, glowMat);
    group.add(ring);
  }

  const collarGeo = new THREE.CylinderGeometry(0.044, 0.038, 0.055, 12);
  collarGeo.translate(0, 0.245, 0);
  disposeGeos.push(collarGeo);
  const collar = new THREE.Mesh(collarGeo, darkMetalMat);
  collar.castShadow = true;
  group.add(collar);

  const capGroup = new THREE.Group();
  capGroup.position.set(0, 0.28, 0);
  group.add(capGroup);

  const pistonGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.11, 10);
  pistonGeo.translate(0, 0.055, 0);
  disposeGeos.push(pistonGeo);
  const piston = new THREE.Mesh(pistonGeo, darkMetalMat);
  piston.castShadow = true;
  capGroup.add(piston);

  const capGeo = new THREE.CylinderGeometry(0.052, 0.042, 0.075, 12);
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
 * @param {THREE.Material} bronzeMat
 * @param {THREE.Material} leatherMat
 * @param {THREE.Material} darkMetalMat
 * @param {Array<THREE.BufferGeometry>} disposeList
 * @returns {THREE.Group}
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
  // Rotate -PI/2 around Y so negative-X hook claw curves strictly toward -Z (forward out of fist!)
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
 * Reusable, standalone procedural Nomad character rig ("Silent Wayfarer", ~1.82m tall).
 *
 * Exposes clean bone/socket/IK hooks so this exact rig can drop directly into
 * on-foot exploration AND Leviathan riding sessions without refactoring:
 * - `root`: bottom-center ground pivot (`y = 0`, `-Z` forward, `+X` right)
 * - `bones`: `{ pelvis, spineLower, spineUpper, neck, head, shoulderL, shoulderR, upperArmL, upperArmR, forearmL, forearmR, handL, handR, hipL, hipR, thighL, thighR, shinL, shinR, footL, footR, skirtFront, skirtBack, skirtL, skirtR }`
 * - `sockets`: `{ leftHand, rightHand, backStake, beltHookL, beltHookR }`
 * - `ikConfig`: `{ thighLen, shinLen, footHeight, hipLocalL, hipLocalR, pelvisRestY }`
 * - `setPulseStakeState('BACK_MOUNTED' | 'IN_HAND' | 'PLANTED_IN_WORLD')`
 * - `setScaleHooksState('BELT_STOWED' | 'DUAL_HAND_READY')`
 * - `update(dt, motionParams)`: runs zero-GC heavy desert wool Verlet cloth sim (9x11, 2-hop bending),
 *   4-panel split skirt dynamics, rope tail swing & weathering shaders.
 */
export class NomadRig {
  /**
   * @param {{ sunDirection?: THREE.Vector3 }} [options]
   */
  constructor(options = {}) {
    this._disposeGeos = [];
    this._disposeMats = [];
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

    // Materials (sun-weathered "Silent Wayfarer" palette)
    this._mats = this._createMaterials();

    // Build full zero-clipping concentric anatomical + garment rig
    this._buildSkeletonAndMeshes();

    // Build heavy weathered desert wool 7 x 9 double-sided Verlet cloth cloak (zero-GC typed arrays)
    this._initCloakCloth();

    // Pre-allocated zero-GC scratch objects for update()
    this._vA = new THREE.Vector3();
    this._vB = new THREE.Vector3();
    this._vWind = new THREE.Vector3();
    this._vHipL = new THREE.Vector3();
    this._vKneeL = new THREE.Vector3();
    this._vHipR = new THREE.Vector3();
    this._vKneeR = new THREE.Vector3();
    this._vTorsoBot = new THREE.Vector3();
    this._vTorsoTop = new THREE.Vector3();
    this._vGlute = new THREE.Vector3();
    this._invRootMat = new THREE.Matrix4();
    this._clothInitialized = false;
    this._time = 0;

    // Initial equipment attachment
    this.setPulseStakeState('BACK_MOUNTED');
    this.setScaleHooksState('BELT_STOWED');
  }

  _createMaterials() {
    const u = this._sharedUniforms;

    // Heavy weathered warm sand-umber outer wool cloak with rich dried-terracotta inner lining (#632018)
    const cloakMat = createWeatheredFabricMaterial(
      {
        color: 0x6f5940,
        backColor: 0x632018,
        roughness: 0.93,
        weaveScale: 56.0,
        weaveStrength: 0.24,
        rimStrength: 0.18,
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
        weaveScale: 60.0,
        weaveStrength: 0.24,
        rimStrength: 0.16,
        dustStrength: 0.22,
        dustHeight: 0.55,
        doubleSide: true,
        tatter: false,
        vertexColors: true,
      },
      u
    );

    // Crossed kimono desert tunic torso (rich sun-baked desert khaki-linen #8c7355 + vertex-color V-fold shading)
    const torsoTunicMat = createWeatheredFabricMaterial(
      {
        color: 0x8c7355,
        roughness: 0.92,
        weaveScale: 58.0,
        weaveStrength: 0.23,
        rimStrength: 0.15,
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
        weaveScale: 58.0,
        weaveStrength: 0.23,
        rimStrength: 0.15,
        dustStrength: 0.38,
        dustHeight: 0.78,
        doubleSide: false,
        tatter: false,
      },
      u
    );

    // 4-panel split tunic coat-tails (sun-baked sandy-umber #7b6347 outer / #594633 inner + tattered hem)
    const skirtPanelMat = createWeatheredFabricMaterial(
      {
        color: 0x7b6347,
        backColor: 0x594633,
        roughness: 0.93,
        weaveScale: 54.0,
        weaveStrength: 0.24,
        rimStrength: 0.16,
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
        weaveScale: 50.0,
        weaveStrength: 0.19,
        rimStrength: 0.14,
        dustStrength: 0.56,
        dustHeight: 0.72,
      },
      u
    );

    // Forearm bracers, upper-arm pauldrons, shin puttees & waist cummerbund (dark worn leather #3e2b1d)
    const wrapMat = createWeatheredFabricMaterial(
      {
        color: 0x3e2b1d,
        roughness: 0.74,
        metalness: 0.05,
        weaveScale: 64.0,
        weaveStrength: 0.16,
        rimStrength: 0.15,
        dustStrength: 0.48,
        dustHeight: 0.62,
      },
      u
    );

    // Braided hemp rope sash (#664c31)
    const ropeMat = createWeatheredFabricMaterial(
      {
        color: 0x664c31,
        roughness: 0.93,
        weaveScale: 74.0,
        weaveStrength: 0.26,
        rimStrength: 0.14,
        dustStrength: 0.2,
        dustHeight: 0.5,
      },
      u
    );

    // Leather boots, gloves & weapon grips (dark oiled desert leather #2d1f15)
    const bootMat = createWeatheredFabricMaterial(
      {
        color: 0x2d1f15,
        roughness: 0.66,
        metalness: 0.08,
        weaveScale: 34.0,
        weaveStrength: 0.09,
        rimStrength: 0.14,
        dustStrength: 0.6,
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

    // Antique forged desert bronze (#9e7a47) for ScaleHooks, PulseStake & visor trim
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0x9e7a47,
      roughness: 0.38,
      metalness: 0.76,
    });

    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x2b2017,
      roughness: 0.48,
      metalness: 0.66,
    });

    // Unmistakable glowing warm amber goggle slits (#ffbe3b / #ffa818, toneMapped: false so ACES keeps crisp glow!)
    const goggleGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffd26a,
      emissive: 0xffa818,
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
    // 1. PELVIS, STRICT RADIAL WAIST TIERS & 4-PANEL SPLIT SKIRT
    //    Tier 1: hipCore (max rx=0.145, rz=0.118) & lower torso (rx=0.132..0.142, rz=0.102..0.109)
    //    Tier 2: sashMesh cummerbund (rx=0.162, rz=0.132, cinched mid rx=0.158, rz=0.129)
    //    Tier 3: rope1/rope2 braided belt (centerline rx=0.172, rz=0.142, tube 0.012)
    //    Tier 4: beltHookL/R sockets (x = +/-0.185)
    //    Tier 5: 4 split skirt panels anchored strictly at y=+0.02 below rope belt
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
    hipCoreGeo.scale(1.028, 1.0, 0.837); // max rx=0.1449, rz=0.1180
    geos.push(hipCoreGeo);
    const hipCore = new THREE.Mesh(hipCoreGeo, m.trouserMat);
    hipCore.castShadow = true;
    hipCore.receiveShadow = true;
    pelvis.add(hipCore);

    // Tier 2: Wide folded waist cummerbund (strictly outside hipCore AND lower torsoMesh!)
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
    sashGeo.scale(1.0, 1.0, 0.815); // rx=0.157..0.162, rz=0.128..0.132
    geos.push(sashGeo);
    const sashMesh = new THREE.Mesh(sashGeo, m.wrapMat);
    sashMesh.castShadow = true;
    sashMesh.receiveShadow = true;
    pelvis.add(sashMesh);

    // Tier 3: Double-wrapped braided hemp rope belt (rx=0.172, rz=0.142 — strictly outside sashMesh!)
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

    // Tier 5: 4-Panel Split Tunic Skirt anchored cleanly at y=+0.02 (below rope belt)
    // Narrower top widths + clean side slits + +0.07m natural outward flare -> zero corner or thigh clipping!
    const skirtFrontPivot = new THREE.Group();
    skirtFrontPivot.position.set(0, 0.02, -0.142);
    pelvis.add(skirtFrontPivot);
    const frontPanelGeo = createTunicPanelGeometry(0.19, 0.25, 0.54, 0.22);
    geos.push(frontPanelGeo);
    const frontPanel = new THREE.Mesh(frontPanelGeo, m.skirtPanelMat);
    frontPanel.castShadow = true;
    frontPanel.receiveShadow = true;
    skirtFrontPivot.add(frontPanel);
    this.bones.skirtFront = skirtFrontPivot;

    const skirtBackPivot = new THREE.Group();
    skirtBackPivot.position.set(0, 0.02, 0.142);
    skirtBackPivot.rotation.y = Math.PI;
    pelvis.add(skirtBackPivot);
    const backPanelGeo = createTunicPanelGeometry(0.19, 0.26, 0.58, 0.22);
    geos.push(backPanelGeo);
    const backPanel = new THREE.Mesh(backPanelGeo, m.skirtPanelMat);
    backPanel.castShadow = true;
    backPanel.receiveShadow = true;
    skirtBackPivot.add(backPanel);
    this.bones.skirtBack = skirtBackPivot;

    const skirtLPivot = new THREE.Group();
    skirtLPivot.position.set(-0.175, 0.02, 0.0);
    skirtLPivot.rotation.y = Math.PI * 0.5;
    pelvis.add(skirtLPivot);
    const sidePanelGeo = createTunicPanelGeometry(0.145, 0.205, 0.55, 0.2);
    geos.push(sidePanelGeo);
    const leftPanel = new THREE.Mesh(sidePanelGeo, m.skirtPanelMat);
    leftPanel.castShadow = true;
    leftPanel.receiveShadow = true;
    skirtLPivot.add(leftPanel);
    this.bones.skirtL = skirtLPivot;

    const skirtRPivot = new THREE.Group();
    skirtRPivot.position.set(0.175, 0.02, 0.0);
    skirtRPivot.rotation.y = -Math.PI * 0.5;
    pelvis.add(skirtRPivot);
    const rightPanel = new THREE.Mesh(sidePanelGeo, m.skirtPanelMat);
    rightPanel.castShadow = true;
    rightPanel.receiveShadow = true;
    skirtRPivot.add(rightPanel);
    this.bones.skirtR = skirtRPivot;

    // =========================================================================
    // 2. SPINE, SINGLE SCULPTED KIMONO TORSO, UNIFIED NECK-COWL & SHOULDER SHAWL
    //    (Zero intersecting BoxGeometry lapels, sling torus, or stacked cowl toruses!)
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

    // Single sculpted crossed-kimono desert tunic torso
    const torsoGeo = createKimonoTorsoGeometry();
    geos.push(torsoGeo);
    const torsoMesh = new THREE.Mesh(torsoGeo, m.torsoTunicMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    spineUpper.add(torsoMesh);

    // Unified organically sculpted neck-cowl & asymmetric shoulder shawl (+14mm clearance everywhere)
    const shawlGeo = createShoulderShawlGeometry();
    geos.push(shawlGeo);
    const shawlMesh = new THREE.Mesh(shawlGeo, m.shawlMat);
    shawlMesh.castShadow = true;
    shawlMesh.receiveShadow = true;
    spineUpper.add(shawlMesh);

    // Back socket for PulseStake: snug upper-back right-to-left diagonal cleanly seated against shawl/cloak
    const backStake = new THREE.Group();
    backStake.name = 'SocketBackStake';
    backStake.position.set(0.062, 0.162, 0.198);
    backStake.rotation.set(0.04, 0.06, -0.48);
    spineUpper.add(backStake);
    this.sockets.backStake = backStake;

    // =========================================================================
    // 3. NECK & HEAD — 4 CLEAN CONCENTRIC NON-INTERSECTING SHELLS
    //    Shell 1: Inner shadowed head core (r = 0.098, #140f0c)
    //    Shell 2: Sculpted layered diagonal linen face-wrap (r = 0.104..0.110)
    //    Shell 3: Recessed dark-leather/bronze eye visor + crisp glowing amber slits (r = 0.110..0.1155)
    //    Shell 4: Sculpted arched desert cowl hood (r = 0.134..0.150, open brow & 3/4 sightline!)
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

    // Shell 1: Inner shadowed head core (r = 0.098) + dark inner neck throat column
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

    // Shell 2: Sculpted layered cloth face-wrap (r = 0.104..0.110, clears core cleanly)
    const faceWrapGeo = createFaceWrapGeometry();
    geos.push(faceWrapGeo);
    const faceWrapMesh = new THREE.Mesh(faceWrapGeo, m.faceWrapMat);
    faceWrapMesh.castShadow = true;
    faceWrapMesh.receiveShadow = true;
    head.add(faceWrapMesh);

    // Shell 3: Recessed dark eye visor band + twin glowing amber slits clearly visible from front & 3/4!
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
    goggleStripMesh.castShadow = false;
    goggleStripMesh.receiveShadow = false;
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
    goggleBezelMesh.castShadow = false;
    goggleBezelMesh.receiveShadow = false;
    head.add(goggleBezelMesh);

    // Two crisp glowing amber horizontal goggle slits with subtle focused brow V slant (zero z-fighting!)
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
    slitL.castShadow = false;
    slitL.receiveShadow = false;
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
    slitR.castShadow = false;
    slitR.receiveShadow = false;
    head.add(slitR);

    // Shell 4: Outer sculpted arched desert cowl hood (r = 0.134..0.150, >= 24mm air gap & clear sightlines!)
    const hoodGeo = createPointedHoodGeometry();
    geos.push(hoodGeo);
    const hoodMesh = new THREE.Mesh(hoodGeo, m.shawlMat);
    hoodMesh.castShadow = true;
    hoodMesh.receiveShadow = true;
    head.add(hoodMesh);

    // =========================================================================
    // 4. ARMS: SLEEK SHOULDER JOINTS CLEAR OF SHAWL ARCH, LOWER UPPER-ARM PAULDRONS,
    //    TAPERED SLEEVES, LEATHER FOREARM BRACERS & GLOVED HANDS
    // =========================================================================
    const upperSleeveGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.305),
        new THREE.Vector2(0.052, -0.295),
        new THREE.Vector2(0.064, -0.255), // soft cloth gather over elbow
        new THREE.Vector2(0.059, -0.155),
        new THREE.Vector2(0.058, -0.045),
        new THREE.Vector2(0.054, 0.015), // stays cleanly inside shawl shoulder dome
        new THREE.Vector2(0.0, 0.036),
      ],
      14
    );
    geos.push(upperSleeveGeo);

    // Dark-umber upper-arm pauldron cuff seated cleanly BELOW the shawl hem (y = -0.036..-0.112)
    // Clears upperSleeve (0.058) by +9..11mm and never pokes through the shawl during +/-55 deg swings!
    const pauldronGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.064, -0.112),
        new THREE.Vector2(0.07, -0.102), // sculpted lower trim lip
        new THREE.Vector2(0.067, -0.088),
        new THREE.Vector2(0.07, -0.06),
        new THREE.Vector2(0.066, -0.036),
        new THREE.Vector2(0.059, -0.032),
      ],
      14
    );
    geos.push(pauldronGeo);

    // Helical cross-wrapped dark leather forearm bracer
    const forearmPts = [new THREE.Vector2(0.0, -0.272)];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const y = -0.266 + t * 0.302;
      const baseR = THREE.MathUtils.lerp(0.038, 0.053, Math.min(1, t * 1.1));
      const capTaper = t > 0.86 ? 1.0 - ((t - 0.86) / 0.14) * 0.3 : 1.0;
      const wrapRidge = Math.sin(t * Math.PI * 10.0) * 0.0038;
      forearmPts.push(new THREE.Vector2(baseR * capTaper + wrapRidge, y));
    }
    forearmPts.push(new THREE.Vector2(0.0, 0.045));
    const forearmGeo = new THREE.LatheGeometry(forearmPts, 12);
    geos.push(forearmGeo);

    // Sculpted, tapered, expressive gloved hand silhouette (replaces boxy cube while keeping exact grip pocket!)
    const palmGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.082),
        new THREE.Vector2(0.024, -0.078), // tapered knuckle ridge
        new THREE.Vector2(0.032, -0.055), // sculpted mid-palm
        new THREE.Vector2(0.031, -0.024), // heel of palm
        new THREE.Vector2(0.026, -0.002), // slim wrist cuff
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

      // Dark-umber upper-arm pauldron seated cleanly below shawl hem & outside sleeve
      const pauldronMesh = new THREE.Mesh(pauldronGeo, m.wrapMat);
      pauldronMesh.castShadow = true;
      pauldronMesh.receiveShadow = true;
      upperArm.add(pauldronMesh);

      const forearm = new THREE.Group();
      forearm.name = `Forearm${side}`;
      forearm.position.set(0, -0.285, 0);
      upperArm.add(forearm);
      this.bones[`forearm${side}`] = forearm;

      const bracerMesh = new THREE.Mesh(forearmGeo, m.wrapMat);
      bracerMesh.castShadow = true;
      bracerMesh.receiveShadow = true;
      forearm.add(bracerMesh);

      const hand = new THREE.Group();
      hand.name = `Hand${side}`;
      hand.position.set(0, -0.265, 0);
      forearm.add(hand);
      this.bones[`hand${side}`] = hand;

      const palm = new THREE.Mesh(palmGeo, m.bootMat);
      palm.castShadow = true;
      hand.add(palm);

      // Curled fingers wrapped snugly around the medial palm grip cavity for exact tool contact
      const fingers = new THREE.Mesh(fingerCurlGeo, m.bootMat);
      fingers.position.set(-sign * 0.008, 0.006, 0.004);
      fingers.castShadow = true;
      hand.add(fingers);

      const thumb = new THREE.Mesh(thumbGeo, m.bootMat);
      thumb.position.set(-sign * 0.022, -0.044, -0.028);
      thumb.rotation.z = sign * 0.32;
      hand.add(thumb);

      // Contact-rigged hand socket centered directly inside the closed gloved palm/finger grip pocket:
      // Rx(-PI/2) aligns socket +Y (handle axis) out the thumb side (hand -Z -> UP & FORWARD in guard)
      // and aligns socket -Z (curved hook blade) straight out past the knuckles (hand -Y -> FORWARD!)
      const handSocket = new THREE.Group();
      handSocket.name = side === 'L' ? 'SocketLeftHand' : 'SocketRightHand';
      handSocket.position.set(-sign * 0.011, -0.058, -0.008);
      handSocket.rotation.set(-Math.PI * 0.5, 0, 0);
      hand.add(handSocket);
      this.sockets[side === 'L' ? 'leftHand' : 'rightHand'] = handSocket;
    }

    // =========================================================================
    // 5. LEGS: SLIMMED PLEATED TROUSERS (max r = 0.088 -> |x| <= 0.190, |z| <= 0.095),
    //    SHIN PUTTEES & DESERT BOOTS (100% WATERTIGHT KNEES)
    // =========================================================================
    const thighPts = [
      new THREE.Vector2(0.0, -0.478),
      new THREE.Vector2(0.058, -0.468), // rounded bloused trouser cuff overlapping knee cleanly
      new THREE.Vector2(0.078, -0.425), // soft knee-gather pleat fold
      new THREE.Vector2(0.085, -0.32),
      new THREE.Vector2(0.088, -0.175), // strict max radius 0.088 -> |x| <= 0.190 at hipLocal=+/-0.102
      new THREE.Vector2(0.084, -0.04),
      new THREE.Vector2(0.068, 0.03),
      new THREE.Vector2(0.0, 0.055),
    ];
    const thighGeo = new THREE.LatheGeometry(thighPts, 16);
    geos.push(thighGeo);

    // Helically wrapped shin puttees (rounded dome tucked smoothly inside thigh cuff)
    const shinPts = [new THREE.Vector2(0.0, -0.435)];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const y = -0.428 + t * 0.495;
      const rBase = THREE.MathUtils.lerp(0.05, 0.068, Math.min(1, Math.pow(t, 0.6)));
      const topDome = t > 0.85 ? Math.cos(((t - 0.85) / 0.15) * Math.PI * 0.48) : 1.0;
      const putteeFold = Math.sin(t * Math.PI * 13.0) * 0.0038 * topDome;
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
   * Builds the heavy weathered desert wool 7 x 9 double-sided cloak with pre-allocated
   * typed arrays for zero-GC world-space Verlet simulation, including:
   * - Structural vertical & horizontal distance constraints
   * - Diagonal shear constraints
   * - 2-hop vertical & horizontal bending constraints (broad sculptural wool drapes)
   * - Per-row mass weighting (heavier hem pendulum momentum)
   */
  _initCloakCloth() {
    const COLS = 7;
    const ROWS = 9;
    const vertCount = COLS * ROWS;

    this._clothCols = COLS;
    this._clothRows = ROWS;
    this._clothVertCount = vertCount;

    // Pre-allocated typed arrays (strictly zero per-frame heap allocations!)
    this._clothPos = new Float32Array(vertCount * 3);
    this._clothPrev = new Float32Array(vertCount * 3);
    this._clothAnchorLocal = new Float32Array(COLS * 3);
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

    const restLength = 1.22;

    // Initial rest layout in spineUpper local space:
    // Row 0 anchored cleanly underneath the rear shoulder shawl lip (z >= 0.172 at center, curving naturally around shoulders)
    for (let r = 0; r < ROWS; r++) {
      const v = r / (ROWS - 1);
      const halfW = THREE.MathUtils.lerp(0.265, 0.62, Math.pow(v, 0.8));
      const rowMass = 1.0 + v * 0.45;
      for (let c = 0; c < COLS; c++) {
        const u = c / (COLS - 1);
        const nx = u * 2.0 - 1.0; // -1 (left) .. +1 (right)
        const asymLen = restLength * (1.05 - nx * 0.06);
        const shoulderArch = 0.176 - nx * nx * 0.044;
        const y = shoulderArch - v * asymLen;
        // Center anchored at z = 0.172 (>= 0.165, tucked cleanly beneath shawl rear lip z = 0.184 and inside backStake z = 0.215!)
        const cupZ =
          0.172 -
          nx * nx * 0.048 * (1.0 - v * 0.72) +
          v * 0.135;
        const x = nx * halfW - v * 0.045;

        const vi = r * COLS + c;
        localPositions[vi * 3] = x;
        localPositions[vi * 3 + 1] = y;
        localPositions[vi * 3 + 2] = cupZ;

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
    // 2-hop bending rest lengths (vertical & horizontal)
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

    // Double-sided winding: outward (+Z away from back) = front face (weathered khaki),
    // inward (-Z toward back, revealed on turns/drapes) = back face (dried terracotta)!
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
   * Syncs PulseStake visual mount state cleanly across back mount, hand grip, and world-planted states.
   * @param {'BACK_MOUNTED' | 'IN_HAND' | 'PLANTED_IN_WORLD'} state
   */
  setPulseStakeState(state) {
    this._pulseStakeState = state;
    const stake = this._pulseStakeRig.group;
    if (state === 'BACK_MOUNTED') {
      stake.visible = true;
      this.sockets.backStake.add(stake);
      // Nestled snugly diagonally across upper back: bronze thumper cap above right shoulder, tip toward lower-left
      stake.position.set(0, 0.085, 0);
      stake.rotation.set(0, 0, 0);
      stake.scale.set(1, 1, 1);
      this._pulseStakeRig.glowMat.emissiveIntensity = 0.55;
    } else if (state === 'IN_HAND') {
      stake.visible = true;
      this.sockets.rightHand.add(stake);
      // Leather grip (centered at y = -0.05 in stake local space) aligned dead-center in right fist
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
      // Leather handle (y=0) sits dead-center inside closed gloved palms; bronze claws curve cleanly forward & slightly outward!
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
   * Snaps cloth particles directly to current world-space rest pose (called on init & teleport/reset).
   */
  resetCloth() {
    this.root.updateWorldMatrix(true, true);
    const spineMat = this.bones.spineUpper.matrixWorld;
    const COLS = this._clothCols;
    const ROWS = this._clothRows;
    const restLen = 1.22;

    for (let r = 0; r < ROWS; r++) {
      const v = r / (ROWS - 1);
      const halfW = THREE.MathUtils.lerp(0.265, 0.62, Math.pow(v, 0.8));
      for (let c = 0; c < COLS; c++) {
        const u = c / (COLS - 1);
        const nx = u * 2.0 - 1.0;
        const asymLen = restLen * (1.05 - nx * 0.06);
        const shoulderArch = 0.176 - nx * nx * 0.044;
        const y = shoulderArch - v * asymLen;
        const cupZ = 0.172 - nx * nx * 0.048 * (1.0 - v * 0.72) + v * 0.135;
        const x = nx * halfW - v * 0.045;

        this._vA.set(x, y, cupZ).applyMatrix4(spineMat);
        const i3 = (r * COLS + c) * 3;
        this._clothPos[i3] = this._vA.x;
        this._clothPos[i3 + 1] = this._vA.y;
        this._clothPos[i3 + 2] = this._vA.z;
        this._clothPrev[i3] = this._vA.x;
        this._clothPrev[i3 + 1] = this._vA.y;
        this._clothPrev[i3 + 2] = this._vA.z;
      }
    }
    this._clothInitialized = true;
    this._writeClothToMesh();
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
   * Transforms simulated world-space cloak positions back into NomadRoot local space
   * and updates vertex normals in-place (zero heap allocations).
   */
  _writeClothToMesh() {
    this._invRootMat.copy(this.root.matrixWorld).invert();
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
  }

  /**
   * Zero-GC per-frame update of heavy desert wool Verlet cloak cloth (9x11, isotropic damping,
   * 2-hop bending constraints, mass weighting, natural aerodynamic drag), responsive 4-panel
   * split skirt clearance, rope belt tail swing, and weathering shader uniforms.
   *
   * @param {number} dt
   * @param {{
   *   windDir?: THREE.Vector3,
   *   windStrength?: number,
   *   velocity?: THREE.Vector3,
   *   speed?: number,
   *   turnRate?: number,
   *   sliding?: boolean,
   *   leftThighPitch?: number,
   *   rightThighPitch?: number,
   *   getGroundHeight?: (x: number, z: number) => number,
   *   groundY?: number
   * }} [params]
   */
  update(dt, params = null) {
    const safeDt = Math.min(0.033, Math.max(0.001, dt || 0.016));
    this._time += safeDt;

    // Sync weathering ground height uniform (zero GC)
    this._sharedUniforms.uGroundY.value =
      params && typeof params.groundY === 'number' ? params.groundY : this.root.position.y;

    // Subtle warm amber breathing pulse on glowing goggle slits
    this._mats.goggleGlowMat.emissiveIntensity = 3.25 + Math.sin(this._time * 2.1) * 0.25;

    // Ensure full rig world matrices are up to date for exact cloth anchors & capsule colliders
    this.root.updateWorldMatrix(true, true);

    if (!this._clothInitialized) {
      this.resetCloth();
      return;
    }

    // 1. Procedural 4-Panel Split Tunic Coat-Tails & Rope Tail (heavy linen drape, never stiff paddles!)
    const speed = params ? params.speed || 0 : 0;
    const speedNorm = Math.min(1.0, speed / 7.5);
    const lThigh = params ? params.leftThighPitch || 0 : 0;
    const rThigh = params ? params.rightThighPitch || 0 : 0;
    const sliding = params ? Boolean(params.sliding) : false;
    const windSway = Math.sin(this._time * 1.9) * 0.022 + Math.cos(this._time * 3.1) * 0.009;

    const maxForwardLeg = Math.max(0, lThigh, rThigh);
    const maxBackLeg = Math.max(0, -lThigh, -rThigh);
    const absL = Math.abs(lThigh);
    const absR = Math.abs(rThigh);

    // Weighted heavy-linen coat-tail clearance scaled to thigh pitch for sprint knee drive & jump tuck
    this.bones.skirtFront.rotation.x = Math.min(
      0.72,
      0.045 + maxForwardLeg * 0.68 + (sliding ? 0.24 : 0) + windSway * 0.45
    );
    this.bones.skirtBack.rotation.x = Math.min(
      0.68,
      0.045 + maxBackLeg * 0.66 + speedNorm * 0.16 + (sliding ? 0.22 : 0) + windSway * 0.7
    );
    this.bones.skirtL.rotation.x = Math.min(
      0.42,
      0.05 + absL * 0.34 + (sliding ? 0.18 : 0) + windSway * 0.45
    );
    this.bones.skirtR.rotation.x = Math.min(
      0.42,
      0.05 + absR * 0.34 + (sliding ? 0.18 : 0) - windSway * 0.45
    );

    // Weighted rope cord tail gentle swing (stays cleanly outside front-left skirt panel)
    const tailSwayX = 0.09 + maxForwardLeg * 0.45 + speedNorm * 0.26 + (sliding ? 0.24 : 0);
    for (let i = 0; i < this._ropeTailSegs.length; i++) {
      const seg = this._ropeTailSegs[i];
      const lag = i * 0.52;
      seg.rotation.x =
        tailSwayX * 0.42 + Math.sin(this._time * 2.5 - lag) * (0.035 + speedNorm * 0.05);
      seg.rotation.z =
        -0.06 + Math.cos(this._time * 2.1 - lag) * (0.03 + speedNorm * 0.04);
    }

    // 2. Heavy Desert Wool World-Space Zero-GC Verlet Cloth Simulation
    //    - 7 x 9 grid (63 verts), 2 substeps, 3 relaxation iterations (structural + shear + 2-hop bending)
    //    - Uniform isotropic air damping (0.968 on X, Y, Z equally — no parachute float!)
    //    - Strong heavy wool gravity (ay = -26.5) + row mass weighting (1.0 .. 1.45)
    //    - Subtle ambient desert breeze + natural quadratic aerodynamic drag (zero artificial trailLift!)
    const COLS = this._clothCols;
    const ROWS = this._clothRows;
    const pos = this._clothPos;
    const prev = this._clothPrev;
    const invMass = this._clothInvMass;
    const restV = this._clothRestV;
    const restH = this._clothRestH;
    const restD1 = this._clothRestD1;
    const restD2 = this._clothRestD2;
    const restBendV = this._clothRestBendV;
    const restBendH = this._clothRestBendH;

    const spineMat = this.bones.spineUpper.matrixWorld;
    this._invRootMat.copy(this.root.matrixWorld).invert();

    // Sample world capsule endpoints for torso, back/glute & thighs
    this.bones.pelvis.getWorldPosition(this._vTorsoBot);
    this._vTorsoBot.y -= 0.04;
    this.bones.spineUpper.getWorldPosition(this._vTorsoTop);
    this._vTorsoTop.y += 0.12;
    this._vGlute.set(0, -0.04, 0.068).applyMatrix4(this.bones.pelvis.matrixWorld);

    this.bones.hipL.getWorldPosition(this._vHipL);
    this.bones.shinL.getWorldPosition(this._vKneeL);
    this.bones.hipR.getWorldPosition(this._vHipR);
    this.bones.shinR.getWorldPosition(this._vKneeR);

    // Subtle desert breeze (baseWindMag ~ 1.15..1.95, slow deep wave frequencies 1.6 & 2.7 rad/s)
    const windStr = params && params.windStrength !== undefined ? params.windStrength : 1.0;
    if (params && params.windDir) {
      this._vWind.copy(params.windDir);
    } else {
      this._vWind.set(0.76, 0, 0.65).normalize();
    }
    const baseWindMag =
      (1.55 + Math.sin(this._time * 1.6) * 0.28 + Math.sin(this._time * 2.7 + 1.1) * 0.12) *
      windStr;

    // Mild quadratic aerodynamic drag opposing Nomad horizontal velocity (zero artificial upward lift!)
    let dragX = 0;
    let dragZ = 0;
    if (params && params.velocity) {
      const vxChar = params.velocity.x;
      const vzChar = params.velocity.z;
      const charSpeed = Math.hypot(vxChar, vzChar);
      if (charSpeed > 0.05) {
        const invSpd = 1.0 / charSpeed;
        // Softened quadratic aerodynamic drag (cap 9.8) so cloak curves gracefully instead of sticking straight out
        const rawDrag = 0.145 * charSpeed * charSpeed;
        const clampedDrag = rawDrag > 9.8 ? 9.8 : rawDrag;
        dragX = -vxChar * invSpd * clampedDrag;
        dragZ = -vzChar * invSpd * clampedDrag;
      }
    }

    const getGroundHeight = params ? params.getGroundHeight : null;

    const substeps = 2;
    const subDt = safeDt / substeps;
    const subDtSq = subDt * subDt;
    // Frame-rate independent uniform isotropic air damping (0.968 per 60Hz frame on X, Y, Z equally!)
    const damping = Math.pow(0.968, subDt / 0.0166667);
    const gravityY = -21.5; // Fluid heavy weathered desert wool weight
    const tWave1Base = this._time * 1.75;
    const tWave2Base = this._time * 3.05;
    const tTravelBase = this._time * (2.6 + speedNorm * 4.4);

    for (let step = 0; step < substeps; step++) {
      // Pin row 0 directly to exact world shoulder anchors tucked underneath rear shawl lip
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

      // Verlet integration for free rows (r = 1 .. ROWS-1)
      for (let r = 1; r < ROWS; r++) {
        const vNorm = r / (ROWS - 1);
        const breezeScale = 1.2 + vNorm * 1.35;
        const dragScale = 0.52 + vNorm * 0.62;

        for (let c = 0; c < COLS; c++) {
          const vi = r * COLS + c;
          const i3 = vi * 3;
          const x = pos[i3];
          const y = pos[i3 + 1];
          const z = pos[i3 + 2];

          // Uniform isotropic damping across all 3 axes
          let vx = (x - prev[i3]) * damping;
          let vy = (y - prev[i3 + 1]) * damping;
          let vz = (z - prev[i3 + 2]) * damping;

          // Safety anti-teleport impulse cap only (never clips normal gravity/jump motion)
          const velSq = vx * vx + vy * vy + vz * vz;
          if (velSq > 0.36) {
            const sc = 0.6 / Math.sqrt(velSq);
            vx *= sc;
            vy *= sc;
            vz *= sc;
          }

          prev[i3] = x;
          prev[i3 + 1] = y;
          prev[i3 + 2] = z;

          // Organic travelling S-curve billow waves proportional to speedNorm (eliminates stiff plank look!)
          const wave1 = Math.sin(tWave1Base - vNorm * 4.4 + c * 0.5);
          const wave2 = Math.cos(tWave2Base - vNorm * 5.8 - c * 0.6);
          const travelWave = Math.sin(tTravelBase - vNorm * 6.4 + (c - 3) * 0.44);
          const gust = (1.0 + wave1 * 0.24 + wave2 * 0.12) * baseWindMag * breezeScale;
          const crossBillow =
            (wave1 * 0.45 + wave2 * 0.22 + travelWave * (0.35 + speedNorm * 1.35)) *
            (0.6 + speedNorm * 0.75) *
            vNorm;
          const verticalBillow = travelWave * speedNorm * vNorm * 2.4;

          const invM = invMass[vi]; // Heavier lower rows retain fluid pendulum momentum
          const fx = this._vWind.x * gust - this._vWind.z * crossBillow + dragX * dragScale;
          const fz = this._vWind.z * gust + this._vWind.x * crossBillow + dragZ * dragScale;

          const ax = fx * invM;
          const ay = gravityY + verticalBillow * invM;
          const az = fz * invM;

          pos[i3] = x + vx + ax * subDtSq;
          pos[i3 + 1] = y + vy + ay * subDtSq;
          pos[i3 + 2] = z + vz + az * subDtSq;
        }
      }

      // 3 Constraint Relaxation Iterations per substep (locked 60 FPS budget):
      // Structural Vertical (1.0), Structural Horizontal (0.88), Shear (0.24), 2-Hop Bending (0.16)
      for (let iter = 0; iter < 3; iter++) {
        // 1. Structural Vertical (stiffness = 1.0)
        for (let r = 0; r < ROWS - 1; r++) {
          for (let c = 0; c < COLS; c++) {
            this._solveConstraint(
              pos,
              invMass,
              r * COLS + c,
              (r + 1) * COLS + c,
              restV[r * COLS + c],
              1.0
            );
          }
        }

        // 2. Structural Horizontal (stiffness = 0.88, r >= 1)
        for (let r = 1; r < ROWS; r++) {
          for (let c = 0; c < COLS - 1; c++) {
            this._solveConstraint(
              pos,
              invMass,
              r * COLS + c,
              r * COLS + c + 1,
              restH[r * (COLS - 1) + c],
              0.88
            );
          }
        }

        // 3. Shear Diagonals (stiffness = 0.24) — fluid diagonal folds during Drift-Step & turns
        for (let r = 0; r < ROWS - 1; r++) {
          for (let c = 0; c < COLS - 1; c++) {
            const dIdx = r * (COLS - 1) + c;
            this._solveConstraint(
              pos,
              invMass,
              r * COLS + c,
              (r + 1) * COLS + c + 1,
              restD1[dIdx],
              0.24
            );
            this._solveConstraint(
              pos,
              invMass,
              r * COLS + c + 1,
              (r + 1) * COLS + c,
              restD2[dIdx],
              0.24
            );
          }
        }

        // 4. 2-Hop Bending Constraints (stiffness = 0.16) — broad flowing S-curve wool drapes
        for (let r = 0; r < ROWS - 2; r++) {
          for (let c = 0; c < COLS; c++) {
            this._solveConstraint(
              pos,
              invMass,
              r * COLS + c,
              (r + 2) * COLS + c,
              restBendV[r * COLS + c],
              0.16
            );
          }
        }
        for (let r = 1; r < ROWS; r++) {
          for (let c = 0; c < COLS - 2; c++) {
            this._solveConstraint(
              pos,
              invMass,
              r * COLS + c,
              r * COLS + c + 2,
              restBendH[r * (COLS - 2) + c],
              0.16
            );
          }
        }
      }

      // Smooth torso/glute/thigh capsule colliders + soft sand ground clearance (no hard flat shelf creases!)
      for (let r = 1; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const i3 = (r * COLS + c) * 3;

          this._resolveCapsule(pos, i3, this._vTorsoBot, this._vTorsoTop, 0.215);
          this._resolveCapsule(pos, i3, this._vGlute, this._vTorsoBot, 0.205);
          this._resolveCapsule(pos, i3, this._vHipL, this._vKneeL, 0.138);
          this._resolveCapsule(pos, i3, this._vHipR, this._vKneeR, 0.138);

          // Gentle back-plane guard so sharp 180-deg spins never wrap the cloak through the chest
          this._vB.set(pos[i3], pos[i3 + 1], pos[i3 + 2]).applyMatrix4(this._invRootMat);
          const minBackZ = 0.125;
          if (this._vB.z < minBackZ && Math.abs(this._vB.x) < 0.27 && this._vB.y > 0.35) {
            this._vB.z += (minBackZ - this._vB.z) * 0.72;
            this._vB.applyMatrix4(this.root.matrixWorld);
            pos[i3] = this._vB.x;
            pos[i3 + 1] = this._vB.y;
            pos[i3 + 2] = this._vB.z;
          }

          if (getGroundHeight) {
            const minY = getGroundHeight(pos[i3], pos[i3 + 2]) + 0.06;
            if (pos[i3 + 1] < minY) {
              pos[i3 + 1] = minY;
              // Soft ground sand friction slows hem sliding on contact
              prev[i3] += (pos[i3] - prev[i3]) * 0.35;
              prev[i3 + 2] += (pos[i3 + 2] - prev[i3 + 2]) * 0.35;
            }
          }
        }
      }
    }

    this._writeClothToMesh();
  }

  dispose() {
    for (const g of this._disposeGeos) g.dispose();
    for (const m of this._disposeMats) m.dispose();
    for (const ex of this._disposeExtras) ex.dispose();
    this._disposeGeos.length = 0;
    this._disposeMats.length = 0;
    this._disposeExtras.length = 0;
  }
}
