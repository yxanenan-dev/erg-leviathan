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
 * @param {object} sharedUniforms
 * @returns {THREE.MeshStandardMaterial}
 */
function createWeatheredFabricMaterial(opts, sharedUniforms) {
  const hasBackColor = opts.backColor !== undefined;
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color,
    roughness: opts.roughness ?? 0.9,
    metalness: opts.metalness ?? 0.02,
    side: opts.doubleSide || hasBackColor ? THREE.DoubleSide : THREE.FrontSide,
  });

  if (opts.doubleSide || hasBackColor) {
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

  const cacheKey = `nomad-fabric-v1-${hasBackColor ? 'ds' : 'ss'}-${opts.tatter ? 'tat' : 'sol'}`;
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
          float notch = sin(tx * 21.0 + 0.4) * 0.026
            + sin(tx * 47.0 - 1.3) * 0.019
            + cos(tx * 89.0 + 2.1) * 0.013
            + sin(tx * 163.0) * 0.007;
          // Slightly deeper jagged weathering near corners
          float edgeWear = pow(abs(tx * 2.0 - 1.0), 3.0) * 0.032;
          float hemEdge = 0.935 + notch - edgeWear;
          if (vNomadUv.y > hemEdge) {
            discard;
          }
          float frayBand = smoothstep(hemEdge - 0.06, hemEdge, vNomadUv.y);
          diffuseColor.rgb *= mix(1.0, 0.78, frayBand);
        }

        if (uHasBackColor > 0.5 && !gl_FrontFacing) {
          diffuseColor.rgb = uBackColor;
        }

        // Procedural woven desert linen / wool micro-weave (warp/weft + slub)
        vec2 wUv = vNomadUv * uWeaveScale;
        float warp = sin(wUv.x * 6.2831853) * 0.5 + 0.5;
        float weft = sin(wUv.y * 6.2831853) * 0.5 + 0.5;
        float parity = step(0.5, fract((floor(wUv.x) + floor(wUv.y)) * 0.5));
        float weave = mix(warp, weft, parity);
        float slub = sin(wUv.x * 0.37 + sin(wUv.y * 0.29) * 2.2) * 0.5 + 0.5;
        float threadMod = (weave - 0.5) * uWeaveStrength + (slub - 0.5) * (uWeaveStrength * 0.5);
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
 * Builds the iconic deep pointed cowled desert hood ("Silent Wayfarer").
 * Sculpted multi-ring BufferGeometry lofted organically from the collar up over the
 * cranium, projecting forward into a sharp shadowed brow peak and trailing into a
 * pointed rear cowl tip.
 * @returns {THREE.BufferGeometry}
 */
function createPointedHoodGeometry() {
  const segs = 28;
  // Each profile slice goes from front-brow opening around the crown to rear tail
  // Parameterized by s in [0..1] along the front-to-back spine curve of the cowl
  const rings = [
    // { y, zOffset, rx, rz, browDip, foldAmp }
    // Collar base resting into the shoulder shawl
    { y: -0.055, z: 0.015, rx: 0.148, rz: 0.155, frontCut: 0.16, peak: 0.0, fold: 0.01 },
    { y: 0.015, z: 0.018, rx: 0.146, rz: 0.158, frontCut: 0.34, peak: 0.0, fold: 0.009 },
    // Mid-head enveloping cowl cheeks framing face-wrap cleanly
    { y: 0.085, z: 0.014, rx: 0.146, rz: 0.168, frontCut: 0.42, peak: 0.01, fold: 0.008 },
    // Eye-level recessed frame exposing glowing amber slits under brow shadow
    { y: 0.152, z: 0.006, rx: 0.144, rz: 0.18, frontCut: 0.36, peak: 0.032, fold: 0.007 },
    // Deep overhanging pointed brow & sculpted upper crown
    { y: 0.215, z: -0.014, rx: 0.132, rz: 0.195, frontCut: 0.06, peak: 0.058, fold: 0.006 },
    { y: 0.268, z: 0.006, rx: 0.098, rz: 0.172, frontCut: 0.0, peak: 0.064, fold: 0.005 },
    // Sweeping pointed hood apex leaning slightly back
    { y: 0.305, z: 0.055, rx: 0.052, rz: 0.115, frontCut: 0.0, peak: 0.036, fold: 0.003 },
    { y: 0.326, z: 0.115, rx: 0.022, rz: 0.055, frontCut: 0.0, peak: 0.012, fold: 0.002 },
    // Draped pointed rear tail tip
    { y: 0.318, z: 0.168, rx: 0.004, rz: 0.01, frontCut: 0.0, peak: 0.0, fold: 0.0 },
  ];

  const ringCount = rings.length;
  const cols = segs + 1;
  const positions = new Float32Array(ringCount * cols * 3);
  const uvs = new Float32Array(ringCount * cols * 2);
  const indices = [];

  for (let r = 0; r < ringCount; r++) {
    const cfg = rings[r];
    const v = r / (ringCount - 1);
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      // Angle around Y: 0 is front (-Z), PI is back (+Z), open arc on front face for lower rings
      const halfOpen = cfg.frontCut * Math.PI * 0.52;
      const theta = halfOpen + u * (Math.PI * 2.0 - halfOpen * 2.0);

      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta); // +1 at front (-Z), -1 at back (+Z)

      // Sculpted organic cloth folds
      const fold = Math.sin(theta * 5.0 + v * 4.2) * cfg.fold + Math.cos(theta * 3.0 - v * 3.0) * (cfg.fold * 0.65);

      // Sharp central brow peak ridge at front (-Z)
      const frontPeak = Math.pow(Math.max(0, cosT), 3.0) * cfg.peak;
      // Subtle rear spine ridge
      const rearCrease = Math.pow(Math.max(0, -cosT), 4.0) * 0.024 * (1.0 - v * 0.35);

      const px = sinT * (cfg.rx + fold);
      const pz = cfg.z - cosT * (cfg.rz + fold + frontPeak + rearCrease);
      // Slight hooded dip over forehead center
      const browDrop = Math.pow(Math.max(0, cosT), 2.2) * (r === 4 ? -0.022 : r === 3 ? -0.012 : 0.0);
      const py = cfg.y + browDrop + frontPeak * 0.25;

      const vi = r * cols + s;
      positions[vi * 3] = px;
      positions[vi * 3 + 1] = py;
      positions[vi * 3 + 2] = pz;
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
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the draped asymmetric folded desert shoulder shawl that wraps smoothly
 * from the hood collar across the shoulders and upper chest (eliminating any cone look
 * or exposed shoulder spheres).
 * @returns {THREE.BufferGeometry}
 */
function createShoulderShawlGeometry() {
  const segs = 32;
  const rings = [
    // Neck collar tucked neatly under the hood base
    { y: 0.255, rx: 0.135, rz: 0.135, zOff: 0.01, fold: 0.008, asym: 0.0 },
    { y: 0.228, rx: 0.185, rz: 0.155, zOff: 0.01, fold: 0.014, asym: 0.01 },
    // Rounded deltoid shoulder cap (smoothly covers shoulder pivots)
    { y: 0.192, rx: 0.245, rz: 0.175, zOff: 0.008, fold: 0.016, asym: 0.022 },
    { y: 0.145, rx: 0.278, rz: 0.185, zOff: 0.006, fold: 0.019, asym: 0.032 },
    // Draped mid-mantle horizontal fold ridge
    { y: 0.095, rx: 0.282, rz: 0.188, zOff: 0.005, fold: 0.022, asym: 0.044 },
    { y: 0.052, rx: 0.268, rz: 0.182, zOff: 0.004, fold: 0.018, asym: 0.056 },
    // Asymmetric sweeping lower hem (drapes diagonally lower over left chest & upper back)
    { y: 0.005, rx: 0.255, rz: 0.175, zOff: 0.005, fold: 0.016, asym: 0.072 },
  ];

  const ringCount = rings.length;
  const cols = segs + 1;
  const positions = new Float32Array(ringCount * cols * 3);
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

      // Layered shawl drapery pleats & diagonal wrap crease
      const drapeWave =
        Math.sin(ang * 4.0 + v * 3.6) * cfg.fold +
        Math.cos(ang * 7.0 - v * 2.2) * (cfg.fold * 0.45);
      // Asymmetric sweeping lower edge (lower on left side -X and back +Z, higher over right arm +X)
      const asymDrop = (-sinA * 0.65 - cosA * 0.35) * cfg.asym - Math.max(0, sinA) * cfg.asym * 0.45;
      // Layered horizontal fold puffing
      const pleatBulge = Math.sin(v * Math.PI * 3.0) * 0.012;

      const px = sinA * (cfg.rx + drapeWave + pleatBulge);
      const pz = cfg.zOff - cosA * (cfg.rz + drapeWave * 0.75 + pleatBulge);
      const py = cfg.y + asymDrop - Math.abs(sinA) * 0.028 * v;

      const vi = r * cols + s;
      positions[vi * 3] = px;
      positions[vi * 3 + 1] = py;
      positions[vi * 3 + 2] = pz;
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
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a single sculpted curved tunic skirt panel (front, back, left, or right)
 * with subtle vertical pleats and natural outward flare so legs swing cleanly through splits.
 * @param {number} topWidth
 * @param {number} bottomWidth
 * @param {number} length
 * @param {number} curveRadius
 * @returns {THREE.BufferGeometry}
 */
function createTunicPanelGeometry(topWidth, bottomWidth, length, curveRadius) {
  const cols = 7;
  const rows = 9;
  const positions = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices = [];

  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const w = THREE.MathUtils.lerp(topWidth, bottomWidth, Math.pow(v, 0.85));
    const y = -v * length;
    const flare = v * 0.042 + v * v * 0.025;
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const nx = u * 2.0 - 1.0; // -1..+1
      const arcAngle = (nx * w * 0.5) / curveRadius;
      const pleat = Math.sin(u * Math.PI * 3.0) * 0.008 * v;
      const rad = curveRadius + flare + pleat;
      const px = Math.sin(arcAngle) * rad;
      const pz = -(Math.cos(arcAngle) * rad - curveRadius);
      const vi = r * cols + c;
      positions[vi * 3] = px;
      positions[vi * 3 + 1] = y;
      positions[vi * 3 + 2] = pz;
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
      indices.push(a, d, b, b, d, e);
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
 * Builds a multi-strand twisted braided rope belt circling the waist.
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
    // Outward radial unit approx
    const nx = Math.cos(t);
    const nz = Math.sin(t);
    const twistPhase = u * Math.PI * 26.0;

    for (let j = 0; j <= radial; j++) {
      const v = j / radial;
      const a = v * Math.PI * 2.0;
      const braidRidge = 1.0 + 0.24 * Math.sin(a * 3.0 + twistPhase);
      const r = tubeRadius * braidRidge;
      const out = Math.cos(a) * r;
      const up = Math.sin(a) * r;

      const vi = i * (radial + 1) + j;
      positions[vi * 3] = cx + nx * out;
      positions[vi * 3 + 1] = up + Math.sin(t * 2.0) * 0.008;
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

  // Sculpted upper vamp + ankle cuff
  const cuffGeo = new THREE.CylinderGeometry(0.056, 0.062, 0.085, 12);
  cuffGeo.translate(0, -0.025, 0.012);
  disposeList.push(cuffGeo);
  const cuff = new THREE.Mesh(cuffGeo, wrapMat);
  cuff.castShadow = true;
  cuff.receiveShadow = true;
  g.add(cuff);

  // Mid-foot & sculpted rounded toe box (elongated capsule-like shape via Lathe + stretch)
  const footGeo = new THREE.CapsuleGeometry(0.048, 0.145, 6, 12);
  footGeo.rotateX(Math.PI / 2);
  footGeo.scale(1.06, 0.78, 1.0);
  footGeo.translate(0, -0.056, -0.042);
  disposeList.push(footGeo);
  const foot = new THREE.Mesh(footGeo, bootMat);
  foot.castShadow = true;
  foot.receiveShadow = true;
  g.add(foot);

  // Reinforced beveled dune-sliding sole (bottom cleanly at y = -0.095)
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

  // Crossed leather strap over instep
  const strapGeo = new THREE.TorusGeometry(0.052, 0.009, 6, 14);
  strapGeo.scale(1.04, 0.85, 1.0);
  strapGeo.rotateX(0.32);
  strapGeo.translate(0, -0.042, -0.028);
  disposeList.push(strapGeo);
  const strap = new THREE.Mesh(strapGeo, wrapMat);
  strap.castShadow = true;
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

  // Main bronze cylindrical housing
  const bodyGeo = new THREE.CylinderGeometry(0.032, 0.028, 0.52, 14);
  disposeGeos.push(bodyGeo);
  const body = new THREE.Mesh(bodyGeo, bronzeMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Tapered sand-auger spike
  const spikeGeo = new THREE.ConeGeometry(0.028, 0.26, 12);
  spikeGeo.rotateX(Math.PI);
  spikeGeo.translate(0, -0.39, 0);
  disposeGeos.push(spikeGeo);
  const spike = new THREE.Mesh(spikeGeo, darkMetalMat);
  spike.castShadow = true;
  group.add(spike);

  // Leather hand grip wrap around lower-mid shaft
  const gripGeo = new THREE.CylinderGeometry(0.0355, 0.034, 0.18, 12);
  gripGeo.translate(0, -0.05, 0);
  disposeGeos.push(gripGeo);
  const grip = new THREE.Mesh(gripGeo, leatherMat);
  grip.castShadow = true;
  group.add(grip);

  // Recessed glowing amber resonance rings (pulse brightly when planted!)
  const ringOffsets = [0.11, 0.175];
  for (let i = 0; i < ringOffsets.length; i++) {
    const ringGeo = new THREE.TorusGeometry(0.0335, 0.0055, 8, 16);
    ringGeo.rotateX(Math.PI / 2);
    ringGeo.translate(0, ringOffsets[i], 0);
    disposeGeos.push(ringGeo);
    const ring = new THREE.Mesh(ringGeo, glowMat);
    group.add(ring);
  }

  // Flanged bronze collar
  const collarGeo = new THREE.CylinderGeometry(0.044, 0.038, 0.055, 12);
  collarGeo.translate(0, 0.245, 0);
  disposeGeos.push(collarGeo);
  const collar = new THREE.Mesh(collarGeo, darkMetalMat);
  collar.castShadow = true;
  group.add(collar);

  // Animated mechanical piston thumper head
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

  // Wrapped leather grip handle
  const handleGeo = new THREE.CylinderGeometry(0.016, 0.018, 0.16, 10);
  disposeList.push(handleGeo);
  const handle = new THREE.Mesh(handleGeo, leatherMat);
  handle.castShadow = true;
  g.add(handle);

  // Bronze knuckle guard ring & pommel
  const pommelGeo = new THREE.CylinderGeometry(0.022, 0.018, 0.032, 10);
  pommelGeo.translate(0, -0.088, 0);
  disposeList.push(pommelGeo);
  const pommel = new THREE.Mesh(pommelGeo, bronzeMat);
  pommel.castShadow = true;
  g.add(pommel);

  const guardGeo = new THREE.CylinderGeometry(0.028, 0.022, 0.026, 10);
  guardGeo.translate(0, 0.086, 0);
  disposeList.push(guardGeo);
  const guard = new THREE.Mesh(guardGeo, darkMetalMat);
  guard.castShadow = true;
  g.add(guard);

  // Swept curved crescent bronze climbing hook (extruded beveled profile)
  const hookShape = new THREE.Shape();
  hookShape.moveTo(-0.012, 0.09);
  hookShape.lineTo(0.014, 0.09);
  hookShape.quadraticCurveTo(0.026, 0.21, -0.018, 0.285);
  hookShape.quadraticCurveTo(-0.075, 0.345, -0.155, 0.305);
  hookShape.quadraticCurveTo(-0.185, 0.285, -0.205, 0.242); // sharp curved grappling tip
  hookShape.quadraticCurveTo(-0.148, 0.278, -0.096, 0.272);
  hookShape.quadraticCurveTo(-0.038, 0.245, -0.016, 0.165);
  hookShape.closePath();

  const hookGeo = new THREE.ExtrudeGeometry(hookShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  hookGeo.translate(0, 0, -0.006);
  // Rotate so hook curves forward (-Z) in hand space
  hookGeo.rotateY(Math.PI / 2);
  disposeList.push(hookGeo);
  const blade = new THREE.Mesh(hookGeo, bronzeMat);
  blade.castShadow = true;
  blade.receiveShadow = true;
  g.add(blade);

  // Secondary counter-spur barb at upper spine
  const spurGeo = new THREE.ConeGeometry(0.012, 0.068, 6);
  spurGeo.rotateX(0.95);
  spurGeo.translate(0, 0.245, 0.032);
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
 * on-foot exploration AND future Leviathan riding sessions without refactoring:
 * - `root`: bottom-center ground pivot (`y = 0`, `-Z` forward, `+X` right)
 * - `bones`: `{ pelvis, spineLower, spineUpper, neck, head, shoulderL, shoulderR, upperArmL, upperArmR, forearmL, forearmR, handL, handR, hipL, hipR, thighL, thighR, shinL, shinR, footL, footR, skirtFront, skirtBack, skirtL, skirtR }`
 * - `sockets`: `{ leftHand, rightHand, backStake, beltHookL, beltHookR }`
 * - `ikConfig`: `{ thighLen, shinLen, footHeight, hipLocalL, hipLocalR, pelvisRestY }`
 * - `setPulseStakeState('BACK_MOUNTED' | 'IN_HAND' | 'PLANTED_IN_WORLD')`
 * - `setScaleHooksState('BELT_STOWED' | 'DUAL_HAND_READY')`
 * - `update(dt, motionParams)`: runs zero-GC world-space Verlet cloth sim, 4-panel split skirt, rope tail & shaders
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
      pelvisRestY: 0.935,
      hipLocalL: new THREE.Vector3(-0.105, -0.02, 0),
      hipLocalR: new THREE.Vector3(0.105, -0.02, 0),
    };

    this.bones = {};
    this.sockets = {};

    this._pulseStakeState = 'BACK_MOUNTED';
    this._scaleHooksState = 'BELT_STOWED';

    // Materials (sun-weathered "Silent Wayfarer" palette)
    this._mats = this._createMaterials();

    // Build full anatomical + cloth rig
    this._buildSkeletonAndMeshes();

    // Build double-sided Verlet cloth cloak (10 x 12 vertices, zero-GC typed arrays)
    this._initCloakCloth();

    // Pre-allocated zero-GC scratch objects for update()
    this._vA = new THREE.Vector3();
    this._vB = new THREE.Vector3();
    this._vC = new THREE.Vector3();
    this._vD = new THREE.Vector3();
    this._vWind = new THREE.Vector3();
    this._vCapA = new THREE.Vector3();
    this._vCapB = new THREE.Vector3();
    this._vHipL = new THREE.Vector3();
    this._vKneeL = new THREE.Vector3();
    this._vHipR = new THREE.Vector3();
    this._vKneeR = new THREE.Vector3();
    this._vTorsoBot = new THREE.Vector3();
    this._vTorsoTop = new THREE.Vector3();
    this._invRootMat = new THREE.Matrix4();
    this._clothInitialized = false;
    this._time = 0;

    // Initial equipment attachment
    this.setPulseStakeState('BACK_MOUNTED');
    this.setScaleHooksState('BELT_STOWED');
  }

  _createMaterials() {
    const u = this._sharedUniforms;

    // Deep weathered sand-umber outer cloak with muted rust-red inner lining (#85332a)
    const cloakMat = createWeatheredFabricMaterial(
      {
        color: 0x8a7052,
        backColor: 0x883329,
        roughness: 0.91,
        weaveScale: 52.0,
        weaveStrength: 0.17,
        rimStrength: 0.3,
        dustStrength: 0.56,
        dustHeight: 0.85,
        doubleSide: true,
        tatter: true,
      },
      u
    );

    // Sculpted pointed hood & draped shoulder shawl (weathered desert sand-taupe)
    const shawlMat = createWeatheredFabricMaterial(
      {
        color: 0x9b805e,
        roughness: 0.9,
        weaveScale: 56.0,
        weaveStrength: 0.16,
        rimStrength: 0.28,
        dustStrength: 0.28,
        dustHeight: 0.55,
        doubleSide: true,
        tatter: false,
      },
      u
    );

    // Crossed kimono tunic & 4-panel split skirt (sun-bleached warm desert beige)
    const tunicMat = createWeatheredFabricMaterial(
      {
        color: 0xbda077,
        roughness: 0.89,
        weaveScale: 54.0,
        weaveStrength: 0.15,
        rimStrength: 0.22,
        dustStrength: 0.52,
        dustHeight: 0.78,
        doubleSide: true,
        tatter: false,
      },
      u
    );

    const skirtPanelMat = createWeatheredFabricMaterial(
      {
        color: 0xb5976d,
        backColor: 0x7b5f42,
        roughness: 0.91,
        weaveScale: 50.0,
        weaveStrength: 0.16,
        rimStrength: 0.24,
        dustStrength: 0.62,
        dustHeight: 0.82,
        doubleSide: true,
        tatter: true,
      },
      u
    );

    // Face wrap linen (lighter dusty desert cloth)
    const faceWrapMat = createWeatheredFabricMaterial(
      {
        color: 0xb29873,
        roughness: 0.92,
        weaveScale: 64.0,
        weaveStrength: 0.18,
        rimStrength: 0.18,
        dustStrength: 0.15,
        dustHeight: 0.4,
      },
      u
    );

    // Baggy pleated trousers & upper sleeve under-garment (deep warm desert umber)
    const trouserMat = createWeatheredFabricMaterial(
      {
        color: 0x45372c,
        roughness: 0.92,
        weaveScale: 46.0,
        weaveStrength: 0.15,
        rimStrength: 0.2,
        dustStrength: 0.68,
        dustHeight: 0.72,
      },
      u
    );

    // Forearm wraps, shin puttees & waist cummerbund (dark oiled earth-brown cloth)
    const wrapMat = createWeatheredFabricMaterial(
      {
        color: 0x564130,
        roughness: 0.84,
        weaveScale: 62.0,
        weaveStrength: 0.18,
        rimStrength: 0.18,
        dustStrength: 0.64,
        dustHeight: 0.62,
      },
      u
    );

    // Braided hemp rope sash
    const ropeMat = createWeatheredFabricMaterial(
      {
        color: 0x6f5439,
        roughness: 0.93,
        weaveScale: 72.0,
        weaveStrength: 0.22,
        rimStrength: 0.16,
        dustStrength: 0.24,
        dustHeight: 0.5,
      },
      u
    );

    // Leather boots & gloves (weathered desert leather with lower sand dust)
    const bootMat = createWeatheredFabricMaterial(
      {
        color: 0x3b2a1e,
        roughness: 0.68,
        metalness: 0.06,
        weaveScale: 34.0,
        weaveStrength: 0.08,
        rimStrength: 0.15,
        dustStrength: 0.72,
        dustHeight: 0.34,
      },
      u
    );

    const soleMat = new THREE.MeshStandardMaterial({
      color: 0x261c15,
      roughness: 0.82,
      metalness: 0.05,
    });

    const hoodInteriorMat = new THREE.MeshStandardMaterial({
      color: 0x100b08,
      roughness: 0.98,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0xb0844b,
      roughness: 0.36,
      metalness: 0.72,
    });

    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x3c2e22,
      roughness: 0.48,
      metalness: 0.66,
    });

    const goggleGlowMat = new THREE.MeshStandardMaterial({
      color: 0xffc666,
      emissive: 0xffaa33,
      emissiveIntensity: 2.35,
      roughness: 0.18,
      metalness: 0.1,
    });

    const all = [
      cloakMat,
      shawlMat,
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

    // 1. PELVIS (y ≈ 0.935m)
    const pelvis = new THREE.Group();
    pelvis.name = 'Pelvis';
    pelvis.position.set(0, this.ikConfig.pelvisRestY, 0);
    this.root.add(pelvis);
    this.bones.pelvis = pelvis;

    // Draped hip-pelvis under-core (covers leg-to-torso seam cleanly)
    const hipCoreGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.08, -0.1),
        new THREE.Vector2(0.155, -0.05),
        new THREE.Vector2(0.168, 0.02),
        new THREE.Vector2(0.148, 0.095),
      ],
      16
    );
    hipCoreGeo.scale(1.06, 1.0, 0.84);
    geos.push(hipCoreGeo);
    const hipCore = new THREE.Mesh(hipCoreGeo, m.trouserMat);
    hipCore.castShadow = true;
    hipCore.receiveShadow = true;
    pelvis.add(hipCore);

    // Wide folded cloth cummerbund cinched at waist (y = +0.05..+0.16 above pelvis)
    const sashGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.166, 0.015),
        new THREE.Vector2(0.154, 0.055),
        new THREE.Vector2(0.146, 0.092),
        new THREE.Vector2(0.152, 0.132),
        new THREE.Vector2(0.142, 0.162),
      ],
      20
    );
    sashGeo.scale(1.04, 1.0, 0.82);
    geos.push(sashGeo);
    const sashMesh = new THREE.Mesh(sashGeo, m.wrapMat);
    sashMesh.castShadow = true;
    sashMesh.receiveShadow = true;
    pelvis.add(sashMesh);

    // Braided Rope Sash Belt (double-wrapped twisted cord)
    const rope1Geo = createBraidedRopeBeltGeometry(0.164, 0.132, 0.016);
    geos.push(rope1Geo);
    const rope1 = new THREE.Mesh(rope1Geo, m.ropeMat);
    rope1.position.y = 0.085;
    rope1.rotation.z = 0.05;
    rope1.castShadow = true;
    pelvis.add(rope1);

    const rope2Geo = createBraidedRopeBeltGeometry(0.162, 0.131, 0.014);
    geos.push(rope2Geo);
    const rope2 = new THREE.Mesh(rope2Geo, m.ropeMat);
    rope2.position.y = 0.115;
    rope2.rotation.z = -0.04;
    rope2.castShadow = true;
    pelvis.add(rope2);

    // Hanging knotted rope cord tail on front-left waist
    const ropeKnotGeo = new THREE.DodecahedronGeometry(0.024, 1);
    geos.push(ropeKnotGeo);
    const ropeKnot = new THREE.Mesh(ropeKnotGeo, m.ropeMat);
    ropeKnot.position.set(-0.125, 0.085, -0.105);
    ropeKnot.castShadow = true;
    pelvis.add(ropeKnot);

    this._ropeTailSegs = [];
    let tailParent = pelvis;
    for (let i = 0; i < 4; i++) {
      const segPivot = new THREE.Group();
      if (i === 0) {
        segPivot.position.set(-0.128, 0.072, -0.11);
      } else {
        segPivot.position.set(0, -0.095, 0);
      }
      tailParent.add(segPivot);
      const segGeo = new THREE.CylinderGeometry(
        0.012 - i * 0.0014,
        0.0105 - i * 0.001,
        0.098,
        8
      );
      segGeo.translate(0, -0.048, 0);
      geos.push(segGeo);
      const segMesh = new THREE.Mesh(segGeo, m.ropeMat);
      segMesh.castShadow = true;
      segPivot.add(segMesh);
      this._ropeTailSegs.push(segPivot);
      tailParent = segPivot;
    }

    // Belt sockets for stowed ScaleHooks
    const beltHookL = new THREE.Group();
    beltHookL.name = 'SocketBeltHookL';
    beltHookL.position.set(-0.175, 0.09, -0.02);
    beltHookL.rotation.set(0.32, 0.45, 0.25);
    pelvis.add(beltHookL);
    this.sockets.beltHookL = beltHookL;

    const beltHookR = new THREE.Group();
    beltHookR.name = 'SocketBeltHookR';
    beltHookR.position.set(0.175, 0.09, -0.02);
    beltHookR.rotation.set(0.32, -0.45, -0.25);
    pelvis.add(beltHookR);
    this.sockets.beltHookR = beltHookR;

    // 2. 4-PANEL SPLIT TUNIC SKIRT (Front, Back, Left, Right) reaching below knees (~0.59m)
    const skirtFrontPivot = new THREE.Group();
    skirtFrontPivot.position.set(0, 0.06, -0.128);
    pelvis.add(skirtFrontPivot);
    const frontPanelGeo = createTunicPanelGeometry(0.24, 0.32, 0.56, 0.2);
    geos.push(frontPanelGeo);
    const frontPanel = new THREE.Mesh(frontPanelGeo, m.skirtPanelMat);
    frontPanel.castShadow = true;
    frontPanel.receiveShadow = true;
    skirtFrontPivot.add(frontPanel);
    this.bones.skirtFront = skirtFrontPivot;

    const skirtBackPivot = new THREE.Group();
    skirtBackPivot.position.set(0, 0.06, 0.128);
    skirtBackPivot.rotation.y = Math.PI;
    pelvis.add(skirtBackPivot);
    const backPanelGeo = createTunicPanelGeometry(0.28, 0.39, 0.62, 0.22);
    geos.push(backPanelGeo);
    const backPanel = new THREE.Mesh(backPanelGeo, m.skirtPanelMat);
    backPanel.castShadow = true;
    backPanel.receiveShadow = true;
    skirtBackPivot.add(backPanel);
    this.bones.skirtBack = skirtBackPivot;

    const skirtLPivot = new THREE.Group();
    skirtLPivot.position.set(-0.155, 0.065, 0.0);
    skirtLPivot.rotation.y = Math.PI * 0.5;
    pelvis.add(skirtLPivot);
    const sidePanelGeo = createTunicPanelGeometry(0.21, 0.31, 0.57, 0.18);
    geos.push(sidePanelGeo);
    const leftPanel = new THREE.Mesh(sidePanelGeo, m.skirtPanelMat);
    leftPanel.castShadow = true;
    leftPanel.receiveShadow = true;
    skirtLPivot.add(leftPanel);
    this.bones.skirtL = skirtLPivot;

    const skirtRPivot = new THREE.Group();
    skirtRPivot.position.set(0.155, 0.065, 0.0);
    skirtRPivot.rotation.y = -Math.PI * 0.5;
    pelvis.add(skirtRPivot);
    const rightPanel = new THREE.Mesh(sidePanelGeo, m.skirtPanelMat);
    rightPanel.castShadow = true;
    rightPanel.receiveShadow = true;
    skirtRPivot.add(rightPanel);
    this.bones.skirtR = skirtRPivot;

    // 3. SPINE & CROSSED KIMONO DESERT TUNIC TORSO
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

    // Sculpted athletic tapered tunic torso (from waist up to shoulders)
    const torsoGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.142, -0.155),
        new THREE.Vector2(0.156, -0.065),
        new THREE.Vector2(0.186, 0.045),
        new THREE.Vector2(0.214, 0.155),
        new THREE.Vector2(0.195, 0.225),
        new THREE.Vector2(0.115, 0.258),
      ],
      20
    );
    torsoGeo.scale(1.06, 1.0, 0.72);
    geos.push(torsoGeo);
    const torsoMesh = new THREE.Mesh(torsoGeo, m.tunicMat);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    spineUpper.add(torsoMesh);

    // Crossed kimono V-lapel diagonal folds on chest (left-over-right + right-over-left)
    const lapelGeo = new THREE.BoxGeometry(0.085, 0.36, 0.032);
    geos.push(lapelGeo);
    const lapelL = new THREE.Mesh(lapelGeo, m.shawlMat);
    lapelL.position.set(-0.042, 0.055, -0.148);
    lapelL.rotation.set(0.08, 0.18, -0.44);
    lapelL.castShadow = true;
    spineUpper.add(lapelL);

    const lapelR = new THREE.Mesh(lapelGeo, m.tunicMat);
    lapelR.position.set(0.042, 0.045, -0.142);
    lapelR.rotation.set(0.08, -0.18, 0.44);
    lapelR.castShadow = true;
    spineUpper.add(lapelR);

    // Draped asymmetric folded shoulder shawl (completely masks shoulder joints!)
    const shawlGeo = createShoulderShawlGeometry();
    geos.push(shawlGeo);
    const shawlMesh = new THREE.Mesh(shawlGeo, m.shawlMat);
    shawlMesh.position.set(0, 0.03, 0);
    shawlMesh.castShadow = true;
    shawlMesh.receiveShadow = true;
    spineUpper.add(shawlMesh);

    // Diagonal leather sling strap across chest for the back-mounted PulseStake
    const slingGeo = new THREE.TorusGeometry(0.215, 0.015, 8, 28);
    slingGeo.scale(1.0, 1.24, 0.76);
    geos.push(slingGeo);
    const slingMesh = new THREE.Mesh(slingGeo, m.bootMat);
    slingMesh.position.set(0, 0.06, 0.0);
    slingMesh.rotation.set(0.05, 0.0, 0.56);
    slingMesh.castShadow = true;
    spineUpper.add(slingMesh);

    // Back socket for PulseStake (diagonal across upper back, clearly visible above right shoulder!)
    const backStake = new THREE.Group();
    backStake.name = 'SocketBackStake';
    backStake.position.set(0.035, 0.15, 0.175);
    backStake.rotation.set(0.14, 0.1, -0.58);
    spineUpper.add(backStake);
    this.sockets.backStake = backStake;

    // 4. NECK, DEEP POINTED HOOD, SHADOWED RECESS, FACE WRAP & GLOWING AMBER GOGGLES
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

    // Deep pointed cowled hood
    const hoodGeo = createPointedHoodGeometry();
    geos.push(hoodGeo);
    const hoodMesh = new THREE.Mesh(hoodGeo, m.shawlMat);
    hoodMesh.position.set(0, -0.03, 0.01);
    hoodMesh.castShadow = true;
    hoodMesh.receiveShadow = true;
    head.add(hoodMesh);

    // Dark recessed shadow interior inside the hood
    const interiorGeo = new THREE.SphereGeometry(0.114, 16, 12);
    interiorGeo.scale(0.92, 1.12, 1.0);
    geos.push(interiorGeo);
    const interiorMesh = new THREE.Mesh(interiorGeo, m.hoodInteriorMat);
    interiorMesh.position.set(0, 0.092, 0.008);
    head.add(interiorMesh);

    // Layered cloth face-wrap covering nose, mouth & chin
    const faceWrapGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.088, -0.048),
        new THREE.Vector2(0.106, -0.01),
        new THREE.Vector2(0.114, 0.032),
        new THREE.Vector2(0.116, 0.068),
        new THREE.Vector2(0.104, 0.088),
      ],
      16
    );
    faceWrapGeo.scale(0.94, 1.0, 1.04);
    geos.push(faceWrapGeo);
    const faceWrap = new THREE.Mesh(faceWrapGeo, m.faceWrapMat);
    faceWrap.position.set(0, 0.015, -0.012);
    faceWrap.rotation.x = 0.08;
    faceWrap.castShadow = true;
    faceWrap.receiveShadow = true;
    head.add(faceWrap);

    // Diagonal cloth wrap fold across the nose bridge
    const wrapBandGeo = new THREE.TorusGeometry(0.105, 0.018, 8, 18);
    wrapBandGeo.scale(0.95, 1.0, 1.08);
    wrapBandGeo.rotateX(Math.PI / 2 + 0.14);
    geos.push(wrapBandGeo);
    const wrapBand = new THREE.Mesh(wrapBandGeo, m.shawlMat);
    wrapBand.position.set(0, 0.072, -0.014);
    wrapBand.rotation.z = 0.11;
    head.add(wrapBand);

    // Dark bronze-trimmed mask visor strip inside hood shadow recess
    const visorGeo = new THREE.CylinderGeometry(0.114, 0.112, 0.056, 16, 1, true, Math.PI * 0.72, Math.PI * 0.56);
    geos.push(visorGeo);
    const visorMesh = new THREE.Mesh(visorGeo, m.darkMetalMat);
    visorMesh.position.set(0, 0.118, -0.008);
    head.add(visorMesh);

    const browTrimGeo = new THREE.CylinderGeometry(0.117, 0.117, 0.012, 16, 1, true, Math.PI * 0.74, Math.PI * 0.52);
    geos.push(browTrimGeo);
    const browTrim = new THREE.Mesh(browTrimGeo, m.bronzeMat);
    browTrim.position.set(0, 0.142, -0.01);
    head.add(browTrim);

    // Narrow angled glowing amber goggle slits (#ffaa33)
    const slitGeo = new THREE.BoxGeometry(0.044, 0.013, 0.018);
    geos.push(slitGeo);
    const slitFrameGeo = new THREE.BoxGeometry(0.052, 0.022, 0.014);
    geos.push(slitFrameGeo);

    const slitFrameL = new THREE.Mesh(slitFrameGeo, m.bronzeMat);
    slitFrameL.position.set(-0.038, 0.121, -0.114);
    slitFrameL.rotation.set(0.0, 0.24, -0.1);
    head.add(slitFrameL);

    const slitL = new THREE.Mesh(slitGeo, m.goggleGlowMat);
    slitL.position.set(-0.038, 0.121, -0.117);
    slitL.rotation.set(0.0, 0.24, -0.1);
    head.add(slitL);

    const slitFrameR = new THREE.Mesh(slitFrameGeo, m.bronzeMat);
    slitFrameR.position.set(0.038, 0.121, -0.114);
    slitFrameR.rotation.set(0.0, -0.24, 0.1);
    head.add(slitFrameR);

    const slitR = new THREE.Mesh(slitGeo, m.goggleGlowMat);
    slitR.position.set(0.038, 0.121, -0.117);
    slitR.rotation.set(0.0, -0.24, 0.1);
    head.add(slitR);

    // 5. ARMS: TAPERED FLOWING SLEEVES, LAYERED FOREARM WRAPS & GLOVED HANDS (ZERO SPHERE JOINTS)
    const upperSleeveGeo = new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.0, -0.325),
        new THREE.Vector2(0.056, -0.315),
        new THREE.Vector2(0.072, -0.255), // soft cloth blouse over elbow joint
        new THREE.Vector2(0.065, -0.145),
        new THREE.Vector2(0.069, -0.045),
        new THREE.Vector2(0.062, 0.025),
        new THREE.Vector2(0.0, 0.045),
      ],
      14
    );
    geos.push(upperSleeveGeo);

    // Helical cross-wrapped forearm bracer (smoothly capped inside sleeve elbow fold)
    const forearmPts = [new THREE.Vector2(0.0, -0.275)];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const y = -0.268 + t * 0.315;
      const baseR = THREE.MathUtils.lerp(0.038, 0.056, Math.min(1, t * 1.1));
      const capTaper = t > 0.88 ? 1.0 - ((t - 0.88) / 0.12) * 0.35 : 1.0;
      const wrapRidge = Math.sin(t * Math.PI * 10.0) * 0.004;
      forearmPts.push(new THREE.Vector2(baseR * capTaper + wrapRidge, y));
    }
    forearmPts.push(new THREE.Vector2(0.0, 0.056));
    const forearmGeo = new THREE.LatheGeometry(forearmPts, 12);
    geos.push(forearmGeo);

    // Gloved hand (sculpted palm + curled fingers + thumb)
    const palmGeo = new THREE.BoxGeometry(0.046, 0.078, 0.062);
    palmGeo.translate(0, -0.038, -0.006);
    geos.push(palmGeo);

    const fingerCurlGeo = new THREE.CylinderGeometry(0.02, 0.018, 0.052, 8);
    fingerCurlGeo.rotateZ(Math.PI / 2);
    fingerCurlGeo.translate(0, -0.078, -0.016);
    geos.push(fingerCurlGeo);

    const thumbGeo = new THREE.CapsuleGeometry(0.011, 0.032, 4, 8);
    thumbGeo.rotateX(-0.55);
    geos.push(thumbGeo);

    for (const side of ['L', 'R']) {
      const sign = side === 'L' ? -1 : 1;

      const shoulder = new THREE.Group();
      shoulder.name = `Shoulder${side}`;
      shoulder.position.set(sign * 0.215, 0.2, 0.004);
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

      const fingers = new THREE.Mesh(fingerCurlGeo, m.bootMat);
      fingers.castShadow = true;
      hand.add(fingers);

      const thumb = new THREE.Mesh(thumbGeo, m.bootMat);
      thumb.position.set(-sign * 0.025, -0.042, -0.032);
      thumb.rotation.z = sign * 0.35;
      hand.add(thumb);

      // Hand grip socket for PulseStake (right) and ScaleHooks (left & right)
      const handSocket = new THREE.Group();
      handSocket.name = side === 'L' ? 'SocketLeftHand' : 'SocketRightHand';
      handSocket.position.set(0, -0.056, -0.018);
      handSocket.rotation.set(Math.PI * 0.5, 0, 0);
      hand.add(handSocket);
      this.sockets[side === 'L' ? 'leftHand' : 'rightHand'] = handSocket;
    }

    // 6. LEGS: BAGGY PLEATED DESERT TROUSERS, LAYERED SHIN PUTTEES & DESERT BOOTS (100% WATERTIGHT KNEES)
    const thighPts = [
      new THREE.Vector2(0.0, -0.49),
      new THREE.Vector2(0.068, -0.478), // rounded bloused trouser cuff overlapping knee cleanly
      new THREE.Vector2(0.094, -0.425), // baggy knee-gather pleat fold
      new THREE.Vector2(0.104, -0.31),
      new THREE.Vector2(0.108, -0.15),
      new THREE.Vector2(0.102, 0.015),
      new THREE.Vector2(0.078, 0.06),
      new THREE.Vector2(0.0, 0.075),
    ];
    const thighGeo = new THREE.LatheGeometry(thighPts, 14);
    geos.push(thighGeo);

    // Helically wrapped shin puttees (rounded dome tucked smoothly inside thigh blouse)
    const shinPts = [new THREE.Vector2(0.0, -0.435)];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const y = -0.428 + t * 0.505;
      const rBase = THREE.MathUtils.lerp(0.054, 0.075, Math.min(1, Math.pow(t, 0.6)));
      const topDome = t > 0.85 ? Math.cos(((t - 0.85) / 0.15) * Math.PI * 0.48) : 1.0;
      const putteeFold = Math.sin(t * Math.PI * 13.0) * 0.0045 * topDome;
      shinPts.push(new THREE.Vector2(Math.max(0.004, rBase * topDome + putteeFold), y));
    }
    shinPts.push(new THREE.Vector2(0.0, 0.082));
    const shinGeo = new THREE.LatheGeometry(shinPts, 14);
    geos.push(shinGeo);

    for (const side of ['L', 'R']) {
      const sign = side === 'L' ? -1 : 1;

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

    // 7. EQUIPMENT INSTANCES (PulseStake & Twin ScaleHooks)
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
   * Builds the 10 x 12 double-sided asymmetric sweeping desert cloak with pre-allocated
   * typed arrays for zero-GC world-space Verlet cloth simulation.
   */
  _initCloakCloth() {
    const COLS = 10;
    const ROWS = 12;
    const vertCount = COLS * ROWS;

    this._clothCols = COLS;
    this._clothRows = ROWS;
    this._clothVertCount = vertCount;

    // Pre-allocated typed arrays (zero per-frame heap allocations!)
    this._clothPos = new Float32Array(vertCount * 3);
    this._clothPrev = new Float32Array(vertCount * 3);
    this._clothAnchorLocal = new Float32Array(COLS * 3);
    this._clothRestH = new Float32Array((COLS - 1) * ROWS);
    this._clothRestV = new Float32Array(COLS * (ROWS - 1));
    this._clothRestD1 = new Float32Array((COLS - 1) * (ROWS - 1));
    this._clothRestD2 = new Float32Array((COLS - 1) * (ROWS - 1));

    const localPositions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = [];

    const restLength = 1.24;

    // Initial rest layout in spineUpper local space:
    // Wraps organically across both shoulders tucked cleanly under the shoulder shawl
    // (slightly wider & longer sweeping left for asymmetric Wayfarer silhouette)
    for (let r = 0; r < ROWS; r++) {
      const v = r / (ROWS - 1);
      // Width flares smoothly from 0.48m tucked under shawl to 1.20m billowing hem
      const halfW = THREE.MathUtils.lerp(0.24, 0.6, Math.pow(v, 0.8));
      for (let c = 0; c < COLS; c++) {
        const u = c / (COLS - 1);
        const nx = u * 2.0 - 1.0; // -1 (left) .. +1 (right)
        // Asymmetric longer sweep on left (-X) side
        const asymLen = restLength * (1.06 - nx * 0.09);
        // Arch shoulder collar smoothly downward toward outer shoulders so it tucks invisibly beneath the shawl
        const shoulderArch = 0.215 - nx * nx * 0.068;
        const y = shoulderArch - v * asymLen;
        // Shoulder collar tucks cleanly inside the back of the shawl (+0.12m) and billows smoothly behind
        const cupZ =
          0.135 +
          (1.0 - nx * nx) * 0.042 * (1.0 - v * 0.35) +
          v * 0.26 -
          nx * nx * 0.095 * (1.0 - v);
        // Subtle asymmetric shift leftward as it falls
        const x = nx * halfW - v * 0.07;

        const vi = r * COLS + c;
        localPositions[vi * 3] = x;
        localPositions[vi * 3 + 1] = y;
        localPositions[vi * 3 + 2] = cupZ;

        uvs[vi * 2] = u;
        uvs[vi * 2 + 1] = v;

        if (r === 0) {
          this._clothAnchorLocal[c * 3] = x;
          this._clothAnchorLocal[c * 3 + 1] = y;
          this._clothAnchorLocal[c * 3 + 2] = cupZ;
        }
      }
    }

    // Precompute exact rest lengths for structural & shear constraints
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

    // Double-sided winding: outward (+Z away from Nomad's back) is front face (sand-umber),
    // inward (-Z facing Nomad's back, revealed when billowing/turning) is back face (rust-red)!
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
    this._cloakMesh.frustumCulled = false; // dynamic cloth extends freely behind Nomad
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
      stake.position.set(0, 0.08, 0);
      stake.rotation.set(0, 0, 0);
      stake.scale.set(1, 1, 1);
      this._pulseStakeRig.glowMat.emissiveIntensity = 0.55;
    } else if (state === 'IN_HAND') {
      stake.visible = true;
      this.sockets.rightHand.add(stake);
      stake.position.set(0, 0.04, 0);
      stake.rotation.set(0, 0, 0);
      stake.scale.set(1, 1, 1);
      this._pulseStakeRig.glowMat.emissiveIntensity = 1.4;
    } else {
      stake.visible = false;
    }
  }

  /**
   * Syncs twin curved bronze ScaleHooks between belt stowage and dual-hand ready stance.
   * @param {'BELT_STOWED' | 'DUAL_HAND_READY'} state
   */
  setScaleHooksState(state) {
    this._scaleHooksState = state;
    if (state === 'BELT_STOWED') {
      this.sockets.beltHookL.add(this._scaleHookL);
      this._scaleHookL.position.set(0, -0.06, 0);
      this._scaleHookL.rotation.set(Math.PI, 0.4, 0.12);
      this._scaleHookL.scale.set(0.92, 0.92, 0.92);

      this.sockets.beltHookR.add(this._scaleHookR);
      this._scaleHookR.position.set(0, -0.06, 0);
      this._scaleHookR.rotation.set(Math.PI, -0.4, -0.12);
      this._scaleHookR.scale.set(0.92, 0.92, 0.92);
    } else {
      this.sockets.leftHand.add(this._scaleHookL);
      this._scaleHookL.position.set(0, 0.02, 0);
      this._scaleHookL.rotation.set(-0.35, -0.25, 0.12);
      this._scaleHookL.scale.set(1.08, 1.08, 1.08);

      this.sockets.rightHand.add(this._scaleHookR);
      this._scaleHookR.position.set(0, 0.02, 0);
      this._scaleHookR.rotation.set(-0.35, 0.25, -0.12);
      this._scaleHookR.scale.set(1.08, 1.08, 1.08);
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
    const restLen = 1.24;

    for (let r = 0; r < ROWS; r++) {
      const v = r / (ROWS - 1);
      const halfW = THREE.MathUtils.lerp(0.24, 0.6, Math.pow(v, 0.8));
      for (let c = 0; c < COLS; c++) {
        const u = c / (COLS - 1);
        const nx = u * 2.0 - 1.0;
        const asymLen = restLen * (1.06 - nx * 0.09);
        const shoulderArch = 0.215 - nx * nx * 0.068;
        const y = shoulderArch - v * asymLen;
        const cupZ =
          0.135 +
          (1.0 - nx * nx) * 0.042 * (1.0 - v * 0.35) +
          v * 0.26 -
          nx * nx * 0.095 * (1.0 - v);
        const x = nx * halfW - v * 0.07;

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
   * Pushes a world-space point outside a capsule segment [A, B] of radius R (zero GC).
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
   * Zero-GC per-frame update of world-space Verlet cloak cloth, 4-panel split skirt dynamics,
   * rope belt tail swing, and weathering shader uniforms.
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

    // Subtle warm amber breathing pulse on goggle slits
    this._mats.goggleGlowMat.emissiveIntensity = 2.2 + Math.sin(this._time * 2.1) * 0.25;

    // Ensure full rig world matrices are up to date for exact cloth anchors & capsule colliders
    this.root.updateWorldMatrix(true, true);

    if (!this._clothInitialized) {
      this.resetCloth();
      return;
    }

    // 1. Procedural 4-Panel Split Tunic Skirt & Rope Tail (responds cleanly to thigh flexion + wind)
    const speed = params ? params.speed || 0 : 0;
    const speedNorm = Math.min(1.0, speed / 7.5);
    const lThigh = params ? params.leftThighPitch || 0 : 0;
    const rThigh = params ? params.rightThighPitch || 0 : 0;
    const sliding = params ? Boolean(params.sliding) : false;
    const windFlutter = Math.sin(this._time * 4.4) * 0.045 + Math.cos(this._time * 7.1) * 0.02;

    const maxForwardLeg = Math.max(0, lThigh, rThigh);
    const maxBackLeg = Math.max(0, -lThigh, -rThigh);
    // Positive rotation.x swings a hanging (-Y) cloth panel outward along its local -Z away from the legs!
    this.bones.skirtFront.rotation.x =
      0.11 + maxForwardLeg * 0.78 + (sliding ? 0.38 : 0) + windFlutter * 0.65;
    this.bones.skirtBack.rotation.x =
      0.11 + maxBackLeg * 0.68 + speedNorm * 0.3 + (sliding ? 0.34 : 0) + windFlutter;
    this.bones.skirtL.rotation.x =
      0.09 + Math.abs(lThigh) * 0.34 + (sliding ? 0.24 : 0) + windFlutter * 0.8;
    this.bones.skirtR.rotation.x =
      0.09 + Math.abs(rThigh) * 0.34 + (sliding ? 0.24 : 0) - windFlutter * 0.8;

    // Rope cord tail gentle sway
    const tailSwayX = 0.08 + speedNorm * 0.35 + (sliding ? 0.3 : 0);
    for (let i = 0; i < this._ropeTailSegs.length; i++) {
      const seg = this._ropeTailSegs[i];
      const lag = i * 0.55;
      seg.rotation.x = tailSwayX * 0.45 + Math.sin(this._time * 4.6 - lag) * (0.06 + speedNorm * 0.08);
      seg.rotation.z = -0.05 + Math.cos(this._time * 3.8 - lag) * (0.05 + speedNorm * 0.06);
    }

    // 2. World-Space Zero-GC Verlet Cloth Simulation (Double-Sided Asymmetric Cloak)
    const COLS = this._clothCols;
    const ROWS = this._clothRows;
    const pos = this._clothPos;
    const prev = this._clothPrev;
    const spineMat = this.bones.spineUpper.matrixWorld;

    // Sample world capsule endpoints for torso & thighs (prevents cloak clipping through body!)
    this.bones.pelvis.getWorldPosition(this._vTorsoBot);
    this._vTorsoBot.y -= 0.04;
    this.bones.spineUpper.getWorldPosition(this._vTorsoTop);
    this._vTorsoTop.y += 0.14;

    this.bones.hipL.getWorldPosition(this._vHipL);
    this.bones.shinL.getWorldPosition(this._vKneeL);
    this.bones.hipR.getWorldPosition(this._vHipR);
    this.bones.shinR.getWorldPosition(this._vKneeR);

    // Compute ambient desert wind + turbulent gust field
    const windStr = params && params.windStrength !== undefined ? params.windStrength : 1.0;
    if (params && params.windDir) {
      this._vWind.copy(params.windDir);
    } else {
      this._vWind.set(0.76, 0, 0.65).normalize();
    }
    const baseWindMag = (4.6 + Math.sin(this._time * 1.35) * 1.65 + Math.sin(this._time * 3.1) * 0.85) * windStr;

    const getGroundHeight = params ? params.getGroundHeight : null;

    // 2 substeps for crisp, stable billowing at 60 FPS
    const substeps = 2;
    const subDt = safeDt / substeps;
    const subDtSq = subDt * subDt;
    const damping = 0.982;

    for (let step = 0; step < substeps; step++) {
      // Pin row 0 directly to exact world shoulder/collar anchors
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

      // Integrate free rows (r = 1 .. ROWS-1)
      for (let r = 1; r < ROWS; r++) {
        const vNorm = r / (ROWS - 1);
        const windExposure = 0.35 + vNorm * 0.95;
        for (let c = 0; c < COLS; c++) {
          const i3 = (r * COLS + c) * 3;
          const x = pos[i3];
          const y = pos[i3 + 1];
          const z = pos[i3 + 2];

          let vx = (x - prev[i3]) * damping;
          let vy = (y - prev[i3 + 1]) * damping;
          let vz = (z - prev[i3 + 2]) * damping;

          // Clamp extreme velocity spikes cleanly
          const vSq = vx * vx + vy * vy + vz * vz;
          if (vSq > 0.25) {
            const sc = 0.5 / Math.sqrt(vSq);
            vx *= sc;
            vy *= sc;
            vz *= sc;
          }

          prev[i3] = x;
          prev[i3 + 1] = y;
          prev[i3 + 2] = z;

          // Multi-frequency turbulent desert ripple waves across the fabric
          const wave1 = Math.sin(this._time * 5.2 - r * 0.52 + c * 0.48);
          const wave2 = Math.cos(this._time * 8.4 - r * 0.78 - c * 0.62);
          const gust = (1.0 + wave1 * 0.38 + wave2 * 0.18) * baseWindMag * windExposure;

          // Gentle upward aerodynamic lift when moving fast or sliding so cloak billows heroically
          const billowLift =
            (0.9 + speedNorm * 4.2 + (sliding ? 3.8 : 0)) * vNorm * (0.65 + wave1 * 0.35);

          // Cross-flutter perpendicular to wind so the cloak ripples organically and flashes its rust-red lining
          const crossFlutter = (wave1 * 1.45 + wave2 * 0.9) * (0.85 + speedNorm * 1.2) * vNorm;

          const ax = this._vWind.x * gust - this._vWind.z * crossFlutter;
          const ay = -9.4 + billowLift;
          const az = this._vWind.z * gust + this._vWind.x * crossFlutter;

          pos[i3] = x + vx + ax * subDtSq;
          pos[i3 + 1] = y + vy + ay * subDtSq;
          pos[i3 + 2] = z + vz + az * subDtSq;
        }
      }

      // Distance constraint relaxation (4 iterations: structural V, structural H, shear diagonals)
      for (let iter = 0; iter < 4; iter++) {
        // Vertical structural constraints
        for (let r = 0; r < ROWS - 1; r++) {
          for (let c = 0; c < COLS; c++) {
            const idxA = (r * COLS + c) * 3;
            const idxB = ((r + 1) * COLS + c) * 3;
            const dx = pos[idxB] - pos[idxA];
            const dy = pos[idxB + 1] - pos[idxA + 1];
            const dz = pos[idxB + 2] - pos[idxA + 2];
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d > 1e-5) {
              const diff = (d - this._clothRestV[r * COLS + c]) / d;
              if (r === 0) {
                pos[idxB] -= dx * diff;
                pos[idxB + 1] -= dy * diff;
                pos[idxB + 2] -= dz * diff;
              } else {
                const half = diff * 0.5;
                pos[idxA] += dx * half;
                pos[idxA + 1] += dy * half;
                pos[idxA + 2] += dz * half;
                pos[idxB] -= dx * half;
                pos[idxB + 1] -= dy * half;
                pos[idxB + 2] -= dz * half;
              }
            }
          }
        }

        // Horizontal structural constraints (r >= 1)
        for (let r = 1; r < ROWS; r++) {
          for (let c = 0; c < COLS - 1; c++) {
            const idxA = (r * COLS + c) * 3;
            const idxB = (r * COLS + c + 1) * 3;
            const dx = pos[idxB] - pos[idxA];
            const dy = pos[idxB + 1] - pos[idxA + 1];
            const dz = pos[idxB + 2] - pos[idxA + 2];
            const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (d > 1e-5) {
              const half = ((d - this._clothRestH[r * (COLS - 1) + c]) / d) * 0.48;
              pos[idxA] += dx * half;
              pos[idxA + 1] += dy * half;
              pos[idxA + 2] += dz * half;
              pos[idxB] -= dx * half;
              pos[idxB + 1] -= dy * half;
              pos[idxB + 2] -= dz * half;
            }
          }
        }

        // Shear diagonal constraints (softly prevents unnatural collapse)
        if (iter < 2) {
          for (let r = 0; r < ROWS - 1; r++) {
            for (let c = 0; c < COLS - 1; c++) {
              const dIdx = r * (COLS - 1) + c;
              // Diagonal 1: (r, c) -> (r+1, c+1)
              const a1 = (r * COLS + c) * 3;
              const b1 = ((r + 1) * COLS + c + 1) * 3;
              let dx = pos[b1] - pos[a1];
              let dy = pos[b1 + 1] - pos[a1 + 1];
              let dz = pos[b1 + 2] - pos[a1 + 2];
              let d = Math.sqrt(dx * dx + dy * dy + dz * dz);
              if (d > 1e-5) {
                const diff = ((d - this._clothRestD1[dIdx]) / d) * 0.28;
                if (r === 0) {
                  pos[b1] -= dx * diff;
                  pos[b1 + 1] -= dy * diff;
                  pos[b1 + 2] -= dz * diff;
                } else {
                  const half = diff * 0.5;
                  pos[a1] += dx * half;
                  pos[a1 + 1] += dy * half;
                  pos[a1 + 2] += dz * half;
                  pos[b1] -= dx * half;
                  pos[b1 + 1] -= dy * half;
                  pos[b1 + 2] -= dz * half;
                }
              }

              // Diagonal 2: (r, c+1) -> (r+1, c)
              const a2 = (r * COLS + c + 1) * 3;
              const b2 = ((r + 1) * COLS + c) * 3;
              dx = pos[b2] - pos[a2];
              dy = pos[b2 + 1] - pos[a2 + 1];
              dz = pos[b2 + 2] - pos[a2 + 2];
              d = Math.sqrt(dx * dx + dy * dy + dz * dz);
              if (d > 1e-5) {
                const diff = ((d - this._clothRestD2[dIdx]) / d) * 0.28;
                if (r === 0) {
                  pos[b2] -= dx * diff;
                  pos[b2 + 1] -= dy * diff;
                  pos[b2 + 2] -= dz * diff;
                } else {
                  const half = diff * 0.5;
                  pos[a2] += dx * half;
                  pos[a2 + 1] += dy * half;
                  pos[a2 + 2] += dz * half;
                  pos[b2] -= dx * half;
                  pos[b2 + 1] -= dy * half;
                  pos[b2 + 2] -= dz * half;
                }
              }
            }
          }
        }
      }

      // Capsule collision against torso & thighs + dune ground clearance (r >= 1)
      for (let r = 1; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const i3 = (r * COLS + c) * 3;
          this._resolveCapsule(pos, i3, this._vTorsoBot, this._vTorsoTop, 0.215);
          this._resolveCapsule(pos, i3, this._vHipL, this._vKneeL, 0.138);
          this._resolveCapsule(pos, i3, this._vHipR, this._vKneeR, 0.138);

          if (getGroundHeight) {
            const minY = getGroundHeight(pos[i3], pos[i3 + 2]) + 0.045;
            if (pos[i3 + 1] < minY) {
              pos[i3 + 1] = minY;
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
