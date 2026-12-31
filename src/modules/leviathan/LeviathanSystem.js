import * as THREE from 'three';
import { LeviathanState, FURROW_TRAIL_COUNT } from '../../core/GameState.js';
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
  const rInnerBase = ringRadius * 1.072;
  const scaleThickness = 0.155;

  // Build watertight closed shell (top curved outer surface + bottom curved inner surface + beveled perimeter)
  const positions = [];
  const uvs = [];
  const indices = [];

  const cols = uSegs + 1;
  const rows = vSegs + 1;
  const gridVerts = cols * rows;

  const evalShellPoint = (u, v, isOuter) => {
    // v = 0 at anterior hinge (+1.02), v = 1 at trailing posterior lip (-1.10)
    // Contoured mineral armor shell hugging the 1.11R ring crown with crisp beveled rim & central keel
    const zSeg = 1.02 - v * 2.12;
    const taper = 1.0 - v * 0.22;
    const thetaMin = 0.14 + v * 0.04;
    const thetaMax = 0.14 + 0.58 * taper;
    const theta = thetaMin + u * (thetaMax - thetaMin);

    const crownArch = Math.sin(v * Math.PI) * ringRadius * 0.042;
    const keel = Math.pow(Math.sin(u * Math.PI), 1.35) * 0.095 * (1 - v * 0.2);
    const bevelEdge = Math.sin(u * Math.PI) * Math.sin(Math.min(1, v * 1.08) * Math.PI * 0.88);
    const trailingFlare = v * v * 0.115;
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
    // Front edge (iv = 0)
    const t0 = iu;
    const t1 = iu + 1;
    const b0 = gridVerts + t0;
    const b1 = gridVerts + t1;
    pushTri(t0, b0, t1);
    pushTri(t1, b0, b1);

    // Trailing lip edge (iv = vSegs)
    const rt0 = vSegs * cols + iu;
    const rt1 = rt0 + 1;
    const rb0 = gridVerts + rt0;
    const rb1 = gridVerts + rt1;
    pushTri(rt0, rt1, rb0);
    pushTri(rt1, rb1, rb0);
  }
  for (let iv = 0; iv < vSegs; iv++) {
    // Dorsal crest edge (iu = 0)
    const t0 = iv * cols;
    const t1 = (iv + 1) * cols;
    const b0 = gridVerts + t0;
    const b1 = gridVerts + t1;
    pushTri(t0, t1, b0);
    pushTri(t1, b1, b0);

    // Flank edge (iu = uSegs)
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
    1.65,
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
 * Builds a sleek tapered anterior crown petal plate for the Leviathan's head cowl.
 */
function createCrownPetalGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.85, -1.6);
  shape.lineTo(0.85, -1.6);
  shape.lineTo(0.55, 1.1);
  shape.lineTo(0.0, 1.65);
  shape.lineTo(-0.55, 1.1);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.24,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.08,
    bevelSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a curved faceted crystalline tooth geometry for the Leviathan's circular maw.
 */
function createCrystalToothGeometry() {
  const geo = new THREE.ConeGeometry(0.24, 2.25, 5, 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = (y + 1.125) / 2.25;
    const curve = t * t * 0.42;
    pos.setXYZ(i, x, y + 1.125, z - curve);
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

    // Irregular frothy textured golden sand-crest hugging parting flanks (in-place BufferGeometry, 0 GC)
    this._bowWaveMesh = null;
    this._bowWavePosAttr = null;
    this._bowRadialSegs = 26;
    this._bowHeightRings = 3;
    this._bowCenterX = 0;
    this._bowCenterZ = 0;
    this._bowRadius = HEAD_RADIUS;
    this._bowCollarActive = false;

    // Prominent sunlit rolling dune-ridge bulge mesh visible from 250m during APPROACHING (1 draw call, 0 GC)
    this._wakeRidgeMesh = null;
    this._wakeRidgePosAttr = null;
    this._wakeRidgeNormAttr = null;
    this._wakeRidgeCols = 14;
    this._wakeRidgeRows = 10;

    // 60-FPS-Safe Pure Soft-Sand Pool A: Organic multi-lobed golden sand plumes (110 max, 0 shadows)
    this._maxSandSpray = 110;
    this._sandSprayMesh = null;
    this._sprayCursor = 0;
    this._sPos = new Float32Array(this._maxSandSpray * 3);
    this._sVel = new Float32Array(this._maxSandSpray * 3);
    this._sSpin = new Float32Array(this._maxSandSpray);
    this._sAge = new Float32Array(this._maxSandSpray);
    this._sLife = new Float32Array(this._maxSandSpray);
    this._sScale = new Float32Array(this._maxSandSpray);
    this._sMode = new Uint8Array(this._maxSandSpray); // 0 normal, 1 ground-hugging collapse, 2 horizon plume
    this._sprayColorDirty = false;

    // 60-FPS-Safe Pure Soft-Sand Pool B: Strictly tapered oval sand-shedding wisps (72 max, 0 shadows)
    this._maxSandRibbons = 72;
    this._sandRibbonMesh = null;
    this._ribbonCursor = 0;
    this._rPos = new Float32Array(this._maxSandRibbons * 3);
    this._rVel = new Float32Array(this._maxSandRibbons * 3);
    this._rAge = new Float32Array(this._maxSandRibbons);
    this._rLife = new Float32Array(this._maxSandRibbons);
    this._rWidth = new Float32Array(this._maxSandRibbons);
    this._rLength = new Float32Array(this._maxSandRibbons);

    // Subtle high-speed surge sand-wind streaks
    this._maxWindStreaks = 24;
    this._windMesh = null;
    this._wPos = new Float32Array(this._maxWindStreaks * 3);
    this._wAge = new Float32Array(this._maxWindStreaks);
    this._wLife = new Float32Array(this._maxWindStreaks);
    this._prySandTimer = 0;

    // Furrow trail writer state (writes into GameState.furrowPoints with zero GC)
    this._furrowCursor = 0;
    this._lastFurrowX = Number.NaN;
    this._lastFurrowZ = Number.NaN;

    this._hadActiveSpray = true;
    this._hadActiveRibbon = true;

    // Reusable scratch objects (ZERO per-frame heap allocations)
    this._vA = new THREE.Vector3();
    this._vB = new THREE.Vector3();
    this._vC = new THREE.Vector3();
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
    this._qRoll = new THREE.Quaternion();
    this._qRiderRoll = new THREE.Quaternion();
    this._qAlign = new THREE.Quaternion();
    this._qSpin = new THREE.Quaternion();
    this._m4 = new THREE.Matrix4();
    this._mBasis = new THREE.Matrix4();
    this._cScratch = new THREE.Color();

    // Cached rider dorsal anchor & hook target sockets
    this._riderPos = new THREE.Vector3();
    this._riderQuat = new THREE.Quaternion();
    this._riderRoll = 0;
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
   * @param {{ events: any, state: any, renderer?: THREE.WebGLRenderer }} context
   */
  init(scene, context) {
    this._scene = scene;
    this._events = context.events;
    this._state = context.state;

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

    // Register zero-GC dorsal carapace surface solver on shared GameState for Nomad 2-bone IK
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
      // Delicate circular golden sand scuff puffs when Nomad drags boot in Drift-Step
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
            0.32 + Math.random() * 0.18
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
   * Computes exact world-space position and outward armor normal on the curved dorsal carapace
   * of segment `ringIdx` at circumferential angle `lateralAngle` (0 = dorsal crest, +left, -right).
   * Zero per-frame heap allocations.
   *
   * @param {number} ringIdx
   * @param {number} lateralAngle
   * @param {THREE.Vector3} outPos
   * @param {THREE.Vector3} outNormal
   */
  sampleDorsalSurface(ringIdx, lateralAngle, outPos, outNormal) {
    const idx = Math.max(0, Math.min(SEGMENT_COUNT - 1, Math.round(ringIdx)));
    const center = this._segPos[idx];
    const quat = this._segQuat[idx];
    const r = this._segRadius[idx];

    // Match exact peak outer carapace curvature of createArmorRingGeometry (peak radius 1.11)
    const surfR = r * 1.11;
    const sinA = Math.sin(lateralAngle);
    const cosA = Math.cos(lateralAngle);

    // Local outward radial normal on cylinder (+X is Left, +Y is Dorsal Up)
    outNormal.set(sinA, cosA, 0).applyQuaternion(quat).normalize();
    outPos.copy(outNormal).multiplyScalar(surfR).add(center);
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
    if (this._bowWaveMesh) this._bowWaveMesh.visible = false;
    this._bowCollarActive = false;
    if (this._wakeRidgeMesh) this._wakeRidgeMesh.visible = false;
    if (this._state && this._state.leviathanColliders) {
      for (let i = 0; i < this._state.leviathanColliders.length; i++) {
        this._state.leviathanColliders[i].active = false;
      }
    }
    this._sAge.fill(999);
    this._sMode.fill(0);
    this._rAge.fill(999);
    this._wAge.fill(999);
    this._hadActiveSpray = true;
    this._hadActiveRibbon = true;
    if (this._sandSprayMesh) this._sandSprayMesh.visible = false;
    if (this._sandRibbonMesh) this._sandRibbonMesh.visible = false;
    if (this._windMesh) this._windMesh.visible = false;
    this._riderRoll = 0;
    this._lastFurrowX = Number.NaN;
    this._lastFurrowZ = Number.NaN;
    if (this._state) {
      this._state.furrowActive = false;
      if (this._state.furrowPoints) {
        for (let i = 0; i < this._state.furrowPoints.length; i++) {
          this._state.furrowPoints[i].set(0, 0, 0, 6.8);
        }
      }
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

  /** @param {number} maxAnisotropy */
  _buildBodyAndCrown(maxAnisotropy) {
    const tex = createCarapaceTextures(maxAnisotropy);
    const innerTissueTex = createInnerTissueTexture(maxAnisotropy);
    this._textures.push(tex.colorMap, tex.bumpMap, tex.roughnessMap, innerTissueTex);

    const ringGeo = createArmorRingGeometry();
    const crestGeo = createDorsalCrestGeometry();
    const crownPetalGeo = createCrownPetalGeometry();
    this._geometries.push(ringGeo, crestGeo, crownPetalGeo);

    // Matte ancient sand-scoured mineral chitin with crisp grazing-sun bevel relief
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

    // === TAPERED ANTERIOR ARMORED CROWN & CRYSTALLINE MAW ===
    this._headGroup = new THREE.Group();

    const cowlPts = [
      new THREE.Vector2(HEAD_RADIUS * 1.04, -3.4),
      new THREE.Vector2(HEAD_RADIUS * 1.12, -1.6),
      new THREE.Vector2(HEAD_RADIUS * 1.02, 0.4),
      new THREE.Vector2(HEAD_RADIUS * 0.86, 2.2),
      new THREE.Vector2(HEAD_RADIUS * 0.72, 3.35),
      new THREE.Vector2(HEAD_RADIUS * 0.58, 3.15),
      new THREE.Vector2(HEAD_RADIUS * 0.48, -2.2),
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
      petalDummy.position.set(0, HEAD_RADIUS * 0.94, 0.85);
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
      petalDummy.position.set(0, HEAD_RADIUS * 1.04, -1.35);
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
      new THREE.Vector2(HEAD_RADIUS * 0.72, 3.3),
      new THREE.Vector2(HEAD_RADIUS * 0.64, 2.55),
      new THREE.Vector2(HEAD_RADIUS * 0.56, 2.1),
      new THREE.Vector2(HEAD_RADIUS * 0.58, 1.55),
      new THREE.Vector2(HEAD_RADIUS * 0.45, 0.7),
      new THREE.Vector2(HEAD_RADIUS * 0.47, 0.15),
      new THREE.Vector2(HEAD_RADIUS * 0.32, -0.95),
      new THREE.Vector2(HEAD_RADIUS * 0.18, -2.15),
      new THREE.Vector2(0.01, -2.65),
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
    bulkheadMesh.position.z = -3.15;
    this._headGroup.add(bulkheadMesh);

    const coreGeo = new THREE.CircleGeometry(HEAD_RADIUS * 0.24, 16);
    const coreMat = new THREE.MeshBasicMaterial({ color: 0x8f3410, side: THREE.DoubleSide });
    this._geometries.push(coreGeo);
    this._materials.push(coreMat);
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    coreMesh.position.z = -2.35;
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
      { count: 24, radius: HEAD_RADIUS * 0.66, z: 2.95, scale: 0.95, tilt: 1.24 },
      { count: 18, radius: HEAD_RADIUS * 0.56, z: 1.75, scale: 0.82, tilt: 1.38 },
      { count: 12, radius: HEAD_RADIUS * 0.42, z: 0.45, scale: 0.68, tilt: 1.48 },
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

    // === 3 PAIRS OF SLIM CURVED, RING-HUGGING DORSAL PRYING SCALES (segments 4, 5, 6) ===
    const rRef = HEAD_RADIUS * 1.072;
    const hingeTheta = 0.38;
    const hingeXAbs = rRef * Math.sin(hingeTheta);
    const hingeY = rRef * Math.cos(hingeTheta);
    const hingeZ = 1.02;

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

      // Exact dorsal plate latch sockets seated on the raised trailing beveled lip of each curved scale
      // (1.135R > 1.11R armor ring crown guarantees clean straight-line clearance over Segment 6!)
      const lipTheta = 0.27;
      const lipR = HEAD_RADIUS * 1.135;
      const hookAnchorL = new THREE.Object3D();
      hookAnchorL.position.set(
        lipR * Math.sin(lipTheta) - hingeXAbs,
        lipR * Math.cos(lipTheta) - hingeY,
        -1.66
      );
      pivotL.add(hookAnchorL);

      const hookAnchorR = new THREE.Object3D();
      hookAnchorR.position.set(
        -lipR * Math.sin(lipTheta) + hingeXAbs,
        lipR * Math.cos(lipTheta) - hingeY,
        -1.66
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
   * Builds twin metallic ScaleHooks and dynamic taut cable tethers (exact Y-unit cylinder).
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
      color: 0x3b3025,
      emissive: 0x201308,
      emissiveIntensity: 0.22,
      roughness: 0.56,
      metalness: 0.45,
    });
    this._materials.push(steelMat, tetherMat);

    const hookHeadGeo = new THREE.ConeGeometry(0.18, 0.82, 6);
    const barbGeo = new THREE.BoxGeometry(0.58, 0.1, 0.16);
    // Unit-length cylinder along local +Y centered at origin for exact endpoint-to-endpoint alignment
    const tetherGeo = new THREE.CylinderGeometry(0.038, 0.038, 1.0, 6);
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
   * Builds 100% Soft-Sand, 60-FPS-Safe VFX (ZERO dark rock boulders, ZERO shadow casting, ZERO GC):
   * - Continuous sculpted 3D fluid sand collar / bow-wave updated in-place where Leviathan slices sand
   * - Pool A (140): Silky sunlit golden-ochre sand plumes & spray curtains
   * - Pool B (96): Translucent golden sand-shedding ribbons cascading vertically off airborne rings
   */
  _buildParticlePools() {
    // 1. Continuous sculpted 3D fluid sand collar / bow-wave BufferGeometry (feathered golden sand crest)
    const radSegs = this._bowRadialSegs;
    const rings = this._bowHeightRings;
    const vertCount = (radSegs + 1) * rings;
    const bowPositions = new Float32Array(vertCount * 3);
    const bowColors = new Float32Array(vertCount * 3);
    const bowUvs = new Float32Array(vertCount * 2);
    const bowIndices = [];

    // Rich sunlit golden-ochre/amber sand plume gradient layered with deep dune shadow depth (ZERO pale/white foam!)
    const tierCols = [
      [0.42, 0.27, 0.12],
      [0.72, 0.50, 0.24],
      [0.84, 0.63, 0.34],
    ];
    for (let r = 0; r < rings; r++) {
      const col = tierCols[r];
      const v = r / (rings - 1);
      for (let s = 0; s <= radSegs; s++) {
        const u = s / radSegs;
        const idx = r * (radSegs + 1) + s;
        const vi = idx * 3;
        bowColors[vi] = col[0];
        bowColors[vi + 1] = col[1];
        bowColors[vi + 2] = col[2];
        bowUvs[idx * 2] = u * 4.0;
        bowUvs[idx * 2 + 1] = v;
      }
    }
    for (let r = 0; r < rings - 1; r++) {
      for (let s = 0; s < radSegs; s++) {
        const a = r * (radSegs + 1) + s;
        const b = a + 1;
        const c = (r + 1) * (radSegs + 1) + s;
        const d = c + 1;
        bowIndices.push(a, c, b, b, c, d);
      }
    }
    const bowGeo = new THREE.BufferGeometry();
    this._bowWavePosAttr = new THREE.BufferAttribute(bowPositions, 3);
    this._bowWavePosAttr.setUsage(THREE.DynamicDrawUsage);
    bowGeo.setAttribute('position', this._bowWavePosAttr);
    bowGeo.setAttribute('color', new THREE.BufferAttribute(bowColors, 3));
    bowGeo.setAttribute('uv', new THREE.BufferAttribute(bowUvs, 2));
    bowGeo.setIndex(bowIndices);

    // Procedural multi-scale billowing golden-ochre/amber churning sand plumes with shadowed crevices (NO flat pale crescent!)
    const bowCanvas = document.createElement('canvas');
    bowCanvas.width = 128;
    bowCanvas.height = 64;
    const bCtx = bowCanvas.getContext('2d');
    const bImg = bCtx.createImageData(128, 64);
    const bData = bImg.data;
    for (let y = 0; y < 64; y++) {
      const v = y / 63; // 0 = shadowed inner sand trough, 0.45 = churning golden billow, 1.0 = ragged amber dust wisp
      for (let x = 0; x < 128; x++) {
        const u = x / 128;
        const ang = u * Math.PI * 2;
        const billow =
          Math.sin(ang * 4 + v * 4.6) * 0.24 +
          Math.sin(ang * 9 - v * 6.8) * 0.18 +
          Math.cos(ang * 17 + v * 10.5) * 0.12 +
          Math.sin(ang * 29 - v * 14.0) * 0.06;
        const grain = (((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1) + 1) % 1;
        const innerFade = Math.min(1, v / 0.16);
        const raggedLimit = 0.52 + billow * 0.42;
        const outerEdge = Math.max(0, 1 - Math.max(0, (v - raggedLimit) / 0.34));
        // Break up continuous crescent edge into distinct billowing plume tongues
        const plumeBreak = 0.44 + 0.56 * Math.max(0, Math.min(1, 0.55 + billow * 1.15));
        const breakup = outerEdge * plumeBreak * (0.62 + grain * 0.38);
        const alpha = Math.max(0, Math.min(1, innerFade * breakup * breakup * 1.32));
        const idx = (y * 128 + x) * 4;
        // Layered dark dune-shadow underbelly -> warm sunlit amber billow tops (never white/cream)
        const shade = Math.max(0, Math.min(1, 0.44 + v * 0.34 + billow * 0.38 + (grain - 0.5) * 0.22));
        bData[idx] = Math.min(238, Math.max(122, Math.round(132 + shade * 104)));
        bData[idx + 1] = Math.min(204, Math.max(92, Math.round(98 + shade * 98)));
        bData[idx + 2] = Math.min(148, Math.max(52, Math.round(56 + shade * 82)));
        bData[idx + 3] = Math.round(alpha * 224);
      }
    }
    bCtx.putImageData(bImg, 0, 0);
    const bowTex = new THREE.CanvasTexture(bowCanvas);
    bowTex.colorSpace = THREE.SRGBColorSpace;
    bowTex.wrapS = THREE.RepeatWrapping;
    bowTex.wrapT = THREE.ClampToEdgeWrapping;
    this._textures.push(bowTex);

    const bowMat = new THREE.MeshBasicMaterial({
      map: bowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this._geometries.push(bowGeo);
    this._materials.push(bowMat);

    this._bowWaveMesh = new THREE.Mesh(bowGeo, bowMat);
    this._bowWaveMesh.frustumCulled = false;
    this._bowWaveMesh.castShadow = false;
    this._bowWaveMesh.receiveShadow = false;
    this._bowWaveMesh.renderOrder = 3;
    this._bowWaveMesh.visible = false;
    this._root.add(this._bowWaveMesh);

    // 1B. Ominous sunlit rolling subterranean dune-ridge bulge mesh (clearly readable from 250m during APPROACHING, 1 draw call, 0 GC)
    const wCols = this._wakeRidgeCols;
    const wRows = this._wakeRidgeRows;
    const wVerts = (wCols + 1) * (wRows + 1);
    const wPositions = new Float32Array(wVerts * 3);
    const wNormals = new Float32Array(wVerts * 3);
    const wColors = new Float32Array(wVerts * 3);
    const wIndices = [];
    for (let iz = 0; iz <= wRows; iz++) {
      const vz = iz / wRows; // 0 = leading prow, 1 = trailing dune ridge
      for (let ix = 0; ix <= wCols; ix++) {
        const ux = ix / wCols; // 0 = left flank, 0.5 = ridge crest, 1 = right flank
        const idx = iz * (wCols + 1) + ix;
        const vi = idx * 3;
        const latEnv = Math.sin(ux * Math.PI);
        const longEnv = Math.sin(Math.pow(vz, 0.68) * Math.PI);
        const crestT = Math.pow(latEnv, 1.5) * longEnv;
        // Deep burnt-ochre shadow flanks -> sharp sunlit golden-amber spine crest popping cleanly against 250m horizon haze
        wColors[vi] = 0.56 + crestT * 0.50;
        wColors[vi + 1] = 0.36 + crestT * 0.44;
        wColors[vi + 2] = 0.17 + crestT * 0.27;
        wNormals[vi + 1] = 1;
      }
    }
    for (let iz = 0; iz < wRows; iz++) {
      for (let ix = 0; ix < wCols; ix++) {
        const a = iz * (wCols + 1) + ix;
        const b = a + 1;
        const c = (iz + 1) * (wCols + 1) + ix;
        const d = c + 1;
        wIndices.push(a, c, b, b, c, d);
      }
    }
    const wakeRidgeGeo = new THREE.BufferGeometry();
    this._wakeRidgePosAttr = new THREE.BufferAttribute(wPositions, 3);
    this._wakeRidgePosAttr.setUsage(THREE.DynamicDrawUsage);
    this._wakeRidgeNormAttr = new THREE.BufferAttribute(wNormals, 3);
    this._wakeRidgeNormAttr.setUsage(THREE.DynamicDrawUsage);
    wakeRidgeGeo.setAttribute('position', this._wakeRidgePosAttr);
    wakeRidgeGeo.setAttribute('normal', this._wakeRidgeNormAttr);
    wakeRidgeGeo.setAttribute('color', new THREE.BufferAttribute(wColors, 3));
    wakeRidgeGeo.setIndex(wIndices);

    const wakeRidgeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.0,
      envMapIntensity: 0.0,
    });
    this._geometries.push(wakeRidgeGeo);
    this._materials.push(wakeRidgeMat);

    this._wakeRidgeMesh = new THREE.Mesh(wakeRidgeGeo, wakeRidgeMat);
    this._wakeRidgeMesh.frustumCulled = false;
    this._wakeRidgeMesh.castShadow = false;
    this._wakeRidgeMesh.receiveShadow = false;
    this._wakeRidgeMesh.visible = false;
    this._root.add(this._wakeRidgeMesh);

    // 2. Pool A: Organic multi-lobed sunlit golden-ochre dust cloud (ZERO circular bullseyes, ZERO pale speckles!)
    const texSize = 64;
    const sprayCanvas = document.createElement('canvas');
    sprayCanvas.width = texSize;
    sprayCanvas.height = texSize;
    const pCtx = sprayCanvas.getContext('2d');
    pCtx.clearRect(0, 0, texSize, texSize);
    const half = texSize * 0.5;
    // Layered asymmetric soft golden-ochre dust lobes strictly bounded inside r <= 0.84 (zero square quad edges)
    const lobes = [
      { ox: 0.0, oy: 0.0, r: 0.72, a0: 0.62, a1: 0.28 },
      { ox: -0.2, oy: -0.14, r: 0.52, a0: 0.48, a1: 0.18 },
      { ox: 0.22, oy: -0.08, r: 0.48, a0: 0.44, a1: 0.16 },
      { ox: -0.1, oy: 0.2, r: 0.5, a0: 0.42, a1: 0.16 },
      { ox: 0.16, oy: 0.18, r: 0.44, a0: 0.36, a1: 0.14 },
    ];
    for (let l = 0; l < lobes.length; l++) {
      const lb = lobes[l];
      const cx = half + lb.ox * half;
      const cy = half + lb.oy * half;
      const lr = lb.r * half;
      const g = pCtx.createRadialGradient(cx, cy, 0.5, cx, cy, lr);
      g.addColorStop(0.0, `rgba(228, 178, 112, ${lb.a0})`);
      g.addColorStop(0.45, `rgba(208, 152, 86, ${lb.a1})`);
      g.addColorStop(0.82, 'rgba(184, 128, 66, 0.05)');
      g.addColorStop(1.0, 'rgba(176, 120, 60, 0.0)');
      pCtx.fillStyle = g;
      pCtx.beginPath();
      pCtx.arc(cx, cy, lr, 0, Math.PI * 2);
      pCtx.fill();
    }

    const sprayTex = new THREE.CanvasTexture(sprayCanvas);
    sprayTex.colorSpace = THREE.SRGBColorSpace;
    this._textures.push(sprayTex);

    const sprayGeo = new THREE.PlaneGeometry(1.0, 1.0);
    const sprayMat = new THREE.MeshBasicMaterial({
      map: sprayTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      alphaTest: 0.015,
    });
    this._geometries.push(sprayGeo);
    this._materials.push(sprayMat);

    this._sandSprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, this._maxSandSpray);
    this._sandSprayMesh.frustumCulled = false;
    this._sandSprayMesh.castShadow = false;
    this._sandSprayMesh.receiveShadow = false;
    this._sandSprayMesh.renderOrder = 4;
    this._cScratch.setHex(0xffffff);
    for (let i = 0; i < this._maxSandSpray; i++) {
      this._sandSprayMesh.setColorAt(i, this._cScratch);
    }
    if (this._sandSprayMesh.instanceColor) {
      this._sandSprayMesh.instanceColor.needsUpdate = true;
    }
    this._sAge.fill(999);
    this._sMode.fill(0);
    this._root.add(this._sandSprayMesh);

    // 3. Pool B: Strictly tapered elliptical/teardrop golden sand wisps (alpha=0 cleanly inside all 4 borders!)
    const rW = 32;
    const rH = 64;
    const ribCanvas = document.createElement('canvas');
    ribCanvas.width = rW;
    ribCanvas.height = rH;
    const rCtx = ribCanvas.getContext('2d');
    const rImg = rCtx.createImageData(rW, rH);
    const rData = rImg.data;
    for (let y = 0; y < rH; y++) {
      const ny = (y / (rH - 1)) * 2 - 1; // -1 top .. +1 bottom
      for (let x = 0; x < rW; x++) {
        const nx = (x / (rW - 1)) * 2 - 1; // -1 left .. +1 right
        // Tapered teardrop width narrower at top & bottom, widest at ny = -0.15
        const widthEnv = Math.max(0.05, 1.0 - ny * ny * 1.12);
        const ex = nx / (widthEnv * 0.78);
        const ey = ny / 0.86;
        const r2 = ex * ex + ey * ey;
        let alpha = 0;
        if (r2 < 1.0) {
          const core = Math.pow(1.0 - r2, 1.65);
          const grain = (((Math.sin(x * 19.3 + y * 47.7) * 14321.5) % 1) + 1) % 1;
          alpha = core * (0.72 + grain * 0.28);
        }
        const idx = (y * rW + x) * 4;
        const vNorm = y / (rH - 1);
        rData[idx] = Math.round(244 - vNorm * 28);
        rData[idx + 1] = Math.round(198 - vNorm * 36);
        rData[idx + 2] = Math.round(134 - vNorm * 40);
        rData[idx + 3] = Math.round(Math.min(1, alpha) * 195);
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
      opacity: 0.68,
      depthWrite: false,
      alphaTest: 0.015,
      side: THREE.DoubleSide,
    });
    this._geometries.push(ribbonGeo);
    this._materials.push(ribbonMat);

    this._sandRibbonMesh = new THREE.InstancedMesh(ribbonGeo, ribbonMat, this._maxSandRibbons);
    this._sandRibbonMesh.frustumCulled = false;
    this._sandRibbonMesh.castShadow = false;
    this._sandRibbonMesh.receiveShadow = false;
    this._sandRibbonMesh.renderOrder = 5;
    this._rAge.fill(999);
    this._root.add(this._sandRibbonMesh);

    // 4. Subtle high-speed surge sand-wind streaks
    const streakGeo = new THREE.BoxGeometry(0.032, 0.032, 4.2);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xf2d3a8,
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });
    this._geometries.push(streakGeo);
    this._materials.push(streakMat);

    this._windMesh = new THREE.InstancedMesh(streakGeo, streakMat, this._maxWindStreaks);
    this._windMesh.frustumCulled = false;
    this._windMesh.castShadow = false;
    this._windMesh.receiveShadow = false;
    this._wAge.fill(999);
    this._root.add(this._windMesh);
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
        // Ground-hugging golden-ochre collapse dust matching the dune palette cleanly
        this._cScratch.setRGB(0.84, 0.60, 0.33);
      } else if (mode === 2) {
        // Two-tone horizon wake plume: shadowed burnt-ochre base alternating with sunlit golden crest (pops at 250m!)
        if ((idx & 1) === 0) {
          this._cScratch.setRGB(1.06, 0.84, 0.50);
        } else {
          this._cScratch.setRGB(0.76, 0.52, 0.24);
        }
      } else {
        // Rich warm golden-ochre riding spray (never pale/white)
        this._cScratch.setRGB(0.92, 0.72, 0.44);
      }
      this._sandSprayMesh.setColorAt(idx, this._cScratch);
      this._sprayColorDirty = true;
    }
  }

  /**
   * Rapidly clears lingering elevated or upward-moving riding spray on dismount so zero
   * faint pale circular puffs remain floating above the dunes during DISMOUNTING.
   */
  _clearElevatedMidAirSpray() {
    for (let i = 0; i < this._maxSandSpray; i++) {
      if (this._sAge[i] >= this._sLife[i]) continue;
      const i3 = i * 3;
      const gY = this._state.getSandHeight(this._sPos[i3], this._sPos[i3 + 2]);
      this._sMode[i] = 1;
      if (this._sPos[i3 + 1] > gY + 1.65) {
        this._sVel[i3 + 1] = Math.min(this._sVel[i3 + 1], -8.0);
        this._sLife[i] = Math.min(this._sLife[i], this._sAge[i] + 0.1);
      } else {
        this._sVel[i3 + 1] = Math.min(this._sVel[i3 + 1], 0.4);
        this._sLife[i] = Math.min(this._sLife[i], this._sAge[i] + 0.28);
      }
    }
    for (let i = 0; i < this._maxSandRibbons; i++) {
      if (this._rAge[i] >= this._rLife[i]) continue;
      const i3 = i * 3;
      this._rVel[i3 + 1] = Math.min(this._rVel[i3 + 1], 0.0);
      this._rLife[i] = Math.min(this._rLife[i], this._rAge[i] + 0.1);
    }
  }

  /**
   * Emits a tight, ground-hugging golden-ochre sand collapse plume around the dismount dive crater.
   * Zero elevated mid-air dots — all plumes hug the dunes and collapse inward cleanly.
   */
  _spawnDismountCollapsePlume(x, _y, z) {
    const count = 20;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const rad = 2.6 + Math.random() * 4.2;
      const px = x + Math.cos(ang) * rad;
      const pz = z + Math.sin(ang) * rad;
      const gY = this._state.getSandHeight(px, pz);
      const inward = 2.2 + Math.random() * 2.4;
      this._emitSandSpray(
        px,
        gY + 0.18 + Math.random() * 0.36,
        pz,
        -Math.cos(ang) * inward + (Math.random() - 0.5) * 1.1,
        0.9 + Math.random() * 1.3,
        -Math.sin(ang) * inward + (Math.random() - 0.5) * 1.1,
        0.52 + Math.random() * 0.36,
        2.1 + Math.random() * 1.1,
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
  }

  /**
   * Emits a pure soft-sand golden-ochre radial spray & veil burst (zero rock boulders, zero GC).
   */
  _spawnSandBurst(x, y, z, ribbonCount, sprayCount, speed, baseScale) {
    const sCount = Math.min(34, sprayCount + Math.round(ribbonCount * 0.45));
    for (let i = 0; i < sCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.28 + Math.random() * 0.65);
      const up = speed * (0.42 + Math.random() * 0.68);
      this._emitSandSpray(
        x + Math.cos(ang) * (1.2 + Math.random() * 3.8),
        y + 0.5 + Math.random() * 1.4,
        z + Math.sin(ang) * (1.2 + Math.random() * 3.8),
        Math.cos(ang) * spd,
        up,
        Math.sin(ang) * spd,
        0.65 + Math.random() * 0.58,
        (1.65 + Math.random() * 1.25) * Math.min(1.35, baseScale)
      );
    }
    const rCount = Math.min(16, Math.round(ribbonCount * 0.5));
    for (let i = 0; i < rCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.34 + Math.random() * 0.52);
      const up = speed * (0.45 + Math.random() * 0.55);
      this._emitSandRibbon(
        x + Math.cos(ang) * (1.4 + Math.random() * 3.2),
        y + 0.6 + Math.random() * 1.0,
        z + Math.sin(ang) * (1.4 + Math.random() * 3.2),
        Math.cos(ang) * spd,
        up,
        Math.sin(ang) * spd,
        0.44 + Math.random() * 0.28,
        0.42 + Math.random() * 0.34,
        1.9 + Math.random() * 1.4
      );
    }
  }

  /**
   * Explosive silky golden-sand eruption column for initial breach & riding Soft-Sand Breaches.
   */
  _spawnBreachGeyser(x, y, z, intensity) {
    const sprayCount = Math.round(30 + intensity * 16);
    const ribbonCount = Math.round(18 + intensity * 10);
    for (let i = 0; i < sprayCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 1.4 + Math.random() * 5.6;
      const outSpd = (5.5 + Math.random() * 9.0) * intensity;
      const upSpd = (11.0 + Math.random() * 13.5) * intensity;
      this._emitSandSpray(
        x + Math.cos(ang) * rad,
        y + 0.8 + Math.random() * 2.6,
        z + Math.sin(ang) * rad,
        Math.cos(ang) * outSpd,
        upSpd,
        Math.sin(ang) * outSpd,
        0.72 + Math.random() * 0.52,
        1.85 + Math.random() * 1.35
      );
    }
    for (let i = 0; i < ribbonCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = 1.6 + Math.random() * 5.0;
      const outSpd = (5.8 + Math.random() * 7.8) * intensity;
      const upSpd = (11.5 + Math.random() * 12.0) * intensity;
      this._emitSandRibbon(
        x + Math.cos(ang) * rad,
        y + 1.0 + Math.random() * 2.2,
        z + Math.sin(ang) * rad,
        Math.cos(ang) * outSpd,
        upSpd,
        Math.sin(ang) * outSpd,
        0.5 + Math.random() * 0.28,
        0.48 + Math.random() * 0.36,
        2.3 + Math.random() * 1.6
      );
    }
  }

  /**
   * Updates the prominent sunlit rolling subterranean dune-ridge bulge mesh so the
   * approaching wake reads dramatically across the horizon from 250m out (1 draw call, 0 GC).
   */
  _updateApproachWakeRidge() {
    if (!this._wakeRidgeMesh || !this._wakeRidgePosAttr || !this._wakeRidgeNormAttr) return;
    const st = this._sim.state;
    const isApproaching = st === LeviathanState.APPROACHING;
    const isEarlyBreach = st === LeviathanState.BREACHING && this._sim.stateTime < 1.1;
    if (!isApproaching && !isEarlyBreach) {
      this._wakeRidgeMesh.visible = false;
      return;
    }

    this._wakeRidgeMesh.visible = true;
    const dirX = this._sim.approachDirX || Math.sin(this._sim.headYaw);
    const dirZ = this._sim.approachDirZ || Math.cos(this._sim.headYaw);
    const rightX = -dirZ;
    const rightZ = dirX;
    const t = this._sim.elapsedTime;

    // Fade in cleanly on approach start and sink cleanly as Leviathan erupts during BREACHING
    const envFade = isApproaching
      ? Math.min(1.0, this._sim.stateTime * 2.8)
      : Math.max(0.0, 1.0 - this._sim.stateTime / 1.1);
    const farBoost = isApproaching ? Math.min(1.0, this._sim.approachDistance / 170.0) : 0;
    const peakLift = (9.2 + farBoost * 5.8 + Math.sin(t * 7.6) * 0.95) * envFade;
    const halfWidth = 16.5 + farBoost * 4.5;
    const prowLen = 20.0;
    const tailLen = 62.0 + farBoost * 16.0;

    const wCols = this._wakeRidgeCols;
    const wRows = this._wakeRidgeRows;
    const posArr = this._wakeRidgePosAttr.array;
    const normArr = this._wakeRidgeNormAttr.array;
    const cx = this._sim.wakeX;
    const cz = this._sim.wakeZ;

    for (let iz = 0; iz <= wRows; iz++) {
      const vz = iz / wRows; // 0 = leading prow, 1 = trailing dune ridge
      const along = prowLen - vz * (prowLen + tailLen);
      // Skewed longitudinal crest peaking sharply near the advancing prow (vz ~ 0.22)
      const longEnv = Math.sin(Math.pow(vz, 0.64) * Math.PI);
      const waveChurn = 0.86 + 0.14 * Math.sin(along * 0.24 - t * 9.2);
      const dLong =
        (Math.cos(Math.pow(vz, 0.64) * Math.PI) * 0.64 * Math.pow(Math.max(0.02, vz), -0.36)) /
        (prowLen + tailLen);

      for (let ix = 0; ix <= wCols; ix++) {
        const ux = ix / wCols; // 0 = left skirt, 0.5 = sharp sunlit ridge spine, 1 = right skirt
        const latNorm = ux * 2.0 - 1.0;
        const across = latNorm * halfWidth;
        const latSin = Math.sin(ux * Math.PI);
        // Sharper, steeper dune-ridge crest profile so sunlight & shadow cut cleanly across the horizon
        const latEnv = Math.pow(Math.max(0, latSin), 1.45);
        const wx = cx + dirX * along + rightX * across;
        const wz = cz + dirZ * along + rightZ * across;
        const baseG = this._state.getSandHeight(wx, wz);

        // Bury outer skirt -2.6m under the dunes so zero floating seam is ever visible
        const skirtSink = (1.0 - latEnv * longEnv) * 2.6;
        const ridgeY = peakLift * latEnv * longEnv * waveChurn;
        const wy = baseG + ridgeY - skirtSink;

        // Analytical outward dune-ridge normal so the low sun paints a bold golden leading edge + dark shadow side
        const dLatEnv =
          latSin > 0.001
            ? 1.45 * Math.pow(latSin, 0.45) * Math.cos(ux * Math.PI) * Math.PI
            : 0;
        const dAcross = (dLatEnv / (2.0 * halfWidth)) * peakLift * longEnv * waveChurn;
        const dAlong = -dLong * peakLift * latEnv * waveChurn;
        const nx = -dAcross * rightX - dAlong * dirX;
        const ny = 1.0;
        const nz = -dAcross * rightZ - dAlong * dirZ;
        const invN = 1.0 / Math.sqrt(nx * nx + ny * ny + nz * nz);

        const vi = (iz * (wCols + 1) + ix) * 3;
        posArr[vi] = wx;
        posArr[vi + 1] = wy;
        posArr[vi + 2] = wz;
        normArr[vi] = nx * invN;
        normArr[vi + 1] = ny * invN;
        normArr[vi + 2] = nz * invN;
      }
    }

    this._wakeRidgePosAttr.needsUpdate = true;
    this._wakeRidgeNormAttr.needsUpdate = true;
  }

  /**
   * Sculpted continuous 3D fluid sand collar / bow-wave updated in-place each frame where the
   * Leviathan slices through the dune surface — smoothly interpolated along the anterior 16 rings
   * so churning golden-ochre sand plumes wrap the active dive entry/exit zone without discrete jumps.
   * Zero allocations.
   * @param {number} dt
   */
  _updateBowWaveCollar(dt) {
    const st = this._sim.state;
    const active =
      st === LeviathanState.CRUISING ||
      st === LeviathanState.MOUNTING ||
      st === LeviathanState.RIDING ||
      st === LeviathanState.BREACHING ||
      st === LeviathanState.DISMOUNTING;

    if (!active || !this._bowWavePosAttr) {
      if (this._bowWaveMesh) this._bowWaveMesh.visible = false;
      this._bowCollarActive = false;
      return;
    }

    const nodes = this._sim.nodes;
    const maxScan = Math.min(nodes.length, 17);
    // Find the continuous sub-segment crossing point along the anterior 16 rings slicing through sand
    let sliceIdx = -1;
    let targetX = 0;
    let targetZ = 0;
    let targetR = HEAD_RADIUS;

    for (let i = 0; i < maxScan; i++) {
      const n = nodes[i];
      const gY = this._state.getSandHeight(n.x, n.z);
      const topY = n.y + n.radius * 1.1;
      const botY = n.y - n.radius * 0.95;
      if (topY > gY - 0.85 && botY < gY + 1.35) {
        sliceIdx = i;
        if (i > 0) {
          const prev = nodes[i - 1];
          const prevG = this._state.getSandHeight(prev.x, prev.z);
          const prevTop = prev.y + prev.radius * 1.1 - (prevG - 0.85);
          const currTop = topY - (gY - 0.85);
          if (prevTop < 0 && currTop > prevTop + 0.01) {
            const frac = Math.max(0, Math.min(1, -prevTop / (currTop - prevTop)));
            targetX = prev.x + (n.x - prev.x) * frac;
            targetZ = prev.z + (n.z - prev.z) * frac;
            targetR = prev.radius + (n.radius - prev.radius) * frac;
          } else {
            targetX = n.x;
            targetZ = n.z;
            targetR = n.radius;
          }
        } else {
          targetX = n.x;
          targetZ = n.z;
          targetR = n.radius;
        }
        break;
      }
    }
    if (sliceIdx < 0) {
      this._bowWaveMesh.visible = false;
      this._bowCollarActive = false;
      return;
    }

    if (!this._bowCollarActive) {
      this._bowCenterX = targetX;
      this._bowCenterZ = targetZ;
      this._bowRadius = targetR;
      this._bowCollarActive = true;
    } else {
      const glide = 1 - Math.exp(-16.0 * Math.max(0.008, dt));
      this._bowCenterX += (targetX - this._bowCenterX) * glide;
      this._bowCenterZ += (targetZ - this._bowCenterZ) * glide;
      this._bowRadius += (targetR - this._bowRadius) * glide;
    }

    this._bowWaveMesh.visible = true;
    const dirX = Math.sin(this._sim.headYaw);
    const dirZ = Math.cos(this._sim.headYaw);
    const rightX = -dirZ;
    const rightZ = dirX;
    const speedNorm = Math.min(1.5, this._sim.speed / 24.0);
    const diveDepth = st === LeviathanState.RIDING ? this._sim.diveDepth : 0;
    const isBreachRec =
      st === LeviathanState.RIDING && this._sim.divePhase === 'BREACHING';
    const diveWrap = Math.max(diveDepth, isBreachRec ? 0.55 : 0);
    const turnInput = st === LeviathanState.RIDING ? this._sim.turnInput : 0;
    const carveMag = st === LeviathanState.RIDING ? this._sim.carveFactor : 0;
    const t = this._sim.elapsedTime;

    const radSegs = this._bowRadialSegs;
    const rings = this._bowHeightRings;
    const arr = this._bowWavePosAttr.array;

    const baseRad = this._bowRadius * (0.94 + diveWrap * 0.06);
    const waveHeight = 0.92 + speedNorm * 0.56 + diveWrap * 0.68 + carveMag * 0.36;
    const frontFloor = 0.2 + diveWrap * 0.54;

    for (let r = 0; r < rings; r++) {
      const v = r / (rings - 1); // 0 shadowed inner trough -> 0.5 billowing ochre crest -> 1 ragged amber wisp
      for (let s = 0; s <= radSegs; s++) {
        const u = s === radSegs ? 0 : s / radSegs;
        const theta = u * Math.PI * 2;
        const cosT = Math.cos(theta); // +1 forward, -1 aft
        const sinT = Math.sin(theta); // +1 right flank, -1 left flank

        // Broken billowing golden-ochre sand plumes wrapping flanks & dive entry/exit zone (zero smooth crescent)
        const absFlank = Math.abs(sinT);
        const frontSuppress = cosT > 0.48 ? Math.max(frontFloor, 1.0 - (cosT - 0.48) / 0.52) : 1.0;
        const flankWeight =
          absFlank * absFlank * 0.92 * frontSuppress +
          Math.max(0, cosT) * (0.14 + diveWrap * 0.34);
        const bowFactor = 0.26 + 0.74 * flankWeight;
        const carveBoost = 1.0 + Math.max(0, -turnInput * sinT) * (0.68 + carveMag * 0.52);
        const plumeLobe =
          Math.sin(theta * 6.0 - t * 14.0) * 0.36 +
          Math.cos(theta * 11.0 + t * 9.8) * 0.24 +
          Math.sin(theta * 3.0 - t * 6.4) * 0.2;

        const radialSpread =
          v *
          (2.15 + speedNorm * 1.45 + diveWrap * 1.2 + plumeLobe * 0.85) *
          bowFactor *
          carveBoost;
        const localR = baseRad + Math.max(0.05, radialSpread);
        const stretchZ = 1.28 + speedNorm * 0.22 + diveWrap * 0.48;

        const wx = this._bowCenterX + dirX * (cosT * localR * stretchZ) + rightX * (sinT * localR);
        const wz = this._bowCenterZ + dirZ * (cosT * localR * stretchZ) + rightZ * (sinT * localR);
        const gY = this._state.getSandHeight(wx, wz);

        const crestCurve = Math.sin(v * Math.PI * 0.84);
        const wy =
          gY -
          0.22 +
          crestCurve * waveHeight * bowFactor * carveBoost +
          plumeLobe * (0.34 + v * 0.48);

        const vi = (r * (radSegs + 1) + s) * 3;
        arr[vi] = wx;
        arr[vi + 1] = wy;
        arr[vi + 2] = wz;
      }
    }
    this._bowWavePosAttr.needsUpdate = true;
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
          coreArr[tVi] = curr.x - fwd.x * 0.55;
          coreArr[tVi + 1] = curr.y - fwd.y * 0.55;
          coreArr[tVi + 2] = curr.z - fwd.z * 0.55;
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
          // During lateral Power-Carve R-turns, slide latch sockets smoothly along the 1.145R curved rim
          // toward the active carving flank so BOTH taut tethers stay on the convex flank and NEVER cross the spine!
          if (p === 1) {
            const carveSigned = st === LeviathanState.RIDING ? this._sim.carveSigned : 0;
            const absCarve = Math.abs(carveSigned);
            if (absCarve > 0.02) {
              const sideSign = carveSigned >= 0 ? 1 : -1; // +1 = Left outer flank (D turn), -1 = Right outer flank (A turn)
              const baseTheta = 0.27;
              const leftTheta =
                sideSign > 0
                  ? baseTheta + absCarve * 0.26
                  : baseTheta - absCarve * 0.44;
              const rightTheta =
                sideSign < 0
                  ? -baseTheta - absCarve * 0.26
                  : -baseTheta + absCarve * 0.44;
              const rimR = r * 1.145;
              const zOff = -1.66 * (r / HEAD_RADIUS);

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

      // Extreme Flank Counterweight Attachment Transform (Zero Floating):
      // Smoothly slides onto the curved outer flank (up to 39 deg on Power-Carve R-turn, strictly locked
      // to exact 1.11R surface radius) and tilts 55-70 deg outward along the steep flank, spring-returning
      // cleanly to the centered dorsal crest as the turn straightens out.
      if (i === RIDER_SEGMENT_INDEX) {
        const carveSigned = st === LeviathanState.RIDING ? this._sim.carveSigned : 0;
        const saddleAngle = THREE.MathUtils.clamp(carveSigned * 0.68, -0.73, 0.73); // up to ±39° on outer flank
        this._riderRoll = saddleAngle;
        this.sampleDorsalSurface(i, saddleAngle, this._riderPos, this._vUp);
        this._vRight.crossVectors(this._vUp, fwd);
        if (this._vRight.lengthSq() < 1e-6) {
          this._vRight.set(1, 0, 0);
        } else {
          this._vRight.normalize();
        }
        this._vC.crossVectors(this._vRight, this._vUp).normalize();
        this._mBasis.makeBasis(this._vRight, this._vUp, this._vC);
        this._riderQuat.setFromRotationMatrix(this._mBasis);

        // Additional outward lateral counterweight suspension tilt (~26 deg beyond 39 deg normal => ~65 deg total!)
        // Negative angle around +fwd tilts local +Y toward +X (Left outer flank on D turn) and vice versa.
        const extraOutwardTilt = -carveSigned * 0.46;
        if (Math.abs(extraOutwardTilt) > 0.0005) {
          this._qRiderRoll.setFromAxisAngle(this._vC, extraOutwardTilt);
          this._riderQuat.premultiply(this._qRiderRoll);
        }
      }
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
   * Updates the 16-slot fading sand furrow ring buffer inside GameState
   * and sets `state.furrowActive` so SandFloor skips the furrow loop completely when idle.
   * @param {number} dt
   */
  _updateFurrowTrail(dt) {
    const trail = this._state.furrowPoints;
    if (!trail) return;

    const fadeStep = dt * 0.07;
    let anyActive = false;
    for (let i = 0; i < FURROW_TRAIL_COUNT; i++) {
      const fp = trail[i];
      if (fp.z > 0) {
        fp.z = Math.max(0, fp.z - fadeStep);
        if (fp.z > 0.01) anyActive = true;
      }
    }

    const st = this._sim.state;
    const isSubmergedOrAirborne =
      st === LeviathanState.RIDING &&
      (this._sim.diveDepth > 0.3 || this._sim.airborneFactor > 0.3);
    const isPlowing =
      !isSubmergedOrAirborne &&
      (st === LeviathanState.CRUISING ||
        st === LeviathanState.MOUNTING ||
        st === LeviathanState.RIDING ||
        st === LeviathanState.APPROACHING);

    if (isPlowing) {
      const srcX = st === LeviathanState.APPROACHING ? this._sim.wakeX : this._sim.nodes[2].x;
      const srcZ = st === LeviathanState.APPROACHING ? this._sim.wakeZ : this._sim.nodes[2].z;
      const rad = st === LeviathanState.APPROACHING ? 8.5 : 6.8;

      const dx = srcX - this._lastFurrowX;
      const dz = srcZ - this._lastFurrowZ;
      if (Number.isNaN(this._lastFurrowX) || dx * dx + dz * dz >= 64.0) {
        this._lastFurrowX = srcX;
        this._lastFurrowZ = srcZ;
        const slot = trail[this._furrowCursor];
        this._furrowCursor = (this._furrowCursor + 1) % FURROW_TRAIL_COUNT;
        slot.set(srcX, srcZ, 1.0, rad);
        anyActive = true;
      }
    }

    this._state.furrowActive = anyActive;
  }

  /**
   * Updates compact dual InstancedMesh sand VFX (bow-wave, outside-flank turn roostertails,
   * dive sand-wash, cascading airborne breach sand rain, dismount crater collapse) + surge wind streaks.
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
        const s = 0.8 + r.age * 15.5;
        r.mesh.scale.setScalar(s);
        r.mat.opacity = (1 - r.age) * 0.42;
      }
    }

    this._updateApproachWakeRidge();
    this._updateBowWaveCollar(dt);

    const st = this._sim.state;
    this._emitTimer += dt;
    this._rainTimer += dt;

    if (st === LeviathanState.APPROACHING) {
      // Dramatic sunlit rolling dune-ridge + towering billowing golden dust plume clearly visible from 250m out!
      if (this._emitTimer >= 0.025) {
        this._emitTimer = 0;
        const adx = this._sim.approachDirX;
        const adz = this._sim.approachDirZ;
        const arx = -adz;
        const arz = adx;
        const farFactor = Math.min(1.0, this._sim.approachDistance / 165.0);
        const plumeBoost = 0.85 + farFactor * 1.15;
        for (let k = 0; k < 6; k++) {
          const along = -38.0 + Math.random() * 50.0;
          const lat = (Math.random() - 0.5) * (15.0 + farFactor * 9.0);
          const px = this._sim.wakeX + adx * along + arx * lat;
          const pz = this._sim.wakeZ + adz * along + arz * lat;
          const py =
            this._state.getSandHeight(px, pz) + 2.2 + farFactor * 4.4 + Math.random() * 2.6;
          const sidePush = Math.sign(lat || 1) * (4.0 + Math.random() * 5.6);
          this._emitSandSpray(
            px,
            py,
            pz,
            arx * sidePush - adx * (5.2 + Math.random() * 6.0),
            (11.8 + Math.random() * 10.6) * (0.78 + farFactor * 0.62),
            arz * sidePush - adz * (5.2 + Math.random() * 6.0),
            1.3 + Math.random() * 0.85,
            (5.4 + Math.random() * 3.8) * plumeBoost,
            2
          );
        }
        // Parting golden sand-curtain ribbons erupting off both prow shoulders
        for (let side = -1; side <= 1; side += 2) {
          const px = this._sim.wakeX + adx * (5.0 + Math.random() * 8.0) + arx * side * (7.2 + Math.random() * 5.0);
          const pz = this._sim.wakeZ + adz * (5.0 + Math.random() * 8.0) + arz * side * (7.2 + Math.random() * 5.0);
          const py = this._state.getSandHeight(px, pz) + 2.2 + farFactor * 2.4;
          const outSpd = (8.5 + Math.random() * 6.2) * (0.88 + farFactor * 0.42);
          this._emitSandRibbon(
            px,
            py,
            pz,
            arx * side * outSpd - adx * 4.5,
            (12.0 + Math.random() * 8.5) * (0.86 + farFactor * 0.44),
            arz * side * outSpd - adz * 4.5,
            0.72 + Math.random() * 0.38,
            1.0 + Math.random() * 0.65,
            3.6 + Math.random() * 2.2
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
      const speedFactor = Math.max(0.5, this._sim.speed / 22.0);
      const turnInput = this._sim.turnInput;
      const turnMag = Math.abs(turnInput);
      const carveMag = st === LeviathanState.RIDING ? this._sim.carveFactor : 0;
      const isDiving = st === LeviathanState.RIDING && this._sim.divePhase === 'DIVING';
      const isPorpoising =
        st === LeviathanState.BREACHING ||
        (st === LeviathanState.RIDING && this._sim.divePhase === 'BREACHING');
      const emitInterval = Math.max(
        0.02,
        0.044 - speedFactor * 0.011 - turnMag * 0.009 - carveMag * 0.007 - (isDiving ? 0.01 : 0)
      );

      const nodes = this._sim.nodes;
      const dirX = Math.sin(this._sim.headYaw);
      const dirZ = Math.cos(this._sim.headYaw);
      const rightX = -dirZ;
      const rightZ = dirX;

      if (this._emitTimer >= emitInterval) {
        this._emitTimer = 0;

        // 1. SUNLIT SEAM-HIDING BOW-WAVE & FLANK SPRAY COLLAR along active sand-crossing zone
        // (Skipped during DISMOUNTING so zero elevated mid-air puffs linger above the dunes!)
        if (st !== LeviathanState.DISMOUNTING) {
          const collarIdx = isDiving ? Math.min(9, 2 + Math.round(this._sim.diveDepth * 6)) : 2;
          const collar = nodes[collarIdx];
          if (collar && (collar.sandContact || isDiving || this._bowCollarActive)) {
            const cx = this._bowCollarActive ? this._bowCenterX : collar.x;
            const cz = this._bowCollarActive ? this._bowCenterZ : collar.z;
            const cRad = this._bowCollarActive ? this._bowRadius : collar.radius;
            const groundY = this._state.getSandHeight(cx, cz);
            const diveBoost = isDiving ? 1.42 : 1.0;
            for (let side = -1; side <= 1; side += 2) {
              const isOutsideFlank =
                (turnInput > 0.15 && side === -1) || (turnInput < -0.15 && side === 1);
              const carveBoost = isOutsideFlank ? 1.0 + turnMag * 0.92 + carveMag * 0.65 : 1.0;
              const outSpd = (7.2 + Math.random() * 5.0) * speedFactor * carveBoost * diveBoost;
              const upSpd = (5.4 + Math.random() * 4.4) * speedFactor * carveBoost * diveBoost;
              const sx = cx + rightX * side * (cRad * (isDiving ? 0.78 : 0.92));
              const sz = cz + rightZ * side * (cRad * (isDiving ? 0.78 : 0.92));

              this._emitSandSpray(
                sx + (Math.random() - 0.5) * 1.4,
                groundY + 0.55 + Math.random() * 0.65,
                sz + (Math.random() - 0.5) * 1.4,
                rightX * side * (outSpd * 0.85) + dirX * (this._sim.speed * 0.24),
                upSpd * 0.78,
                rightZ * side * (outSpd * 0.85) + dirZ * (this._sim.speed * 0.24),
                0.56 + Math.random() * 0.34,
                (1.8 + Math.random() * 1.1) * Math.min(1.5, carveBoost * diveBoost),
                0
              );
              this._emitSandRibbon(
                sx,
                groundY + 0.45,
                sz,
                rightX * side * (outSpd * 0.92) + dirX * (this._sim.speed * 0.3),
                upSpd * 0.85,
                rightZ * side * (outSpd * 0.92) + dirZ * (this._sim.speed * 0.3),
                0.42 + Math.random() * 0.24,
                0.45 + Math.random() * 0.3,
                1.65 + Math.random() * 1.1
              );
            }
          }
        }

        // 2. EXPLOSIVE POWER-CARVE ROOSTERTAIL: massive golden sand wave blasting off the outer carving flank!
        if (st === LeviathanState.RIDING && (turnMag > 0.18 || carveMag > 0.15)) {
          const outSide = turnInput >= 0 ? -1 : 1;
          const burstCount = carveMag > 0.45 ? 4 : 2;
          const powerMult = 1.0 + carveMag * 1.15;
          for (let k = 0; k < burstCount; k++) {
            const segIdx = 3 + Math.floor(Math.random() * 12);
            const seg = nodes[segIdx];
            if (!seg || !seg.sandContact) continue;
            const groundY = this._state.getSandHeight(seg.x, seg.z);
            const sx = seg.x + rightX * outSide * (seg.radius * 0.98);
            const sz = seg.z + rightZ * outSide * (seg.radius * 0.98);
            const outSpd = (11.5 + Math.random() * 8.5) * speedFactor * Math.max(turnMag, carveMag) * powerMult;
            const upSpd = (7.4 + Math.random() * 6.8) * speedFactor * Math.max(turnMag, carveMag) * powerMult;

            this._emitSandSpray(
              sx + (Math.random() - 0.5) * 1.6,
              groundY + 0.7 + Math.random() * 0.8,
              sz + (Math.random() - 0.5) * 1.6,
              rightX * outSide * (outSpd * 0.88) - dirX * (3.5 + carveMag * 5.0),
              upSpd * (0.78 + (k & 1) * 0.24),
              rightZ * outSide * (outSpd * 0.88) - dirZ * (3.5 + carveMag * 5.0),
              0.62 + Math.random() * 0.42,
              (2.0 + Math.random() * 1.35) * (1.0 + carveMag * 0.45),
              0
            );
            if (k < 2) {
              this._emitSandRibbon(
                sx,
                groundY + 0.6,
                sz,
                rightX * outSide * (outSpd * 0.96) - dirX * 2.5,
                upSpd * 0.92,
                rightZ * outSide * (outSpd * 0.96) - dirZ * 2.5,
                0.48 + Math.random() * 0.28,
                0.55 + carveMag * 0.42,
                2.2 + carveMag * 1.8
              );
            }
          }
        }

        // 3. DISMOUNT TIGHT GROUND-HUGGING GOLDEN-OCHRE SAND COLLAPSE PLUMES (zero mid-air dotted puffs!)
        if (st === LeviathanState.DISMOUNTING) {
          let entrySeg = null;
          for (let s = 0; s < nodes.length; s++) {
            const n = nodes[s];
            const gY = this._state.getSandHeight(n.x, n.z);
            if (n.y + n.radius > gY - 0.5 && n.y - n.radius < gY + 1.5) {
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
              const py = this._state.getSandHeight(px, pz) + 0.14 + Math.random() * 0.3;
              this._emitSandSpray(
                px,
                py,
                pz,
                -Math.cos(ang) * (2.6 + Math.random() * 1.8),
                0.65 + Math.random() * 1.15,
                -Math.sin(ang) * (2.6 + Math.random() * 1.8),
                0.46 + Math.random() * 0.32,
                2.05 + Math.random() * 1.15,
                1
              );
            }
          }
        }
      }

      // 3B. FOCUSED ABRASIVE GOLDEN SAND RUSHING INTO ACTIVELY PRIED DORSAL SEAM!
      if (st === LeviathanState.RIDING && this._sim.diveDepth < 0.25) {
        this._prySandTimer += dt;
        const activePryL = this._sim.pryLeft > 0.22;
        const activePryR = this._sim.pryRight > 0.22;
        if ((activePryL || activePryR) && this._prySandTimer >= 0.036) {
          this._prySandTimer = 0;
          const seamTarget = activePryL ? this._hookTargetLeft : this._hookTargetRight;
          const sideSign = activePryL ? -1 : 1;
          const pryAmt = activePryL ? this._sim.pryLeft : this._sim.pryRight;
          for (let k = 0; k < 2; k++) {
            const ox = rightX * sideSign * (0.9 + Math.random() * 0.8) + dirX * (0.8 + Math.random() * 0.7);
            const oz = rightZ * sideSign * (0.9 + Math.random() * 0.8) + dirZ * (0.8 + Math.random() * 0.7);
            this._emitSandSpray(
              seamTarget.x + ox,
              seamTarget.y + 0.55 + Math.random() * 0.55,
              seamTarget.z + oz,
              -rightX * sideSign * (4.2 + pryAmt * 3.5) + dirX * (this._sim.speed * 0.65),
              -2.2 - Math.random() * 1.6,
              -rightZ * sideSign * (4.2 + pryAmt * 3.5) + dirZ * (this._sim.speed * 0.65),
              0.26 + Math.random() * 0.16,
              0.52 + pryAmt * 0.42,
              0
            );
          }
        }
      }

      // 4. VELOCITY-ALIGNED ARCING GOLDEN SAND-SHEDDING TRAILS peeling off airborne rings during Breaches!
      if (isPorpoising && this._rainTimer >= 0.028) {
        this._rainTimer = 0;
        for (let k = 0; k < 2; k++) {
          const segIdx = 1 + Math.floor(Math.random() * 16);
          const seg = nodes[segIdx];
          if (!seg) continue;
          const gY = this._state.getSandHeight(seg.x, seg.z);
          if (seg.y > gY + seg.radius * 0.32) {
            const side = k % 2 === 0 ? -1 : 1;
            const ox = rightX * side * (seg.radius * (0.92 + Math.random() * 0.18));
            const oz = rightZ * side * (seg.radius * (0.92 + Math.random() * 0.18));
            const outSpd = 3.8 + Math.random() * 4.2;
            this._emitSandRibbon(
              seg.x + ox,
              seg.y + Math.random() * seg.radius * 0.4,
              seg.z + oz,
              rightX * side * outSpd + dirX * (this._sim.speed * 0.28),
              1.6 + Math.random() * 2.8,
              rightZ * side * outSpd + dirZ * (this._sim.speed * 0.28),
              0.46 + Math.random() * 0.24,
              0.42 + Math.random() * 0.28,
              2.1 + Math.random() * 1.4
            );
            if (k === 0) {
              this._emitSandSpray(
                seg.x + ox,
                seg.y - seg.radius * 0.15,
                seg.z + oz,
                rightX * side * (2.6 + Math.random() * 2.2) + dirX * (this._sim.speed * 0.18),
                -2.0 - Math.random() * 2.4,
                rightZ * side * (2.6 + Math.random() * 2.2) + dirZ * (this._sim.speed * 0.18),
                0.52 + Math.random() * 0.28,
                1.5 + Math.random() * 0.85,
                0
              );
            }
          }
        }
      }
    }

    // Integrate Pool A: Mode-Aware Golden-Ochre Sand Plumes (horizon plume / ground-hugging collapse / normal spray)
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

          const grav = mode === 2 ? 4.3 : mode === 1 ? 16.5 : 11.4;
          const drag = mode === 2 ? 0.62 : mode === 1 ? 2.4 : 1.25;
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
            if (py > gY + 1.85) {
              py = gY + 1.85;
              this._sVel[i3 + 1] = Math.min(this._sVel[i3 + 1], -1.2);
            } else if (py < gY + 0.08) {
              py = gY + 0.08;
              this._sVel[i3 + 1] = 0;
            }
            const collapseEnv = (1 - u) * Math.min(1, u * 4.5);
            size = Math.min(3.5, this._sScale[i] * (0.72 + u * 0.6) * collapseEnv);
          } else if (mode === 2) {
            // Towering sunlit horizon wake dust wall unmistakably readable from 250m out
            const env = Math.sin(u * Math.PI);
            size = Math.min(18.5, this._sScale[i] * (0.74 + u * 1.25) * env);
          } else {
            const env = Math.sin(u * Math.PI);
            size = Math.min(4.6, this._sScale[i] * (0.72 + u * 0.92) * env);
          }

          this._sPos[i3] = px;
          this._sPos[i3 + 1] = py;
          this._sPos[i3 + 2] = pz;
          this._sSpin[i] += dt * (mode === 2 ? 0.85 : 1.3);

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

    // Integrate Pool B: Velocity-Aligned Gravity-Accelerated Arcing Sand-Shedding Trails (0 GC, skips idle upload!)
    const maxR = this._maxSandRibbons;
    const ribbonGravity = 22.5;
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
          this._rVel[i3] *= 1 - dt * 0.95;
          this._rVel[i3 + 2] *= 1 - dt * 0.95;

          const vx = this._rVel[i3];
          const vy = this._rVel[i3 + 1];
          const vz = this._rVel[i3 + 2];
          this._rPos[i3] += vx * dt;
          this._rPos[i3 + 1] += vy * dt;
          this._rPos[i3 + 2] += vz * dt;

          // Project 3D velocity onto camera plane to align each arcing sand streak smoothly with motion
          const vScreenX = vx * this._vCamRight.x + vy * this._vCamRight.y + vz * this._vCamRight.z;
          const vScreenY = vx * this._vCamUp.x + vy * this._vCamUp.y + vz * this._vCamUp.z;
          const screenSpd = Math.hypot(vScreenX, vScreenY);
          const velAngle = screenSpd > 0.25 ? Math.atan2(vScreenX, vScreenY) : 0;

          const env = Math.sin(u * Math.PI);
          const stretchBoost = Math.min(1.45, 0.52 + screenSpd * 0.052);
          const w = this._rWidth[i] * (0.68 + u * 0.72) * env;
          const len = Math.min(3.8, this._rLength[i] * stretchBoost * env);
          this._vA.set(this._rPos[i3], this._rPos[i3 + 1], this._rPos[i3 + 2]);
          this._qSpin.setFromAxisAngle(this._vZAxis, -velAngle);
          this._qAlign.copy(camQ).multiply(this._qSpin);
          this._vScale.set(w, len, 1);
          this._m4.compose(this._vA, this._qAlign, this._vScale);
          this._sandRibbonMesh.setMatrixAt(i, this._m4);
        }
        this._sandRibbonMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // Subtle high-speed surge sand-wind streaks
    const surge = st === LeviathanState.RIDING ? Math.min(1.4, this._sim.surgeFactor) : 0;
    this._windMesh.visible = surge > 0.1;
    if (this._windMesh.visible) {
      const fwdX = Math.sin(this._sim.headYaw);
      const fwdZ = Math.cos(this._sim.headYaw);
      this._vForward.set(fwdX, 0, fwdZ).normalize();
      this._qAlign.setFromUnitVectors(this._vC.set(0, 0, 1), this._vForward);

      for (let i = 0; i < this._maxWindStreaks; i++) {
        this._wAge[i] += dt;
        const i3 = i * 3;
        if (this._wAge[i] >= this._wLife[i] || this._wLife[i] === 0) {
          this._wAge[i] = 0;
          this._wLife[i] = 0.2 + Math.random() * 0.26;
          const spreadR = 4.6 + Math.random() * 10.5;
          const ang = Math.random() * Math.PI * 2;
          const ahead = 6.0 + Math.random() * 26.0;
          this._wPos[i3] = this._riderPos.x + fwdX * ahead + Math.cos(ang) * spreadR;
          this._wPos[i3 + 1] = this._riderPos.y + 1.0 + Math.random() * 7.0;
          this._wPos[i3 + 2] = this._riderPos.z + fwdZ * ahead + Math.sin(ang) * spreadR;
        }
        const streakSpeed = 48.0 + surge * 44.0;
        this._wPos[i3] -= fwdX * streakSpeed * dt;
        this._wPos[i3 + 2] -= fwdZ * streakSpeed * dt;

        const u = this._wAge[i] / this._wLife[i];
        const s = Math.sin(u * Math.PI) * Math.min(1.25, surge);
        this._vA.set(this._wPos[i3], this._wPos[i3 + 1], this._wPos[i3 + 2]);
        this._vScale.set(s, s, s * (1.15 + surge * 1.3));
        this._m4.compose(this._vA, this._qAlign, this._vScale);
        this._windMesh.setMatrixAt(i, this._m4);
      }
      this._windMesh.instanceMatrix.needsUpdate = true;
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
    st.leviathanCarveFactor = sim.carveFactor;
    st.leviathanCarveSigned = sim.carveSigned;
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
