import * as THREE from 'three';
import { LeviathanState, PLOW_TRAIL_COUNT } from '../../core/GameState.js';
import {
  LeviathanStateMachine,
  SEGMENT_COUNT,
  SEGMENT_SPACING,
  HEAD_RADIUS,
  RIDER_SEGMENT_INDEX,
} from './LeviathanLogic.js';

/**
 * Generates paired procedural sand-scoured mineral chitin textures
 * (colorMap, bumpMap, roughnessMap):
 * - Matte weathered mineral chitin (roughness 0.78–0.96, zero plastic gloss)
 * - Deep charcoal-umber inter-ring crevices for strong 48-ring separation
 * - Subtle wind-blown golden-ochre sand dust accumulated along upper flanks
 * @param {number} maxAnisotropy
 */
function createCarapaceTextures(maxAnisotropy) {
  const size = 256;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  cCtx.fillStyle = '#5e4937';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  // Overlapping longitudinal mineral scutes with crisper sunlit bevel highlights & deep umber seams
  const plateCols = 14;
  const colW = size / plateCols;
  for (let i = 0; i < plateCols; i++) {
    const x = i * colW;
    const grad = cCtx.createLinearGradient(x, 0, x + colW, 0);
    grad.addColorStop(0.0, '#2c2017');
    grad.addColorStop(0.11, '#755c44');
    grad.addColorStop(0.26, '#9c8062');
    grad.addColorStop(0.46, '#876d53');
    grad.addColorStop(0.74, '#6d5641');
    grad.addColorStop(0.9, '#4c3a2b');
    grad.addColorStop(1.0, '#281d14');
    cCtx.fillStyle = grad;
    cCtx.fillRect(x, 0, colW, size);

    const bGrad = bCtx.createLinearGradient(x, 0, x + colW, 0);
    bGrad.addColorStop(0.0, '#181818');
    bGrad.addColorStop(0.14, '#d4d4d4');
    bGrad.addColorStop(0.32, '#f6f6f6');
    bGrad.addColorStop(0.78, '#b4b4b4');
    bGrad.addColorStop(0.92, '#5a5a5a');
    bGrad.addColorStop(1.0, '#161616');
    bCtx.fillStyle = bGrad;
    bCtx.fillRect(x, 0, colW, size);

    // Strictly matte sand-scoured mineral chitin (205..252 -> roughness ~0.80..0.98)
    const rGrad = rCtx.createLinearGradient(x, 0, x + colW, 0);
    rGrad.addColorStop(0.0, '#fafafa');
    rGrad.addColorStop(0.22, '#c8c8c8');
    rGrad.addColorStop(0.5, '#d8d8d8');
    rGrad.addColorStop(0.84, '#ececec');
    rGrad.addColorStop(1.0, '#fafafa');
    rCtx.fillStyle = rGrad;
    rCtx.fillRect(x, 0, colW, size);
  }

  // Deep recessed anterior/posterior inter-ring overlap crevices with crisp beveled rim contrast
  const topGap = cCtx.createLinearGradient(0, 0, 0, size * 0.25);
  topGap.addColorStop(0.0, 'rgba(20, 14, 9, 0.86)');
  topGap.addColorStop(0.46, 'rgba(30, 21, 14, 0.44)');
  topGap.addColorStop(0.72, 'rgba(182, 142, 92, 0.16)');
  topGap.addColorStop(1.0, 'rgba(34, 24, 16, 0.0)');
  cCtx.fillStyle = topGap;
  cCtx.fillRect(0, 0, size, size * 0.25);

  const botGap = cCtx.createLinearGradient(0, size * 0.75, 0, size);
  botGap.addColorStop(0.0, 'rgba(30, 21, 14, 0.0)');
  botGap.addColorStop(0.26, 'rgba(196, 154, 100, 0.22)');
  botGap.addColorStop(0.54, 'rgba(26, 18, 12, 0.46)');
  botGap.addColorStop(1.0, 'rgba(18, 12, 8, 0.88)');
  cCtx.fillStyle = botGap;
  cCtx.fillRect(0, size * 0.75, size, size * 0.25);

  // Subtle weathered golden-ochre desert sand-dust nestled along upper scute crevices & bevel rims
  const upperDustCrevice = cCtx.createLinearGradient(0, size * 0.16, 0, size * 0.34);
  upperDustCrevice.addColorStop(0.0, 'rgba(212, 166, 108, 0.0)');
  upperDustCrevice.addColorStop(0.42, 'rgba(214, 168, 110, 0.30)');
  upperDustCrevice.addColorStop(1.0, 'rgba(212, 166, 108, 0.0)');
  cCtx.fillStyle = upperDustCrevice;
  cCtx.fillRect(0, size * 0.16, size, size * 0.18);

  const dustBand = cCtx.createLinearGradient(0, size * 0.42, 0, size * 0.78);
  dustBand.addColorStop(0.0, 'rgba(216, 172, 116, 0.0)');
  dustBand.addColorStop(0.52, 'rgba(220, 176, 118, 0.36)');
  dustBand.addColorStop(1.0, 'rgba(216, 172, 116, 0.0)');
  cCtx.fillStyle = dustBand;
  cCtx.fillRect(0, size * 0.42, size, size * 0.36);

  // Crisp trailing/leading bevel lip highlights in bump map for strong grazing-sun edge relief
  bCtx.fillStyle = 'rgba(248, 248, 248, 0.48)';
  bCtx.fillRect(0, Math.round(size * 0.22), size, 3);
  bCtx.fillRect(0, Math.round(size * 0.75), size, 4);
  bCtx.fillStyle = 'rgba(18, 18, 18, 0.62)';
  bCtx.fillRect(0, Math.round(size * 0.19), size, 3);
  bCtx.fillRect(0, Math.round(size * 0.79), size, 4);

  // Transverse weathered growth striations & mineral pitting
  for (let row = 1; row < 6; row++) {
    const y = (row / 6) * size;
    cCtx.fillStyle = 'rgba(30, 22, 15, 0.34)';
    cCtx.fillRect(0, y, size, 2);
    cCtx.fillStyle = 'rgba(218, 176, 122, 0.18)';
    cCtx.fillRect(0, y + 2, size, 1);
    bCtx.fillStyle = '#2c2c2c';
    bCtx.fillRect(0, y, size, 2);
    bCtx.fillStyle = '#dedede';
    bCtx.fillRect(0, y + 2, size, 1);
  }

  for (let n = 0; n < 950; n++) {
    const px = (n * 131) % size;
    const py = (n * 227) % size;
    const w = 2 + (n % 4);
    const h = 1 + (n % 2);
    cCtx.fillStyle = n % 3 === 0 ? 'rgba(222, 180, 124, 0.30)' : 'rgba(32, 23, 16, 0.22)';
    cCtx.fillRect(px, py, w, h);
    bCtx.fillStyle = n % 2 === 0 ? 'rgba(238,238,238,0.24)' : 'rgba(20,20,20,0.26)';
    bCtx.fillRect(px, py, w, h);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = maxAnisotropy;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAnisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAnisotropy;

  return { colorMap, bumpMap, roughnessMap };
}

/**
 * Generates an organic weathered warm-ochre/umber striated inner-tissue texture
 * for both the continuous solid sub-carapace core tube and the exposed dorsal pry seams.
 * @param {number} maxAnisotropy
 */
function createInnerTissueTexture(maxAnisotropy) {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#3a1f12';
  ctx.fillRect(0, 0, size, size);

  // Longitudinal organic muscular tendon striations & warm ochre-amber inner sheen
  for (let x = 0; x < size; x += 2) {
    const wave = Math.sin((x / size) * Math.PI * 10) * 0.5 + 0.5;
    const r = Math.round(58 + wave * 54);
    const g = Math.round(28 + wave * 28);
    const b = Math.round(14 + wave * 12);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(x, 0, 2, size);
  }
  // Subtle transverse fibrous cross-banding
  for (let y = 0; y < size; y += 6) {
    ctx.fillStyle = y % 12 === 0 ? 'rgba(18, 8, 4, 0.36)' : 'rgba(168, 96, 46, 0.22)';
    ctx.fillRect(0, y, size, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 6);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * Builds an overlapping beveled carapace armor ring geometry oriented along +Z (forward)
 * with deeply recessed posterior/anterior lips for crisp 48-ring segmentation.
 */
function createArmorRingGeometry() {
  // Stepped overlapping chitin armor profile with crisp beveled trailing rim & recessed undercut
  // (exact peak radius 1.11 preserved for flush sampleDorsalSurface lock, zero extra draw calls)
  const pts = [
    new THREE.Vector2(0.72, -1.48),
    new THREE.Vector2(0.86, -1.24),
    new THREE.Vector2(0.94, -1.06),
    new THREE.Vector2(1.09, -0.78),
    new THREE.Vector2(1.11, -0.04),
    new THREE.Vector2(1.07, 0.58),
    new THREE.Vector2(0.98, 0.98),
    new THREE.Vector2(0.86, 1.25),
    new THREE.Vector2(0.74, 1.44),
  ];
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a faceted dorsal ridge crest osteoderm geometry sitting atop each carapace ring.
 */
function createDorsalCrestGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.34, 0);
  shape.lineTo(-0.22, 0.16);
  shape.lineTo(-0.1, 0.31);
  shape.lineTo(0.0, 0.39);
  shape.lineTo(0.1, 0.31);
  shape.lineTo(0.22, 0.16);
  shape.lineTo(0.34, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.72,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.86);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a curved, beveled, tapered overlapping dorsal armor scale that hugs the
 * cylindrical curvature of a carapace ring cleanly, hinged at its anterior edge
 * so its trailing posterior edge lifts naturally when pried by ScaleHooks.
 *
 * Local coordinates are relative to the anterior hinge point `(hx, hy, hz)`.
 * @param {number} sideSign +1 for Left (+X in Leviathan local space), -1 for Right (-X)
 * @param {number} ringRadius Base reference radius (HEAD_RADIUS)
 * @param {number} hingeX
 * @param {number} hingeY
 * @param {number} hingeZ
 * @returns {THREE.BufferGeometry}
 */
function createCurvedDorsalScaleGeometry(sideSign, ringRadius, hingeX, hingeY, hingeZ) {
  const uSegs = 6; // circumferential arc segments hugging ring curvature
  const vSegs = 5; // axial length segments (front hinge -> tapered trailing edge)
  const scaleFactor = ringRadius / 5.4;
  const rInnerBase = ringRadius * 1.072;
  const scaleThickness = 0.16 * scaleFactor;
  const axialSpan = SEGMENT_SPACING * 0.94;

  // Build watertight closed shell (top curved outer surface + bottom curved inner surface + beveled perimeter)
  const positions = [];
  const uvs = [];
  const indices = [];

  const cols = uSegs + 1;
  const rows = vSegs + 1;
  const gridVerts = cols * rows;

  const evalShellPoint = (u, v, isOuter) => {
    // v = 0 at anterior hinge (+hingeZ), v = 1 at trailing posterior lip
    // Contoured mineral armor shell hugging the 1.11R ring crown with crisp beveled rim & central keel
    const zSeg = hingeZ - v * axialSpan;
    const taper = 1.0 - v * 0.22;
    const thetaMin = 0.14 + v * 0.04;
    const thetaMax = 0.14 + 0.58 * taper;
    const theta = thetaMin + u * (thetaMax - thetaMin);

    const crownArch = Math.sin(v * Math.PI) * ringRadius * 0.042;
    const keel = Math.pow(Math.sin(u * Math.PI), 1.35) * 0.095 * scaleFactor * (1 - v * 0.2);
    const bevelEdge = Math.sin(u * Math.PI) * Math.sin(Math.min(1, v * 1.08) * Math.PI * 0.88);
    const trailingFlare = v * v * 0.115 * scaleFactor;
    const thick = isOuter ? scaleThickness * (0.46 + 0.54 * bevelEdge) + keel : 0.0;
    const r = rInnerBase + crownArch + trailingFlare + thick;

    const xSeg = sideSign * r * Math.sin(theta);
    const ySeg = r * Math.cos(theta);
    return [xSeg - hingeX, ySeg - hingeY, zSeg - hingeZ];
  };

  // Top (outer) grid vertices: 0 .. gridVerts - 1
  // Map UVs onto a single sunlit scute face (avoiding squeezed 14-stripe wrap & dark top/bottom ring crevices!)
  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const p = evalShellPoint(u, v, true);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.08 + u * 0.12, 0.28 + v * 0.44);
    }
  }

  // Bottom (inner) grid vertices: gridVerts .. 2*gridVerts - 1
  for (let iv = 0; iv <= vSegs; iv++) {
    const v = iv / vSegs;
    for (let iu = 0; iu <= uSegs; iu++) {
      const u = iu / uSegs;
      const p = evalShellPoint(u, v, false);
      positions.push(p[0], p[1], p[2]);
      uvs.push(0.08 + u * 0.12, 0.28 + v * 0.44);
    }
  }

  // Helper respecting sideSign so outward normals always point away from the ring
  const pushTri = (a, b, c) => {
    if (sideSign > 0) {
      indices.push(a, b, c);
    } else {
      indices.push(a, c, b);
    }
  };

  // Outer surface
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = iv * cols + iu;
      const b = a + 1;
      const c = (iv + 1) * cols + iu;
      const d = c + 1;
      pushTri(a, b, c);
      pushTri(b, d, c);
    }
  }

  // Inner surface (reversed winding)
  for (let iv = 0; iv < vSegs; iv++) {
    for (let iu = 0; iu < uSegs; iu++) {
      const a = gridVerts + iv * cols + iu;
      const b = a + 1;
      const c = gridVerts + (iv + 1) * cols + iu;
      const d = c + 1;
      pushTri(a, c, b);
      pushTri(b, c, d);
    }
  }

  // Stitch perimeter edges (front, back, inner, outer lips)
  for (let iu = 0; iu < uSegs; iu++) {
    const t0 = iu;
    const t1 = iu + 1;
    const b0 = gridVerts + t0;
    const b1 = gridVerts + t1;
    pushTri(t0, b0, t1);
    pushTri(t1, b0, b1);

    const rt0 = vSegs * cols + iu;
    const rt1 = rt0 + 1;
    const rb0 = gridVerts + rt0;
    const rb1 = gridVerts + rt1;
    pushTri(rt0, rt1, rb0);
    pushTri(rt1, rb1, rb0);
  }
  for (let iv = 0; iv < vSegs; iv++) {
    const t0 = iv * cols;
    const t1 = (iv + 1) * cols;
    const b0 = gridVerts + t0;
    const b1 = gridVerts + t1;
    pushTri(t0, t1, b0);
    pushTri(t1, b1, b0);

    const ft0 = iv * cols + uSegs;
    const ft1 = (iv + 1) * cols + uSegs;
    const fb0 = gridVerts + ft0;
    const fb1 = gridVerts + ft1;
    pushTri(ft0, fb0, ft1);
    pushTri(ft1, fb0, fb1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a thin curved sub-carapace seam patch nestled directly beneath a curved dorsal scale.
 * @param {number} sideSign
 * @param {number} ringRadius
 */
function createCurvedSeamGeometry(sideSign, ringRadius) {
  const geo = new THREE.CylinderGeometry(
    ringRadius * 1.092,
    ringRadius * 1.092,
    SEGMENT_SPACING * 0.74,
    6,
    1,
    true,
    sideSign > 0 ? 0.18 : -0.64,
    0.46
  );
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek tapered anterior crown petal plate scaled for the Colossus head cowl.
 */
function createCrownPetalGeometry() {
  const s = HEAD_RADIUS / 5.4;
  const shape = new THREE.Shape();
  shape.moveTo(-0.85 * s, -1.6 * s);
  shape.lineTo(0.85 * s, -1.6 * s);
  shape.lineTo(0.55 * s, 1.1 * s);
  shape.lineTo(0.0, 1.65 * s);
  shape.lineTo(-0.55 * s, 1.1 * s);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24 * s,
    bevelEnabled: true,
    bevelThickness: 0.08 * s,
    bevelSize: 0.08 * s,
    bevelSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a curved faceted crystalline tooth geometry scaled for the Colossus circular maw.
 */
function createCrystalToothGeometry() {
  const s = HEAD_RADIUS / 5.4;
  const h = 2.25 * s;
  const geo = new THREE.ConeGeometry(0.24 * s, h, 5, 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (y + h * 0.5) / h;
    const curve = t * t * 0.42 * s;
    pos.setXYZ(i, x, y + h * 0.5, z - curve);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * LeviathanSystem Module:
 * - Zero sibling imports (reads terrain, obstacles, & Nomad sockets exclusively from GameState / EventBus)
 * - 48 matte sand-scoured chitin carapace segments + dorsal crests via InstancedMesh
 * - Tapered sculpted anterior armored crown + 8 interlocking petals + 54 crystalline fangs
 * - 3 pairs of curved, beveled, ring-hugging dorsal armor scales lifting cleanly from their trailing edge
 * - Exact same-frame endpoint-to-endpoint ScaleHook tethers synced via `nomad:poseUpdated`
 * - Lean 56-particle warm-ochre bow-wave & wake sand plume VFX (zero white confetti, zero shadows)
 */
export class LeviathanSystem {
  constructor() {
    this._scene = null;
    this._events = null;
    this._state = null;
    this._sim = null;

    this._root = new THREE.Group();
    this._root.name = 'LeviathanSystemRoot';

    // Body InstancedMeshes & continuous solid inner sub-carapace muscular core tube
    this._ringMesh = null;
    this._crestMesh = null;
    this._coreTubeMesh = null;
    this._coreTubePosAttr = null;
    this._coreTubeNormAttr = null;
    this._coreRadialSegs = 12;

    // Articulated Tapered Anterior Crown & Maw (batched InstancedMesh petals + teeth)
    this._headGroup = null;
    this._crownPetalsMesh = null;
    this._mawTeethMesh = null;
    this._petalFlare = 0;
    this._petalParent = new THREE.Object3D();
    this._petalDummy = new THREE.Object3D();
    this._petalParent.add(this._petalDummy);

    // 3 pairs of curved interactive dorsal prying scales (segments 4, 5, 6 directly ahead of rider)
    this._prySegmentIndices = [4, 5, 6];
    this._pryPairs = [];
    this._innerSeamMat = null;

    // Pre-allocated per-segment transform cache for sampleDorsalSurface & spine hitboxes (0 GC)
    this._segPos = new Array(SEGMENT_COUNT);
    this._segQuat = new Array(SEGMENT_COUNT);
    this._segRadius = new Float32Array(SEGMENT_COUNT);
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      this._segPos[i] = new THREE.Vector3(0, -40, -280 - i * SEGMENT_SPACING);
      this._segQuat[i] = new THREE.Quaternion();
      this._segRadius[i] = HEAD_RADIUS;
    }

    // PulseStake group & shockwave rings
    this._stakeGroup = null;
    this._stakeHammer = null;
    this._stakeHammerOffset = 0;
    this._shockRings = [];

    // ScaleHooks & Tethers
    this._hookGroup = null;
    this._hookLeftMesh = null;
    this._hookRightMesh = null;
    this._tetherLeftMesh = null;
    this._tetherRightMesh = null;

    // Layer 2: Dense Billowing Warm Golden-Amber Dust Plumes (104 billboards, 0 shadows, 0 GC)
    this._maxSandSpray = 104;
    this._sandSprayMesh = null;
    this._sprayCursor = 0;
    this._sPos = new Float32Array(this._maxSandSpray * 3);
    this._sVel = new Float32Array(this._maxSandSpray * 3);
    this._sSpin = new Float32Array(this._maxSandSpray);
    this._sAge = new Float32Array(this._maxSandSpray);
    this._sLife = new Float32Array(this._maxSandSpray);
    this._sScale = new Float32Array(this._maxSandSpray);
    this._sMode = new Uint8Array(this._maxSandSpray); // 0 billowing ochre plume, 1 ground-hugging collapse, 2 250m tsunami plume
    this._sprayColorDirty = false;

    // Layer 1: Ballistic Loose Sand Flecks & Cascading Granular Sheets (400 instanced, 0 shadows, 0 GC)
    this._maxSandRibbons = 400;
    this._sandRibbonMesh = null;
    this._ribbonCursor = 0;
    this._rPos = new Float32Array(this._maxSandRibbons * 3);
    this._rVel = new Float32Array(this._maxSandRibbons * 3);
    this._rAge = new Float32Array(this._maxSandRibbons);
    this._rLife = new Float32Array(this._maxSandRibbons);
    this._rWidth = new Float32Array(this._maxSandRibbons);
    this._rLength = new Float32Array(this._maxSandRibbons);
    this._ribbonColorDirty = false;
    this._prySandTimer = 0;

    // Layer 1B: Tiny Warm Metallic ScaleHook Tension Glints (24 instanced, additive, 0 shadows, 0 GC)
    this._maxHookGlints = 24;
    this._hookGlintMesh = null;
    this._glintCursor = 0;
    this._gPos = new Float32Array(this._maxHookGlints * 3);
    this._gVel = new Float32Array(this._maxHookGlints * 3);
    this._gAge = new Float32Array(this._maxHookGlints);
    this._gLife = new Float32Array(this._maxHookGlints);
    this._gScale = new Float32Array(this._maxHookGlints);
    this._gSpin = new Float32Array(this._maxHookGlints);
    this._hadActiveGlints = true;
    this._hookFrictionTimer = 0;

    // 48-slot GPU plow trail writer state (writes into GameState.plowTrailPosRad with zero GC)
    this._plowCursor = 0;
    this._lastPlowX = Number.NaN;
    this._lastPlowZ = Number.NaN;

    this._hadActiveSpray = true;
    this._hadActiveRibbon = true;

    // Shared sun direction synced from init(scene, context)
    this._sunDir = new THREE.Vector3(0.55, 0.36, -0.75).normalize();

    // Reusable scratch objects (ZERO per-frame heap allocations)
    this._vA = new THREE.Vector3();
    this._vB = new THREE.Vector3();
    this._vC = new THREE.Vector3();
    this._vLerpCenter = new THREE.Vector3();
    this._vForward = new THREE.Vector3();
    this._vRight = new THREE.Vector3();
    this._vUp = new THREE.Vector3();
    this._vCamRight = new THREE.Vector3();
    this._vCamUp = new THREE.Vector3();
    this._vWorldUp = new THREE.Vector3(0, 1, 0);
    this._vZAxis = new THREE.Vector3(0, 0, 1);
    this._vScale = new THREE.Vector3();
    this._eScratch = new THREE.Euler();
    this._qSeg = new THREE.Quaternion();
    this._qLerpSeg = new THREE.Quaternion();
    this._qRoll = new THREE.Quaternion();
    this._qRiderRoll = new THREE.Quaternion();
    this._qAlign = new THREE.Quaternion();
    this._qSpin = new THREE.Quaternion();
    this._m4 = new THREE.Matrix4();
    this._mBasis = new THREE.Matrix4();
    this._cScratch = new THREE.Color();

    // Cached rider dorsal/flank anchor, continuous axial position & hook target sockets
    this._riderPos = new THREE.Vector3();
    this._riderQuat = new THREE.Quaternion();
    this._riderRoll = 0;
    this._riderSegPos = 6.28;
    this._hookTargetLeft = new THREE.Vector3();
    this._hookTargetRight = new THREE.Vector3();

    this._simInputs = {
      nomadX: 0,
      nomadY: 0,
      nomadZ: 0,
      steerInput: 0,
      throttle: 0,
      surge: false,
      brake: false,
      diveHeld: false,
      diveTapped: false,
      powerCarve: false,
    };

    this._geometries = [];
    this._materials = [];
    this._textures = [];
    this._unsubs = [];
    this._emitTimer = 0;
    this._rainTimer = 0;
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

    const maxAniso = context.renderer
      ? Math.min(context.renderer.capabilities.getMaxAnisotropy(), 4)
      : 4;

    this._sim = new LeviathanStateMachine({
      getSandHeight: (x, z) => this._state.getSandHeight(x, z),
      getObstacles: () => this._state.obstacles,
      onEvent: (name, payload) => this._handleSimEvent(name, payload),
    });

    this._buildBodyAndCrown(maxAniso);
    this._buildPulseStake();
    this._buildScaleHooks();
    this._buildParticlePools();

    this._scene.add(this._root);

    // Register zero-GC dorsal/flank carapace surface solver on shared GameState for Nomad 2-bone IK
    this._state.sampleDorsalSurface = (ringIdx, lateralAngle, outPos, outNormal) =>
      this.sampleDorsalSurface(ringIdx, lateralAngle, outPos, outNormal);

    this._unsubs.push(
      this._events.on('input:plantStake', () => {
        this._sim.plantPulseStake(
          this._state.nomadPosition.x,
          this._state.nomadPosition.z,
          this._state.nomadForward.x,
          this._state.nomadForward.z
        );
      }),
      this._events.on('input:toggleHook', () => {
        const st = this._sim.state;
        if (st === LeviathanState.RIDING || st === LeviathanState.MOUNTING) {
          this._sim.dismount();
        } else {
          this._sim.tryMount(
            this._state.nomadPosition.x,
            this._state.nomadPosition.y,
            this._state.nomadPosition.z
          );
        }
      }),
      // Same-frame exact ScaleHook tether sync immediately after Nomad hand sockets update
      this._events.on('nomad:poseUpdated', () => {
        this._updateScaleHooks();
      }),
      // Delicate golden sand scuff puffs when Nomad drags boot in Drift-Step
      this._events.on('nomad:driftScuff', (p) => {
        if (!p) return;
        const side = p.side || 1;
        for (let k = 0; k < 4; k++) {
          this._emitSandSpray(
            p.x + (Math.random() - 0.5) * 0.22,
            p.y + 0.08 + Math.random() * 0.08,
            p.z + (Math.random() - 0.5) * 0.22,
            (p.dirX || 0) * side * (1.2 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.4,
            0.75 + Math.random() * 0.65,
            (p.dirZ || 0) * side * (1.2 + Math.random() * 1.1) + (Math.random() - 0.5) * 0.4,
            0.38 + Math.random() * 0.22,
            0.32 + Math.random() * 0.18,
            1
          );
        }
      }),
      this._events.on('gym:reset', () => {
        this.reset();
      })
    );

    this.reset();
  }

  /**
   * Computes exact world-space position and outward armor normal on the curved carapace
   * at continuous axial spine index `ringIdx` (supports fractional payout positions!)
   * and circumferential angle `lateralAngle` (0 = dorsal crest, +left, -right).
   * Zero per-frame heap allocations.
   *
   * @param {number} ringIdx
   * @param {number} lateralAngle
   * @param {THREE.Vector3} outPos
   * @param {THREE.Vector3} outNormal
   */
  sampleDorsalSurface(ringIdx, lateralAngle, outPos, outNormal) {
    const clamped = Math.max(0, Math.min(SEGMENT_COUNT - 1, ringIdx));
    const idx0 = Math.floor(clamped);
    const idx1 = Math.min(SEGMENT_COUNT - 1, idx0 + 1);
    const frac = clamped - idx0;

    let r;
    if (frac <= 0.0001 || idx0 === idx1) {
      this._vLerpCenter.copy(this._segPos[idx0]);
      this._qLerpSeg.copy(this._segQuat[idx0]);
      r = this._segRadius[idx0];
    } else {
      this._vLerpCenter.lerpVectors(this._segPos[idx0], this._segPos[idx1], frac);
      this._qLerpSeg.slerpQuaternions(this._segQuat[idx0], this._segQuat[idx1], frac);
      r = this._segRadius[idx0] + (this._segRadius[idx1] - this._segRadius[idx0]) * frac;
    }

    // Match exact peak outer carapace curvature of createArmorRingGeometry (peak radius 1.11)
    const surfR = r * 1.11;
    const sinA = Math.sin(lateralAngle);
    const cosA = Math.cos(lateralAngle);

    // Local outward radial normal on cylinder (+X is Left, +Y is Dorsal Up)
    outNormal.set(sinA, cosA, 0).applyQuaternion(this._qLerpSeg).normalize();
    outPos.copy(outNormal).multiplyScalar(surfR).add(this._vLerpCenter);
    return true;
  }

  reset() {
    this._sim.reset();
    this._stakeGroup.visible = false;
    this._headGroup.visible = false;
    this._ringMesh.visible = false;
    this._crestMesh.visible = false;
    if (this._coreTubeMesh) this._coreTubeMesh.visible = false;
    this._hookGroup.visible = false;
    for (let i = 0; i < this._pryPairs.length; i++) {
      this._pryPairs[i].root.visible = false;
    }
    for (let i = 0; i < this._shockRings.length; i++) {
      this._shockRings[i].active = false;
      this._shockRings[i].mesh.visible = false;
    }
    if (this._state && this._state.leviathanColliders) {
      for (let i = 0; i < this._state.leviathanColliders.length; i++) {
        this._state.leviathanColliders[i].active = false;
      }
    }
    this._sAge.fill(999);
    this._sMode.fill(0);
    this._rAge.fill(999);
    this._gAge.fill(999);
    this._hadActiveSpray = true;
    this._hadActiveRibbon = true;
    this._hadActiveGlints = true;
    this._hookFrictionTimer = 0;
    if (this._sandSprayMesh) this._sandSprayMesh.visible = false;
    if (this._sandRibbonMesh) this._sandRibbonMesh.visible = false;
    if (this._hookGlintMesh) this._hookGlintMesh.visible = false;
    this._riderRoll = 0;
    this._riderSegPos = 6.22;
    this._plowCursor = 0;
    this._lastPlowX = Number.NaN;
    this._lastPlowZ = Number.NaN;
    if (this._state) {
      this._state.plowTrailActive = false;
      this._state.plowHead.set(0, 0, 9.6, 0);
      this._state.plowDir.set(0, 1, 0, 0);
      if (this._state.plowTrailPosRad) {
        for (let i = 0; i < this._state.plowTrailPosRad.length; i++) {
          this._state.plowTrailPosRad[i].set(0, 0, 10.0, 0);
        }
      }
      this._state.furrowActive = false;
    }
    this._syncStateToGameState();
  }

  /**
   * Populates the rider's dorsal anchor transform (zero GC).
   * @param {THREE.Vector3} outPos
   * @param {THREE.Quaternion} outQuat
   */
  getRiderAnchorTransform(outPos, outQuat) {
    outPos.copy(this._riderPos);
    outQuat.copy(this._riderQuat);
  }

  /** @param {string} name @param {any} payload */
  _handleSimEvent(name, payload) {
    if (name === 'pulseStake:planted') {
      this._stakeGroup.position.set(payload.x, payload.y, payload.z);
      this._stakeGroup.visible = true;
      this._spawnSandBurst(payload.x, payload.y + 0.3, payload.z, 8, 5, 5.2, 0.75);
    } else if (name === 'pulseStake:thump') {
      this._stakeHammerOffset = 0.38;
      this._triggerShockwaveRing(payload.x, payload.y + 0.25, payload.z);
      this._spawnSandBurst(payload.x, payload.y + 0.2, payload.z, 6, 4, 6.0, 0.85);
    } else if (name === 'leviathan:breach') {
      this._stakeGroup.visible = false;
      this._spawnBreachGeyser(payload.position.x, payload.position.y, payload.position.z, 1.0);
    } else if (name === 'leviathan:porpoiseBreach') {
      this._spawnBreachGeyser(
        payload.position.x,
        payload.position.y,
        payload.position.z,
        payload.intensity ?? 0.9
      );
    } else if (name === 'leviathan:breachSlam') {
      this._spawnSandBurst(
        payload.position.x,
        payload.position.y + 0.8,
        payload.position.z,
        34,
        22,
        19.5,
        1.8
      );
    } else if (name === 'leviathan:diveStart') {
      this._spawnSandBurst(payload.x, payload.y + 0.5, payload.z, 14, 10, 11.5, 1.15);
    } else if (name === 'leviathan:dismount') {
      // Clear lingering high mid-air riding dust puffs cleanly so dismount stays crisp
      this._clearElevatedMidAirSpray();
    } else if (name === 'leviathan:diveCrater') {
      this._spawnDismountCollapsePlume(payload.x, payload.y, payload.z);
    } else if (name === 'leviathan:mesaScrape') {
      this._spawnSandBurst(payload.x, payload.y, payload.z, 12, 8, 11.5, 1.25);
    }
    this._events.emit(name, payload);
  }

  /**
   * Installs lightweight WebGL2 carapace weathering on chitin armor materials:
   * - Subtle wind-settled golden-ochre sand dust on upward-facing normals (smoothstep 0.45..0.92)
   * - Crisp warm grazing Fresnel/sun rim-light so the 54-ring wall separates cleanly against sunlit dust
   * Handles non-uniformly scaled InstancedMesh rings and regular meshes via orthonormal viewMatrix^T.
   * @param {THREE.MeshStandardMaterial} material
   */
  _installCarapaceWeathering(material) {
    const sunDir = this._sunDir;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uSunDir = { value: sunDir };

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vLevWorldPos;
          varying vec3 vLevWorldNormal;
          varying vec2 vLevUv;`
        )
        .replace(
          '#include <defaultnormal_vertex>',
          `#include <defaultnormal_vertex>
          vLevWorldNormal = normalize((vec4(transformedNormal, 0.0) * viewMatrix).xyz);
          vLevUv = uv;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 levWp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            levWp = instanceMatrix * levWp;
          #endif
          vLevWorldPos = (modelMatrix * levWp).xyz;`
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uSunDir;
          varying vec3 vLevWorldPos;
          varying vec3 vLevWorldNormal;
          varying vec2 vLevUv;`
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 levWN = normalize(vLevWorldNormal);
          // Deepen inter-ring overlap crevices near anterior/posterior ring seams so overhead views keep ancient weight
          float levRingEdge = max(
            smoothstep(0.24, 0.0, vLevUv.y),
            smoothstep(0.76, 1.0, vLevUv.y)
          );
          float levScuteGroove = pow(abs(sin(vLevUv.x * 43.982297)), 8.0);
          diffuseColor.rgb *= (1.0 - levRingEdge * 0.42 - levScuteGroove * 0.14);

          // Wind-settled dry golden-ochre ridge dust on upward-facing carapace normals with weathered micro-patch breakup
          float levDustUp = smoothstep(0.42, 0.90, levWN.y);
          float levDustPatch = 0.62 + 0.38 * sin(vLevWorldPos.x * 0.31 + vLevWorldPos.z * 0.23) * cos(vLevWorldPos.x * 0.13 - vLevWorldPos.z * 0.29);
          float levCrestSun = smoothstep(0.15, 0.85, dot(levWN, uSunDir));
          vec3 levSettledSand = mix(vec3(0.54, 0.30, 0.11), vec3(0.76, 0.47, 0.19), levCrestSun);
          diffuseColor.rgb = mix(diffuseColor.rgb, levSettledSand, levDustUp * levDustPatch * (1.0 - levRingEdge * 0.7) * 0.44);`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.98, levDustUp * 0.52);`
        )
        .replace(
          '#include <opaque_fragment>',
          `// Crisp warm grazing Fresnel & sun rim-light separating the 54-ring chitin silhouette against sunlit dust
          vec3 levViewDir = normalize(cameraPosition - vLevWorldPos);
          float levNdotV = clamp(dot(levWN, levViewDir), 0.0, 1.0);
          float levFresnel = pow(1.0 - levNdotV, 3.2);
          float levSunAlign = smoothstep(-0.18, 0.72, dot(levWN, uSunDir));
          float levBackScatter = pow(max(dot(-levViewDir, uSunDir), 0.0), 2.5);
          float levRimMask = (levSunAlign * 0.72 + levBackScatter * 0.28) * smoothstep(-0.35, 0.35, levWN.y);
          outgoingLight += vec3(0.88, 0.48, 0.14) * levFresnel * levRimMask * 0.46;
          #include <opaque_fragment>`
        );
    };
    material.customProgramCacheKey = () => 'erg-carapace-weathering-v2';
  }

  /** @param {number} maxAnisotropy */
  _buildBodyAndCrown(maxAnisotropy) {
    const tex = createCarapaceTextures(maxAnisotropy);
    const innerTissueTex = createInnerTissueTexture(maxAnisotropy);
    this._textures.push(tex.colorMap, tex.bumpMap, tex.roughnessMap, innerTissueTex);

    const ringGeo = createArmorRingGeometry();
    const crestGeo = createDorsalCrestGeometry();
    const crownPetalGeo = createCrownPetalGeometry();
    this._geometries.push(ringGeo, crestGeo, crownPetalGeo);

    // Matte ancient sand-scoured mineral chitin with crisp grazing-sun bevel relief & wind-settled sand dust
    const carapaceMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.colorMap,
      bumpMap: tex.bumpMap,
      bumpScale: 0.44,
      roughnessMap: tex.roughnessMap,
      roughness: 0.91,
      metalness: 0.04,
      envMapIntensity: 0.2,
    });
    this._installCarapaceWeathering(carapaceMat);

    const crestMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: tex.colorMap,
      bumpMap: tex.bumpMap,
      bumpScale: 0.22,
      roughness: 0.87,
      metalness: 0.05,
      envMapIntensity: 0.16,
    });
    const pryPlateMat = new THREE.MeshStandardMaterial({
      color: 0xe2c9a6,
      map: tex.colorMap,
      bumpMap: tex.bumpMap,
      bumpScale: 0.34,
      roughnessMap: tex.roughnessMap,
      roughness: 0.88,
      metalness: 0.04,
      envMapIntensity: 0.18,
    });
    this._installCarapaceWeathering(pryPlateMat);
    // Sensitive darker warm-ochre/amber organic inner tissue revealed under lifted dorsal plates
    const innerSeamMat = new THREE.MeshStandardMaterial({
      color: 0xa4582a,
      map: innerTissueTex,
      emissive: 0x6b2c0c,
      emissiveIntensity: 0.54,
      roughness: 0.52,
      metalness: 0.04,
      envMapIntensity: 0.12,
      side: THREE.DoubleSide,
    });
    this._innerSeamMat = innerSeamMat;

    // Continuous solid sub-carapace muscular core material (seals entire interior!)
    const coreTubeMat = new THREE.MeshStandardMaterial({
      color: 0x4c3020,
      map: innerTissueTex,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.08,
      side: THREE.DoubleSide,
    });
    this._materials.push(carapaceMat, crestMat, pryPlateMat, innerSeamMat, coreTubeMat);

    // 48 articulated overlapping carapace armor rings (primary shadow-casting silhouette)
    this._ringMesh = new THREE.InstancedMesh(ringGeo, carapaceMat, SEGMENT_COUNT);
    this._ringMesh.castShadow = true;
    this._ringMesh.receiveShadow = true;
    this._ringMesh.frustumCulled = false;

    // 48 dorsal spine ridge crests (secondary trim: shadow disabled for locked 60 FPS)
    this._crestMesh = new THREE.InstancedMesh(crestGeo, crestMat, SEGMENT_COUNT);
    this._crestMesh.castShadow = false;
    this._crestMesh.receiveShadow = false;
    this._crestMesh.frustumCulled = false;

    // Organic per-segment weathering & subtle sand-dust tint from sunlit crown to darker iron-umber tail
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const t = i / (SEGMENT_COUNT - 1);
      const sandDust = Math.max(0, 1 - t * 1.15) * 0.06;
      const shade = 0.99 - t * 0.25 + Math.sin(i * 1.9) * 0.04;
      this._cScratch.setRGB(
        shade * (1.05 + sandDust),
        shade * (0.98 + sandDust * 0.65),
        shade * (0.89 + sandDust * 0.25)
      );
      this._ringMesh.setColorAt(i, this._cScratch);

      const crestShade = 0.56 - t * 0.14 + Math.sin(i * 2.3) * 0.03;
      this._cScratch.setRGB(crestShade * 1.12, crestShade * 0.92, crestShade * 0.72);
      this._crestMesh.setColorAt(i, this._cScratch);
    }
    if (this._ringMesh.instanceColor) {
      this._ringMesh.instanceColor.needsUpdate = true;
    }
    if (this._crestMesh.instanceColor) {
      this._crestMesh.instanceColor.needsUpdate = true;
    }

    // Continuous solid opaque inner muscular core tube spanning all 48 segments (0 GC, 1 draw call, analytical normals!)
    const cRad = this._coreRadialSegs;
    const cCols = cRad + 1;
    const bodyVerts = SEGMENT_COUNT * cCols;
    const totalVerts = bodyVerts + 2; // + front cap center + tail cap center
    const corePositions = new Float32Array(totalVerts * 3);
    const coreNormals = new Float32Array(totalVerts * 3);
    const coreUvs = new Float32Array(totalVerts * 2);
    const coreIndices = [];
    for (let i = 0; i < SEGMENT_COUNT; i++) {
      const v = i / (SEGMENT_COUNT - 1);
      for (let s = 0; s <= cRad; s++) {
        const u = s / cRad;
        const idx = i * cCols + s;
        coreUvs[idx * 2] = u;
        coreUvs[idx * 2 + 1] = v * 12.0;
        coreNormals[idx * 3 + 1] = 1;
      }
    }
    coreUvs[bodyVerts * 2] = 0.5;
    coreUvs[bodyVerts * 2 + 1] = 0.0;
    coreNormals[bodyVerts * 3 + 2] = 1;
    coreUvs[(bodyVerts + 1) * 2] = 0.5;
    coreUvs[(bodyVerts + 1) * 2 + 1] = 1.0;
    coreNormals[(bodyVerts + 1) * 3 + 2] = -1;

    for (let i = 0; i < SEGMENT_COUNT - 1; i++) {
      for (let s = 0; s < cRad; s++) {
        const a = i * cCols + s;
        const b = a + 1;
        const c = (i + 1) * cCols + s;
        const d = c + 1;
        coreIndices.push(a, c, b, b, c, d);
      }
    }
    // Solid front & rear cap triangles so core tube is 100% watertight
    const frontCapIdx = bodyVerts;
    const tailCapIdx = bodyVerts + 1;
    const tailRingStart = (SEGMENT_COUNT - 1) * cCols;
    for (let s = 0; s < cRad; s++) {
      coreIndices.push(frontCapIdx, s, s + 1);
      coreIndices.push(tailCapIdx, tailRingStart + s + 1, tailRingStart + s);
    }

    const coreTubeGeo = new THREE.BufferGeometry();
    this._coreTubePosAttr = new THREE.BufferAttribute(corePositions, 3);
    this._coreTubePosAttr.setUsage(THREE.DynamicDrawUsage);
    this._coreTubeNormAttr = new THREE.BufferAttribute(coreNormals, 3);
    this._coreTubeNormAttr.setUsage(THREE.DynamicDrawUsage);
    coreTubeGeo.setAttribute('position', this._coreTubePosAttr);
    coreTubeGeo.setAttribute('normal', this._coreTubeNormAttr);
    coreTubeGeo.setAttribute('uv', new THREE.BufferAttribute(coreUvs, 2));
    coreTubeGeo.setIndex(coreIndices);
    this._geometries.push(coreTubeGeo);

    this._coreTubeMesh = new THREE.Mesh(coreTubeGeo, coreTubeMat);
    this._coreTubeMesh.frustumCulled = false;
    this._coreTubeMesh.castShadow = false;
    this._coreTubeMesh.receiveShadow = false;
    this._coreTubeMesh.visible = false;

    this._root.add(this._coreTubeMesh);
    this._root.add(this._ringMesh);
    this._root.add(this._crestMesh);

    // === TAPERED ANTERIOR ARMORED CROWN & CRYSTALLINE MAW (1.8x COLOSSUS SCALE) ===
    const headScale = HEAD_RADIUS / 5.4;
    this._headGroup = new THREE.Group();

    const cowlPts = [
      new THREE.Vector2(HEAD_RADIUS * 1.04, -3.4 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 1.12, -1.6 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 1.02, 0.4 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 0.86, 2.2 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 0.72, 3.35 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 0.58, 3.15 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 0.48, -2.2 * headScale),
    ];
    const cowlGeo = new THREE.LatheGeometry(cowlPts, 24);
    cowlGeo.rotateX(Math.PI / 2);
    cowlGeo.computeVertexNormals();
    this._geometries.push(cowlGeo);

    const cowlMesh = new THREE.Mesh(cowlGeo, carapaceMat);
    cowlMesh.castShadow = true;
    cowlMesh.receiveShadow = true;
    this._headGroup.add(cowlMesh);

    // All 16 anterior crown petals & rear tiered ridge plates batched into a SINGLE InstancedMesh (saves 15 draw calls!)
    const petalCount = 8;
    this._crownPetalsMesh = new THREE.InstancedMesh(crownPetalGeo, carapaceMat, petalCount * 2);
    this._crownPetalsMesh.castShadow = false;
    this._crownPetalsMesh.receiveShadow = true;
    const petalDummy = new THREE.Object3D();
    const petalParent = new THREE.Object3D();
    petalParent.add(petalDummy);
    let pIdx = 0;
    for (let p = 0; p < petalCount; p++) {
      const ang = (p / petalCount) * Math.PI * 2 + Math.PI / 8;
      petalParent.rotation.set(0, 0, ang);
      petalDummy.position.set(0, HEAD_RADIUS * 0.94, 0.85 * headScale);
      petalDummy.rotation.set(0.24, 0, 0);
      petalDummy.scale.set(1, 1, 1);
      petalParent.updateMatrixWorld(true);
      this._crownPetalsMesh.setMatrixAt(pIdx, petalDummy.matrixWorld);
      this._cScratch.setHex(p % 2 === 0 ? 0xb89a78 : 0xffffff);
      this._crownPetalsMesh.setColorAt(pIdx, this._cScratch);
      pIdx++;
    }
    for (let p = 0; p < petalCount; p++) {
      const ang = (p / petalCount) * Math.PI * 2;
      petalParent.rotation.set(0, 0, ang);
      petalDummy.position.set(0, HEAD_RADIUS * 1.04, -1.35 * headScale);
      petalDummy.rotation.set(0.32, 0, 0);
      petalDummy.scale.set(1.18, 0.9, 1.24);
      petalParent.updateMatrixWorld(true);
      this._crownPetalsMesh.setMatrixAt(pIdx, petalDummy.matrixWorld);
      this._cScratch.setHex(p % 2 === 0 ? 0xffffff : 0xb29472);
      this._crownPetalsMesh.setColorAt(pIdx, this._cScratch);
      pIdx++;
    }
    this._crownPetalsMesh.instanceMatrix.needsUpdate = true;
    if (this._crownPetalsMesh.instanceColor) {
      this._crownPetalsMesh.instanceColor.needsUpdate = true;
    }
    this._headGroup.add(this._crownPetalsMesh);

    // Deeply recessed, solid multi-layered circular maw funnel + opaque throat & rear bulkhead (ZERO see-through!)
    const funnelPts = [
      new THREE.Vector2(HEAD_RADIUS * 0.72, 3.3 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 0.64, 2.55 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 0.56, 2.1 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 0.58, 1.55 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 0.45, 0.7 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 0.47, 0.15 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 0.32, -0.95 * headScale),
      new THREE.Vector2(HEAD_RADIUS * 0.18, -2.15 * headScale),
      new THREE.Vector2(0.01, -2.65 * headScale),
    ];
    const throatGeo = new THREE.LatheGeometry(funnelPts, 24);
    throatGeo.rotateX(Math.PI / 2);
    throatGeo.computeVertexNormals();
    const throatMat = new THREE.MeshStandardMaterial({
      color: 0x241109,
      map: innerTissueTex,
      emissive: 0x451707,
      emissiveIntensity: 0.48,
      roughness: 0.88,
      side: THREE.DoubleSide,
    });

    // Opaque rear collar bulkhead sealing the head-to-body junction completely
    const bulkheadGeo = new THREE.CircleGeometry(HEAD_RADIUS * 1.03, 20);
    const bulkheadMat = new THREE.MeshStandardMaterial({
      color: 0x261a12,
      roughness: 0.94,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });
    this._geometries.push(throatGeo, bulkheadGeo);
    this._materials.push(throatMat, bulkheadMat);

    const throatMesh = new THREE.Mesh(throatGeo, throatMat);
    this._headGroup.add(throatMesh);

    const bulkheadMesh = new THREE.Mesh(bulkheadGeo, bulkheadMat);
    bulkheadMesh.position.z = -3.15 * headScale;
    this._headGroup.add(bulkheadMesh);

    const coreGeo = new THREE.CircleGeometry(HEAD_RADIUS * 0.24, 16);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x8f3410, side: THREE.DoubleSide });
    this._geometries.push(coreGeo);
    this._materials.push(coreMat);
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.z = -2.35 * headScale;
    this._headGroup.add(coreMesh);

    // 3 concentric rings of 54 curved crystalline fangs inside the crown
    const toothGeo = createCrystalToothGeometry();
    const toothMat = new THREE.MeshPhysicalMaterial({
      color: 0xf4ead5,
      emissive: 0x261a0e,
      emissiveIntensity: 0.14,
      roughness: 0.2,
      metalness: 0.06,
      clearcoat: 0.8,
      clearcoatRoughness: 0.15,
    });
    this._geometries.push(toothGeo);
    this._materials.push(toothMat);

    const ringSpecs = [
      { count: 24, radius: HEAD_RADIUS * 0.66, z: 2.95 * headScale, scale: 0.95, tilt: 1.24 },
      { count: 18, radius: HEAD_RADIUS * 0.56, z: 1.75 * headScale, scale: 0.82, tilt: 1.38 },
      { count: 12, radius: HEAD_RADIUS * 0.42, z: 0.45 * headScale, scale: 0.68, tilt: 1.48 },
    ];
    const totalTeeth = ringSpecs.reduce((acc, r) => acc + r.count, 0);
    this._mawTeethMesh = new THREE.InstancedMesh(toothGeo, toothMat, totalTeeth);

    const dummy = new THREE.Object3D();
    let tIdx = 0;
    for (const spec of ringSpecs) {
      for (let k = 0; k < spec.count; k++) {
        const ang = (k / spec.count) * Math.PI * 2 + spec.z * 0.25;
        dummy.position.set(Math.cos(ang) * spec.radius, Math.sin(ang) * spec.radius, spec.z);
        dummy.rotation.set(0, 0, ang + Math.PI / 2);
        dummy.rotateX(spec.tilt);
        const sVar = spec.scale * (0.9 + ((k * 7) % 5) * 0.05);
        dummy.scale.set(sVar, sVar, sVar);
        dummy.updateMatrix();
        this._mawTeethMesh.setMatrixAt(tIdx++, dummy.matrix);
      }
    }
    this._mawTeethMesh.instanceMatrix.needsUpdate = true;
    this._headGroup.add(this._mawTeethMesh);

    this._root.add(this._headGroup);

    // === 3 PAIRS OF CURVED, RING-HUGGING DORSAL PRYING SCALES (segments 4, 5, 6) ===
    const rRef = HEAD_RADIUS * 1.072;
    const hingeTheta = 0.38;
    const hingeXAbs = rRef * Math.sin(hingeTheta);
    const hingeY = rRef * Math.cos(hingeTheta);
    const hingeZ = SEGMENT_SPACING * 0.45;

    const scaleGeoL = createCurvedDorsalScaleGeometry(1, HEAD_RADIUS, hingeXAbs, hingeY, hingeZ);
    const scaleGeoR = createCurvedDorsalScaleGeometry(-1, HEAD_RADIUS, -hingeXAbs, hingeY, hingeZ);
    const seamGeoL = createCurvedSeamGeometry(1, HEAD_RADIUS);
    const seamGeoR = createCurvedSeamGeometry(-1, HEAD_RADIUS);
    this._geometries.push(scaleGeoL, scaleGeoR, seamGeoL, seamGeoR);

    for (let p = 0; p < this._prySegmentIndices.length; p++) {
      // Positioned directly at the segment center so curved scales hug ring geometry seamlessly
      const pairRoot = new THREE.Group();
      pairRoot.visible = false;

      // Exposed curved sub-carapace seam strips revealed when scales pry open
      const seamL = new THREE.Mesh(seamGeoL, innerSeamMat);
      const seamR = new THREE.Mesh(seamGeoR, innerSeamMat);
      seamL.castShadow = false;
      seamL.receiveShadow = false;
      seamR.castShadow = false;
      seamR.receiveShadow = false;
      pairRoot.add(seamL, seamR);

      // Left curved dorsal scale hinged at its anterior (+Z) edge
      const pivotL = new THREE.Group();
      pivotL.position.set(hingeXAbs, hingeY, hingeZ);
      const meshL = new THREE.Mesh(scaleGeoL, pryPlateMat);
      meshL.castShadow = false;
      meshL.receiveShadow = true;
      pivotL.add(meshL);
      pairRoot.add(pivotL);

      // Right curved dorsal scale hinged at its anterior (+Z) edge
      const pivotR = new THREE.Group();
      pivotR.position.set(-hingeXAbs, hingeY, hingeZ);
      const meshR = new THREE.Mesh(scaleGeoR, pryPlateMat);
      meshR.castShadow = false;
      meshR.receiveShadow = true;
      pivotR.add(meshR);
      pairRoot.add(pivotR);

      // Exact dorsal plate latch sockets seated on the raised beveled lip of each curved scale
      // (z = -0.35m in seg space -> clean ~4m normal cable, ~6.5m straight-Q, ~11-13m R-turn payout!)
      const lipTheta = 0.25;
      const lipR = HEAD_RADIUS * 1.135;
      const latchLocalZ = -0.35 - hingeZ;
      const hookAnchorL = new THREE.Object3D();
      hookAnchorL.position.set(
        lipR * Math.sin(lipTheta) - hingeXAbs,
        lipR * Math.cos(lipTheta) - hingeY,
        latchLocalZ
      );
      pivotL.add(hookAnchorL);

      const hookAnchorR = new THREE.Object3D();
      hookAnchorR.position.set(
        -lipR * Math.sin(lipTheta) + hingeXAbs,
        lipR * Math.cos(lipTheta) - hingeY,
        latchLocalZ
      );
      pivotR.add(hookAnchorR);

      this._root.add(pairRoot);
      this._pryPairs.push({
        segIdx: this._prySegmentIndices[p],
        root: pairRoot,
        pivotL,
        pivotR,
        hookAnchorL,
        hookAnchorR,
      });
    }
  }

  /**
   * Builds a composite 6-part PulseStake and 3 pooled expanding ground shockwave rings.
   */
  _buildPulseStake() {
    this._stakeGroup = new THREE.Group();
    this._stakeGroup.visible = false;

    const darkIronMat = new THREE.MeshStandardMaterial({
      color: 0x3b3532,
      roughness: 0.46,
      metalness: 0.72,
    });
    const bronzeMat = new THREE.MeshStandardMaterial({
      color: 0xb57c43,
      roughness: 0.38,
      metalness: 0.68,
    });
    const amberGlowMat = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 1.1,
      roughness: 0.3,
    });
    this._materials.push(darkIronMat, bronzeMat, amberGlowMat);

    const spikeGeo = new THREE.ConeGeometry(0.16, 0.9, 8);
    spikeGeo.rotateX(Math.PI);
    const spike = new THREE.Mesh(spikeGeo, darkIronMat);
    spike.position.y = 0.25;
    spike.castShadow = true;
    this._stakeGroup.add(spike);

    const collarGeo = new THREE.CylinderGeometry(0.32, 0.42, 0.16, 8);
    const collar = new THREE.Mesh(collarGeo, bronzeMat);
    collar.position.y = 0.1;
    collar.castShadow = true;
    this._stakeGroup.add(collar);

    const shaftGeo = new THREE.CylinderGeometry(0.11, 0.13, 1.45, 10);
    const shaft = new THREE.Mesh(shaftGeo, darkIronMat);
    shaft.position.y = 0.85;
    shaft.castShadow = true;
    this._stakeGroup.add(shaft);

    const bandGeo = new THREE.TorusGeometry(0.16, 0.032, 8, 16);
    bandGeo.rotateX(Math.PI / 2);
    const band = new THREE.Mesh(bandGeo, amberGlowMat);
    band.position.y = 1.22;
    this._stakeGroup.add(band);

    const hammerGeo = new THREE.CylinderGeometry(0.24, 0.22, 0.36, 10);
    this._stakeHammer = new THREE.Mesh(hammerGeo, bronzeMat);
    this._stakeHammer.position.y = 1.62;
    this._stakeHammer.castShadow = true;
    this._stakeGroup.add(this._stakeHammer);

    const capGeo = new THREE.CylinderGeometry(0.08, 0.18, 0.22, 8);
    const cap = new THREE.Mesh(capGeo, darkIronMat);
    cap.position.y = 0.26;
    this._stakeHammer.add(cap);

    this._geometries.push(spikeGeo, collarGeo, shaftGeo, bandGeo, hammerGeo, capGeo);
    this._root.add(this._stakeGroup);

    // Soft feathered dust-ripple pulse texture (replaces flat solid floor ring!)
    const pulseCanvas = document.createElement('canvas');
    pulseCanvas.width = 64;
    pulseCanvas.height = 64;
    const pCtx = pulseCanvas.getContext('2d');
    const pGrad = pCtx.createRadialGradient(32, 32, 16, 32, 32, 31);
    pGrad.addColorStop(0.0, 'rgba(228, 174, 108, 0.0)');
    pGrad.addColorStop(0.55, 'rgba(232, 182, 118, 0.42)');
    pGrad.addColorStop(0.82, 'rgba(216, 160, 94, 0.22)');
    pGrad.addColorStop(1.0, 'rgba(202, 146, 82, 0.0)');
    pCtx.fillStyle = pGrad;
    pCtx.fillRect(0, 0, 64, 64);
    const pulseTex = new THREE.CanvasTexture(pulseCanvas);
    pulseTex.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(pulseTex);

    const shockGeo = new THREE.PlaneGeometry(2.0, 2.0);
    shockGeo.rotateX(-Math.PI / 2);
    this._geometries.push(shockGeo);

    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: pulseTex,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      this._materials.push(mat);
      const mesh = new THREE.Mesh(shockGeo, mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.visible = false;
      this._root.add(mesh);
      this._shockRings.push({ mesh, mat, age: 1, active: false });
    }
  }

  /**
   * Builds twin metallic ScaleHooks and bold dynamic taut steel cables (exact Y-unit cylinder).
   */
  _buildScaleHooks() {
    this._hookGroup = new THREE.Group();
    this._hookGroup.visible = false;

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xd0c2ae,
      roughness: 0.28,
      metalness: 0.86,
    });
    const tetherMat = new THREE.MeshStandardMaterial({
      color: 0x2f251c,
      emissive: 0x201308,
      emissiveIntensity: 0.26,
      roughness: 0.48,
      metalness: 0.52,
    });
    this._materials.push(steelMat, tetherMat);

    const hookHeadGeo = new THREE.ConeGeometry(0.24, 1.05, 6);
    const barbGeo = new THREE.BoxGeometry(0.76, 0.14, 0.2);
    // Unit-length braided cable along local +Y centered at origin (reads crisply at 10-14m payout!)
    const tetherGeo = new THREE.CylinderGeometry(0.056, 0.056, 1.0, 6);
    this._geometries.push(hookHeadGeo, barbGeo, tetherGeo);

    const makeHook = () => {
      const g = new THREE.Group();
      const tip = new THREE.Mesh(hookHeadGeo, steelMat);
      tip.rotation.x = Math.PI;
      g.add(tip);
      const barb = new THREE.Mesh(barbGeo, steelMat);
      barb.position.y = 0.2;
      g.add(barb);
      return g;
    };

    this._hookLeftMesh = makeHook();
    this._hookRightMesh = makeHook();
    this._tetherLeftMesh = new THREE.Mesh(tetherGeo, tetherMat);
    this._tetherRightMesh = new THREE.Mesh(tetherGeo, tetherMat);
    this._tetherLeftMesh.castShadow = false;
    this._tetherRightMesh.castShadow = false;

    this._hookGroup.add(
      this._hookLeftMesh,
      this._hookRightMesh,
      this._tetherLeftMesh,
      this._tetherRightMesh
    );
    this._root.add(this._hookGroup);
  }

  /**
   * Builds 100% Loose Granular Desert Sand VFX (ZERO water-foam collar, ZERO shadows, ZERO GC):
   * - Layer 2 (120): Dense billowing sunlit golden-ochre/amber dust plumes hiding the sand-contact seam
   * - Layer 1 (360): Ballistic loose sand flecks & cascading granular sheets erupting off flanks, bow-cut & R-turns
   * (Layer 3 foreground airborne sand streaks & on-foot boot sand kicks + 250m dune-tsunami ridge live in SandFloor.)
   */
  _buildParticlePools() {
    // 1. Layer 2: Organic multi-lobed billowing golden-ochre/amber dust cloud (NEVER white/pale!)
    const texSize = 64;
    const sprayCanvas = document.createElement('canvas');
    sprayCanvas.width = texSize;
    sprayCanvas.height = texSize;
    const pCtx = sprayCanvas.getContext('2d');
    pCtx.clearRect(0, 0, texSize, texSize);
    const half = texSize * 0.5;
    const lobes = [
      { ox: 0.0, oy: 0.0, r: 0.74, a0: 0.68, a1: 0.32 },
      { ox: -0.2, oy: -0.14, r: 0.54, a0: 0.52, a1: 0.2 },
      { ox: 0.22, oy: -0.08, r: 0.5, a0: 0.48, a1: 0.18 },
      { ox: -0.12, oy: 0.2, r: 0.52, a0: 0.44, a1: 0.18 },
      { ox: 0.16, oy: 0.18, r: 0.46, a0: 0.38, a1: 0.15 },
    ];
    for (let l = 0; l < lobes.length; l++) {
      const lb = lobes[l];
      const cx = half + lb.ox * half;
      const cy = half + lb.oy * half;
      const lr = lb.r * half;
      const g = pCtx.createRadialGradient(cx, cy, 0.5, cx, cy, lr);
      g.addColorStop(0.0, `rgba(214, 155, 84, ${lb.a0})`); // #d69b54
      g.addColorStop(0.45, `rgba(185, 119, 53, ${lb.a1})`); // #b97735
      g.addColorStop(0.82, 'rgba(138, 82, 34, 0.08)');
      g.addColorStop(1.0, 'rgba(110, 65, 29, 0.0)'); // #6e411d
      pCtx.fillStyle = g;
      pCtx.beginPath();
      pCtx.arc(cx, cy, lr, 0, Math.PI * 2);
      pCtx.fill();
    }

    const sprayTex = new THREE.CanvasTexture(sprayCanvas);
    sprayTex.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(sprayTex);

    const sprayGeo = new THREE.PlaneGeometry(1.0, 1.0);
    const fogColor = this._scene?.fog?.color
      ? this._scene.fog.color.clone()
      : new THREE.Color('#dca86e');
    const fogDensity =
      this._scene?.fog && typeof this._scene.fog.density === 'number'
        ? this._scene.fog.density
        : 0.0029;

    // Volumetric-look sunlit WebGL2 dust ShaderMaterial:
    // soft spherical billboard normal approximation + directional sun-facing diffuse + forward Mie
    // golden-amber edge backlighting (#f2bc72), rich ochre core (#c98740), warm sienna underside (#5e3618)
    const sprayMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: sprayTex },
        uSunDir: { value: this._sunDir },
        uFogColor: { value: fogColor },
        uFogDensity: { value: fogDensity },
        uOpacity: { value: 0.86 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vInstColor;
        varying vec3 vBbRight;
        varying vec3 vBbUp;
        varying vec3 vBbFwd;
        varying float vFogDepth;

        void main() {
          vUv = uv;
          #ifdef USE_INSTANCING
            mat4 instMat = instanceMatrix;
          #else
            mat4 instMat = mat4(1.0);
          #endif
          #ifdef USE_INSTANCING_COLOR
            vInstColor = instanceColor;
          #else
            vInstColor = vec3(0.84, 0.61, 0.33);
          #endif

          vec4 instWorldCenter = modelMatrix * instMat * vec4(0.0, 0.0, 0.0, 1.0);
          vec4 worldPos = modelMatrix * instMat * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;

          vec3 rx = (modelMatrix * instMat * vec4(1.0, 0.0, 0.0, 0.0)).xyz;
          vec3 ry = (modelMatrix * instMat * vec4(0.0, 1.0, 0.0, 0.0)).xyz;
          vBbRight = normalize(rx + vec3(0.0001, 0.0, 0.0));
          vBbUp = normalize(ry + vec3(0.0, 0.0001, 0.0));
          vBbFwd = normalize(cameraPosition - instWorldCenter.xyz + vec3(0.0, 0.0, 0.0001));

          vec4 mvPosition = viewMatrix * worldPos;
          vFogDepth = -mvPosition.z;
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform vec3 uSunDir;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform float uOpacity;

        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vInstColor;
        varying vec3 vBbRight;
        varying vec3 vBbUp;
        varying vec3 vBbFwd;
        varying float vFogDepth;

        void main() {
          vec4 tex = texture2D(uMap, vUv);
          float alpha = tex.a * uOpacity;
          if (alpha < 0.015) discard;

          // Soft spherical billboard normal approximation in world space
          vec2 p = vUv * 2.0 - 1.0;
          float r2 = dot(p, p);
          float nz = sqrt(max(0.04, 1.0 - min(0.96, r2)));
          vec3 sphereN = normalize(vBbRight * p.x + vBbUp * p.y + vBbFwd * nz);

          // Forward view ray & sun alignment for Mie scattering and translucent core illumination
          vec3 viewRay = normalize(vWorldPos - cameraPosition);
          float sunAlign = max(dot(viewRay, uSunDir), 0.0);

          // Sun-facing wrap diffuse + translucent sun-forward scatter + shadowed underside warmth (zero white/grey)
          float sunWrap = clamp(dot(sphereN, uSunDir) * 0.42 + 0.58 + pow(sunAlign, 2.0) * 0.38, 0.0, 1.0);
          float underShadow = smoothstep(0.08, -0.82, sphereN.y);

          vec3 colSienna = vec3(0.180, 0.074, 0.020); // #5e3618 warm sienna underside
          vec3 colOchre = vec3(0.610, 0.268, 0.064);  // #c98740 rich ochre core
          vec3 colAmberRim = vec3(0.910, 0.535, 0.185); // #f2bc72 backlit golden-amber rim

          float instTone = clamp(dot(vInstColor, vec3(0.38, 0.44, 0.18)) * 1.48, 0.72, 1.18);
          vec3 dustCol = mix(colSienna, colOchre, sunWrap * (1.0 - underShadow * 0.44)) * instTone;

          // Forward Mie backlighting along thin sunlit cloud rims
          float edgeThin = smoothstep(0.76, 0.10, tex.a) * (0.42 + 0.58 * smoothstep(0.14, 0.90, r2));
          float mieBacklight = (pow(sunAlign, 3.5) * 0.72 + pow(sunAlign, 12.0) * 0.65) * (0.38 + edgeThin * 0.92);
          float sunRim = pow(sunWrap, 2.0) * edgeThin * 0.46;
          dustCol += colAmberRim * (mieBacklight + sunRim);

          // Clean directional horizon fog blend matching SandFloor aerial in-scattering
          float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * vFogDepth * vFogDepth);
          vec3 scatterFog = mix(
            uFogColor * vec3(0.92, 0.90, 0.94),
            uFogColor * vec3(1.16, 1.04, 0.82),
            pow(sunAlign, 2.5)
          );
          dustCol = mix(dustCol, scatterFog, clamp(fogFactor, 0.0, 0.94));

          gl_FragColor = vec4(dustCol, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    this._geometries.push(sprayGeo);
    this._materials.push(sprayMat);

    this._sandSprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, this._maxSandSpray);
    this._sandSprayMesh.frustumCulled = false;
    this._sandSprayMesh.castShadow = false;
    this._sandSprayMesh.receiveShadow = false;
    this._sandSprayMesh.renderOrder = 4;
    this._cScratch.setRGB(0.84, 0.61, 0.33);
    for (let i = 0; i < this._maxSandSpray; i++) {
      this._sandSprayMesh.setColorAt(i, this._cScratch);
    }
    if (this._sandSprayMesh.instanceColor) {
      this._sandSprayMesh.instanceColor.needsUpdate = true;
    }
    this._sAge.fill(999);
    this._sMode.fill(0);
    this._root.add(this._sandSprayMesh);

    // 2. Layer 1: Soft sunlit golden-ochre wind-blown sand spray streaks (400 instanced, feathered edges, zero harsh splinters!)
    const rW = 32;
    const rH = 64;
    const ribCanvas = document.createElement('canvas');
    ribCanvas.width = rW;
    ribCanvas.height = rH;
    const rCtx = ribCanvas.getContext('2d');
    const rImg = rCtx.createImageData(rW, rH);
    const rData = rImg.data;
    for (let y = 0; y < rH; y++) {
      const ny = (y / (rH - 1)) * 2 - 1;
      for (let x = 0; x < rW; x++) {
        const nx = (x / (rW - 1)) * 2 - 1;
        const widthEnv = Math.max(0.08, 1.0 - ny * ny * 0.96);
        const ex = nx / (widthEnv * 0.84);
        const ey = ny / 0.92;
        const r2 = ex * ex + ey * ey;
        let alpha = 0;
        let grainTone = 0.5;
        if (r2 < 1.0) {
          // Soft feathered radial/axial falloff replacing sharp dark splinter edges
          const core = Math.pow(1.0 - r2, 2.25);
          const g1 = (((Math.sin(x * 17.7 + y * 53.3) * 43758.5453) % 1) + 1) % 1;
          const g2 = (((Math.sin(x * 39.1 + y * 11.9) * 19283.7) % 1) + 1) % 1;
          const speck = 0.55 + g1 * 0.35 + g2 * 0.22;
          alpha = core * speck;
          grainTone = g1 * 0.6 + g2 * 0.4;
        }
        const idx = (y * rW + x) * 4;
        const vNorm = y / (rH - 1);
        // Sunlit golden-ochre palette (#dba662 -> #e8be7e) with gentle tail fade
        const warm = 0.9 + grainTone * 0.14 - vNorm * 0.08;
        rData[idx] = Math.min(238, Math.max(198, Math.round(226 * warm)));
        rData[idx + 1] = Math.min(198, Math.max(152, Math.round(178 * warm)));
        rData[idx + 2] = Math.min(136, Math.max(88, Math.round(112 * warm)));
        rData[idx + 3] = Math.round(Math.min(1, alpha) * 188);
      }
    }
    rCtx.putImageData(rImg, 0, 0);

    const ribbonTex = new THREE.CanvasTexture(ribCanvas);
    ribbonTex.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(ribbonTex);

    const ribbonGeo = new THREE.PlaneGeometry(1.0, 1.0);
    const ribbonMat = new THREE.MeshBasicMaterial({
      map: ribbonTex,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
      alphaTest: 0.012,
      side: THREE.DoubleSide,
    });
    this._geometries.push(ribbonGeo);
    this._materials.push(ribbonMat);

    this._sandRibbonMesh = new THREE.InstancedMesh(ribbonGeo, ribbonMat, this._maxSandRibbons);
    this._sandRibbonMesh.frustumCulled = false;
    this._sandRibbonMesh.castShadow = false;
    this._sandRibbonMesh.receiveShadow = false;
    this._sandRibbonMesh.renderOrder = 5;
    this._cScratch.setRGB(0.91, 0.74, 0.48);
    for (let i = 0; i < this._maxSandRibbons; i++) {
      this._sandRibbonMesh.setColorAt(i, this._cScratch);
    }
    if (this._sandRibbonMesh.instanceColor) {
      this._sandRibbonMesh.instanceColor.needsUpdate = true;
    }
    this._rAge.fill(999);
    this._root.add(this._sandRibbonMesh);

    // 3. Layer 1B: Tiny Warm Metallic ScaleHook Tension Glints at active dorsal latch sockets (24 instanced, 0 shadows)
    const gSize = 32;
    const glintCanvas = document.createElement('canvas');
    glintCanvas.width = gSize;
    glintCanvas.height = gSize;
    const gCtx = glintCanvas.getContext('2d');
    const gHalf = gSize * 0.5;
    const gGrad = gCtx.createRadialGradient(gHalf, gHalf, 0.5, gHalf, gHalf, gHalf * 0.92);
    gGrad.addColorStop(0.0, 'rgba(255, 228, 168, 0.95)');
    gGrad.addColorStop(0.32, 'rgba(244, 178, 86, 0.72)');
    gGrad.addColorStop(0.7, 'rgba(202, 118, 38, 0.22)');
    gGrad.addColorStop(1.0, 'rgba(140, 68, 16, 0.0)');
    gCtx.fillStyle = gGrad;
    gCtx.fillRect(0, 0, gSize, gSize);
    // Subtle crisp metallic star-streak core
    gCtx.fillStyle = 'rgba(255, 236, 184, 0.75)';
    gCtx.fillRect(gHalf - 1, 4, 2, gSize - 8);
    gCtx.fillRect(4, gHalf - 1, gSize - 8, 2);

    const glintTex = new THREE.CanvasTexture(glintCanvas);
    glintTex.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(glintTex);

    const glintGeo = new THREE.PlaneGeometry(1.0, 1.0);
    const glintMat = new THREE.MeshBasicMaterial({
      map: glintTex,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    this._geometries.push(glintGeo);
    this._materials.push(glintMat);

    this._hookGlintMesh = new THREE.InstancedMesh(glintGeo, glintMat, this._maxHookGlints);
    this._hookGlintMesh.frustumCulled = false;
    this._hookGlintMesh.castShadow = false;
    this._hookGlintMesh.receiveShadow = false;
    this._hookGlintMesh.renderOrder = 6;
    this._hookGlintMesh.visible = false;
    this._gAge.fill(999);
    this._root.add(this._hookGlintMesh);
  }

  /** Emits a tiny warm metallic tension glint at an active dorsal ScaleHook latch socket (0 GC). */
  _emitHookGlint(x, y, z, vx, vy, vz, life, scale) {
    const idx = this._glintCursor;
    this._glintCursor = (this._glintCursor + 1) % this._maxHookGlints;
    const i3 = idx * 3;
    this._gPos[i3] = x;
    this._gPos[i3 + 1] = y;
    this._gPos[i3 + 2] = z;
    this._gVel[i3] = vx;
    this._gVel[i3 + 1] = vy;
    this._gVel[i3 + 2] = vz;
    this._gAge[idx] = 0;
    this._gLife[idx] = life;
    this._gScale[idx] = scale;
    this._gSpin[idx] = Math.random() * Math.PI;
  }

  /** @param {number} x @param {number} y @param {number} z */
  _triggerShockwaveRing(x, y, z) {
    for (let i = 0; i < this._shockRings.length; i++) {
      const r = this._shockRings[i];
      if (!r.active) {
        r.active = true;
        r.age = 0;
        r.mesh.position.set(x, y, z);
        r.mesh.scale.setScalar(0.5);
        r.mat.opacity = 0.78;
        r.mesh.visible = true;
        return;
      }
    }
    const r = this._shockRings[0];
    r.active = true;
    r.age = 0;
    r.mesh.position.set(x, y, z);
    r.mesh.scale.setScalar(0.5);
    r.mesh.visible = true;
  }

  _emitSandSpray(x, y, z, vx, vy, vz, life, scale, mode = 0) {
    const idx = this._sprayCursor;
    this._sprayCursor = (this._sprayCursor + 1) % this._maxSandSpray;
    const i3 = idx * 3;
    this._sPos[i3] = x;
    this._sPos[i3 + 1] = y;
    this._sPos[i3 + 2] = z;
    this._sVel[i3] = vx;
    this._sVel[i3 + 1] = vy;
    this._sVel[i3 + 2] = vz;
    this._sSpin[idx] = Math.random() * 6.28;
    this._sAge[idx] = 0;
    this._sLife[idx] = life;
    this._sScale[idx] = scale;
    this._sMode[idx] = mode;

    if (this._sandSprayMesh) {
      if (mode === 1) {
        // Ground-hugging warm amber/sienna collapse dust matching SandFloor dunes cleanly
        this._cScratch.setRGB(0.73, 0.47, 0.21);
      } else if (mode === 2) {
        // Towering 250m approaching sand-tsunami plume: sunlit golden-ochre alternating with deep shadow sienna
        if ((idx & 1) === 0) {
          this._cScratch.setRGB(0.88, 0.64, 0.35);
        } else {
          this._cScratch.setRGB(0.56, 0.34, 0.15);
        }
      } else {
        // Strictly warm desert palette: #d69b54 sunlit golden-ochre, #b97735 warm amber, #6e411d shadow sienna
        const pick = idx % 3;
        if (pick === 0) {
          this._cScratch.setRGB(0.88, 0.64, 0.35);
        } else if (pick === 1) {
          this._cScratch.setRGB(0.76, 0.49, 0.22);
        } else {
          this._cScratch.setRGB(0.58, 0.35, 0.16);
        }
      }
      this._sandSprayMesh.setColorAt(idx, this._cScratch);
      this._sprayColorDirty = true;
    }
  }

  /**
   * Rapidly clears lingering elevated riding spray on dismount so zero
   * mid-air puffs linger above the dunes during DISMOUNTING.
   */
  _clearElevatedMidAirSpray() {
    for (let i = 0; i < this._maxSandSpray; i++) {
      if (this._sAge[i] >= this._sLife[i]) continue;
      const i3 = i * 3;
      const gY = this._state.getSandHeight(this._sPos[i3], this._sPos[i3 + 2]);
      this._sMode[i] = 1;
      if (this._sPos[i3 + 1] > gY + 1.85) {
        this._sVel[i3 + 1] = Math.min(this._sVel[i3 + 1], -9.0);
        this._sLife[i] = Math.min(this._sLife[i], this._sAge[i] + 0.12);
      } else {
        this._sVel[i3 + 1] = Math.min(this._sVel[i3 + 1], 0.4);
        this._sLife[i] = Math.min(this._sLife[i], this._sAge[i] + 0.28);
      }
    }
    for (let i = 0; i < this._maxSandRibbons; i++) {
      if (this._rAge[i] >= this._rLife[i]) continue;
      const i3 = i * 3;
      this._rVel[i3 + 1] = Math.min(this._rVel[i3 + 1], 0.0);
      this._rLife[i] = Math.min(this._rLife[i], this._rAge[i] + 0.12);
    }
  }

  /**
   * Emits a tight, ground-hugging golden-ochre sand collapse plume around the dismount dive crater.
   */
  _spawnDismountCollapsePlume(x, _y, z) {
    const count = 24;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const rad = 4.5 + Math.random() * 6.8;
      const px = x + Math.cos(ang) * rad;
      const pz = z + Math.sin(ang) * rad;
      const gY = this._state.getSandHeight(px, pz);
      const inward = 2.8 + Math.random() * 3.0;
      this._emitSandSpray(
        px,
        gY + 0.2 + Math.random() * 0.4,
        pz,
        -Math.cos(ang) * inward + (Math.random() - 0.5) * 1.2,
        1.0 + Math.random() * 1.4,
        -Math.sin(ang) * inward + (Math.random() - 0.5) * 1.2,
        0.55 + Math.random() * 0.38,
        2.8 + Math.random() * 1.5,
        1
      );
    }
  }

  _emitSandRibbon(x, y, z, vx, vy, vz, life, width, length) {
    const idx = this._ribbonCursor;
    this._ribbonCursor = (this._ribbonCursor + 1) % this._maxSandRibbons;
    const i3 = idx * 3;
    this._rPos[i3] = x;
    this._rPos[i3 + 1] = y;
    this._rPos[i3 + 2] = z;
    this._rVel[i3] = vx;
    this._rVel[i3 + 1] = vy;
    this._rVel[i3 + 2] = vz;
    this._rAge[idx] = 0;
    this._rLife[idx] = life;
    this._rWidth[idx] = width;
    this._rLength[idx] = length;

    if (this._sandRibbonMesh) {
      const pick = idx % 3;
      if (pick === 0) {
        this._cScratch.setRGB(0.92, 0.76, 0.5); // sunlit sand spray #e8be7e
      } else if (pick === 1) {
        this._cScratch.setRGB(0.87, 0.67, 0.4); // warm golden-ochre #dba662
      } else {
        this._cScratch.setRGB(0.81, 0.59, 0.33); // soft amber-ochre
      }
      this._sandRibbonMesh.setColorAt(idx, this._cScratch);
      this._ribbonColorDirty = true;
    }
  }

  /**
   * Emits a pure loose granular golden-ochre radial sand burst (zero boulders, zero white foam, zero GC).
   */
  _spawnSandBurst(x, y, z, ribbonCount, sprayCount, speed, baseScale) {
    const sCount = Math.min(38, sprayCount + Math.round(ribbonCount * 0.45));
    for (let i = 0; i < sCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.3 + Math.random() * 0.72);
      const up = speed * (0.48 + Math.random() * 0.78);
      this._emitSandSpray(
        x + Math.cos(ang) * (2.0 + Math.random() * 6.5),
        y + 0.6 + Math.random() * 2.2,
        z + Math.sin(ang) * (2.0 + Math.random() * 6.5),
        Math.cos(ang) * spd,
        up,
        Math.sin(ang) * spd,
        0.75 + Math.random() * 0.65,
        (2.8 + Math.random() * 2.4) * Math.min(1.6, baseScale)
      );
    }
    const rCount = Math.min(54, Math.round(ribbonCount * 1.4));
    for (let i = 0; i < rCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.38 + Math.random() * 0.65);
      const up = speed * (0.52 + Math.random() * 0.68);
      this._emitSandRibbon(
        x + Math.cos(ang) * (2.2 + Math.random() * 6.0),
        y + 0.7 + Math.random() * 1.6,
        z + Math.sin(ang) * (2.2 + Math.random() * 6.0),
        Math.cos(ang) * spd,
        up,
        Math.sin(ang) * spd,
        0.5 + Math.random() * 0.34,
        0.48 + Math.random() * 0.45,
        2.4 + Math.random() * 2.1
      );
    }
  }

  /**
   * Explosive colossal golden-sand eruption column (18-26m tall) for initial & porpoise breaches.
   */
  _spawnBreachGeyser(x, y, z, intensity) {
    const sprayCount = Math.round(36 + intensity * 18);
    const ribbonCount = Math.round(48 + intensity * 26);
    for (let i = 0; i < sprayCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 2.4 + Math.random() * 9.8;
      const outSpd = (8.0 + Math.random() * 13.0) * intensity;
      const upSpd = (16.5 + Math.random() * 18.0) * intensity;
      this._emitSandSpray(
        x + Math.cos(ang) * rad,
        y + 1.0 + Math.random() * 3.8,
        z + Math.sin(ang) * rad,
        Math.cos(ang) * outSpd,
        upSpd,
        Math.sin(ang) * outSpd,
        0.92 + Math.random() * 0.72,
        3.6 + Math.random() * 3.2
      );
    }
    for (let i = 0; i < ribbonCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 2.8 + Math.random() * 9.2;
      const outSpd = (8.5 + Math.random() * 12.0) * intensity;
      const upSpd = (16.0 + Math.random() * 17.5) * intensity;
      this._emitSandRibbon(
        x + Math.cos(ang) * rad,
        y + 1.2 + Math.random() * 3.2,
        z + Math.sin(ang) * rad,
        Math.cos(ang) * outSpd,
        upSpd,
        Math.sin(ang) * outSpd,
        0.6 + Math.random() * 0.38,
        0.52 + Math.random() * 0.48,
        2.8 + Math.random() * 2.4
      );
    }
  }

  /**
   * Updates all 48 matte chitin ring instances, continuous solid inner muscular core tube,
   * dorsal crests, tapered crown/maw, 3 pairs of curved interactive dorsal scales,
   * spine hitbox chain, and centered dorsal riding anchor.
   */
  _updateBodyVisuals() {
    const st = this._sim.state;
    const visible =
      st !== LeviathanState.DORMANT &&
      st !== LeviathanState.SUMMONING &&
      st !== LeviathanState.APPROACHING;

    this._ringMesh.visible = visible;
    this._crestMesh.visible = visible;
    if (this._coreTubeMesh) this._coreTubeMesh.visible = visible;
    this._headGroup.visible = visible;
    for (let p = 0; p < this._pryPairs.length; p++) {
      this._pryPairs[p].root.visible = visible;
    }

    const colliders = this._state.leviathanColliders;
    const collidersActive =
      visible &&
      (st === LeviathanState.BREACHING ||
        st === LeviathanState.CRUISING ||
        st === LeviathanState.DISMOUNTING);

    if (!visible) {
      if (colliders) {
        for (let i = 0; i < colliders.length; i++) {
          colliders[i].active = false;
        }
      }
      return;
    }

    const nodes = this._sim.nodes;
    const count = nodes.length;
    const fwd = this._vForward;
    const right = this._vRight;
    const up = this._vUp;
    const worldUp = this._vWorldUp;
    const scale = this._vScale;

    const coreArr = this._coreTubePosAttr ? this._coreTubePosAttr.array : null;
    const coreNormArr = this._coreTubeNormAttr ? this._coreTubeNormAttr.array : null;
    const cRad = this._coreRadialSegs;
    const cCols = cRad + 1;

    // Retract dorsal plates & low-profile crests flush against carapace during deep SPACE dives (ZERO shark fins!)
    const diveRetract =
      st === LeviathanState.RIDING
        ? Math.min(1, Math.max(this._sim.diveDepth * 1.2, this._sim.sandSubmersion))
        : 0;

    // Modulate exposed inner-seam tissue sheen dynamically when dorsal scales are pried open
    if (this._innerSeamMat) {
      const pryPeak = Math.max(this._sim.pryLeft, this._sim.pryRight) * (1 - diveRetract);
      this._innerSeamMat.emissiveIntensity = 0.28 + pryPeak * 0.46;
    }

    for (let i = 0; i < count; i++) {
      const curr = nodes[i];
      if (i === 0) {
        const next = nodes[1];
        fwd.set(curr.x - next.x, curr.y - next.y, curr.z - next.z);
      } else {
        const prev = nodes[i - 1];
        fwd.set(prev.x - curr.x, prev.y - curr.y, prev.z - curr.z);
      }
      if (fwd.lengthSq() < 1e-6) {
        fwd.set(0, 0, 1);
      } else {
        fwd.normalize();
      }

      right.crossVectors(worldUp, fwd);
      if (right.lengthSq() < 1e-5) {
        right.set(1, 0, 0);
      } else {
        right.normalize();
      }
      up.crossVectors(fwd, right).normalize();

      this._mBasis.makeBasis(right, up, fwd);
      this._qSeg.setFromRotationMatrix(this._mBasis);

      this._qRoll.setFromAxisAngle(fwd, curr.roll);
      this._qSeg.premultiply(this._qRoll);

      // Cache exact segment transform for dorsal IK surface queries & solid spine colliders
      const r = curr.radius;
      this._segPos[i].set(curr.x, curr.y, curr.z);
      this._segQuat[i].copy(this._qSeg);
      this._segRadius[i] = r;

      if (colliders && i < colliders.length) {
        const col = colliders[i];
        col.x = curr.x;
        col.y = curr.y;
        col.z = curr.z;
        col.radius = r * 1.05;
        col.active = collidersActive;
      }

      // Update continuous solid inner sub-carapace muscular core tube + analytical outward normals in-place (0 GC!)
      if (coreArr && coreNormArr) {
        const coreR = r * (i < 10 ? 0.9 : 0.86);
        const rx = right.x;
        const ry = right.y;
        const rz = right.z;
        const ux = up.x;
        const uy = up.y;
        const uz = up.z;
        const cosRoll = Math.cos(curr.roll);
        const sinRoll = Math.sin(curr.roll);
        const rrx = rx * cosRoll + ux * sinRoll;
        const rry = ry * cosRoll + uy * sinRoll;
        const rrz = rz * cosRoll + uz * sinRoll;
        const rux = ux * cosRoll - rx * sinRoll;
        const ruy = uy * cosRoll - ry * sinRoll;
        const ruz = uz * cosRoll - rz * sinRoll;

        for (let s = 0; s <= cRad; s++) {
          const ang = (s === cRad ? 0 : s / cRad) * Math.PI * 2;
          const cosA = Math.cos(ang);
          const sinA = Math.sin(ang);
          const nx = rrx * cosA + rux * sinA;
          const ny = rry * cosA + ruy * sinA;
          const nz = rrz * cosA + ruz * sinA;
          const vi = (i * cCols + s) * 3;
          coreArr[vi] = curr.x + nx * coreR;
          coreArr[vi + 1] = curr.y + ny * coreR;
          coreArr[vi + 2] = curr.z + nz * coreR;
          coreNormArr[vi] = nx;
          coreNormArr[vi + 1] = ny;
          coreNormArr[vi + 2] = nz;
        }
        if (i === 0) {
          const fVi = count * cCols * 3;
          coreArr[fVi] = curr.x;
          coreArr[fVi + 1] = curr.y;
          coreArr[fVi + 2] = curr.z;
          coreNormArr[fVi] = fwd.x;
          coreNormArr[fVi + 1] = fwd.y;
          coreNormArr[fVi + 2] = fwd.z;
        } else if (i === count - 1) {
          const tVi = (count * cCols + 1) * 3;
          const tailCap = 0.55 * (HEAD_RADIUS / 5.4);
          coreArr[tVi] = curr.x - fwd.x * tailCap;
          coreArr[tVi + 1] = curr.y - fwd.y * tailCap;
          coreArr[tVi + 2] = curr.z - fwd.z * tailCap;
          coreNormArr[tVi] = -fwd.x;
          coreNormArr[tVi + 1] = -fwd.y;
          coreNormArr[tVi + 2] = -fwd.z;
        }
      }

      // Update tapered anterior crown & crystalline maw on segment 0
      if (i === 0) {
        this._headGroup.position.set(curr.x, curr.y, curr.z);
        this._headGroup.quaternion.copy(this._qSeg);
      }

      // Place carapace ring instance
      this._vA.set(curr.x, curr.y, curr.z);
      scale.set(r, r, SEGMENT_SPACING * 0.56);
      this._m4.compose(this._vA, this._qSeg, scale);
      this._ringMesh.setMatrixAt(i, this._m4);

      // Place faceted dorsal osteoderm ridge crest (recesses flush when deeply diving & tapers cleanly down tail)
      if (i === 0) {
        scale.set(0, 0, 0);
        this._m4.compose(this._vA, this._qSeg, scale);
        this._crestMesh.setMatrixAt(i, this._m4);
      } else {
        const tailCrestFade = 1.0 - Math.pow(i / (count - 1), 2.2) * 0.45;
        const crestH = (1.0 - diveRetract * 0.65) * tailCrestFade;
        this._vB.set(0, r * (0.95 - diveRetract * 0.08), 0).applyQuaternion(this._qSeg).add(this._vA);
        scale.set(r * 0.44, r * 0.34 * crestH, SEGMENT_SPACING * 0.4);
        this._m4.compose(this._vB, this._qSeg, scale);
        this._crestMesh.setMatrixAt(i, this._m4);
      }

      // Update the 3 curved interactive dorsal prying scale pairs (segments 4, 5, 6)
      for (let p = 0; p < this._pryPairs.length; p++) {
        const pair = this._pryPairs[p];
        if (pair.segIdx === i) {
          pair.root.position.copy(this._vA);
          pair.root.quaternion.copy(this._qSeg);
          // Keep curved dorsal scales & latch sockets flush atop the 1.11R armor crown even during dives
          const s = (r / HEAD_RADIUS) * (1.0 - diveRetract * 0.015);
          pair.root.scale.setScalar(s);

          // Lift curved scales cleanly from trailing edge when steering; retract flush during deep dives!
          const weight = p === 1 ? 1.0 : 0.72;
          const openScale = Math.max(0, 1.0 - diveRetract * 1.25);
          const liftL = this._sim.pryLeft * weight * openScale;
          const liftR = this._sim.pryRight * weight * openScale;

          pair.pivotL.rotation.set(liftL * 0.46, 0, -liftL * 0.16);
          pair.pivotR.rotation.set(liftR * 0.46, 0, liftR * 0.16);
          pair.root.updateMatrixWorld(true);

          // Middle pair (segment 5) provides the exact world-space ScaleHook dorsal latch sockets!
          // During long-tether R-Turn flank suspension (10-14m payout), shift latch sockets smoothly
          // along the 1.16R curved rim onto the convex outer flank so BOTH taut cables maintain
          // positive clearance over segments 6-7 and NEVER cross each other or clip the spine!
          if (p === 1) {
            const carveSigned = st === LeviathanState.RIDING ? this._sim.carveSigned : 0;
            const absCarve = Math.abs(carveSigned);
            if (absCarve > 0.02) {
              const sideSign = carveSigned >= 0 ? 1 : -1; // +1 = Left outer flank (D turn), -1 = Right outer flank (A turn)
              const baseTheta = 0.25;
              const outerTarget = 0.78; // ~45 deg upper-outer dorsal plate latch
              const innerTarget = 0.54; // ~31 deg upper-outer dorsal plate latch
              const leftTheta =
                sideSign > 0
                  ? baseTheta + (outerTarget - baseTheta) * absCarve
                  : baseTheta + (-innerTarget - baseTheta) * absCarve;
              const rightTheta =
                sideSign < 0
                  ? -baseTheta + (-outerTarget + baseTheta) * absCarve
                  : -baseTheta + (innerTarget + baseTheta) * absCarve;
              const rimR = r * (1.135 + absCarve * 0.048);
              const zOff = -0.35 * (r / HEAD_RADIUS);

              this._vB
                .set(rimR * Math.sin(leftTheta), rimR * Math.cos(leftTheta), zOff)
                .applyQuaternion(this._qSeg)
                .add(this._vA);
              this._hookTargetLeft.copy(this._vB);

              this._vB
                .set(rimR * Math.sin(rightTheta), rimR * Math.cos(rightTheta), zOff)
                .applyQuaternion(this._qSeg)
                .add(this._vA);
              this._hookTargetRight.copy(this._vB);
            } else {
              pair.hookAnchorL.getWorldPosition(this._hookTargetLeft);
              pair.hookAnchorR.getWorldPosition(this._hookTargetRight);
            }
          }
        }
      }
    }

    // === UPPER-MID FLANK SUSPENSION ATTACHMENT TRANSFORM (CLEAR ABOVE +5.15m SAND BERM!) ===
    // Normal cruising: ~3.8m cables at 0° dorsal crest (seg 6.22).
    // Holding [Q] + [A]/[D]: pays out cables to 11-13.5m (seg 8.77), plants boots on the sloped
    // upper-mid flank (±49.3°, ~5.8m above base sand cleanly above the churning 3D berm), and
    // applies -0.54 rad (~31°) outward body suspension tilt => ~80° nearly horizontal lean!
    // Holding [Q] alone: swings out to ~±40° (absCarve = 0.82) on active/last turn flank!
    const carveSigned = st === LeviathanState.RIDING ? this._sim.carveSigned : 0;
    const absCarve = Math.abs(carveSigned);

    // Dynamic cable extension: 6.22 (~3.8m) -> 8.77 (~11-13.5m diagonal taut cables during [Q] R-Turn!)
    this._riderSegPos = 6.22 + absCarve * 2.55;
    // Upper-mid flank footing: ±48.1° on [Q]+A/D (±41.4° on [Q] alone), clamped at ±51.6° (0.90 rad), clear above berm
    const saddleAngle = THREE.MathUtils.clamp(carveSigned * 0.84, -0.9, 0.9);
    this._riderRoll = saddleAngle;

    this.sampleDorsalSurface(this._riderSegPos, saddleAngle, this._riderPos, this._vUp);

    // Local spine forward tangent at continuous fractional segment index
    const rIdx0 = Math.max(0, Math.min(count - 2, Math.floor(this._riderSegPos)));
    const rIdx1 = rIdx0 + 1;
    fwd.subVectors(this._segPos[rIdx0], this._segPos[rIdx1]);
    if (fwd.lengthSq() < 1e-6) {
      fwd.set(0, 0, 1);
    } else {
      fwd.normalize();
    }

    this._vRight.crossVectors(this._vUp, fwd);
    if (this._vRight.lengthSq() < 1e-6) {
      this._vRight.set(1, 0, 0);
    } else {
      this._vRight.normalize();
    }
    this._vC.crossVectors(this._vRight, this._vUp).normalize();
    this._mBasis.makeBasis(this._vRight, this._vUp, this._vC);
    this._riderQuat.setFromRotationMatrix(this._mBasis);

    // True horizontal counterweight suspension tilt (~32° beyond the 48° surface normal => ~80° total
    // outward lean paired with the ~71° turned rappelling stance against the 11-13.5m taut cables!)
    const extraOutwardTilt = -carveSigned * 0.56;
    if (Math.abs(extraOutwardTilt) > 0.0005) {
      this._qRiderRoll.setFromAxisAngle(this._vC, extraOutwardTilt);
      this._riderQuat.premultiply(this._qRiderRoll);
    }

    if (this._coreTubePosAttr && this._coreTubeNormAttr) {
      this._coreTubePosAttr.needsUpdate = true;
      this._coreTubeNormAttr.needsUpdate = true;
    }
    this._ringMesh.instanceMatrix.needsUpdate = true;
    this._crestMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Aligns twin ScaleHooks and taut tethers strictly endpoint-to-endpoint between
   * Nomad's exact same-frame world hand sockets (A) and the curved dorsal plate
   * latch sockets (B). Invoked on `nomad:poseUpdated` for zero frame lag.
   */
  _updateScaleHooks() {
    if (!this._sim || !this._state || !this._hookGroup) return;
    const st = this._sim.state;
    const showHooks = st === LeviathanState.MOUNTING || st === LeviathanState.RIDING;
    this._hookGroup.visible = showHooks;
    if (!showHooks) return;

    const shootT =
      st === LeviathanState.MOUNTING ? Math.min(1, this._sim.mountProgress * 5.0) : 1.0;

    this._positionTether(
      this._state.nomadHandLeft,
      this._hookTargetLeft,
      shootT,
      this._hookLeftMesh,
      this._tetherLeftMesh
    );
    this._positionTether(
      this._state.nomadHandRight,
      this._hookTargetRight,
      shootT,
      this._hookRightMesh,
      this._tetherRightMesh
    );
  }

  /**
   * Exact endpoint-to-endpoint transform math (zero allocations):
   * - Midpoint = (A + endPos) * 0.5
   * - Scale Y = A.distanceTo(endPos)
   * - Local +Y strictly oriented along normalize(endPos - A)
   * @param {THREE.Vector3} startA
   * @param {THREE.Vector3} targetB
   * @param {number} shootT
   * @param {THREE.Object3D} hookMesh
   * @param {THREE.Mesh} tetherMesh
   */
  _positionTether(startA, targetB, shootT, hookMesh, tetherMesh) {
    // Active end point B_cur (reaches exact targetB rapidly during MOUNTING, always targetB in RIDING)
    this._vA.lerpVectors(startA, targetB, shootT);
    hookMesh.position.copy(this._vA);

    this._vB.subVectors(this._vA, startA);
    const len = this._vB.length();
    if (len < 0.04) {
      tetherMesh.visible = false;
      return;
    }

    tetherMesh.visible = true;
    // Exact midpoint (A + B) * 0.5
    this._vC.addVectors(startA, this._vA).multiplyScalar(0.5);
    tetherMesh.position.copy(this._vC);

    // Exact unit direction normalize(B - A) with antiparallel guard
    this._vB.divideScalar(len);
    if (this._vB.y < -0.9999) {
      this._qAlign.set(1, 0, 0, 0);
    } else {
      this._qAlign.setFromUnitVectors(this._vWorldUp, this._vB);
    }

    tetherMesh.quaternion.copy(this._qAlign);
    tetherMesh.scale.set(1, len, 1);
    hookMesh.quaternion.copy(this._qAlign);
  }

  /**
   * Updates the 48-slot GPU sand-plowing trail buffer (`GameState.plowTrailPosRad`),
   * live bow-wall (`GameState.plowHead`), and heading/dive vector (`GameState.plowDir`)
   * so SandFloor's GPU vertex shader physically carves deep -3.2m..-4.4m trenches and
   * heaves +4.2m..+6.4m 3D sand berms & bow-walls in real time (zero coupling, zero GC).
   * @param {number} dt
   */
  _updateFurrowTrail(dt) {
    const trail = this._state.plowTrailPosRad;
    if (!trail) return;

    // Gradually slump and fill carved trenches back in over ~14.5 seconds
    const fadeStep = dt / 14.5;
    let anyActive = false;
    for (let i = 0; i < PLOW_TRAIL_COUNT; i++) {
      const tp = trail[i];
      if (tp.w > 0) {
        tp.w = Math.max(0, tp.w - fadeStep);
        if (tp.w > 0.01) anyActive = true;
      }
    }

    const st = this._sim.state;
    const isAirborne =
      st === LeviathanState.RIDING && this._sim.airborneFactor > 0.35;
    const isDiving =
      st === LeviathanState.RIDING &&
      (this._sim.divePhase === 'DIVING' || this._sim.diveDepth > 0.2);
    const isPlowing =
      !isAirborne &&
      (st === LeviathanState.CRUISING ||
        st === LeviathanState.MOUNTING ||
        st === LeviathanState.RIDING ||
        st === LeviathanState.BREACHING ||
        st === LeviathanState.DISMOUNTING ||
        st === LeviathanState.APPROACHING);

    const dirX = Math.sin(this._sim.headYaw);
    const dirZ = Math.cos(this._sim.headYaw);
    const speedNorm = Math.min(1.5, this._sim.speed / 26.0);

    if (isPlowing) {
      let srcX = 0;
      let srcZ = 0;
      let rad = 9.8;
      let bowIntensity = 1.0;

      if (st === LeviathanState.APPROACHING) {
        srcX = this._sim.wakeX;
        srcZ = this._sim.wakeZ;
        rad = 13.5;
        bowIntensity = 0.0; // Approaching tsunami wave handled directly by uWakeTsunami
      } else {
        // Keep bow-wave & dive swell anchored at the plunging anterior prow/neck (segs 2..4, ahead of rider!)
        const activeIdx = isDiving
          ? Math.min(4, 2 + Math.round(this._sim.diveDepth * 2))
          : st === LeviathanState.DISMOUNTING
          ? 4
          : 2;
        const seg = this._sim.nodes[activeIdx] || this._sim.nodes[0];
        srcX = seg.x;
        srcZ = seg.z;
        rad = Math.max(8.5, seg.radius * 1.04);
        bowIntensity =
          st === LeviathanState.RIDING
            ? 1.05 + this._sim.carveFactor * 0.42
            : st === LeviathanState.DISMOUNTING
            ? 0.85
            : 0.95;
      }

      const dx = srcX - this._lastPlowX;
      const dz = srcZ - this._lastPlowZ;
      // Record dense trail samples every ~7.5m for continuous sculpted canyon trenches & side berms
      if (Number.isNaN(this._lastPlowX) || dx * dx + dz * dz >= 56.25) {
        this._lastPlowX = srcX;
        this._lastPlowZ = srcZ;
        const slot = trail[this._plowCursor];
        this._plowCursor = (this._plowCursor + 1) % PLOW_TRAIL_COUNT;
        slot.set(srcX, srcZ, rad, 1.0);
        anyActive = true;
      }

      this._state.plowHead.set(srcX, srcZ, rad, bowIntensity);
      this._state.plowDir.set(dirX, dirZ, speedNorm, isDiving ? Math.max(0.45, this._sim.diveDepth) : 0.0);
    } else {
      this._state.plowHead.w = Math.max(0, this._state.plowHead.w - dt * 3.5);
      this._state.plowDir.set(dirX, dirZ, speedNorm, 0.0);
    }

    this._state.plowTrailActive = anyActive;
    this._state.furrowActive = anyActive;
  }

  /**
   * Updates Colossus-scale 2-layer Loose Granular Desert Sand VFX (ZERO white water-foam!):
   * - Layer 1 (360 InstancedMesh): Ballistic loose sand flecks & cascading sheets erupting from
   *   bow-cut, flanks, pried dorsal seams, R-turn roostertails, and airborne breach rings.
   * - Layer 2 (120 InstancedMesh): Dense sunlit golden-ochre billowing dust plumes churning
   *   along the sand-contact seam (completely hiding the cylinder-meets-sand edge) and towering
   *   15-25m high during 250m approach tsunamis, R-turns, deep dives, and breaches.
   * Zero heap allocations, zero shadow casting.
   * @param {number} dt
   */
  _updateParticlesAndFX(dt) {
    if (this._stakeGroup.visible) {
      this._stakeHammerOffset = Math.max(0, this._stakeHammerOffset - dt * 1.45);
      this._stakeHammer.position.y = 1.62 - this._stakeHammerOffset;
    }

    for (let i = 0; i < this._shockRings.length; i++) {
      const r = this._shockRings[i];
      if (!r.active) continue;
      r.age += dt * 1.35;
      if (r.age >= 1) {
        r.active = false;
        r.mesh.visible = false;
      } else {
        const s = 0.8 + r.age * 20.0;
        r.mesh.scale.setScalar(s);
        r.mat.opacity = (1 - r.age) * 0.44;
      }
    }

    const st = this._sim.state;
    this._emitTimer += dt;
    this._rainTimer += dt;

    if (st === LeviathanState.APPROACHING) {
      // Towering 15-22m sunlit golden dust rooster-tail plume + ballistic prow sheets racing from 250m out!
      if (this._emitTimer >= 0.022) {
        this._emitTimer = 0;
        const adx = this._sim.approachDirX;
        const adz = this._sim.approachDirZ;
        const arx = -adz;
        const arz = adx;
        const farFactor = Math.min(1.0, this._sim.approachDistance / 185.0);
        const plumeScale = 1.0 + farFactor * 0.95;

        // Layer 2: Continuous 15-22m tall sunlit golden dust rooster-tail plume crowning the tsunami ridge
        for (let k = 0; k < 6; k++) {
          const along = -52.0 + Math.random() * 64.0;
          const lat = (Math.random() - 0.5) * (20.0 + farFactor * 12.0);
          const px = this._sim.wakeX + adx * along + arx * lat;
          const pz = this._sim.wakeZ + adz * along + arz * lat;
          const py =
            this._state.getSandHeight(px, pz) + 4.8 + farFactor * 5.2 + Math.random() * 4.2;
          const sidePush = Math.sign(lat || 1) * (5.5 + Math.random() * 7.5);
          this._emitSandSpray(
            px,
            py,
            pz,
            arx * sidePush - adx * (8.0 + Math.random() * 8.5),
            (16.0 + Math.random() * 12.5) * (0.85 + farFactor * 0.42),
            arz * sidePush - adz * (8.0 + Math.random() * 8.5),
            1.4 + Math.random() * 0.9,
            (7.5 + Math.random() * 4.8) * plumeScale,
            2
          );
        }

        // Layer 1: Parting golden granular sand sheets erupting off both prow shoulders of the surging dune
        for (let k = 0; k < 4; k++) {
          const side = k % 2 === 0 ? -1 : 1;
          const along = -8.0 + Math.random() * 24.0;
          const px =
            this._sim.wakeX + adx * along + arx * side * (9.5 + Math.random() * 7.5);
          const pz =
            this._sim.wakeZ + adz * along + arz * side * (9.5 + Math.random() * 7.5);
          const py = this._state.getSandHeight(px, pz) + 3.8 + farFactor * 3.4;
          const outSpd = (12.0 + Math.random() * 9.5) * (0.9 + farFactor * 0.35);
          this._emitSandRibbon(
            px,
            py,
            pz,
            arx * side * outSpd - adx * (6.0 + Math.random() * 5.0),
            (15.0 + Math.random() * 11.0) * (0.9 + farFactor * 0.35),
            arz * side * outSpd - adz * (6.0 + Math.random() * 5.0),
            0.78 + Math.random() * 0.42,
            0.95 + Math.random() * 0.72,
            3.6 + Math.random() * 2.4
          );
        }
      }
    } else if (
      st === LeviathanState.BREACHING ||
      st === LeviathanState.CRUISING ||
      st === LeviathanState.MOUNTING ||
      st === LeviathanState.RIDING ||
      st === LeviathanState.DISMOUNTING
    ) {
      const speedFactor = Math.max(0.55, this._sim.speed / 24.0);
      const turnInput = this._sim.turnInput;
      const turnMag = Math.abs(turnInput);
      const carveMag = st === LeviathanState.RIDING ? this._sim.carveFactor : 0;
      const carveSigned = st === LeviathanState.RIDING ? this._sim.carveSigned : 0;
      const isDiving = st === LeviathanState.RIDING && this._sim.divePhase === 'DIVING';
      const isPorpoising =
        st === LeviathanState.BREACHING ||
        (st === LeviathanState.RIDING && this._sim.divePhase === 'BREACHING');
      const emitInterval = Math.max(
        0.018,
        0.036 - speedFactor * 0.008 - turnMag * 0.006 - carveMag * 0.006 - (isDiving ? 0.008 : 0)
      );

      const nodes = this._sim.nodes;
      const dirX = Math.sin(this._sim.headYaw);
      const dirZ = Math.cos(this._sim.headYaw);
      const rightX = -dirZ;
      const rightZ = dirX;

      if (this._emitTimer >= emitInterval) {
        this._emitTimer = 0;

        // 1. CONTINUOUS MULTI-RING SAND-CONTACT SEAM CHURNING (Layer 2 Dust + Layer 1 Granular Spray)
        // Completely hides the hard cylinder-meets-sand edge across the bow-cut and plowing flanks
        // using pure warm sunlit golden-ochre/amber desert sand (ZERO white water-foam collar!).
        if (st !== LeviathanState.DISMOUNTING) {
          const diveBoost = isDiving ? 1.42 : 1.0;
          const prowSegIdx = isDiving ? Math.min(11, 1 + Math.round(this._sim.diveDepth * 8)) : 1;
          const midSegIdx = Math.min(16, prowSegIdx + 3 + Math.floor(Math.random() * 5));
          const rearSegIdx = Math.min(26, prowSegIdx + 9 + Math.floor(Math.random() * 9));

          for (let sSlot = 0; sSlot < 3; sSlot++) {
            const segIdx = sSlot === 0 ? prowSegIdx : sSlot === 1 ? midSegIdx : rearSegIdx;
            const seg = nodes[segIdx];
            if (!seg) continue;
            const groundY = this._state.getSandHeight(seg.x, seg.z);
            const relY = seg.y - groundY;
            const crossingSand =
              Math.abs(relY) < seg.radius * 1.18 || (sSlot === 0 && isDiving);
            if (!crossingSand) continue;

            // Compute exact horizontal carapace-meets-dune intersection radius for tight seam coverage
            const clampedRel = Math.min(seg.radius * 0.94, Math.abs(relY));
            const seamLat = Math.max(
              seg.radius * 0.62,
              Math.sqrt(Math.max(1.0, seg.radius * seg.radius - clampedRel * clampedRel)) * 1.04
            );
            const slotWeight = sSlot === 0 ? 1.18 : sSlot === 1 ? 0.96 : 0.78;

            for (let side = -1; side <= 1; side += 2) {
              const isOutsideFlank =
                (turnInput > 0.14 && side === -1) || (turnInput < -0.14 && side === 1);
              const flankBoost = isOutsideFlank ? 1.0 + turnMag * 0.75 + carveMag * 0.85 : 1.0;
              const outSpd =
                (8.5 + Math.random() * 6.5) * speedFactor * flankBoost * diveBoost * slotWeight;
              const upSpd =
                (6.8 + Math.random() * 5.8) * speedFactor * flankBoost * diveBoost * slotWeight;
              const sx = seg.x + rightX * side * seamLat;
              const sz = seg.z + rightZ * side * seamLat;

              // Layer 2: Dense billowing golden-ochre seam dust cloud streaming backward along the hull
              if (sSlot < 2 || Math.random() < 0.55) {
                this._emitSandSpray(
                  sx + (Math.random() - 0.5) * 2.4,
                  groundY + 0.8 + Math.random() * 1.6,
                  sz + (Math.random() - 0.5) * 2.4,
                  rightX * side * (outSpd * 0.72) - dirX * (this._sim.speed * 0.18),
                  upSpd * 0.86,
                  rightZ * side * (outSpd * 0.72) - dirZ * (this._sim.speed * 0.18),
                  0.68 + Math.random() * 0.44,
                  (3.2 + Math.random() * 2.1) * Math.min(1.65, flankBoost * diveBoost * slotWeight),
                  0
                );
              }

              // Layer 1: Ballistic loose granular sand flecks & sheets erupting from the plowing seam
              const fleckCount = sSlot === 0 ? 3 : 2;
              for (let f = 0; f < fleckCount; f++) {
                this._emitSandRibbon(
                  sx + (Math.random() - 0.5) * 2.6,
                  groundY + 0.65 + Math.random() * 1.4,
                  sz + (Math.random() - 0.5) * 2.6,
                  rightX * side * (outSpd * (0.78 + Math.random() * 0.45)) +
                    dirX * (this._sim.speed * (0.12 - Math.random() * 0.28)),
                  upSpd * (0.85 + Math.random() * 0.52),
                  rightZ * side * (outSpd * (0.78 + Math.random() * 0.45)) +
                    dirZ * (this._sim.speed * (0.12 - Math.random() * 0.28)),
                  0.46 + Math.random() * 0.34,
                  0.36 + Math.random() * 0.42,
                  1.55 + Math.random() * 1.65
                );
              }
            }
          }

          // Prow center crest sand eruption when diving or plunging through a dune ridge
          if (isDiving) {
            const head = nodes[Math.min(7, prowSegIdx)];
            const gY = this._state.getSandHeight(head.x, head.z);
            for (let k = 0; k < 2; k++) {
              const ang = Math.random() * Math.PI * 2;
              const rOff = head.radius * (0.45 + Math.random() * 0.55);
              this._emitSandSpray(
                head.x + Math.cos(ang) * rOff,
                gY + 1.4 + Math.random() * 1.6,
                head.z + Math.sin(ang) * rOff,
                Math.cos(ang) * (7.0 + Math.random() * 6.5) - dirX * 5.0,
                12.5 + Math.random() * 8.5,
                Math.sin(ang) * (7.0 + Math.random() * 6.5) - dirZ * 5.0,
                0.78 + Math.random() * 0.44,
                4.2 + Math.random() * 2.6,
                0
              );
            }
          }
        }

        // 2. EXPLOSIVE R-TURN OUTER-FLANK ROOSTERTAIL (18-25m tall golden plumes + ballistic sand sheets!)
        if (st === LeviathanState.RIDING && (turnMag > 0.16 || carveMag > 0.12)) {
          const outSide = (carveSigned !== 0 ? carveSigned : turnInput) >= 0 ? -1 : 1;
          const burstCount = carveMag > 0.4 ? 5 : 2;
          const powerMult = 1.05 + carveMag * 1.38;
          const turnStrength = Math.max(turnMag, carveMag);

          for (let k = 0; k < burstCount; k++) {
            const segIdx = 3 + Math.floor(Math.random() * 18);
            const seg = nodes[segIdx];
            if (!seg || !seg.sandContact) continue;
            const groundY = this._state.getSandHeight(seg.x, seg.z);
            const sx = seg.x + rightX * outSide * (seg.radius * 1.02);
            const sz = seg.z + rightZ * outSide * (seg.radius * 1.02);
            const outSpd = (14.0 + Math.random() * 11.5) * speedFactor * turnStrength * powerMult;
            const upSpd = (12.5 + Math.random() * 11.0) * speedFactor * turnStrength * powerMult;

            // Layer 2: Towering 18-25m sunlit golden-amber billowing roostertail clouds
            this._emitSandSpray(
              sx + (Math.random() - 0.5) * 2.6,
              groundY + 1.2 + Math.random() * 1.8,
              sz + (Math.random() - 0.5) * 2.6,
              rightX * outSide * (outSpd * 0.85) - dirX * (6.5 + carveMag * 9.5),
              upSpd * (0.85 + (k & 1) * 0.22),
              rightZ * outSide * (outSpd * 0.85) - dirZ * (6.5 + carveMag * 9.5),
              0.82 + Math.random() * 0.55,
              (4.2 + Math.random() * 2.8) * (1.0 + carveMag * 0.58),
              0
            );

            // Layer 1: Dense granular ballistic sand sheets & flecks blasting past the suspended rider!
            for (let f = 0; f < 3; f++) {
              this._emitSandRibbon(
                sx + (Math.random() - 0.5) * 3.0,
                groundY + 1.0 + Math.random() * 2.4,
                sz + (Math.random() - 0.5) * 3.0,
                rightX * outSide * (outSpd * (0.88 + Math.random() * 0.36)) -
                  dirX * (4.0 + carveMag * 7.0),
                upSpd * (0.9 + Math.random() * 0.45),
                rightZ * outSide * (outSpd * (0.88 + Math.random() * 0.36)) -
                  dirZ * (4.0 + carveMag * 7.0),
                0.56 + Math.random() * 0.36,
                0.42 + carveMag * 0.46 + Math.random() * 0.28,
                2.2 + carveMag * 2.0 + Math.random() * 1.4
              );
            }
          }
        }

        // 3. DISMOUNT TIGHT GROUND-HUGGING GOLDEN-OCHRE SAND COLLAPSE PLUMES (zero mid-air puffs!)
        if (st === LeviathanState.DISMOUNTING) {
          let entrySeg = null;
          for (let s = 0; s < nodes.length; s++) {
            const n = nodes[s];
            const gY = this._state.getSandHeight(n.x, n.z);
            if (n.y + n.radius > gY - 0.8 && n.y - n.radius < gY + 2.5) {
              entrySeg = n;
              break;
            }
          }
          if (entrySeg) {
            const cx = entrySeg.x;
            const cz = entrySeg.z;
            for (let k = 0; k < 4; k++) {
              const ang = Math.random() * Math.PI * 2;
              const r = entrySeg.radius * (0.72 + Math.random() * 0.58);
              const px = cx + Math.cos(ang) * r;
              const pz = cz + Math.sin(ang) * r;
              const py = this._state.getSandHeight(px, pz) + 0.2 + Math.random() * 0.4;
              this._emitSandSpray(
                px,
                py,
                pz,
                -Math.cos(ang) * (3.2 + Math.random() * 2.4),
                0.8 + Math.random() * 1.3,
                -Math.sin(ang) * (3.2 + Math.random() * 2.4),
                0.5 + Math.random() * 0.34,
                2.8 + Math.random() * 1.5,
                1
              );
            }
          }
        }
      }

      // 3B. FOCUSED ABRASIVE GOLDEN SAND RUSHING INTO ACTIVELY PRIED DORSAL SEAM!
      if (st === LeviathanState.RIDING && this._sim.diveDepth < 0.25) {
        this._prySandTimer += dt;
        const activePryL = this._sim.pryLeft > 0.2;
        const activePryR = this._sim.pryRight > 0.2;
        if ((activePryL || activePryR) && this._prySandTimer >= 0.032) {
          this._prySandTimer = 0;
          const seamTarget = activePryL ? this._hookTargetLeft : this._hookTargetRight;
          const sideSign = activePryL ? -1 : 1;
          const pryAmt = activePryL ? this._sim.pryLeft : this._sim.pryRight;
          for (let k = 0; k < 2; k++) {
            const ox =
              rightX * sideSign * (1.2 + Math.random() * 1.2) +
              dirX * (1.1 + Math.random() * 1.1);
            const oz =
              rightZ * sideSign * (1.2 + Math.random() * 1.2) +
              dirZ * (1.1 + Math.random() * 1.1);
            this._emitSandRibbon(
              seamTarget.x + ox,
              seamTarget.y + 0.6 + Math.random() * 0.7,
              seamTarget.z + oz,
              -rightX * sideSign * (5.2 + pryAmt * 4.5) + dirX * (this._sim.speed * 0.55),
              -2.5 - Math.random() * 2.2,
              -rightZ * sideSign * (5.2 + pryAmt * 4.5) + dirZ * (this._sim.speed * 0.55),
              0.28 + Math.random() * 0.16,
              0.26 + pryAmt * 0.22,
              1.3 + pryAmt * 1.1
            );
          }
          this._emitSandSpray(
            seamTarget.x,
            seamTarget.y + 0.55,
            seamTarget.z,
            -rightX * sideSign * (3.8 + pryAmt * 3.2) + dirX * (this._sim.speed * 0.4),
            -1.4 - Math.random() * 1.2,
            -rightZ * sideSign * (3.8 + pryAmt * 3.2) + dirZ * (this._sim.speed * 0.4),
            0.3 + Math.random() * 0.16,
            0.85 + pryAmt * 0.65,
            0
          );
        }
      }

      // 3C. SCALEHOOK FRICTION OCHRE WISPS + TINY WARM METALLIC TENSION GLINTS AT ACTIVE DORSAL LATCH SOCKETS!
      const isCarveTension = st === LeviathanState.RIDING && carveMag > 0.18 && this._sim.diveDepth < 0.25;
      const isMountLatch = st === LeviathanState.MOUNTING && this._sim.mountProgress > 0.16;
      if (isCarveTension || isMountLatch) {
        this._hookFrictionTimer += dt;
        const tensionInt = isMountLatch ? 1.0 : Math.min(1.0, carveMag * 1.15);
        const fInterval = isMountLatch ? 0.035 : 0.044;
        if (this._hookFrictionTimer >= fInterval) {
          this._hookFrictionTimer = 0;
          const speedDrag = Math.max(12.0, this._sim.speed) * 0.72;
          for (let h = 0; h < 2; h++) {
            const sock = h === 0 ? this._hookTargetLeft : this._hookTargetRight;
            const sideSign = h === 0 ? 1 : -1;

            // High-velocity ochre dust wisp streaming off the tensioned dorsal scale latch
            this._emitSandRibbon(
              sock.x + (Math.random() - 0.5) * 0.25,
              sock.y + 0.12 + Math.random() * 0.2,
              sock.z + (Math.random() - 0.5) * 0.25,
              -dirX * (speedDrag + Math.random() * 5.0) + rightX * sideSign * (1.4 + Math.random() * 1.6),
              0.8 + Math.random() * 1.6,
              -dirZ * (speedDrag + Math.random() * 5.0) + rightZ * sideSign * (1.4 + Math.random() * 1.6),
              0.18 + Math.random() * 0.12,
              0.16 + tensionInt * 0.14,
              0.95 + tensionInt * 0.75
            );

            // Subtle fine ochre puff right at the metal-on-chitin socket
            if (Math.random() < 0.65) {
              this._emitSandSpray(
                sock.x + (Math.random() - 0.5) * 0.2,
                sock.y + 0.15,
                sock.z + (Math.random() - 0.5) * 0.2,
                -dirX * (speedDrag * 0.45) + rightX * sideSign * 1.2,
                0.7 + Math.random() * 0.9,
                -dirZ * (speedDrag * 0.45) + rightZ * sideSign * 1.2,
                0.24 + Math.random() * 0.14,
                0.55 + tensionInt * 0.45,
                0
              );
            }

            // Tiny warm metallic tension glint right at the latched ScaleHook barb
            if (isMountLatch || Math.random() < 0.55 + tensionInt * 0.35) {
              this._emitHookGlint(
                sock.x + (Math.random() - 0.5) * 0.16,
                sock.y + 0.08 + Math.random() * 0.14,
                sock.z + (Math.random() - 0.5) * 0.16,
                -dirX * (3.5 + Math.random() * 4.5) + rightX * sideSign * (1.8 + Math.random() * 2.4),
                1.4 + Math.random() * 2.4,
                -dirZ * (3.5 + Math.random() * 4.5) + rightZ * sideSign * (1.8 + Math.random() * 2.4),
                0.14 + Math.random() * 0.14,
                0.34 + tensionInt * 0.24
              );
            }
          }
        }
      }

      // 4. DENSE CASCADING BREACH SAND AVALANCHES POURING DOWN BOTH CURVED FLANKS OF AIRBORNE RINGS!
      const airbornePorpoise =
        isPorpoising || (st === LeviathanState.RIDING && this._sim.airborneFactor > 0.2);
      if (airbornePorpoise && this._rainTimer >= 0.018) {
        this._rainTimer = 0;
        for (let k = 0; k < 4; k++) {
          const segIdx = 1 + Math.floor(Math.random() * 24);
          const seg = nodes[segIdx];
          if (!seg) continue;
          const gY = this._state.getSandHeight(seg.x, seg.z);
          if (seg.y > gY + seg.radius * 0.2) {
            // Stream paired golden sand avalanche ribbons down BOTH left (-1) and right (+1) curved flanks
            const theta = 0.52 + Math.random() * 0.68; // upper-to-mid curved flank shoulder
            const sinT = Math.sin(theta);
            const cosT = Math.cos(theta);
            const surfR = seg.radius * (1.06 + Math.random() * 0.08);
            const yOff = cosT * surfR;

            for (let side = -1; side <= 1; side += 2) {
              const latOff = sinT * surfR * side;
              const px = seg.x + rightX * latOff + (Math.random() - 0.5) * 1.4;
              const py = seg.y + yOff;
              const pz = seg.z + rightZ * latOff + (Math.random() - 0.5) * 1.4;

              // Tangential slide down the curved carapace wall with natural outward peel
              const peelOut = (2.8 + Math.random() * 4.4) * (0.65 + cosT * 0.55);
              const cascadeDown = -(3.2 + Math.random() * 5.2);
              this._emitSandRibbon(
                px,
                py,
                pz,
                rightX * side * peelOut + dirX * (this._sim.speed * 0.22),
                cascadeDown,
                rightZ * side * peelOut + dirZ * (this._sim.speed * 0.22),
                0.62 + Math.random() * 0.36,
                0.48 + Math.random() * 0.42,
                2.8 + Math.random() * 2.1
              );

              if (k < 2) {
                this._emitSandSpray(
                  seg.x + rightX * side * (seg.radius * 1.02),
                  seg.y + cosT * seg.radius * 0.42,
                  seg.z + rightZ * side * (seg.radius * 1.02),
                  rightX * side * (3.4 + Math.random() * 3.0) + dirX * (this._sim.speed * 0.14),
                  -3.2 - Math.random() * 3.4,
                  rightZ * side * (3.4 + Math.random() * 3.0) + dirZ * (this._sim.speed * 0.14),
                  0.66 + Math.random() * 0.38,
                  2.6 + Math.random() * 1.6,
                  0
                );
              }
            }
          }
        }
      }
    }

    // Integrate Layer 2: Mode-Aware Golden-Ochre Billowing Dust Plumes (tsunami / collapse / seam & roostertail)
    const maxS = this._maxSandSpray;
    const camQ = this._state.cameraQuaternion;
    let activeSpray = 0;
    for (let i = 0; i < maxS; i++) {
      if (this._sAge[i] < this._sLife[i] && this._sLife[i] > 0) {
        activeSpray++;
      }
    }
    if (activeSpray > 0 || this._hadActiveSpray) {
      this._hadActiveSpray = activeSpray > 0;
      this._sandSprayMesh.visible = activeSpray > 0;
      if (activeSpray > 0) {
        for (let i = 0; i < maxS; i++) {
          const life = this._sLife[i];
          const age = this._sAge[i];
          if (age >= life || life <= 0) {
            this._vScale.set(0, 0, 0);
            this._m4.compose(this._vA.set(0, -500, 0), camQ, this._vScale);
            this._sandSprayMesh.setMatrixAt(i, this._m4);
            continue;
          }

          const nextAge = age + dt;
          this._sAge[i] = nextAge;
          const u = Math.min(1, nextAge / life);
          const i3 = i * 3;
          const mode = this._sMode[i];

          const grav = mode === 2 ? 4.2 : mode === 1 ? 16.5 : 9.4;
          const drag = mode === 2 ? 0.55 : mode === 1 ? 2.4 : 0.96;
          this._sVel[i3 + 1] -= grav * dt;
          const damp = Math.max(0.2, 1 - dt * drag);
          this._sVel[i3] *= damp;
          this._sVel[i3 + 2] *= damp;

          let px = this._sPos[i3] + this._sVel[i3] * dt;
          let py = this._sPos[i3 + 1] + this._sVel[i3 + 1] * dt;
          let pz = this._sPos[i3 + 2] + this._sVel[i3 + 2] * dt;

          let size;
          if (mode === 1) {
            // Strictly ground-hugging golden-ochre collapse plume dissolving cleanly into dunes
            const gY = this._state.getSandHeight(px, pz);
            if (py > gY + 2.4) {
              py = gY + 2.4;
              this._sVel[i3 + 1] = Math.min(this._sVel[i3 + 1], -1.4);
            } else if (py < gY + 0.1) {
              py = gY + 0.1;
              this._sVel[i3 + 1] = 0;
            }
            const collapseEnv = (1 - u) * Math.min(1, u * 4.5);
            size = Math.min(4.4, this._sScale[i] * (0.72 + u * 0.65) * collapseEnv);
          } else if (mode === 2) {
            // Towering 15-22m sunlit horizon tsunami dust wall unmistakably readable from 250m out
            const env = Math.sin(u * Math.PI);
            size = Math.min(23.5, this._sScale[i] * (0.76 + u * 1.32) * env);
          } else {
            // Rich billowing golden-amber seam clouds & 18-25m R-turn roostertails
            const env = Math.sin(u * Math.PI);
            size = Math.min(9.6, this._sScale[i] * (0.74 + u * 1.05) * env);
          }

          this._sPos[i3] = px;
          this._sPos[i3 + 1] = py;
          this._sPos[i3 + 2] = pz;
          this._sSpin[i] += dt * (mode === 2 ? 0.85 : 1.35);

          this._vA.set(px, py, pz);
          this._qSpin.setFromAxisAngle(this._vZAxis, this._sSpin[i]);
          this._qAlign.copy(camQ).multiply(this._qSpin);
          this._vScale.set(size, mode === 1 ? size * 0.68 : size, 1);
          this._m4.compose(this._vA, this._qAlign, this._vScale);
          this._sandSprayMesh.setMatrixAt(i, this._m4);
        }
        this._sandSprayMesh.instanceMatrix.needsUpdate = true;
        if (this._sprayColorDirty && this._sandSprayMesh.instanceColor) {
          this._sandSprayMesh.instanceColor.needsUpdate = true;
          this._sprayColorDirty = false;
        }
      }
    }

    // Integrate Layer 1: Ballistic Loose Granular Sand Flecks & Cascading Sheets (400 pool, 0 GC!)
    const maxR = this._maxSandRibbons;
    const ribbonGravity = 23.5;
    let activeRibbons = 0;
    for (let i = 0; i < maxR; i++) {
      if (this._rAge[i] < this._rLife[i] && this._rLife[i] > 0) {
        activeRibbons++;
      }
    }
    if (activeRibbons > 0 || this._hadActiveRibbon) {
      this._hadActiveRibbon = activeRibbons > 0;
      this._sandRibbonMesh.visible = activeRibbons > 0;
      if (activeRibbons > 0) {
        this._vCamRight.set(1, 0, 0).applyQuaternion(camQ);
        this._vCamUp.set(0, 1, 0).applyQuaternion(camQ);
        for (let i = 0; i < maxR; i++) {
          const life = this._rLife[i];
          const age = this._rAge[i];
          if (age >= life || life <= 0) {
            this._vScale.set(0, 0, 0);
            this._m4.compose(this._vA.set(0, -500, 0), camQ, this._vScale);
            this._sandRibbonMesh.setMatrixAt(i, this._m4);
            continue;
          }

          const nextAge = age + dt;
          this._rAge[i] = nextAge;
          const u = Math.min(1, nextAge / life);
          const i3 = i * 3;

          this._rVel[i3 + 1] -= ribbonGravity * dt;
          this._rVel[i3] *= 1 - dt * 0.85;
          this._rVel[i3 + 2] *= 1 - dt * 0.85;

          const vx = this._rVel[i3];
          const vy = this._rVel[i3 + 1];
          const vz = this._rVel[i3 + 2];
          this._rPos[i3] += vx * dt;
          this._rPos[i3 + 1] += vy * dt;
          this._rPos[i3 + 2] += vz * dt;

          // Project 3D velocity onto camera plane to align each ballistic sand streak smoothly with motion
          const vScreenX = vx * this._vCamRight.x + vy * this._vCamRight.y + vz * this._vCamRight.z;
          const vScreenY = vx * this._vCamUp.x + vy * this._vCamUp.y + vz * this._vCamUp.z;
          const screenSpd = Math.hypot(vScreenX, vScreenY);
          const velAngle = screenSpd > 0.25 ? Math.atan2(vScreenX, vScreenY) : 0;

          const env = Math.sin(u * Math.PI);
          const stretchBoost = Math.min(1.55, 0.52 + screenSpd * 0.048);
          const w = this._rWidth[i] * (0.68 + u * 0.72) * env;
          const len = Math.min(5.2, this._rLength[i] * stretchBoost * env);
          this._vA.set(this._rPos[i3], this._rPos[i3 + 1], this._rPos[i3 + 2]);
          this._qSpin.setFromAxisAngle(this._vZAxis, -velAngle);
          this._qAlign.copy(camQ).multiply(this._qSpin);
          this._vScale.set(w, len, 1);
          this._m4.compose(this._vA, this._qAlign, this._vScale);
          this._sandRibbonMesh.setMatrixAt(i, this._m4);
        }
        this._sandRibbonMesh.instanceMatrix.needsUpdate = true;
        if (this._ribbonColorDirty && this._sandRibbonMesh.instanceColor) {
          this._sandRibbonMesh.instanceColor.needsUpdate = true;
          this._ribbonColorDirty = false;
        }
      }
    }

    // Integrate Layer 1B: Tiny Warm Metallic ScaleHook Tension Glints (24 pool, 0 GC!)
    if (this._hookGlintMesh) {
      const maxG = this._maxHookGlints;
      let activeGlints = 0;
      for (let i = 0; i < maxG; i++) {
        if (this._gAge[i] < this._gLife[i] && this._gLife[i] > 0) {
          activeGlints++;
        }
      }
      if (activeGlints > 0 || this._hadActiveGlints) {
        this._hadActiveGlints = activeGlints > 0;
        this._hookGlintMesh.visible = activeGlints > 0;
        if (activeGlints > 0) {
          for (let i = 0; i < maxG; i++) {
            const life = this._gLife[i];
            const age = this._gAge[i];
            if (age >= life || life <= 0) {
              this._vScale.set(0, 0, 0);
              this._m4.compose(this._vA.set(0, -500, 0), camQ, this._vScale);
              this._hookGlintMesh.setMatrixAt(i, this._m4);
              continue;
            }
            const nextAge = age + dt;
            this._gAge[i] = nextAge;
            const u = Math.min(1, nextAge / life);
            const i3 = i * 3;
            this._gVel[i3 + 1] -= 9.5 * dt;
            this._gPos[i3] += this._gVel[i3] * dt;
            this._gPos[i3 + 1] += this._gVel[i3 + 1] * dt;
            this._gPos[i3 + 2] += this._gVel[i3 + 2] * dt;
            this._gSpin[i] += dt * 4.2;

            const env = (1.0 - u) * Math.min(1.0, u * 7.5);
            const s = this._gScale[i] * env;
            this._vA.set(this._gPos[i3], this._gPos[i3 + 1], this._gPos[i3 + 2]);
            this._qSpin.setFromAxisAngle(this._vZAxis, this._gSpin[i]);
            this._qAlign.copy(camQ).multiply(this._qSpin);
            this._vScale.set(s, s, 1);
            this._m4.compose(this._vA, this._qAlign, this._vScale);
            this._hookGlintMesh.setMatrixAt(i, this._m4);
          }
          this._hookGlintMesh.instanceMatrix.needsUpdate = true;
        }
      }
    }
  }

  _syncStateToGameState() {
    const st = this._state;
    const sim = this._sim;
    const head = sim.nodes[0];

    st.leviathanState = sim.state;
    st.leviathanHeadPosition.set(head.x, head.y, head.z);
    st.leviathanForward.set(Math.sin(sim.headYaw), 0, Math.cos(sim.headYaw));
    st.leviathanSpeed = sim.speed;
    st.leviathanTurnInput = sim.turnInput;
    st.leviathanSurgeFactor = sim.surgeFactor;
    st.leviathanPryLeft = sim.pryLeft;
    st.leviathanPryRight = sim.pryRight;
    st.leviathanDivePhase = sim.divePhase;
    st.leviathanDiveCharge = sim.diveCharge;
    st.leviathanDiveDepth = sim.diveDepth;
    st.leviathanAirborneFactor = sim.airborneFactor;
    st.leviathanBreachBoost = sim.breachBoostFactor;
    st.leviathanRiderRoll = this._riderRoll;
    st.leviathanRiderSegPos = this._riderSegPos;
    st.leviathanCarveFactor = sim.carveFactor;
    st.leviathanCarveSigned = sim.carveSigned;
    st.leviathanStraightLean = sim.straightLeanFactor;
    st.sandSubmersion = sim.state === LeviathanState.RIDING ? sim.sandSubmersion : 0;

    st.wakeActive = sim.wakeActive;
    st.wakePosition.set(sim.wakeX, sim.wakeY, sim.wakeZ);
    st.wakeRadius = sim.wakeRadius;
    st.wakeAmplitude = sim.wakeAmplitude;

    st.pulseStakeActive = sim.stakeActive;
    st.pulseStakePosition.set(sim.stakeX, sim.stakeY, sim.stakeZ);

    st.distanceToLeviathan = sim.distanceToFlank;
    st.closestFlankPosition.set(sim.closestFlankX, sim.closestFlankY, sim.closestFlankZ);
    st.canMount = sim.canMount;
    st.mountProgress = sim.mountProgress;
    st.approachDistance = sim.approachDistance;

    st.riderAnchorPosition.copy(this._riderPos);
    st.riderAnchorQuaternion.copy(this._riderQuat);
  }

  /**
   * Animates the 16 articulated anterior crown petals & rear tiered ridge plates (0 GC):
   * - Flares open (+18°..+26°) during BREACHING, high-speed surge, and [SPACE] porpoise eruptions
   * - Subtle organic breathing pulse while CRUISING / RIDING
   * - Tucks sleekly inward (-12°) when plunging into DIVING or subterranean sand
   * @param {number} dt
   */
  _updateCrownPetals(dt) {
    if (!this._crownPetalsMesh || !this._headGroup || !this._headGroup.visible) return;
    const st = this._sim.state;
    const t = this._sim.elapsedTime;
    const isPorpoising =
      st === LeviathanState.BREACHING ||
      (st === LeviathanState.RIDING &&
        (this._sim.divePhase === 'BREACHING' || this._sim.airborneFactor > 0.2));
    const isSubmerging =
      st === LeviathanState.DISMOUNTING ||
      (st === LeviathanState.RIDING &&
        (this._sim.divePhase === 'DIVING' || this._sim.diveDepth > 0.25));

    let targetFlare;
    if (isPorpoising) {
      // Wide predatory flare (+19°..+25°) during breaches & porpoise eruptions
      targetFlare = 0.36 + Math.sin(t * 7.5) * 0.055 + this._sim.airborneFactor * 0.06;
    } else if (isSubmerging) {
      // Sleek hydrodynamic tuck (-12°) plunging into soft dune sand
      targetFlare = -0.21;
    } else {
      // Living breathing pulse during cruising/riding + open flare (+18°..+22°) at high-speed surge
      const breath = Math.sin(t * 2.4) * 0.052;
      const surgeFlare = Math.min(1.0, this._sim.surgeFactor) * 0.28 + this._sim.carveFactor * 0.1;
      targetFlare = breath + surgeFlare;
    }

    const flareRate = isPorpoising || isSubmerging ? 9.5 : 5.2;
    this._petalFlare += (targetFlare - this._petalFlare) * (1 - Math.exp(-flareRate * dt));

    const headScale = HEAD_RADIUS / 5.4;
    const petalCount = 8;
    const parent = this._petalParent;
    const dummy = this._petalDummy;
    let pIdx = 0;

    for (let p = 0; p < petalCount; p++) {
      const ang = (p / petalCount) * Math.PI * 2 + Math.PI / 8;
      const phaseWave = Math.sin(t * 3.1 + p * 0.785) * 0.018;
      const flare = this._petalFlare + phaseWave;
      parent.rotation.set(0, 0, ang);
      dummy.position.set(0, HEAD_RADIUS * (0.94 + flare * 0.14), 0.85 * headScale);
      dummy.rotation.set(0.24 - flare, 0, 0);
      dummy.scale.set(1, 1, 1);
      parent.updateMatrixWorld(true);
      this._crownPetalsMesh.setMatrixAt(pIdx++, dummy.matrixWorld);
    }
    for (let p = 0; p < petalCount; p++) {
      const ang = (p / petalCount) * Math.PI * 2;
      const phaseWave = Math.sin(t * 2.7 + p * 0.785 + 0.4) * 0.014;
      const flare = this._petalFlare * 0.72 + phaseWave;
      parent.rotation.set(0, 0, ang);
      dummy.position.set(0, HEAD_RADIUS * (1.04 + flare * 0.11), -1.35 * headScale);
      dummy.rotation.set(0.32 - flare, 0, 0);
      dummy.scale.set(1.18, 0.9, 1.24);
      parent.updateMatrixWorld(true);
      this._crownPetalsMesh.setMatrixAt(pIdx++, dummy.matrixWorld);
    }
    this._crownPetalsMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Standard module lifecycle: update(dt).
   * @param {number} dt Clamped delta time in seconds
   * @param {{
   *   steerInput?: number,
   *   throttle?: number,
   *   surge?: boolean,
   *   brake?: boolean,
   *   diveHeld?: boolean,
   *   diveTapped?: boolean,
   *   powerCarve?: boolean,
   * }} [controlInput]
   */
  update(dt, controlInput) {
    if (!this._sim || !this._state) return;

    this._simInputs.nomadX = this._state.nomadPosition.x;
    this._simInputs.nomadY = this._state.nomadPosition.y;
    this._simInputs.nomadZ = this._state.nomadPosition.z;
    this._simInputs.steerInput = controlInput ? controlInput.steerInput || 0 : 0;
    this._simInputs.throttle = controlInput ? controlInput.throttle || 0 : 0;
    this._simInputs.surge = controlInput ? Boolean(controlInput.surge) : false;
    this._simInputs.brake = controlInput ? Boolean(controlInput.brake) : false;
    this._simInputs.diveHeld = controlInput ? Boolean(controlInput.diveHeld) : false;
    this._simInputs.diveTapped = controlInput ? Boolean(controlInput.diveTapped) : false;
    this._simInputs.powerCarve = controlInput ? Boolean(controlInput.powerCarve) : false;

    this._sim.step(dt, this._simInputs);
    this._updateBodyVisuals();
    this._updateCrownPetals(dt);
    this._updateScaleHooks();
    this._updateFurrowTrail(dt);
    this._updateParticlesAndFX(dt);
    this._syncStateToGameState();
  }

  dispose() {
    for (const unsub of this._unsubs) unsub();
    this._unsubs.length = 0;

    if (this._scene && this._root) {
      this._scene.remove(this._root);
    }
    for (const g of this._geometries) g.dispose();
    for (const m of this._materials) m.dispose();
    for (const t of this._textures) t.dispose();
    this._geometries.length = 0;
    this._materials.length = 0;
    this._textures.length = 0;
  }
}
