import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EventBus } from '../core/EventBus.js';
import { GameState, LeviathanState, AppMode } from '../core/GameState.js';
import { InputManager } from '../core/InputManager.js';
import { SandFloor } from '../modules/desert/SandFloor.js';
import { LeviathanSystem } from '../modules/leviathan/LeviathanSystem.js';
import { DesertAudio } from '../modules/audio/DesertAudio.js';
import {
  RIDER_SEGMENT_INDEX,
  resolveSpineCollision,
  resolveTieredMesaCollision,
  solveTwoBoneLegIK,
  DriftStepCadence,
} from '../modules/leviathan/LeviathanLogic.js';

/**
 * Detects software WebGL renderers (SwiftShader/llvmpipe/WARP) to pace CPU
 * frame loops safely while keeping identical scene geometry, lighting, and UI.
 */
function detectSoftwareWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

/**
 * Generates procedural woven desert linen & weathered leather CanvasTextures
 * (albedo + tactile micro-bump) for the Nomad rig with zero external assets.
 */
function createNomadTextures() {
  // 1. Woven sun-weathered desert cloth (color + bump)
  const size = 128;
  const clothCanvas = document.createElement('canvas');
  clothCanvas.width = size;
  clothCanvas.height = size;
  const cCtx = clothCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  // Neutral bright woven linen albedo so each material's color tint renders at true sunlit desert luminance
  cCtx.fillStyle = '#e6ddd0';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const warp = ((x + y) & 2) === 0;
      const noise = Math.sin(x * 0.37 + y * 0.19) * 10 + Math.cos(y * 0.53) * 8;
      const base = warp ? 236 : 214;
      const r = Math.max(175, Math.min(252, Math.round(base + 8 + noise)));
      const g = Math.max(168, Math.min(246, Math.round(base + 2 + noise * 0.9)));
      const b = Math.max(154, Math.min(236, Math.round(base - 8 + noise * 0.8)));
      cCtx.fillStyle = `rgb(${r},${g},${b})`;
      cCtx.fillRect(x, y, 2, 2);

      const bv = Math.max(55, Math.min(205, Math.round((warp ? 154 : 102) + noise * 1.4)));
      bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
      bCtx.fillRect(x, y, 2, 2);
    }
  }
  // Subtle sunlit sand-dust hem gradient along lower border
  const dustGrad = cCtx.createLinearGradient(0, 0, 0, size);
  dustGrad.addColorStop(0.0, 'rgba(235, 198, 145, 0.0)');
  dustGrad.addColorStop(0.72, 'rgba(235, 194, 138, 0.12)');
  dustGrad.addColorStop(1.0, 'rgba(244, 206, 152, 0.38)');
  cCtx.fillStyle = dustGrad;
  cCtx.fillRect(0, 0, size, size);

  // 2. Neutral bright weathered leather grain (tinted by leatherMat.color)
  const leatherCanvas = document.createElement('canvas');
  leatherCanvas.width = size;
  leatherCanvas.height = size;
  const lCtx = leatherCanvas.getContext('2d');
  lCtx.fillStyle = '#d8cbb8';
  lCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 650; i++) {
    const px = (i * 47) % size;
    const py = (i * 83) % size;
    const shade = (i % 5) * 9 - 18;
    lCtx.fillStyle = `rgb(${216 + shade},${202 + shade},${184 + Math.round(shade * 0.8)})`;
    lCtx.fillRect(px, py, 3, 2);
  }
  // Crisp stitched leather border
  lCtx.strokeStyle = 'rgba(255, 236, 202, 0.48)';
  lCtx.setLineDash([4, 4]);
  lCtx.strokeRect(4, 4, size - 8, size - 8);

  const clothColor = new THREE.CanvasTexture(clothCanvas);
  clothColor.colorSpace = THREE.SRGBColorSpace;
  clothColor.wrapS = THREE.RepeatWrapping;
  clothColor.wrapT = THREE.RepeatWrapping;

  const clothBump = new THREE.CanvasTexture(bumpCanvas);
  clothBump.wrapS = THREE.RepeatWrapping;
  clothBump.wrapT = THREE.RepeatWrapping;

  const leatherColor = new THREE.CanvasTexture(leatherCanvas);
  leatherColor.colorSpace = THREE.SRGBColorSpace;
  leatherColor.wrapS = THREE.RepeatWrapping;
  leatherColor.wrapT = THREE.RepeatWrapping;

  return { clothColor, clothBump, leatherColor };
}

/**
 * Builds a continuous deformable multi-row BufferGeometry cloth strip (cloak or scarf)
 * updated in-place each frame with zero heap allocations.
 * @param {number} rows
 * @param {number} cols
 * @param {number[]} widths
 * @param {number} totalLength
 * @param {number} curveDepth
 */
function createDeformableClothGeometry(rows, cols, widths, totalLength, curveDepth) {
  const vertCount = rows * cols;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices = [];

  for (let r = 0; r < rows; r++) {
    const v = r / (rows - 1);
    const w = widths[r];
    const y = -v * totalLength;
    for (let c = 0; c < cols; c++) {
      const u = c / (cols - 1);
      const nx = u * 2 - 1; // -1..+1
      const vi = r * cols + c;
      positions[vi * 3] = nx * (w * 0.5);
      positions[vi * 3 + 1] = y;
      // Natural convex shoulder cupping (+Z away from dorsal winch pack)
      positions[vi * 3 + 2] = (1 - nx * nx) * curveDepth * (1 - v * 0.45);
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
  const posAttr = new THREE.BufferAttribute(positions, 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return { geo, posAttr };
}

/**
 * Builds an overhauled, sculpted procedural Desert Nomad (1.80m tall, bottom-center pivot).
 * Zero boxy bricks: uses LatheGeometry, tapered CapsuleGeometry, sculpted bevels, procedural
 * woven linen & weathered leather CanvasTextures, and continuous deformable BufferGeometry
 * broad desert cloak + flowing neck scarf.
 */
function createNomadRig() {
  const root = new THREE.Group();
  root.name = 'NomadRoot';

  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const tex = createNomadTextures();

  // Sun-bleached minimalist desert palette (crisp sunlit readability, inspired by Shadow of the Colossus wanderers)
  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x52453b,
    map: tex.clothColor,
    bumpMap: tex.clothBump,
    bumpScale: 0.025,
    roughness: 0.88,
    metalness: 0.04,
  });
  const tunicMat = new THREE.MeshStandardMaterial({
    color: 0xa68c6a,
    map: tex.clothColor,
    bumpMap: tex.clothBump,
    bumpScale: 0.032,
    roughness: 0.88,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const cloakMat = new THREE.MeshStandardMaterial({
    color: 0x705b46,
    map: tex.clothColor,
    bumpMap: tex.clothBump,
    bumpScale: 0.038,
    roughness: 0.9,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const scarfMat = new THREE.MeshStandardMaterial({
    color: 0x9c3f28,
    map: tex.clothColor,
    bumpMap: tex.clothBump,
    bumpScale: 0.032,
    roughness: 0.92,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: 0x7c4e2a,
    map: tex.leatherColor,
    bumpMap: tex.clothBump,
    bumpScale: 0.022,
    roughness: 0.64,
    metalness: 0.08,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: 0xb88d54,
    roughness: 0.36,
    metalness: 0.68,
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x62584e,
    roughness: 0.34,
    metalness: 0.72,
  });
  const goggleLensMat = new THREE.MeshPhysicalMaterial({
    color: 0xc97b2c,
    emissive: 0x522506,
    emissiveIntensity: 0.36,
    roughness: 0.14,
    metalness: 0.42,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
  });

  const geometries = [];
  const materials = [
    suitMat,
    tunicMat,
    cloakMat,
    scarfMat,
    leatherMat,
    bronzeMat,
    steelMat,
    goggleLensMat,
  ];
  const textures = [tex.clothColor, tex.clothBump, tex.leatherColor];

  // 1. Sculpted anatomical legs: LatheGeometry trousers, knee wraps, tapered calves & layered boots (hip pivot y = 0.91)
  const thighPts = [
    new THREE.Vector2(0.068, -0.45),
    new THREE.Vector2(0.078, -0.32),
    new THREE.Vector2(0.092, -0.14),
    new THREE.Vector2(0.094, 0.0),
    new THREE.Vector2(0.076, 0.04),
  ];
  const thighGeo = new THREE.LatheGeometry(thighPts, 12);
  const calfPts = [
    new THREE.Vector2(0.056, -0.42),
    new THREE.Vector2(0.066, -0.3),
    new THREE.Vector2(0.076, -0.14),
    new THREE.Vector2(0.072, 0.0),
  ];
  const calfGeo = new THREE.LatheGeometry(calfPts, 12);
  const kneeWrapGeo = new THREE.TorusGeometry(0.068, 0.022, 8, 12);
  kneeWrapGeo.rotateX(Math.PI / 2);

  // Layered curved shin guard + beveled knee cap + desert boot on ankle pivot (0 raw boxes!)
  const shinGuardGeo = new THREE.CylinderGeometry(
    0.082,
    0.072,
    0.24,
    10,
    1,
    true,
    Math.PI * 0.68,
    Math.PI * 0.64
  );
  const kneeCapGeo = new THREE.SphereGeometry(0.072, 10, 8, 0, Math.PI, 0, Math.PI * 0.72);
  kneeCapGeo.rotateY(Math.PI);

  const bootShaftPts = [
    new THREE.Vector2(0.074, -0.43),
    new THREE.Vector2(0.068, -0.34),
    new THREE.Vector2(0.078, -0.24),
    new THREE.Vector2(0.084, -0.19),
  ];
  const bootShaftGeo = new THREE.LatheGeometry(bootShaftPts, 12);
  const bootFootGeo = new THREE.CapsuleGeometry(0.056, 0.14, 6, 10);
  bootFootGeo.rotateX(Math.PI / 2);
  const bootSoleGeo = new THREE.CapsuleGeometry(0.058, 0.15, 4, 8);
  bootSoleGeo.rotateX(Math.PI / 2);

  geometries.push(
    thighGeo,
    calfGeo,
    kneeWrapGeo,
    shinGuardGeo,
    kneeCapGeo,
    bootShaftGeo,
    bootFootGeo,
    bootSoleGeo
  );

  const buildLeg = (sideSign) => {
    const hip = new THREE.Group();
    hip.rotation.order = 'ZYX';
    hip.position.set(sideSign * 0.118, 0.91, 0);
    const thigh = new THREE.Mesh(thighGeo, suitMat);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);

    const kneeWrap = new THREE.Mesh(kneeWrapGeo, leatherMat);
    kneeWrap.position.set(0, -0.01, -0.008);
    kneeWrap.scale.set(1.05, 1.32, 1.12);

    const kneeCap = new THREE.Mesh(kneeCapGeo, bronzeMat);
    kneeCap.position.set(0, -0.015, -0.022);
    kneeCap.scale.set(0.95, 1.05, 0.72);

    const calf = new THREE.Mesh(calfGeo, suitMat);
    calf.castShadow = true;

    const shinGuard = new THREE.Mesh(shinGuardGeo, leatherMat);
    shinGuard.position.set(0, -0.19, -0.008);
    shinGuard.castShadow = true;

    const bootShaft = new THREE.Mesh(bootShaftGeo, leatherMat);
    bootShaft.castShadow = true;

    // Dedicated ankle pivot so boot sole conforms flush to curved Leviathan carapace normals!
    const ankle = new THREE.Group();
    ankle.position.set(0, -0.44, 0);

    const bootFoot = new THREE.Mesh(bootFootGeo, leatherMat);
    bootFoot.position.set(0, 0.025, -0.052);
    bootFoot.scale.set(1.04, 0.82, 1.0);
    bootFoot.castShadow = true;
    const bootSole = new THREE.Mesh(bootSoleGeo, steelMat);
    bootSole.position.set(0, -0.006, -0.052);
    bootSole.scale.set(1.06, 0.36, 1.04);

    ankle.add(bootFoot, bootSole);
    knee.add(kneeWrap, kneeCap, calf, shinGuard, bootShaft, ankle);
    hip.add(knee);
    return { hip, knee, ankle };
  };

  const legLeft = buildLeg(-1);
  const legRight = buildLeg(1);
  bodyGroup.add(legLeft.hip, legRight.hip);

  // 2. Anatomically tapered survival tunic/coat + shoulder cowl + leather harness + belt pouches & canteen
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.91, 0);
  bodyGroup.add(torsoGroup);

  const tunicPts = [
    new THREE.Vector2(0.245, -0.24), // flared coat skirt hem
    new THREE.Vector2(0.208, -0.06), // hip curve
    new THREE.Vector2(0.168, 0.08), // tapered athletic waist
    new THREE.Vector2(0.205, 0.28), // ribcage
    new THREE.Vector2(0.236, 0.44), // broad chest/shoulders
    new THREE.Vector2(0.185, 0.54), // collar slope
    new THREE.Vector2(0.112, 0.59), // neck base
  ];
  const tunicGeo = new THREE.LatheGeometry(tunicPts, 16);
  tunicGeo.scale(1.06, 1.0, 0.82); // realistic human chest oval cross-section
  tunicGeo.computeVertexNormals();

  // Asymmetrical weathered desert shoulder shawl/mantle draped cleanly across upper chest & shoulders
  const shawlPts = [
    new THREE.Vector2(0.31, 0.37),
    new THREE.Vector2(0.285, 0.46),
    new THREE.Vector2(0.225, 0.55),
    new THREE.Vector2(0.145, 0.61),
  ];
  const shawlGeo = new THREE.LatheGeometry(shawlPts, 16);
  shawlGeo.scale(1.08, 1.0, 0.9);
  shawlGeo.computeVertexNormals();

  const beltGeo = new THREE.TorusGeometry(0.178, 0.036, 8, 16);
  beltGeo.rotateX(Math.PI / 2);
  beltGeo.scale(1.06, 1.0, 0.86);

  const pouchGeo = new THREE.CapsuleGeometry(0.038, 0.048, 5, 8);
  const canteenGeo = new THREE.CylinderGeometry(0.044, 0.046, 0.115, 10);
  const canteenCapGeo = new THREE.CylinderGeometry(0.018, 0.02, 0.024, 8);
  const strapGeo = new THREE.CapsuleGeometry(0.022, 0.46, 4, 8);
  const claspGeo = new THREE.TorusGeometry(0.034, 0.01, 6, 12);

  geometries.push(tunicGeo, shawlGeo, beltGeo, pouchGeo, canteenGeo, canteenCapGeo, strapGeo, claspGeo);

  const tunicMesh = new THREE.Mesh(tunicGeo, tunicMat);
  tunicMesh.castShadow = true;
  tunicMesh.receiveShadow = true;
  torsoGroup.add(tunicMesh);

  const shawlMesh = new THREE.Mesh(shawlGeo, cloakMat);
  shawlMesh.rotation.z = 0.09; // subtle asymmetrical desert wanderer drape
  shawlMesh.castShadow = true;
  shawlMesh.receiveShadow = true;
  torsoGroup.add(shawlMesh);

  const belt = new THREE.Mesh(beltGeo, leatherMat);
  belt.position.y = 0.06;
  torsoGroup.add(belt);

  const pouchL = new THREE.Mesh(pouchGeo, leatherMat);
  pouchL.position.set(-0.195, 0.03, -0.04);
  pouchL.rotation.z = 0.12;
  const pouchFront = new THREE.Mesh(pouchGeo, leatherMat);
  pouchFront.position.set(0.11, 0.035, -0.155);
  pouchFront.scale.set(0.88, 0.85, 0.72);

  const canteenGroup = new THREE.Group();
  canteenGroup.position.set(0.205, 0.02, 0.045);
  canteenGroup.rotation.set(0.16, 0, -0.18);
  const canteenBody = new THREE.Mesh(canteenGeo, bronzeMat);
  const canteenCap = new THREE.Mesh(canteenCapGeo, leatherMat);
  canteenCap.position.y = 0.068;
  canteenGroup.add(canteenBody, canteenCap);
  torsoGroup.add(pouchL, pouchFront, canteenGroup);

  // Diagonal leather chest harness + bronze ring buckle
  const strapA = new THREE.Mesh(strapGeo, leatherMat);
  strapA.position.set(0, 0.3, -0.168);
  strapA.rotation.z = 0.52;
  strapA.scale.set(1.0, 1.0, 0.45);
  const strapB = new THREE.Mesh(strapGeo, leatherMat);
  strapB.position.set(0, 0.3, -0.168);
  strapB.rotation.z = -0.52;
  strapB.scale.set(1.0, 1.0, 0.45);
  const clasp = new THREE.Mesh(claspGeo, bronzeMat);
  clasp.position.set(0, 0.3, -0.182);
  torsoGroup.add(strapA, strapB, clasp);

  // Split pleated desert coat-tails (4 hip-pivoted cloth panels reacting to leg stride & riding wind)
  const coatPanelGeo = new THREE.CylinderGeometry(0.185, 0.255, 0.44, 6, 2, true, -0.58, 1.16);
  coatPanelGeo.translate(0, -0.22, 0);
  coatPanelGeo.computeVertexNormals();
  geometries.push(coatPanelGeo);

  const makeCoatPanel = (yaw, tiltX) => {
    const piv = new THREE.Group();
    piv.position.set(0, 0.04, 0);
    piv.rotation.y = yaw;
    const mesh = new THREE.Mesh(coatPanelGeo, tunicMat);
    mesh.rotation.x = tiltX;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    piv.add(mesh);
    torsoGroup.add(piv);
    return mesh;
  };
  const coatPanels = {
    fl: makeCoatPanel(Math.PI + 0.62, -0.06),
    fr: makeCoatPanel(Math.PI - 0.62, -0.06),
    bl: makeCoatPanel(-0.56, 0.08),
    br: makeCoatPanel(0.56, 0.08),
  };

  // 3. Compact dorsal ScaleHook winch pack (+Z back): coiled braided tether spool + bronze fittings
  const packPts = [
    new THREE.Vector2(0.08, -0.14),
    new THREE.Vector2(0.115, -0.09),
    new THREE.Vector2(0.12, 0.09),
    new THREE.Vector2(0.088, 0.14),
  ];
  const packGeo = new THREE.LatheGeometry(packPts, 12);
  packGeo.scale(1.08, 1.0, 0.58);
  const spoolGeo = new THREE.CylinderGeometry(0.056, 0.056, 0.25, 12);
  spoolGeo.rotateZ(Math.PI / 2);
  const spoolFlangeGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.018, 12);
  spoolFlangeGeo.rotateZ(Math.PI / 2);
  const ropeCoilGeo = new THREE.TorusGeometry(0.058, 0.014, 6, 14);
  ropeCoilGeo.rotateY(Math.PI / 2);
  geometries.push(packGeo, spoolGeo, spoolFlangeGeo, ropeCoilGeo);

  const packGroup = new THREE.Group();
  // Mounted cleanly outside upper-back shawl (+Z=0.22) so ZERO spool/pack geometry clips through the desert cloak!
  packGroup.position.set(0, 0.33, 0.215);
  const packBody = new THREE.Mesh(packGeo, leatherMat);
  packBody.castShadow = true;
  const spoolCore = new THREE.Mesh(spoolGeo, steelMat);
  spoolCore.position.set(0, 0.09, 0.045);
  const flangeL = new THREE.Mesh(spoolFlangeGeo, bronzeMat);
  flangeL.position.set(-0.12, 0.09, 0.045);
  const flangeR = new THREE.Mesh(spoolFlangeGeo, bronzeMat);
  flangeR.position.set(0.12, 0.09, 0.045);
  packGroup.add(packBody, spoolCore, flangeL, flangeR);
  for (let k = -2; k <= 2; k++) {
    const coil = new THREE.Mesh(ropeCoilGeo, scarfMat);
    coil.position.set(k * 0.038, 0.09, 0.045);
    packGroup.add(coil);
  }
  torsoGroup.add(packGroup);

  // 4. Sculpted Draped Desert Hood/Cowl, Wrapped Face Scarf & Recessed Copper/Amber Goggles (~1.80m total height)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, -0.01);
  torsoGroup.add(headGroup);

  const hoodPts = [
    new THREE.Vector2(0.185, -0.14), // flares softly onto shoulder cowl
    new THREE.Vector2(0.155, -0.04),
    new THREE.Vector2(0.162, 0.05),
    new THREE.Vector2(0.144, 0.135),
    new THREE.Vector2(0.088, 0.182),
    new THREE.Vector2(0.015, 0.195),
  ];
  const hoodGeo = new THREE.LatheGeometry(hoodPts, 16);
  hoodGeo.scale(0.96, 1.0, 1.12);
  hoodGeo.computeVertexNormals();

  const faceWrapPts = [
    new THREE.Vector2(0.124, -0.095),
    new THREE.Vector2(0.128, -0.025),
    new THREE.Vector2(0.118, 0.035),
    new THREE.Vector2(0.095, 0.085),
  ];
  const faceWrapGeo = new THREE.LatheGeometry(faceWrapPts, 14);
  faceWrapGeo.scale(0.94, 1.0, 0.96);

  const cowlBrimGeo = new THREE.TorusGeometry(0.128, 0.024, 8, 16, Math.PI * 1.15);
  const goggleRimGeo = new THREE.CylinderGeometry(0.036, 0.038, 0.032, 12);
  goggleRimGeo.rotateX(Math.PI / 2);
  const goggleLensGeo = new THREE.SphereGeometry(0.032, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  goggleLensGeo.rotateX(-Math.PI / 2);
  const goggleBridgeGeo = new THREE.CapsuleGeometry(0.008, 0.03, 4, 6);
  goggleBridgeGeo.rotateZ(Math.PI / 2);
  const neckWrapGeo = new THREE.TorusGeometry(0.138, 0.038, 8, 16);
  neckWrapGeo.rotateX(Math.PI / 2);
  const neckCoilUpperGeo = new THREE.TorusGeometry(0.128, 0.028, 8, 16);
  neckCoilUpperGeo.rotateX(Math.PI / 2);
  const shoulderDrapeGeo = new THREE.TorusGeometry(0.13, 0.034, 8, 14, Math.PI * 1.18);
  const respiratorCoreGeo = new THREE.CylinderGeometry(0.038, 0.044, 0.052, 8);
  respiratorCoreGeo.rotateX(Math.PI / 2);
  const respiratorPodGeo = new THREE.CylinderGeometry(0.022, 0.024, 0.036, 8);
  respiratorPodGeo.rotateZ(Math.PI / 2);

  geometries.push(
    hoodGeo,
    faceWrapGeo,
    cowlBrimGeo,
    goggleRimGeo,
    goggleLensGeo,
    goggleBridgeGeo,
    neckWrapGeo,
    neckCoilUpperGeo,
    shoulderDrapeGeo,
    respiratorCoreGeo,
    respiratorPodGeo
  );

  const hoodMesh = new THREE.Mesh(hoodGeo, cloakMat);
  hoodMesh.position.set(0, 0.01, 0.022);
  hoodMesh.castShadow = true;

  const faceWrap = new THREE.Mesh(faceWrapGeo, scarfMat);
  faceWrap.position.set(0, -0.01, -0.024);

  // Coiled weathered crimson-terracotta neck scarf + left-shoulder drape fold
  const neckWrap = new THREE.Mesh(neckWrapGeo, scarfMat);
  neckWrap.position.set(0, -0.125, 0.006);
  neckWrap.rotation.set(0.12, 0, 0.1);

  const neckCoilUpper = new THREE.Mesh(neckCoilUpperGeo, scarfMat);
  neckCoilUpper.position.set(0, -0.088, -0.006);
  neckCoilUpper.rotation.set(-0.08, 0, -0.08);

  const shoulderDrapeL = new THREE.Mesh(shoulderDrapeGeo, scarfMat);
  shoulderDrapeL.position.set(-0.155, 0.54, 0.025);
  shoulderDrapeL.rotation.set(0.24, 1.38, -0.35);
  torsoGroup.add(shoulderDrapeL);

  // Sculpted lower-face desert dust respirator / filter contour beneath face wrap
  const respiratorGroup = new THREE.Group();
  respiratorGroup.position.set(0, -0.044, -0.118);
  const respCore = new THREE.Mesh(respiratorCoreGeo, steelMat);
  const respPodL = new THREE.Mesh(respiratorPodGeo, bronzeMat);
  respPodL.position.set(-0.044, -0.008, 0.014);
  respPodL.rotation.y = 0.35;
  const respPodR = new THREE.Mesh(respiratorPodGeo, bronzeMat);
  respPodR.position.set(0.044, -0.008, 0.014);
  respPodR.rotation.y = -0.35;
  respiratorGroup.add(respCore, respPodL, respPodR);

  const cowlBrim = new THREE.Mesh(cowlBrimGeo, cloakMat);
  cowlBrim.position.set(0, 0.015, -0.105);
  cowlBrim.rotation.set(0.16, 0, -0.08);

  const goggleGroup = new THREE.Group();
  goggleGroup.position.set(0, 0.024, -0.118);
  const rimL = new THREE.Mesh(goggleRimGeo, bronzeMat);
  rimL.position.set(-0.044, 0, 0);
  rimL.rotation.y = 0.16;
  const lensL = new THREE.Mesh(goggleLensGeo, goggleLensMat);
  lensL.position.set(-0.046, 0, -0.012);
  lensL.rotation.y = 0.16;

  const rimR = new THREE.Mesh(goggleRimGeo, bronzeMat);
  rimR.position.set(0.044, 0, 0);
  rimR.rotation.y = -0.16;
  const lensR = new THREE.Mesh(goggleLensGeo, goggleLensMat);
  lensR.position.set(0.046, 0, -0.012);
  lensR.rotation.y = -0.16;

  const bridge = new THREE.Mesh(goggleBridgeGeo, leatherMat);
  bridge.position.set(0, 0.004, -0.006);
  goggleGroup.add(rimL, lensL, rimR, lensR, bridge);

  headGroup.add(hoodMesh, faceWrap, neckWrap, neckCoilUpper, respiratorGroup, cowlBrim, goggleGroup);

  // 5. Articulated Arms, Wrapped Forearm Gloves & Twin-Pronged Metallic ScaleHook Handles
  const upperArmGeo = new THREE.CapsuleGeometry(0.052, 0.22, 6, 10);
  upperArmGeo.translate(0, -0.145, 0);
  const forearmGeo = new THREE.CapsuleGeometry(0.044, 0.2, 6, 10);
  forearmGeo.translate(0, -0.135, 0);
  const gauntletPts = [
    new THREE.Vector2(0.048, -0.25),
    new THREE.Vector2(0.054, -0.18),
    new THREE.Vector2(0.058, -0.11),
  ];
  const gauntletGeo = new THREE.LatheGeometry(gauntletPts, 10);
  const armWrapGeo = new THREE.TorusGeometry(0.054, 0.012, 6, 10);
  armWrapGeo.rotateX(Math.PI / 2);
  const handGeo = new THREE.CapsuleGeometry(0.036, 0.045, 5, 8);

  const gripGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.165, 8);
  gripGeo.rotateZ(Math.PI / 2);
  const shankGeo = new THREE.CylinderGeometry(0.013, 0.017, 0.24, 8);
  shankGeo.rotateX(Math.PI / 2);
  const hookCrossGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.095, 6);
  hookCrossGeo.rotateZ(Math.PI / 2);
  const hookProngGeo = new THREE.TorusGeometry(0.048, 0.011, 6, 12, Math.PI * 1.18);
  geometries.push(
    upperArmGeo,
    forearmGeo,
    gauntletGeo,
    armWrapGeo,
    handGeo,
    gripGeo,
    shankGeo,
    hookCrossGeo,
    hookProngGeo
  );

  const buildArm = (sideSign) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * 0.245, 0.46, 0);
    const upper = new THREE.Mesh(upperArmGeo, suitMat);
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.29, 0);
    const lower = new THREE.Mesh(forearmGeo, suitMat);
    lower.castShadow = true;
    const gauntlet = new THREE.Mesh(gauntletGeo, leatherMat);
    const wrap1 = new THREE.Mesh(armWrapGeo, tunicMat);
    wrap1.position.y = -0.15;
    const wrap2 = new THREE.Mesh(armWrapGeo, tunicMat);
    wrap2.position.y = -0.21;
    const hand = new THREE.Mesh(handGeo, leatherMat);
    hand.position.set(0, -0.28, -0.012);

    const handleGroup = new THREE.Group();
    handleGroup.position.set(0, -0.3, -0.058);
    const grip = new THREE.Mesh(gripGeo, leatherMat);
    const shank = new THREE.Mesh(shankGeo, steelMat);
    shank.position.set(0, 0, -0.105);
    const cross = new THREE.Mesh(hookCrossGeo, steelMat);
    cross.position.set(0, 0, -0.215);
    const prongA = new THREE.Mesh(hookProngGeo, bronzeMat);
    prongA.position.set(-0.036, 0, -0.23);
    prongA.rotation.y = Math.PI * 0.5;
    const prongB = new THREE.Mesh(hookProngGeo, bronzeMat);
    prongB.position.set(0.036, 0, -0.23);
    prongB.rotation.y = Math.PI * 0.5;
    handleGroup.add(grip, shank, cross, prongA, prongB);

    // Exact world-space hand grip socket where the ScaleHook tether attaches (0 lag!)
    const handAnchor = new THREE.Object3D();
    handAnchor.position.set(0, 0, -0.235);
    handleGroup.add(handAnchor);

    elbow.add(lower, gauntlet, wrap1, wrap2, hand, handleGroup);
    shoulder.add(elbow);
    return { shoulder, elbow, handleGroup, handAnchor };
  };

  const armLeft = buildArm(-1);
  const armRight = buildArm(1);
  torsoGroup.add(armLeft.shoulder, armRight.shoulder);

  // 6. Continuous Deformable Asymmetrical Desert Mantle/Cloak (draped cleanly across back)
  const cloakRows = 7;
  const cloakCols = 5;
  const cloakWidths = [0.38, 0.43, 0.47, 0.5, 0.52, 0.5, 0.46];
  const cloakLen = 0.88;
  const cloakBuilt = createDeformableClothGeometry(cloakRows, cloakCols, cloakWidths, cloakLen, 0.055);
  geometries.push(cloakBuilt.geo);

  const cloakMesh = new THREE.Mesh(cloakBuilt.geo, cloakMat);
  cloakMesh.position.set(-0.045, 0.45, 0.165);
  cloakMesh.castShadow = true;
  cloakMesh.receiveShadow = true;
  torsoGroup.add(cloakMesh);

  // 7. Integrated Soft Crimson-Terracotta Scarf Ribbon flowing gracefully from the LEFT shoulder drape!
  //    (Completely replaces the old stiff vertical back strip!)
  const scarfRows = 7;
  const scarfCols = 3;
  const scarfWidths = [0.135, 0.128, 0.118, 0.104, 0.088, 0.068, 0.042];
  const scarfLen = 0.72;
  const scarfBuilt = createDeformableClothGeometry(scarfRows, scarfCols, scarfWidths, scarfLen, 0.022);
  geometries.push(scarfBuilt.geo);

  const scarfMesh = new THREE.Mesh(scarfBuilt.geo, scarfMat);
  // Anchored cleanly over the left shoulder wrap, draping organically along the mantle's left flank without clipping
  scarfMesh.position.set(-0.185, 0.515, 0.178);
  scarfMesh.rotation.set(0.06, -0.18, -0.12);
  scarfMesh.castShadow = false;
  scarfMesh.receiveShadow = true;
  torsoGroup.add(scarfMesh);

  // Grounded soft radial contact shadow disc (when on-foot)
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 64;
  shadowCanvas.height = 64;
  const sCtx = shadowCanvas.getContext('2d');
  const grad = sCtx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(35, 22, 12, 0.56)');
  grad.addColorStop(1, 'rgba(35, 22, 12, 0)');
  sCtx.fillStyle = grad;
  sCtx.fillRect(0, 0, 64, 64);

  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  textures.push(shadowTex);
  const shadowGeo = new THREE.CircleGeometry(0.68, 16);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  geometries.push(shadowGeo);
  materials.push(shadowMat);

  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.y = 0.03;
  root.add(contactShadow);

  return {
    root,
    bodyGroup,
    torsoGroup,
    headGroup,
    coatPanels,
    legL: legLeft.hip,
    kneeL: legLeft.knee,
    ankleL: legLeft.ankle,
    legR: legRight.hip,
    kneeR: legRight.knee,
    ankleR: legRight.ankle,
    armL: armLeft.shoulder,
    elbowL: armLeft.elbow,
    armR: armRight.shoulder,
    elbowR: armRight.elbow,
    handL: armLeft.handAnchor,
    handR: armRight.handAnchor,
    handleL: armLeft.handleGroup,
    handleR: armRight.handleGroup,
    cloak: {
      mesh: cloakMesh,
      posAttr: cloakBuilt.posAttr,
      rows: cloakRows,
      cols: cloakCols,
      widths: cloakWidths,
      length: cloakLen,
      curveDepth: 0.085,
      rowLagZ: new Float32Array(cloakRows),
      rowLagX: new Float32Array(cloakRows),
    },
    scarf: {
      mesh: scarfMesh,
      posAttr: scarfBuilt.posAttr,
      rows: scarfRows,
      cols: scarfCols,
      widths: scarfWidths,
      length: scarfLen,
      curveDepth: 0.022,
      rowLagZ: new Float32Array(scarfRows),
      rowLagX: new Float32Array(scarfRows),
    },
    contactShadow,
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}

/**
 * Orchestrates the Leviathan Summon, Mount & Ride Gym sandbox.
 * Reusable by both `sandboxes/01_leviathan_gym.html` and the root React shell.
 */
export class LeviathanGymEngine {
  /**
   * @param {{
   *   container: HTMLElement,
   *   onHudUpdate?: (snapshot: {
   *     appMode: string,
   *     leviathanState: string,
   *     speed: number,
   *     fps: number,
   *     prompt: string,
   *     subPrompt: string,
   *     canMount: boolean,
   *     muted: boolean,
   *     pointerLocked: boolean,
   *     sandSubmersion: number,
   *     driftStepActive: boolean,
   *     seismicSignature: number,
   *     apexStanceFactor: number,
   *     approachDistance: number,
   *     distanceToLeviathan: number,
   *   }) => void,
   *   autostart?: boolean,
   * }} options
   */
  constructor(options) {
    this._container = options.container;
    this._onHudUpdate = options.onHudUpdate || (() => {});
    this._autostart = Boolean(options.autostart);

    this._isSoftwareGl = detectSoftwareWebGL();
    this._events = new EventBus();
    this._state = new GameState();
    this._input = null;

    this._scene = null;
    this._camera = null;
    this._renderer = null;
    this._envRT = null;
    this._sunLight = null;
    this._sunDir = new THREE.Vector3(0.55, 0.36, -0.75).normalize();
    this._sunRight = new THREE.Vector3();
    this._sunUp = new THREE.Vector3();
    this._shadowExtent = 34; // 68m x 68m tight frustum around Nomad for crisp 60 FPS shadows
    this._shadowMapSize = 1024;

    // Adaptive DPR scaling for locked 59-60 FPS on real GPUs
    this._maxDpr = this._isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.25);
    this._currentDpr = this._maxDpr;
    this._lowFpsStreak = 0;
    this._highFpsStreak = 0;

    this._sandFloor = new SandFloor();
    this._leviathan = new LeviathanSystem();
    this._audio = new DesertAudio();
    this._nomad = null;

    // Nomad physics & grounded animation state
    this._nomadPos = new THREE.Vector3(0, 0, 0);
    this._prevNomadPos = new THREE.Vector3(0, 0, 0);
    this._nomadVel = new THREE.Vector3(0, 0, 0);
    this._nomadYaw = 0; // 0 faces -Z
    this._nomadGrounded = true;
    this._nomadStride = 0;
    this._squashY = 1.0;
    this._landCrouch = 0; // smooth landing absorption crouch
    this._plantTimer = 0; // grounded kneeling PulseStake planting motion
    this._staggerTimer = 0; // brief stagger recovery on Leviathan flank brush
    this._clothPhase = 0;
    this._clothStreamYaw = 0;
    this._mountStartPos = new THREE.Vector3();
    this._mountStartOffset = new THREE.Vector3();
    this._mountSideSign = 1;
    this._mountCamHandoffTimer = 0;
    this._dismountCamHandoffTimer = 0;
    this._dismountBlend = 0;
    this._dismountElapsed = 0;
    this._dismountCraterPos = new THREE.Vector3();
    this._hasDismountCrater = false;
    this._colossusCamBlend = 0;

    // Arhythmic Drift-Step cadence & zero-GC IK/collision scratch structures
    this._driftCadence = new DriftStepCadence();
    this._driftOut = {
      speedScale: 0,
      stridePhase: 0,
      lateralSlide: 0,
      pauseActive: false,
      scuffed: false,
      scuffSide: 1,
      kneeDip: 0,
      seismicLevel: 0.02,
    };
    this._ikOutL = { hipPitch: 0, hipRoll: 0, kneePitch: 0, reachRatio: 1 };
    this._ikOutR = { hipPitch: 0, hipRoll: 0, kneePitch: 0, reachRatio: 1 };
    this._spineHitOut = {
      collided: false,
      pushX: 0,
      pushZ: 0,
      impactSpeed: 0,
      segmentIndex: -1,
    };

    // Crisp zero-lag mouse-look camera with critically damped follow anchor (ZERO jelly wobble!)
    this._camYaw = 0;
    this._camPitch = 0.14;
    this._camRoll = 0;
    this._camZoomBias = 0;
    this._camAnchorPos = new THREE.Vector3(0, 0, 14);
    this._camAnchorVel = new THREE.Vector3(0, 0, 0);
    this._camPos = new THREE.Vector3(0, 3.2, 18);
    this._camPosVel = new THREE.Vector3(0, 0, 0);
    this._camTarget = new THREE.Vector3(0, 1.5, 14);
    this._camTargetVel = new THREE.Vector3(0, 0, 0);
    this._camFov = 54;
    this._camLateralOffset = 0.62;
    this._camRideDist = 8.4;
    this._camRideHeight = 3.1;
    this._camRideLat = 0.36;
    this._camDipOffset = 0;
    this._camDipVel = 0;
    this._camFovPunch = 0;
    this._orbitIdleTimer = 2.0;
    this._titleOrbitAngle = 0.45;
    this._trauma = 0;
    this._hitstopTimer = 0;

    // Loop & FPS tracking
    this._clock = new THREE.Clock();
    this._frameId = 0;
    this._disposed = false;
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._hudTimer = 0;
    this._lastHudStateKey = '';

    // Zero-GC scratch objects
    this._lookDelta = { x: 0, y: 0 };
    this._vMove = new THREE.Vector3();
    this._vFwd = new THREE.Vector3();
    this._vRight = new THREE.Vector3();
    this._vUp = new THREE.Vector3(0, 1, 0);
    this._vDesiredCam = new THREE.Vector3();
    this._vDesiredTarget = new THREE.Vector3();
    this._vMountCam = new THREE.Vector3();
    this._vMountTarget = new THREE.Vector3();
    this._vRideCam = new THREE.Vector3();
    this._vRideTarget = new THREE.Vector3();
    this._vAnchorPos = new THREE.Vector3();
    this._qAnchor = new THREE.Quaternion();
    this._vTmp = new THREE.Vector3();
    this._vTmp2 = new THREE.Vector3();
    this._vFootLWorld = new THREE.Vector3();
    this._vFootRWorld = new THREE.Vector3();
    this._vNormLWorld = new THREE.Vector3();
    this._vNormRWorld = new THREE.Vector3();
    this._vProj = new THREE.Vector3();
    this._mInvBody = new THREE.Matrix4();
    this._qInvBody = new THREE.Quaternion();
    this._vSunSnap = new THREE.Vector3();
    this._controlInput = {
      steerInput: 0,
      throttle: 0,
      surge: false,
      brake: false,
      diveHeld: false,
      diveTapped: false,
      powerCarve: false,
    };

    this._onResize = this._onResize.bind(this);
    this._onContextLost = this._onContextLost.bind(this);
    this._tick = this._tick.bind(this);
  }

  /**
   * Initializes Three.js renderer, scene, lighting, modules, and starts the loop.
   */
  init() {
    const width = this._container.clientWidth || window.innerWidth;
    const height = this._container.clientHeight || window.innerHeight;

    // Seamless desert horizon haze matching SandFloor sky dome (#dca86e) while preserving 250m tsunami & 200m Colossus readability
    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color('#dca86e');
    this._scene.fog = new THREE.FogExp2('#dca86e', 0.0029);

    this._camera = new THREE.PerspectiveCamera(54, width / height, 0.18, 1400);

    this._renderer = new THREE.WebGLRenderer({
      antialias: !this._isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this._renderer.outputColorSpace = THREE.SRGBColorSpace;
    this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this._renderer.toneMappingExposure = 1.08;
    this._renderer.setPixelRatio(this._currentDpr);
    this._renderer.setSize(width, height);
    this._renderer.shadowMap.enabled = !this._isSoftwareGl;
    this._renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this._renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('data-testid', 'leviathan-canvas');
    canvas.tabIndex = 0;
    this._container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', this._onContextLost);

    // Subtle studio environment reflection map (restrained so dark bronze-chitin recesses stay crisp)
    const pmrem = new THREE.PMREMGenerator(this._renderer);
    this._envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this._scene.environment = this._envRT.texture;
    this._scene.environmentIntensity = 0.28;
    pmrem.dispose();

    // Compute orthonormal light basis for texel-snapped directional shadow frustum
    this._sunRight.crossVectors(this._vUp, this._sunDir).normalize();
    this._sunUp.crossVectors(this._sunDir, this._sunRight).normalize();

    // Warm desert key sun with crisp sun-to-sky contrast (sunlit crests pop against deep sienna trenches)
    this._sunLight = new THREE.DirectionalLight(0xffe8c2, 3.05);
    this._sunLight.position.copy(this._sunDir).multiplyScalar(130);
    this._sunLight.castShadow = !this._isSoftwareGl;
    this._sunLight.shadow.mapSize.width = this._shadowMapSize;
    this._sunLight.shadow.mapSize.height = this._shadowMapSize;
    this._sunLight.shadow.camera.near = 20;
    this._sunLight.shadow.camera.far = 250;
    const d = this._shadowExtent;
    this._sunLight.shadow.camera.left = -d;
    this._sunLight.shadow.camera.right = d;
    this._sunLight.shadow.camera.top = d;
    this._sunLight.shadow.camera.bottom = -d;
    this._sunLight.shadow.bias = -0.0004;
    this._sunLight.shadow.normalBias = 0.095;
    this._scene.add(this._sunLight);
    this._scene.add(this._sunLight.target);

    // Clear-sky HemisphereLight fill balanced so sunlit dune crests pop against rich sienna shadows
    const hemi = new THREE.HemisphereLight(0x7fa8d4, 0x9c5e2b, 0.92);
    this._scene.add(hemi);

    // Input manager bound directly to 3D canvas for native Pointer Lock
    this._input = new InputManager(canvas);

    // Initialize zero-coupling domain modules
    const ctx = {
      events: this._events,
      state: this._state,
      renderer: this._renderer,
      sunDirection: this._sunDir,
    };
    this._sandFloor.init(this._scene, ctx);
    this._leviathan.init(this._scene, ctx);
    this._audio.init(this._scene, ctx);

    // Create sculpted procedural Nomad
    this._nomad = createNomadRig();
    this._scene.add(this._nomad.root);

    // Subscribe to Leviathan & Nomad feedback events
    this._events.on('pulseStake:planted', () => {
      // Trigger grounded kneeling PulseStake planting motion
      this._plantTimer = 0.78;
      this._nomadVel.x *= 0.2;
      this._nomadVel.z *= 0.2;
      this._addTrauma(0.18);
    });
    this._events.on('pulseStake:thump', (p) => {
      this._addTrauma(0.24 + (p?.intensity ?? 0.25) * 0.28);
    });
    this._events.on('leviathan:breach', (p) => {
      this._addTrauma(Math.min(1.0, (p?.intensity ?? 1.0) * 0.95));
      this._hitstopTimer = 0.045;
    });
    this._events.on('leviathan:porpoiseBreach', (p) => {
      this._addTrauma(0.32 + (p?.intensity ?? 0.8) * 0.24);
      this._hitstopTimer = 0.025;
    });
    this._events.on('leviathan:breachSlam', (p) => {
      const inten = p?.intensity ?? 0.9;
      this._addTrauma(0.45 + inten * 0.32);
      this._triggerCameraImpact(14.0 * Math.max(0.7, inten), 4.5);
    });
    this._events.on('leviathan:diveStart', () => {
      this._addTrauma(0.2);
    });
    this._events.on('leviathan:powerCarve', (p) => {
      const inten = p?.intensity ?? 0.85;
      this._addTrauma(0.22 * inten);
      this._triggerCameraImpact(7.5 * Math.max(0.7, inten), 3.4);
    });
    this._events.on('leviathan:mesaScrape', (p) => {
      this._addTrauma(0.14 + (p?.intensity ?? 0.5) * 0.16);
    });
    this._events.on('leviathan:mountStart', () => {
      this._mountStartPos.copy(this._nomadPos);
      this._leviathan.getRiderAnchorTransform(this._vAnchorPos, this._qAnchor);
      this._mountStartOffset.subVectors(this._nomadPos, this._vAnchorPos);
      this._nomadGrounded = false;
      this._plantTimer = 0;
      this._orbitIdleTimer = 2.0;

      const fwd = this._state.leviathanForward;
      this._vRight.set(fwd.z, 0, -fwd.x).normalize();
      this._vTmp.subVectors(this._nomadPos, this._state.leviathanHeadPosition);
      this._mountSideSign = this._vTmp.dot(this._vRight) >= 0 ? 1 : -1;
      this._dismountCamHandoffTimer = 0;
      this._dismountBlend = 0;
      this._dismountElapsed = 0;
      this._hasDismountCrater = false;

      this._addTrauma(0.24);
      this._triggerCameraImpact(8.0, 3.2);
    });
    this._events.on('leviathan:mounted', () => {
      // Seamless handoff into RIDING camera with zero abrupt yaw/pitch snap!
      this._mountCamHandoffTimer = 0.42;
      this._orbitIdleTimer = 2.0;
      this._addTrauma(0.18);
      this._triggerCameraImpact(9.5, 2.8);
    });
    this._events.on('leviathan:diveCrater', (crater) => {
      if (crater) {
        this._dismountCraterPos.set(crater.x, crater.y, crater.z);
        this._hasDismountCrater = true;
      }
    });
    this._events.on('leviathan:dismount', (launch) => {
      this._nomadVel.set(launch.vx, launch.vy, launch.vz);
      this._nomadGrounded = false;
      this._squashY = 1.16;
      if (Math.hypot(launch.vx, launch.vz) > 0.5) {
        this._nomadYaw = Math.atan2(-launch.vx, -launch.vz);
      }
      this._nomad.bodyGroup.rotation.set(0, 0, 0);
      this._nomad.torsoGroup.rotation.set(0, 0, 0);
      this._nomad.root.rotation.set(0, this._nomadYaw, 0);
      // Lock follow anchor tightly and initiate seamless RIDING -> DISMOUNTING -> DORMANT blend
      this._camAnchorPos.copy(this._nomadPos);
      this._camAnchorVel.set(0, 0, 0);
      this._dismountCamHandoffTimer = 0.42;
      this._dismountBlend = 1.0;
      this._dismountElapsed = 0;
      this._orbitIdleTimer = 2.0;
      this._addTrauma(0.32);
    });

    this._resetNomadToSpawn();

    if (this._autostart) {
      this.start();
    } else {
      this._setAppMode(AppMode.TITLE);
      this._snapCameraForTitle();
    }

    if (!this._isSoftwareGl) {
      this._renderer.compile(this._scene, this._camera);
    }

    window.addEventListener('resize', this._onResize);

    // Read-only inspection handle for verification without visible debug chrome
    window.__LEVIATHAN_GYM__ = {
      getState: () => {
        const sandY = this._state.getDisplacedSandHeight(this._nomadPos.x, this._nomadPos.z);
        this._vProj.set(this._nomadPos.x, this._nomadPos.y + 0.9, this._nomadPos.z);
        this._vProj.project(this._camera);
        const nomadOnScreen =
          this._vProj.z >= -1 &&
          this._vProj.z <= 1 &&
          Math.abs(this._vProj.x) <= 0.94 &&
          Math.abs(this._vProj.y) <= 0.94;
        return {
          appMode: this._state.appMode,
          leviathanState: this._state.leviathanState,
          divePhase: this._state.leviathanDivePhase,
          diveCharge: Number(this._state.leviathanDiveCharge.toFixed(2)),
          diveDepth: Number(this._state.leviathanDiveDepth.toFixed(2)),
          sandSubmersion: Number(this._state.sandSubmersion.toFixed(2)),
          driftStepActive: this._state.driftStepActive,
          seismicSignature: Number(this._state.seismicSignature.toFixed(3)),
          apexStanceFactor: Number(this._state.apexStanceFactor.toFixed(2)),
          staggered: this._staggerTimer > 0,
          nomadOnScreen,
          pointerLocked: this._state.pointerLocked,
          plantTimer: Number(this._plantTimer.toFixed(2)),
          speed: Number(this._state.getDisplaySpeed().toFixed(2)),
          leviathanSpeed: Number(this._state.leviathanSpeed.toFixed(2)),
          nomadSpeed: Number(this._state.nomadSpeed.toFixed(2)),
          nomadGrounded: this._nomadGrounded,
          sandHeightAtNomad: Number(sandY.toFixed(3)),
          groundMismatch: Number((this._nomadPos.y - sandY).toFixed(3)),
          canMount: this._state.canMount,
          mountProgress: Number(this._state.mountProgress.toFixed(3)),
          distanceToLeviathan: Number(this._state.distanceToLeviathan.toFixed(2)),
          approachDistance: Number(this._state.approachDistance.toFixed(2)),
          camDistToNomad: Number(this._camPos.distanceTo(this._nomadPos).toFixed(2)),
          camRollDeg: Number(((this._camRoll * 180) / Math.PI).toFixed(2)),
          pryLeft: Number(this._state.leviathanPryLeft.toFixed(2)),
          pryRight: Number(this._state.leviathanPryRight.toFixed(2)),
          obstacleCount: this._state.obstacles.length,
          nomadPos: {
            x: Number(this._nomadPos.x.toFixed(2)),
            y: Number(this._nomadPos.y.toFixed(2)),
            z: Number(this._nomadPos.z.toFixed(2)),
          },
          headPos: {
            x: Number(this._state.leviathanHeadPosition.x.toFixed(2)),
            y: Number(this._state.leviathanHeadPosition.y.toFixed(2)),
            z: Number(this._state.leviathanHeadPosition.z.toFixed(2)),
          },
          fov: Number(this._camFov.toFixed(1)),
        };
      },
      stepSim: (seconds) => {
        this._processActionInputs();
        const steps = Math.max(1, Math.ceil(seconds / 0.04));
        const subDt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          this._stepSimulation(subDt);
        }
        this._input.endFrame();
        this._emitHud(true);
      },
    };

    this._clock.start();
    this._emitHud(true);
    this._tick();
  }

  _resetNomadToSpawn() {
    const startX = 0;
    const startZ = 14;
    const startY = this._state.getSandHeight(startX, startZ);
    this._nomadPos.set(startX, startY, startZ);
    this._prevNomadPos.copy(this._nomadPos);
    this._nomadVel.set(0, 0, 0);
    this._nomadYaw = 0;
    this._nomadGrounded = true;
    this._nomadStride = 0;
    this._squashY = 1;
    this._landCrouch = 0;
    this._plantTimer = 0;
    this._staggerTimer = 0;
    this._driftCadence.reset();
    this._state.driftStepActive = false;
    this._state.seismicSignature = 0.02;
    this._state.apexStanceFactor = 0;

    this._camYaw = 0;
    this._camPitch = 0.07;
    this._camRoll = 0;
    this._camZoomBias = 0;
    this._camLateralOffset = 0.72;
    this._camRideDist = 5.35;
    this._camRideHeight = 2.28;
    this._camRideLat = 0.24;
    this._camFov = 54;
    this._camAnchorPos.copy(this._nomadPos);
    this._camAnchorVel.set(0, 0, 0);
    this._camPosVel.set(0, 0, 0);
    this._camTargetVel.set(0, 0, 0);
    this._orbitIdleTimer = 2.0;
    this._mountCamHandoffTimer = 0;
    this._dismountCamHandoffTimer = 0;
    this._dismountBlend = 0;
    this._dismountElapsed = 0;
    this._hasDismountCrater = false;
    this._colossusCamBlend = 0;
    this._camRideDist = 8.4;
    this._camRideHeight = 3.1;
    this._camRideLat = 0.36;
    this._camDipOffset = 0;
    this._camDipVel = 0;
    this._camFovPunch = 0;
    this._trauma = 0;

    this._nomad.root.position.copy(this._nomadPos);
    this._nomad.root.rotation.set(0, this._nomadYaw, 0);
    this._state.nomadPosition.copy(this._nomadPos);
    this._state.nomadGrounded = true;
    this._state.nomadForward.set(0, 0, -1);
    this._state.focusPosition.copy(this._nomadPos);

    // Intimate closer right-shoulder Colossus-scale framing (Nomad cleanly left-of-center above bottom HUD)
    this._camTarget.set(startX + 0.48, startY + 1.24, startZ - 2.6);
    this._camPos.set(startX + 0.72, startY + 1.84, startZ + 3.95);
    this._camera.position.copy(this._camPos);
    this._camera.lookAt(this._camTarget);
    this._state.cameraPosition.copy(this._camera.position);
    this._state.cameraQuaternion.copy(this._camera.quaternion);
  }

  _snapCameraForTitle() {
    const y = this._nomadPos.y;
    this._camPos.set(this._nomadPos.x + 2.8, y + 1.85, this._nomadPos.z + 4.4);
    this._camTarget.set(this._nomadPos.x - 0.85, y + 1.5, this._nomadPos.z - 8.0);
    this._camera.position.copy(this._camPos);
    this._camera.lookAt(this._camTarget);
    this._state.cameraPosition.copy(this._camera.position);
    this._state.cameraQuaternion.copy(this._camera.quaternion);
  }

  /** @param {'title' | 'playing' | 'paused'} mode */
  _setAppMode(mode) {
    this._state.appMode = mode;
    document.body.dataset.state = mode;
    if (this._input) {
      this._input.setPointerLockEnabled(mode === AppMode.PLAYING);
      if (mode !== AppMode.PLAYING) {
        this._input.clearAll();
      }
    }
    this._emitHud(true);
  }

  start() {
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    this._input?.clearAll();
    this._setAppMode(AppMode.PLAYING);
    this._renderer?.domElement?.focus?.();
    this._input?.requestPointerLock();
  }

  pause() {
    if (this._state.appMode !== AppMode.PLAYING) return;
    this._setAppMode(AppMode.PAUSED);
  }

  resume() {
    if (this._state.appMode !== AppMode.PAUSED) return;
    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }
    this._input?.clearAll();
    this._setAppMode(AppMode.PLAYING);
    this._renderer?.domElement?.focus?.();
    this._input?.requestPointerLock();
  }

  requestPointerLock() {
    if (this._state.appMode === AppMode.PLAYING) {
      this._input?.requestPointerLock();
    }
  }

  reset() {
    this._events.emit('gym:reset');
    this._resetNomadToSpawn();
    if (this._state.appMode === AppMode.PAUSED) {
      this._setAppMode(AppMode.PLAYING);
    }
    this._input?.clearAll();
    this._emitHud(true);
  }

  toggleMute() {
    this._state.muted = !this._state.muted;
    this._events.emit('audio:muteChanged', { muted: this._state.muted });
    this._emitHud(true);
  }

  /** @param {number} amount */
  _addTrauma(amount) {
    this._trauma = Math.min(1.0, this._trauma + amount);
  }

  /**
   * Applies a brief, tightly critically-damped vertical camera dip and crisp FOV punch
   * (mathematically zero oscillation / zero jelly wobble, zero mouse-look lag).
   * @param {number} dipVel Downward velocity impulse (m/s)
   * @param {number} fovPunch Brief FOV expansion in degrees
   */
  _triggerCameraImpact(dipVel, fovPunch) {
    this._camDipVel = Math.max(-22.0, this._camDipVel - dipVel);
    this._camFovPunch = Math.min(6.5, Math.max(this._camFovPunch, fovPunch));
  }

  _onResize() {
    if (!this._renderer || !this._camera || !this._container) return;
    const width = this._container.clientWidth || window.innerWidth;
    const height = this._container.clientHeight || window.innerHeight;
    this._camera.aspect = width / height;
    this._camera.updateProjectionMatrix();
    this._renderer.setSize(width, height);
  }

  /** @param {Event} e */
  _onContextLost(e) {
    e.preventDefault();
  }

  _computePrompts() {
    const st = this._state.leviathanState;
    if (st === LeviathanState.DORMANT) {
      if (this._state.driftStepActive) {
        return {
          prompt: 'Drift-Step Active · [E] Plant Pulse Stake',
          subPrompt: 'Arhythmic desert walk masks seismic signature · [C] Stand · [Shift] Sprint',
        };
      }
      return {
        prompt: '[E] Plant Pulse Stake',
        subPrompt: 'WASD Move · [C] Drift-Step · Shift Sprint · Space Jump · Mouse Look',
      };
    }
    if (st === LeviathanState.SUMMONING) {
      return {
        prompt: 'Pulse Stake Thumping — Listening to The Erg',
        subPrompt: 'Stand clear of the stake and watch the horizon · [C] Drift-Step',
      };
    }
    if (st === LeviathanState.APPROACHING) {
      const m = Math.max(0, Math.round(this._state.approachDistance));
      return {
        prompt: `Sand Wake Approaching · ${m} m`,
        subPrompt: 'Prepare ScaleHooks as the Leviathan breaches',
      };
    }
    if (st === LeviathanState.BREACHING || st === LeviathanState.CRUISING) {
      if (this._state.canMount) {
        return {
          prompt: '[F] Grapple onto Leviathan',
          subPrompt: 'Fire twin ScaleHooks onto the dorsal ridge',
        };
      }
      const dist = Math.round(this._state.distanceToLeviathan);
      return {
        prompt: `Close Within 50 m to Grapple · ${dist} m`,
        subPrompt: 'Sprint [Shift + WASD] toward the Leviathan flank',
      };
    }
    if (st === LeviathanState.MOUNTING) {
      return {
        prompt: 'ScaleHooks Latched — Ascending Dorsal Ridge',
        subPrompt: 'Brace for high-speed desert transit',
      };
    }
    if (st === LeviathanState.RIDING) {
      const divePhase = this._state.leviathanDivePhase;
      let sub = 'Hold [SPACE] to dive & breach · Hold [Q] + [A/D] to Power-Carve';
      if (divePhase === 'DIVING') {
        sub = 'Diving deep through soft sand — release [SPACE] to erupt skyward';
      } else if (this._state.leviathanCarveFactor > 0.45) {
        sub = 'Power-Carve R-Turn — counterweight braced against the flank';
      } else if (divePhase === 'BREACHING' || this._state.leviathanBreachBoost > 0.15) {
        sub = 'Soft-Sand Breach Surge — carving at peak desert velocity';
      }
      return {
        prompt: '[A/D] Steer · [W/Shift] Surge · [SPACE] Dive · [Q] Power-Carve · [F] Dismount',
        subPrompt: sub,
      };
    }
    return {
      prompt: 'Dismounting — Leviathan Diving Beneath Dunes',
      subPrompt: 'Landing safely on The Erg',
    };
  }

  /** @param {boolean} force */
  _emitHud(force = false) {
    const prompts = this._computePrompts();
    const locked = this._state.pointerLocked;
    const apexTag = this._state.apexStanceFactor > 0.4;
    const stateKey = `${this._state.appMode}|${this._state.leviathanState}|${this._state.leviathanDivePhase}|${this._state.canMount}|${this._state.muted}|${locked}|${this._state.driftStepActive}|${apexTag}|${prompts.prompt}|${prompts.subPrompt}`;
    if (!force && this._hudTimer < 0.05 && stateKey === this._lastHudStateKey) {
      return;
    }
    this._hudTimer = 0;
    this._lastHudStateKey = stateKey;

    this._onHudUpdate({
      appMode: this._state.appMode,
      leviathanState: this._state.leviathanState,
      speed: Math.round(this._state.getDisplaySpeed()),
      fps: Math.round(this._state.fps),
      prompt: prompts.prompt,
      subPrompt: prompts.subPrompt,
      canMount: this._state.canMount,
      muted: this._state.muted,
      pointerLocked: locked,
      sandSubmersion: this._state.sandSubmersion,
      driftStepActive: this._state.driftStepActive,
      seismicSignature: this._state.seismicSignature,
      apexStanceFactor: this._state.apexStanceFactor,
      approachDistance: Math.round(this._state.approachDistance),
      distanceToLeviathan: Math.round(this._state.distanceToLeviathan),
    });
  }

  /**
   * Deforms a multi-row BufferGeometry cloth strip (cloak or scarf) in-place each frame
   * with lightweight spring-lag & organic desert wind-wave propagation (ZERO heap allocations).
   * @param {any} cloth
   * @param {number} dt
   * @param {number} speedNorm
   * @param {number} streamYaw
   * @param {number} verticalVel
   * @param {number} phaseOffset
   * @param {number} liftScale
   */
  _deformClothStrip(cloth, dt, speedNorm, streamYaw, verticalVel, phaseOffset, liftScale) {
    const { posAttr, rows, cols, widths, length, curveDepth, rowLagZ, rowLagX } = cloth;
    const arr = posAttr.array;
    const rowStep = length / (rows - 1);

    // Subtle upward airflow when descending + horizontal billowing at 40-55 m/s, compensated for forward torso lean
    const fallLift = THREE.MathUtils.clamp(-verticalVel * 0.015, -0.05, 0.16);
    const torsoLean = Math.max(0, -this._nomad.torsoGroup.rotation.x);
    const windAngle = THREE.MathUtils.clamp(
      (0.1 + speedNorm * 0.96 + fallLift) * liftScale,
      0.08,
      1.42
    );
    const targetBackAngle = Math.max(0.08, windAngle - torsoLean * 0.68);
    const waveAmp = 0.016 + speedNorm * 0.068;
    const lateralAmp = 0.012 + speedNorm * 0.045;

    // Row 0 is pinned cleanly to the Nomad's shoulders / collar
    rowLagZ[0] = 0;
    rowLagX[0] = 0;

    let curY = 0;
    let curZ = 0;
    let curX = 0;

    for (let r = 0; r < rows; r++) {
      const v = r / (rows - 1);
      if (r > 0) {
        // Progressive wind lift + natural gravity droop near hem when slow; streams smoothly aft at high speed
        const droop = (1 - Math.min(1, speedNorm * 0.85)) * v * 0.28;
        const desiredAngle = Math.max(0.04, targetBackAngle * (0.68 + v * 0.36) - droop);
        const targetZStep = Math.sin(desiredAngle) * rowStep;
        const targetXStep = Math.sin(streamYaw) * rowStep * (0.28 + v * 0.62);

        // Lightweight spring-lag propagation down rows
        const follow = 1 - Math.exp(-(13.5 - v * 5.2) * dt);
        rowLagZ[r] += (targetZStep - rowLagZ[r]) * follow;
        rowLagX[r] += (targetXStep - rowLagX[r]) * follow;

        const dz = Math.max(0, Math.min(rowStep * 0.96, rowLagZ[r]));
        const dx = THREE.MathUtils.clamp(rowLagX[r], -rowStep * 0.52, rowStep * 0.52);
        const horizSq = dz * dz + dx * dx;
        const dy = -Math.sqrt(Math.max(0.0004, rowStep * rowStep - Math.min(rowStep * rowStep * 0.94, horizSq)));

        curX += dx;
        curY += dy;
        curZ += dz;
      }

      const w = widths[r];
      const rippleZ = Math.sin(this._clothPhase - r * 0.82 + phaseOffset) * waveAmp * v;
      const rippleX = Math.cos(this._clothPhase * 0.78 - r * 0.65 + phaseOffset) * lateralAmp * v;
      const cup = curveDepth * (1 - v * 0.42);

      for (let c = 0; c < cols; c++) {
        const u = c / (cols - 1);
        const nx = u * 2 - 1;
        // Subtle asymmetrical nomad cut on wider cloak (right side slightly higher to expose hip canteen & boots)
        const asymLift = cols >= 5 ? Math.max(0, nx) * v * 0.2 : 0;
        const edgeFlutter =
          Math.sin(this._clothPhase * 1.35 - r * 0.9 + nx * 1.4 + phaseOffset) *
          (0.01 + speedNorm * 0.03) *
          v *
          Math.abs(nx);
        const vi = (r * cols + c) * 3;
        arr[vi] = curX + nx * (w * 0.5) + rippleX;
        arr[vi + 1] = curY + asymLift + edgeFlutter * 0.42;
        arr[vi + 2] = curZ + (1 - nx * nx) * cup + rippleZ + edgeFlutter;
      }
    }

    posAttr.needsUpdate = true;
    cloth.mesh.geometry.computeVertexNormals();
  }

  /**
   * Updates both the continuous deformable desert cloak and flowing neck scarf.
   * @param {number} dt
   * @param {number} effectiveSpeed
   * @param {number} lateralSway
   * @param {number} verticalVel
   */
  _updateNomadCloth(dt, effectiveSpeed, lateralSway, verticalVel = 0) {
    const isRidingOrMount =
      this._state.leviathanState === LeviathanState.RIDING ||
      this._state.leviathanState === LeviathanState.MOUNTING;
    const speedNorm = THREE.MathUtils.clamp(effectiveSpeed / 36, 0, isRidingOrMount ? 1.35 : 0.72);
    this._clothPhase += dt * (4.4 + speedNorm * 16.5);

    const targetStreamYaw = THREE.MathUtils.clamp(-lateralSway * 0.36, -0.58, 0.58);
    this._clothStreamYaw += (targetStreamYaw - this._clothStreamYaw) * (1 - Math.exp(-6.8 * dt));

    this._deformClothStrip(
      this._nomad.cloak,
      dt,
      speedNorm,
      this._clothStreamYaw * 0.75,
      verticalVel,
      0.0,
      1.0
    );
    this._deformClothStrip(
      this._nomad.scarf,
      dt,
      speedNorm,
      this._clothStreamYaw * 1.15,
      verticalVel,
      1.1,
      1.14
    );
  }

  /**
   * Computes exact rendered ground surface height at (x, z), matching SandFloor's
   * single-source-of-truth GPU-mirrored `getDisplacedSandHeight(x, z)` (base dunes +
   * carved trenches + plowed side berms + churning bow-wall + approaching sand wave).
   * @param {number} x
   * @param {number} z
   */
  _sampleRenderedGroundY(x, z) {
    return this._state.getDisplacedSandHeight(x, z);
  }

  /**
   * Updates Nomad on-foot locomotion (Drift-Step arhythmic walk, exact millimeter ground-lock,
   * tight spine & tiered mesa collisions, landing crouch, kneeling PulseStake plant),
   * grapple vault, or dorsal riding stance with exact 2-bone surface-conforming leg IK,
   * inverse ScaleHook haul, and turned side-flank counterweight suspension. Emits `nomad:poseUpdated` for 0-lag ScaleHooks.
   * @param {number} dt
   */
  _updateNomad(dt) {
    const st = this._state.leviathanState;
    const nom = this._nomad;

    if (this._plantTimer > 0) {
      this._plantTimer = Math.max(0, this._plantTimer - dt);
    }
    if (this._staggerTimer > 0) {
      this._staggerTimer = Math.max(0, this._staggerTimer - dt);
    }
    this._landCrouch *= Math.exp(-9.5 * dt);

    if (st === LeviathanState.MOUNTING) {
      this._state.driftStepActive = false;
      this._state.apexStanceFactor *= Math.exp(-8.0 * dt);
      this._state.seismicSignature += (0.55 - this._state.seismicSignature) * (1 - Math.exp(-8 * dt));

      this._leviathan.getRiderAnchorTransform(this._vAnchorPos, this._qAnchor);
      const t = this._state.mountProgress;
      // Low, fast, aggressive diagonal whip-arc hugging the Colossus's rising flank straight onto the ridge
      const remain = Math.pow(1 - t, 2.75);
      const startDist = this._mountStartOffset.length();
      const arcHeight = THREE.MathUtils.clamp(1.25 + startDist * 0.05, 1.35, 3.25);
      const arcLift = Math.sin(t * Math.PI) * arcHeight * (1.0 - t * 0.32);
      const fwd = this._state.leviathanForward;
      this._vRight.set(fwd.z, 0, -fwd.x).normalize();
      const flankHug = Math.sin(t * Math.PI) * (1 - t) * 2.15 * this._mountSideSign;
      this._nomadPos
        .copy(this._vAnchorPos)
        .addScaledVector(this._mountStartOffset, remain)
        .addScaledVector(this._vRight, flankHug);
      this._nomadPos.y += arcLift;

      nom.root.position.copy(this._nomadPos);
      nom.root.quaternion.slerp(this._qAnchor, 1 - Math.exp(-15 * dt));
      nom.bodyGroup.scale.set(1, 1, 1);
      nom.bodyGroup.position.set(0, 0, 0);
      // Aggressive forward diagonal whip lean into the tether line (eliminates stiff vertical stilt-walking!)
      const whipPitch = -0.44 * Math.sin(t * Math.PI);
      const whipRoll = -this._mountSideSign * 0.24 * Math.sin(t * Math.PI);
      nom.bodyGroup.rotation.x += (whipPitch - nom.bodyGroup.rotation.x) * (1 - Math.exp(-14 * dt));
      nom.bodyGroup.rotation.y += (Math.PI - nom.bodyGroup.rotation.y) * (1 - Math.exp(-12 * dt));
      nom.bodyGroup.rotation.z += (whipRoll - nom.bodyGroup.rotation.z) * (1 - Math.exp(-14 * dt));
      nom.torsoGroup.position.set(0, 0.84, 0);
      nom.torsoGroup.rotation.set(-0.28, 0, 0);
      nom.contactShadow.visible = false;

      // Tight kinetic grapple tuck: arms hauled hard forward along tethers, legs tucked cleanly for ridge landing
      nom.armL.rotation.set(1.42, 0.14, -0.18);
      nom.elbowL.rotation.set(0.38, 0, 0);
      nom.armR.rotation.set(1.42, -0.14, 0.18);
      nom.elbowR.rotation.set(0.38, 0, 0);
      nom.legL.position.set(-0.118, 0.84, 0);
      nom.legR.position.set(0.118, 0.84, 0);
      nom.legL.rotation.set(0.62, 0, -0.12);
      nom.kneeL.rotation.set(-1.05, 0, 0);
      nom.ankleL.rotation.set(0.42, 0, 0.12);
      nom.legR.rotation.set(0.24, 0, 0.12);
      nom.kneeR.rotation.set(-0.82, 0, 0);
      nom.ankleR.rotation.set(0.54, 0, -0.12);

      nom.coatPanels.fl.rotation.x = 0.28;
      nom.coatPanels.fr.rotation.x = 0.28;
      nom.coatPanels.bl.rotation.x = 0.48;
      nom.coatPanels.br.rotation.x = 0.48;

      nom.handleL.visible = true;
      nom.handleR.visible = true;
      this._state.nomadSpeed = this._state.leviathanSpeed;
      this._updateNomadCloth(dt, this._state.leviathanSpeed + 12, 0, 1.4);
    } else if (st === LeviathanState.RIDING) {
      this._state.driftStepActive = false;

      // Lock Nomad root strictly to the exact 1.11R curved carapace surface anchor (0° crest -> ±48° upper-mid flank)
      this._leviathan.getRiderAnchorTransform(this._vAnchorPos, this._qAnchor);
      this._nomadPos.copy(this._vAnchorPos);
      nom.root.position.copy(this._nomadPos);
      nom.root.quaternion.copy(this._qAnchor);

      const turn = this._state.leviathanTurnInput;
      const surge = Math.min(1.4, this._state.leviathanSurgeFactor);
      const diveDepth = this._state.leviathanDiveDepth;
      const submersion = this._state.sandSubmersion;
      const airborne = this._state.leviathanAirborneFactor;
      const carveFactor = this._state.leviathanCarveFactor;
      const carveSigned = this._state.leviathanCarveSigned;
      // Inverse prying: D (+turn) pulls LEFT ScaleHook (pryLeft); A (-turn) pulls RIGHT ScaleHook (pryRight)
      const pullL = this._state.leviathanPryLeft;
      const pullR = this._state.leviathanPryRight;
      const diveBrace = Math.max(diveDepth, submersion);

      // Turn body smoothly ~71° inward toward the Leviathan's dorsal spine & taut cables during [Q] carve
      // (chest & face turn INWARD-UPWARD toward the ridge/cables, back/cloak face outward over the desert floor!)
      const carveYawDelta = -carveSigned * 1.24;
      nom.bodyGroup.scale.set(1, 1, 1);
      nom.bodyGroup.position.set(0, 0, 0);
      nom.bodyGroup.rotation.set(0, Math.PI + carveYawDelta, 0);

      // Drive shared intensity factor purely from active [Q] Power-Carve side-flank suspension
      const carveDisplayTarget = diveBrace < 0.18 ? carveFactor : 0.0;
      const carveDisplayRate = carveDisplayTarget > this._state.apexStanceFactor ? 8.5 : 5.8;
      this._state.apexStanceFactor +=
        (carveDisplayTarget - this._state.apexStanceFactor) *
        (1 - Math.exp(-carveDisplayRate * dt));
      const apexDisplay = this._state.apexStanceFactor;

      // Athletic counterweight stance: extends braced legs tautly against the 11-13.5m cables!
      const duneFlex = Math.sin(this._state.elapsedTime * 5.0) * 0.022 * (1 - diveBrace * 0.6);
      const pelvisY = THREE.MathUtils.clamp(
        0.78 - diveBrace * 0.28 - surge * 0.03 + carveFactor * 0.04 + duneFlex,
        0.48,
        0.84
      );
      const hipShiftX = -turn * 0.04 * (1 - carveFactor * 0.7);
      const hipShiftZ = diveBrace * 0.08 + carveFactor * 0.06;

      nom.torsoGroup.position.set(hipShiftX, pelvisY, hipShiftZ);
      // Forward wind-cutting brace normally; backward counterweight arch (+pitch) + shoulder turn toward cables during [Q]!
      const torsoPitch =
        -0.2 * (1 - carveFactor) -
        surge * 0.08 * (1 - carveFactor) -
        diveBrace * 0.46 +
        carveFactor * 0.22 +
        airborne * 0.06;
      const torsoYaw = (pullL - pullR) * 0.22 * (1 - carveFactor * 0.5) + carveSigned * 0.34;
      const torsoRoll = -turn * 0.04 * (1 - carveFactor);
      nom.torsoGroup.rotation.set(torsoPitch, torsoYaw, torsoRoll);
      nom.contactShadow.visible = false;

      // === EXACT SURFACE-CONFORMING 2-BONE LEG IK ON TURNED UPPER-MID FLANK (ZERO FLOATING / ANKLE TWIST!) ===
      nom.root.updateMatrixWorld(true);
      this._mInvBody.copy(nom.bodyGroup.matrixWorld).invert();
      this._qInvBody.setFromRotationMatrix(this._mInvBody);

      // Sample both boots along the rider's turned stance axis on the exact 1.11R curved carapace!
      const riderSegPos = this._state.leviathanRiderSegPos || RIDER_SEGMENT_INDEX;
      const saddleCenterAng = THREE.MathUtils.clamp(this._state.leviathanRiderRoll, -0.92, 0.92);
      const cosTurn = Math.cos(carveYawDelta);
      const sinTurn = Math.sin(carveYawDelta);
      const footHalfSpread = 0.24 - carveFactor * 0.02; // ~0.22m taut braced stance well inside 0.89m leg reach
      const dLat = (footHalfSpread * cosTurn) / 10.7;
      const dSeg = (footHalfSpread * sinTurn) / 3.75;
      const staggerSeg = 0.032 * (1 - carveFactor);

      const segL = riderSegPos + dSeg + staggerSeg;
      const segR = riderSegPos - dSeg - staggerSeg;
      const latL = saddleCenterAng + dLat - carveSigned * 0.006;
      const latR = saddleCenterAng - dLat + carveSigned * 0.006;

      const hipLX = hipShiftX - 0.125;
      const hipRX = hipShiftX + 0.125;
      nom.legL.position.set(hipLX, pelvisY, hipShiftZ);
      nom.legR.position.set(hipRX, pelvisY, hipShiftZ);

      if (this._state.sampleDorsalSurface) {
        this._state.sampleDorsalSurface(segL, latL, this._vFootLWorld, this._vNormLWorld);
        this._state.sampleDorsalSurface(segR, latR, this._vFootRWorld, this._vNormRWorld);
        // Lift contact point by exact steel boot sole half-thickness so soles stay locked flush on chitin
        this._vFootLWorld.addScaledVector(this._vNormLWorld, 0.032);
        this._vFootRWorld.addScaledVector(this._vNormRWorld, 0.032);

        this._vFootLWorld.applyMatrix4(this._mInvBody);
        this._vFootRWorld.applyMatrix4(this._mInvBody);
        this._vNormLWorld.applyQuaternion(this._qInvBody).normalize();
        this._vNormRWorld.applyQuaternion(this._qInvBody).normalize();

        // Feed exact transformed 3D boot contacts into 2-bone IK so boots stay dead-flush even when turned ~71°!
        const footLX = THREE.MathUtils.clamp(this._vFootLWorld.x, -0.58, 0.18);
        const footLY = THREE.MathUtils.clamp(this._vFootLWorld.y, -0.45, pelvisY - 0.16);
        const footLZ = THREE.MathUtils.clamp(this._vFootLWorld.z, -0.42, 0.42);

        const footRX = THREE.MathUtils.clamp(this._vFootRWorld.x, -0.18, 0.58);
        const footRY = THREE.MathUtils.clamp(this._vFootRWorld.y, -0.45, pelvisY - 0.16);
        const footRZ = THREE.MathUtils.clamp(this._vFootRWorld.z, -0.42, 0.42);

        solveTwoBoneLegIK(hipLX, pelvisY, hipShiftZ, footLX, footLY, footLZ, 0.44, 0.45, this._ikOutL);
        solveTwoBoneLegIK(hipRX, pelvisY, hipShiftZ, footRX, footRY, footRZ, 0.44, 0.45, this._ikOutR);

        nom.legL.rotation.set(this._ikOutL.hipPitch, 0, this._ikOutL.hipRoll);
        nom.kneeL.rotation.set(this._ikOutL.kneePitch, 0, 0);
        const slopeRollL = Math.atan2(-this._vNormLWorld.x, Math.max(0.2, this._vNormLWorld.y));
        const slopePitchL = Math.atan2(this._vNormLWorld.z, Math.max(0.2, this._vNormLWorld.y));
        nom.ankleL.rotation.set(
          -(this._ikOutL.hipPitch + this._ikOutL.kneePitch) + slopePitchL,
          0,
          -this._ikOutL.hipRoll + slopeRollL
        );

        nom.legR.rotation.set(this._ikOutR.hipPitch, 0, this._ikOutR.hipRoll);
        nom.kneeR.rotation.set(this._ikOutR.kneePitch, 0, 0);
        const slopeRollR = Math.atan2(-this._vNormRWorld.x, Math.max(0.2, this._vNormRWorld.y));
        const slopePitchR = Math.atan2(this._vNormRWorld.z, Math.max(0.2, this._vNormRWorld.y));
        nom.ankleR.rotation.set(
          -(this._ikOutR.hipPitch + this._ikOutR.kneePitch) + slopePitchR,
          0,
          -this._ikOutR.hipRoll + slopeRollR
        );
      }

      // Both arms extended forward-upward hauling straight along the 11-13.5m taut diagonal cables!
      const brace = diveBrace * 0.42;
      const tautReach = carveFactor * 0.46;
      const tautStraighten = carveFactor * 0.26;
      const baseArmLX = 1.06 - pullL * 0.36 * (1 - carveFactor * 0.65) - brace + tautReach;
      const baseElbowLX = Math.max(
        0.08,
        0.34 + pullL * 0.48 * (1 - carveFactor * 0.72) + brace * 0.85 - tautStraighten
      );
      const baseArmRX = 1.06 - pullR * 0.36 * (1 - carveFactor * 0.65) - brace + tautReach;
      const baseElbowRX = Math.max(
        0.08,
        0.34 + pullR * 0.48 * (1 - carveFactor * 0.72) + brace * 0.85 - tautStraighten
      );
      const armCableYaw = carveSigned * 0.56;

      nom.armL.rotation.set(
        baseArmLX,
        (0.16 + pullL * 0.12) * (1 - carveFactor) + armCableYaw,
        -0.2 * (1 - carveFactor * 0.5) - pullL * 0.12 * (1 - carveFactor)
      );
      nom.elbowL.rotation.set(baseElbowLX, 0, 0);
      nom.armR.rotation.set(
        baseArmRX,
        (-0.16 - pullR * 0.12) * (1 - carveFactor) + armCableYaw,
        0.2 * (1 - carveFactor * 0.5) + pullR * 0.12 * (1 - carveFactor)
      );
      nom.elbowR.rotation.set(baseElbowRX, 0, 0);

      // Head tracks forward-upward along the taut cable vector into the carve arc
      nom.headGroup.rotation.set(
        0.08 + surge * 0.05 - diveBrace * 0.24 - carveFactor * 0.08,
        -turn * 0.22 * (1 - carveFactor) + carveSigned * 0.46,
        0
      );

      // Split coat-tails billow aft cleanly in desert slipstream
      const windFlare = 0.36 + surge * 0.28 + apexDisplay * 0.28;
      nom.coatPanels.fl.rotation.x = 0.12 + surge * 0.14;
      nom.coatPanels.fr.rotation.x = 0.12 + surge * 0.14;
      nom.coatPanels.bl.rotation.x = windFlare + Math.sin(this._state.elapsedTime * 11) * 0.08;
      nom.coatPanels.br.rotation.x = windFlare + Math.cos(this._state.elapsedTime * 11) * 0.08;

      nom.handleL.visible = true;
      nom.handleR.visible = true;
      this._state.nomadSpeed = this._state.leviathanSpeed;
      // High seismic reading while riding the Leviathan
      const rideSeismic = Math.min(1.0, 0.55 + (this._state.leviathanSpeed / 50) * 0.45);
      this._state.seismicSignature += (rideSeismic - this._state.seismicSignature) * (1 - Math.exp(-8 * dt));
      this._updateNomadCloth(dt, this._state.leviathanSpeed + apexDisplay * 22.0, turn - carveSigned * 0.85, 0);
    } else {
      // === ON-FOOT NOMAD LOCOMOTION, ARHYTHMIC DRIFT-STEP & SOLID COLLISIONS ===
      this._state.apexStanceFactor *= Math.exp(-8.0 * dt);

      const resetBlend = 1 - Math.exp(-12 * dt);
      nom.bodyGroup.rotation.x += (0 - nom.bodyGroup.rotation.x) * resetBlend;
      nom.bodyGroup.rotation.y += (0 - nom.bodyGroup.rotation.y) * resetBlend;
      nom.bodyGroup.rotation.z += (0 - nom.bodyGroup.rotation.z) * resetBlend;
      nom.torsoGroup.position.x *= 1 - resetBlend;
      nom.torsoGroup.position.z *= 1 - resetBlend;
      nom.headGroup.rotation.x *= 1 - resetBlend;
      nom.headGroup.rotation.y *= 1 - resetBlend;
      nom.headGroup.rotation.z *= 1 - resetBlend;
      nom.legL.position.set(-0.118, 0.91, 0);
      nom.legR.position.set(0.118, 0.91, 0);
      nom.ankleL.rotation.set(0, 0, 0);
      nom.ankleR.rotation.set(0, 0, 0);

      let moveFwd = 0;
      let moveRight = 0;
      const canWalk =
        this._state.appMode === AppMode.PLAYING &&
        this._plantTimer <= 0.16 &&
        this._staggerTimer <= 0.08;
      if (canWalk) {
        if (this._input.isDown('forward')) moveFwd += 1;
        if (this._input.isDown('backward')) moveFwd -= 1;
        if (this._input.isDown('right')) moveRight += 1;
        if (this._input.isDown('left')) moveRight -= 1;
      }

      const sinY = Math.sin(this._camYaw);
      const cosY = Math.cos(this._camYaw);
      this._vFwd.set(-sinY, 0, -cosY);
      this._vRight.set(cosY, 0, -sinY);

      this._vMove.set(0, 0, 0);
      this._vMove.addScaledVector(this._vFwd, moveFwd);
      this._vMove.addScaledVector(this._vRight, moveRight);

      const moveMag = this._vMove.length();
      const sprinting = canWalk && this._input.isDown('sprint');
      if (sprinting && this._state.driftStepActive) {
        this._state.driftStepActive = false;
      }

      const driftActive = this._state.driftStepActive && this._nomadGrounded;
      let maxSpeed = sprinting ? 13.5 : 7.6;

      if (driftActive) {
        this._driftCadence.step(dt, moveMag > 0.01 && canWalk, this._driftOut);
        maxSpeed = 3.45 * this._driftOut.speedScale;
        if (this._driftOut.scuffed) {
          const nomRightX = Math.cos(this._nomadYaw);
          const nomRightZ = -Math.sin(this._nomadYaw);
          this._events.emit('nomad:driftScuff', {
            x: this._nomadPos.x + nomRightX * this._driftOut.scuffSide * 0.22,
            y: this._nomadPos.y,
            z: this._nomadPos.z + nomRightZ * this._driftOut.scuffSide * 0.22,
            side: this._driftOut.scuffSide,
            dirX: nomRightX,
            dirZ: nomRightZ,
          });
        }
      }

      if (moveMag > 0.01) {
        this._vMove.divideScalar(moveMag);
        const accel = this._nomadGrounded ? (driftActive ? 14.0 : 10.5) : 3.2;
        const blend = 1 - Math.exp(-accel * dt);
        this._nomadVel.x += (this._vMove.x * maxSpeed - this._nomadVel.x) * blend;
        this._nomadVel.z += (this._vMove.z * maxSpeed - this._nomadVel.z) * blend;

        const targetYaw = Math.atan2(-this._vMove.x, -this._vMove.z);
        let diff = targetYaw - this._nomadYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this._nomadYaw += diff * (1 - Math.exp(-11.0 * dt));
      } else if (this._nomadGrounded) {
        const drag = Math.exp(-9.5 * dt);
        this._nomadVel.x *= drag;
        this._nomadVel.z *= drag;
      }

      if (canWalk && this._nomadGrounded && this._input.consumeJustPressed('jump')) {
        this._state.driftStepActive = false;
        this._nomadVel.y = 8.4;
        this._nomadGrounded = false;
        this._squashY = 1.15;
      }

      if (!this._nomadGrounded) {
        this._nomadVel.y -= 22.0 * dt;
      }

      this._nomadPos.x += this._nomadVel.x * dt;
      this._nomadPos.y += this._nomadVel.y * dt;
      this._nomadPos.z += this._nomadVel.z * dt;

      // Tight tiered elliptical rock mesa collision + solid 48-sphere Leviathan spine collision!
      resolveTieredMesaCollision(this._nomadPos, this._nomadVel, 0.72, this._state.obstacles);
      resolveSpineCollision(
        this._nomadPos,
        this._nomadVel,
        0.78,
        this._state.leviathanColliders,
        this._spineHitOut
      );
      if (this._spineHitOut.collided && this._staggerTimer <= 0) {
        this._staggerTimer = 0.34;
        this._addTrauma(0.18);
        this._events.emit('nomad:stagger', {
          impactSpeed: this._spineHitOut.impactSpeed,
          segmentIndex: this._spineHitOut.segmentIndex,
        });
      }

      // Exact millimeter ground-lock on BOTH uphill AND downhill slopes
      const groundY = this._sampleRenderedGroundY(this._nomadPos.x, this._nomadPos.z);
      let landingSpike = 0;
      if (this._nomadGrounded) {
        this._nomadPos.y = groundY;
        this._nomadVel.y = 0;
      } else if (this._nomadPos.y <= groundY) {
        const impact = Math.abs(this._nomadVel.y);
        if (impact > 4.0) {
          this._squashY = 0.84;
          this._landCrouch = Math.min(1.0, impact / 13.0);
          landingSpike = Math.min(1.0, impact / 11.0);
          this._events.emit('nomad:landed', { impactSpeed: impact });
        }
        this._nomadPos.y = groundY;
        this._nomadVel.y = 0;
        this._nomadGrounded = true;
      }

      this._squashY += (1.0 - this._squashY) * (1 - Math.exp(-14.0 * dt));
      const invSq = 1 / Math.sqrt(Math.max(0.5, this._squashY));
      nom.bodyGroup.scale.set(invSq, this._squashY, invSq);

      const horizSpeed = Math.hypot(this._nomadVel.x, this._nomadVel.z);
      this._state.nomadSpeed = horizSpeed;

      // Update Seismic Signature telemetry (flattens < 0.08 in Drift-Step; spikes rhythmically when walking/sprinting)
      if (driftActive) {
        this._state.seismicSignature +=
          (this._driftOut.seismicLevel - this._state.seismicSignature) * (1 - Math.exp(-10 * dt));
      } else if (landingSpike > 0.1) {
        this._state.seismicSignature = Math.max(this._state.seismicSignature, landingSpike);
      } else if (this._nomadGrounded && horizSpeed > 0.4) {
        const sprintRatio = THREE.MathUtils.clamp((horizSpeed - 6.0) / 7.5, 0, 1);
        const footPulse = Math.pow(Math.abs(Math.sin(this._nomadStride)), 3.0);
        const targetSeis = 0.24 + sprintRatio * 0.24 + footPulse * (0.42 + sprintRatio * 0.34);
        this._state.seismicSignature +=
          (targetSeis - this._state.seismicSignature) * (1 - Math.exp(-14 * dt));
      } else {
        this._state.seismicSignature += (0.02 - this._state.seismicSignature) * (1 - Math.exp(-6 * dt));
      }

      // Grounded animation states (verified right-hand-rule limb signs: knee <= 0, elbow >= 0!)
      if (this._plantTimer > 0 && this._nomadGrounded) {
        const pNorm = 1 - this._plantTimer / 0.78;
        const kneel = Math.sin(Math.min(1, pNorm) * Math.PI);
        nom.bodyGroup.position.y = -kneel * 0.34;
        nom.torsoGroup.position.y = 0.91 - kneel * 0.06;
        nom.torsoGroup.rotation.set(-kneel * 0.38, 0, 0);
        nom.legL.rotation.set(kneel * 1.1, 0, -0.06);
        nom.kneeL.rotation.set(-kneel * 1.48, 0, 0);
        nom.legR.rotation.set(-kneel * 0.42, 0, 0.06);
        nom.kneeR.rotation.set(-kneel * 1.25, 0, 0);
        nom.armL.rotation.set(kneel * 1.05, 0.14, 0.08);
        nom.elbowL.rotation.set(kneel * 0.42, 0, 0);
        nom.armR.rotation.set(kneel * 1.05, -0.14, -0.08);
        nom.elbowR.rotation.set(kneel * 0.42, 0, 0);
      } else if (driftActive && (horizSpeed > 0.2 || this._driftOut.pauseActive)) {
        // Arhythmic low-profile desert Drift-Step: knees softly bent, irregular pauses + sideways boot drag!
        const phase = this._driftOut.stridePhase;
        const slide = this._driftOut.lateralSlide;
        const dip = this._driftOut.kneeDip;
        const swing = Math.sin(phase) * (this._driftOut.pauseActive ? 0.18 : 0.42);
        const dragL = slide < 0 ? Math.abs(slide) : 0;
        const dragR = slide > 0 ? Math.abs(slide) : 0;

        nom.bodyGroup.position.y = -dip * 0.24;
        nom.torsoGroup.position.y = 0.91 - dip * 0.1;
        nom.torsoGroup.rotation.set(-0.18 - dip * 0.15, -slide * 0.28 - swing * 0.14, -slide * 0.16);

        nom.legL.rotation.set(0.32 + swing - dragL * 0.22, 0, -0.08 - dragL * 0.48);
        nom.kneeL.rotation.set(-0.56 - Math.max(0, -swing) * 0.45 - dip * 0.4, 0, 0);
        nom.legR.rotation.set(0.32 - swing - dragR * 0.22, 0, 0.08 + dragR * 0.48);
        nom.kneeR.rotation.set(-0.56 - Math.max(0, swing) * 0.45 - dip * 0.4, 0, 0);

        nom.armL.rotation.set(-swing * 0.42 + 0.14, 0, -0.18 - dragL * 0.18);
        nom.elbowL.rotation.set(0.45, 0, 0);
        nom.armR.rotation.set(swing * 0.42 + 0.14, 0, 0.18 + dragR * 0.18);
        nom.elbowR.rotation.set(0.45, 0, 0);

        nom.coatPanels.fl.rotation.x = -0.14 - Math.max(0, swing) * 0.35;
        nom.coatPanels.fr.rotation.x = -0.14 - Math.max(0, -swing) * 0.35;
        nom.coatPanels.bl.rotation.x = 0.14 + dragL * 0.22;
        nom.coatPanels.br.rotation.x = 0.14 + dragR * 0.22;
      } else if (this._nomadGrounded && horizSpeed > 0.35) {
        const sprintRatio = THREE.MathUtils.clamp((horizSpeed - 6.5) / 7.0, 0, 1);
        this._nomadStride += horizSpeed * dt * (1.38 + sprintRatio * 0.16);
        const swing = Math.sin(this._nomadStride) * Math.min(0.74, horizSpeed * 0.062);
        const strideBob = Math.abs(Math.sin(this._nomadStride)) * (0.062 + sprintRatio * 0.038);
        const hipShift = Math.cos(this._nomadStride) * 0.04;
        const crouchDip = this._landCrouch * 0.22;

        nom.bodyGroup.position.y = strideBob - crouchDip;
        nom.torsoGroup.position.y = 0.91 - crouchDip * 0.35;
        nom.torsoGroup.rotation.set(
          -(0.08 + sprintRatio * 0.22 + this._landCrouch * 0.24),
          -swing * 0.18,
          hipShift
        );
        nom.legL.rotation.set(swing + this._landCrouch * 0.42, 0, 0);
        nom.kneeL.rotation.set(-Math.max(0.06, -swing * 0.92) - this._landCrouch * 0.72, 0, 0);
        nom.legR.rotation.set(-swing + this._landCrouch * 0.42, 0, 0);
        nom.kneeR.rotation.set(-Math.max(0.06, swing * 0.92) - this._landCrouch * 0.72, 0, 0);

        nom.armL.rotation.set(-swing * (0.76 + sprintRatio * 0.22), 0, -0.08);
        nom.elbowL.rotation.set(0.24 + sprintRatio * 0.42 + Math.max(0, -swing) * 0.55, 0, 0);
        nom.armR.rotation.set(swing * (0.76 + sprintRatio * 0.22), 0, 0.08);
        nom.elbowR.rotation.set(0.24 + sprintRatio * 0.42 + Math.max(0, swing) * 0.55, 0, 0);

        nom.coatPanels.fl.rotation.x = -0.08 - Math.max(0, swing) * 0.55;
        nom.coatPanels.fr.rotation.x = -0.08 - Math.max(0, -swing) * 0.55;
        nom.coatPanels.bl.rotation.x = 0.12 + Math.max(0, -swing) * 0.45 + sprintRatio * 0.18;
        nom.coatPanels.br.rotation.x = 0.12 + Math.max(0, swing) * 0.45 + sprintRatio * 0.18;
      } else if (!this._nomadGrounded) {
        // Expressive airborne leap / dismount vault pose
        const settle = 1 - Math.exp(-8 * dt);
        nom.bodyGroup.position.y *= 1 - settle;
        nom.torsoGroup.position.y += (0.91 - nom.torsoGroup.position.y) * settle;
        nom.torsoGroup.rotation.x += (-0.14 - nom.torsoGroup.rotation.x) * settle;
        nom.torsoGroup.rotation.y *= 1 - settle;
        nom.torsoGroup.rotation.z *= 1 - settle;
        nom.legL.rotation.x += (0.42 - nom.legL.rotation.x) * settle;
        nom.kneeL.rotation.x += (-0.72 - nom.kneeL.rotation.x) * settle;
        nom.legR.rotation.x += (-0.14 - nom.legR.rotation.x) * settle;
        nom.kneeR.rotation.x += (-0.44 - nom.kneeR.rotation.x) * settle;
        nom.armL.rotation.x += (0.48 - nom.armL.rotation.x) * settle;
        nom.armR.rotation.x += (0.34 - nom.armR.rotation.x) * settle;
        nom.elbowL.rotation.x += (0.45 - nom.elbowL.rotation.x) * settle;
        nom.elbowR.rotation.x += (0.45 - nom.elbowR.rotation.x) * settle;
        nom.coatPanels.fl.rotation.x = -0.22;
        nom.coatPanels.fr.rotation.x = -0.22;
        nom.coatPanels.bl.rotation.x = 0.34;
        nom.coatPanels.br.rotation.x = 0.34;
      } else {
        // Grounded idle breathing (slightly crouched if Drift-Step toggled while standing)
        const settle = 1 - Math.exp(-10 * dt);
        const breath = Math.sin(this._state.elapsedTime * 1.95) * 0.012;
        const driftIdle = driftActive ? 0.14 : 0;
        const crouchDip = this._landCrouch * 0.22 + driftIdle * 0.45;
        nom.bodyGroup.position.y = -crouchDip;
        nom.torsoGroup.position.y += (0.91 + breath - crouchDip * 0.35 - nom.torsoGroup.position.y) * settle;
        nom.torsoGroup.rotation.x += (-(this._landCrouch * 0.24 + driftIdle) - nom.torsoGroup.rotation.x) * settle;
        nom.torsoGroup.rotation.y *= 1 - settle;
        nom.torsoGroup.rotation.z *= 1 - settle;
        nom.legL.rotation.x += (this._landCrouch * 0.42 + driftIdle * 1.6 - nom.legL.rotation.x) * settle;
        nom.legL.rotation.z += (-driftIdle * 0.5 - nom.legL.rotation.z) * settle;
        nom.kneeL.rotation.x += (-(this._landCrouch * 0.85 + driftIdle * 2.8) - nom.kneeL.rotation.x) * settle;
        nom.legR.rotation.x += (this._landCrouch * 0.42 + driftIdle * 1.6 - nom.legR.rotation.x) * settle;
        nom.legR.rotation.z += (driftIdle * 0.5 - nom.legR.rotation.z) * settle;
        nom.kneeR.rotation.x += (-(this._landCrouch * 0.85 + driftIdle * 2.8) - nom.kneeR.rotation.x) * settle;
        nom.armL.rotation.x *= 1 - settle;
        nom.armL.rotation.z += (-0.06 - nom.armL.rotation.z) * settle;
        nom.elbowL.rotation.x += (0.18 - nom.elbowL.rotation.x) * settle;
        nom.armR.rotation.x *= 1 - settle;
        nom.armR.rotation.z += (0.06 - nom.armR.rotation.z) * settle;
        nom.elbowR.rotation.x += (0.18 - nom.elbowR.rotation.x) * settle;
        nom.coatPanels.fl.rotation.x = -0.06;
        nom.coatPanels.fr.rotation.x = -0.06;
        nom.coatPanels.bl.rotation.x = 0.08;
        nom.coatPanels.br.rotation.x = 0.08;
      }

      const showHooks = st === LeviathanState.BREACHING || st === LeviathanState.CRUISING;
      nom.handleL.visible = showHooks;
      nom.handleR.visible = showHooks;

      nom.root.position.copy(this._nomadPos);
      nom.root.rotation.set(0, this._nomadYaw, 0);

      nom.contactShadow.visible = true;
      const airH = Math.max(0, this._nomadPos.y - groundY);
      nom.contactShadow.position.set(0, groundY - this._nomadPos.y + 0.025, 0);
      const sScale = Math.max(0.35, 1.0 - airH * 0.08);
      nom.contactShadow.scale.setScalar(sScale);

      const nomRightX = Math.cos(this._nomadYaw);
      const nomRightZ = -Math.sin(this._nomadYaw);
      const localLateral = (this._nomadVel.x * nomRightX + this._nomadVel.z * nomRightZ) * 0.16;
      this._updateNomadCloth(dt, horizSpeed + 2.1, localLateral, this._nomadVel.y);
    }

    // Update shared GameState Nomad transforms & exact same-frame world hand sockets
    nom.root.updateMatrixWorld(true);
    nom.handL.getWorldPosition(this._state.nomadHandLeft);
    nom.handR.getWorldPosition(this._state.nomadHandRight);

    this._state.nomadPosition.copy(this._nomadPos);
    this._state.nomadVelocity.copy(this._nomadVel);
    this._state.nomadGrounded = this._nomadGrounded;
    this._state.nomadYaw = this._nomadYaw;
    this._state.nomadForward.set(-Math.sin(this._nomadYaw), 0, -Math.cos(this._nomadYaw));

    // Notify LeviathanSystem via EventBus so ScaleHook tethers attach with ZERO frame lag!
    this._events.emit('nomad:poseUpdated');
  }

  /**
   * Computes Colossus-scale riding camera pose directly from the smoothed follow anchor and
   * exact zero-lag `_camYaw`/`_camPitch`:
   * - Normal RIDING: wide majestic vantage over the 19m-wide armored back (8.8m follow, 26m look-ahead)
   * - Straight [Q]: pulls slightly back/lower to showcase the taut ~6.5m twin cables and lean-back
   * - [Q] + [A]/[D] R-Turn: Heroic Low-Flank Poster Camera sweeping low near the desert floor on
   *   the active carving flank, framing the horizontally suspended rider & 10-14m taut cables
   *   silhouetted against the towering armored wall, golden sand roostertail, and horizon sun!
   * @param {THREE.Vector3} anchor
   * @param {number} dt
   */
  _computeRidingCameraPose(anchor, dt) {
    const surge = Math.min(1.4, this._state.leviathanSurgeFactor);
    const fwd = this._state.leviathanForward;
    const turn = this._state.leviathanTurnInput;
    const airborne = this._state.leviathanAirborneFactor;
    const diveDepth = this._state.leviathanDiveDepth;
    const carveFactor = this._state.leviathanCarveFactor;
    const carveSigned = this._state.leviathanCarveSigned;

    // Crisp return behind dorsal crest with zero jelly wobble when releasing [Q] or exiting [SPACE] dive
    const smoothK = 1 - Math.exp(-(carveFactor > 0.05 ? 9.2 : 10.2) * dt);
    const targetDist =
      8.8 +
      this._camZoomBias * 1.4 +
      surge * 1.15 +
      airborne * 2.8 +
      diveDepth * 3.2 +
      carveFactor * 1.3;
    // Overhead Dive-Track elevation (+4.6m) during [SPACE] dive; low-flank 3/4 vantage during [Q] carve
    const targetHeight =
      3.1 +
      surge * 0.24 +
      airborne * 1.15 +
      diveDepth * 4.6 -
      carveFactor * 1.85;
    // Position outside the carving flank at ~28° trailing angle so rider body & legs read broadside (zero head-on foreshortening!)
    const targetLat = 0.36 - turn * 0.55 - carveSigned * 5.2;

    this._camRideDist += (targetDist - this._camRideDist) * smoothK;
    this._camRideHeight += (targetHeight - this._camRideHeight) * smoothK;
    this._camRideLat += (targetLat - this._camRideLat) * smoothK;

    const sinY = Math.sin(this._camYaw);
    const cosY = Math.cos(this._camYaw);
    const pitchLift = Math.sin(this._camPitch - 0.15) * 4.2;

    this._vRideCam.set(
      anchor.x + sinY * this._camRideDist + cosY * this._camRideLat,
      anchor.y + this._camRideHeight + pitchLift,
      anchor.z + cosY * this._camRideDist - sinY * this._camRideLat
    );

    // Pitch gently downward toward the surging bow wave, semi-submerged Nomad, and open desert/mesas ahead
    const lookFwd = 26.0 + airborne * 6.5 + diveDepth * 6.0 - carveFactor * 17.5;
    const lookLat = 0.22 - turn * 0.45 - carveSigned * 1.45;
    this._vRideTarget.set(
      anchor.x + fwd.x * lookFwd - cosY * lookLat,
      anchor.y + 1.45 + airborne * 1.6 - diveDepth * 0.35 + carveFactor * 0.45,
      anchor.z + fwd.z * lookFwd + sinY * lookLat
    );
  }

  /**
   * Advances a Vector3 using a 2nd-order critically damped spring (zero GC).
   * @param {THREE.Vector3} current
   * @param {THREE.Vector3} velocity
   * @param {THREE.Vector3} target
   * @param {number} omega Angular frequency
   * @param {number} dt
   */
  _stepSpringVec3(current, velocity, target, omega, dt) {
    const f = 1.0 + 2.0 * dt * omega;
    const oo = omega * omega;
    const hoo = dt * oo;
    const hhoo = dt * hoo;
    const detInv = 1.0 / (f + hhoo);

    const detX = f * current.x + dt * velocity.x + hhoo * target.x;
    const detY = f * current.y + dt * velocity.y + hhoo * target.y;
    const detZ = f * current.z + dt * velocity.z + hhoo * target.z;

    const detVX = velocity.x + hoo * (target.x - current.x);
    const detVY = velocity.y + hoo * (target.y - current.y);
    const detVZ = velocity.z + hoo * (target.z - current.z);

    current.set(detX * detInv, detY * detInv, detZ * detInv);
    velocity.set(detVX * detInv, detVY * detInv, detVZ * detInv);
  }

  /**
   * Crisp, non-jelly Shadow-of-the-Colossus scale camera rig:
   * - Direct ZERO-LAG native Pointer Lock mouse look (`0.0016`)
   * - High-omega critically damped follow anchor (`omega = 18..22`, ZERO rubbery wobble/overshoot)
   * - Monumental low-angle dune framing + weighted low-frequency ground tremor during APPROACHING & BREACHING
   * - Heroic Low-Flank Poster Camera during [Q]+[A]/[D] R-Turn (4°-5° cinematic roll, 73°-76° FOV swell)
   * - Smooth DISMOUNTING tracking keeping Nomad solidly framed throughout vault & sand landing
   * @param {number} dt
   */
  _updateCamera(dt) {
    if (this._state.appMode === AppMode.TITLE) {
      this._titleOrbitAngle += dt * 0.1;
      const r = 4.9;
      this._vDesiredCam.set(
        this._nomadPos.x + Math.sin(this._titleOrbitAngle) * r + 0.65,
        this._nomadPos.y + 1.82 + Math.sin(this._titleOrbitAngle * 0.7) * 0.18,
        this._nomadPos.z + Math.cos(this._titleOrbitAngle) * r
      );
      const groundAtCam = this._state.getDisplacedSandHeight(
        this._vDesiredCam.x,
        this._vDesiredCam.z
      );
      if (this._vDesiredCam.y < groundAtCam + 1.25) {
        this._vDesiredCam.y = groundAtCam + 1.25;
      }
      this._vDesiredTarget.set(
        this._nomadPos.x - 0.85,
        this._nomadPos.y + 1.5,
        this._nomadPos.z - 6.5
      );
      this._stepSpringVec3(this._camPos, this._camPosVel, this._vDesiredCam, 4.5, dt);
      this._stepSpringVec3(this._camTarget, this._camTargetVel, this._vDesiredTarget, 5.2, dt);
      this._camera.position.copy(this._camPos);
      this._camera.lookAt(this._camTarget);
      this._state.cameraPosition.copy(this._camera.position);
      this._state.cameraQuaternion.copy(this._camera.quaternion);
      return;
    }

    // Consume raw Pointer Lock mouse deltas + optional wheel zoom bias
    this._input.consumeLookDelta(this._lookDelta);
    const wheel = this._input.consumeWheelDelta();
    if (Math.abs(wheel) > 0.0001) {
      this._camZoomBias = THREE.MathUtils.clamp(this._camZoomBias + wheel, -0.65, 1.45);
    }

    const lookMag = Math.abs(this._lookDelta.x) + Math.abs(this._lookDelta.y);
    if (lookMag > 0.2) {
      this._orbitIdleTimer = 0;
    } else {
      this._orbitIdleTimer = Math.min(5.0, this._orbitIdleTimer + dt);
    }

    // Calmer, razor-sharp ZERO-LAG direct Pointer Lock mouse control (38% calmer than 0.0026)
    const lookSensitivity = 0.0016;
    this._camYaw -= this._lookDelta.x * lookSensitivity;
    this._camPitch = THREE.MathUtils.clamp(
      this._camPitch + this._lookDelta.y * lookSensitivity,
      -0.36,
      0.82
    );

    const st = this._state.leviathanState;

    // Carry follow anchor cleanly with high-speed Nomad displacement, then tighten with crisp non-jelly spring!
    this._vTmp2.subVectors(this._nomadPos, this._prevNomadPos);
    this._prevNomadPos.copy(this._nomadPos);
    if (
      st === LeviathanState.MOUNTING ||
      st === LeviathanState.RIDING ||
      st === LeviathanState.DISMOUNTING
    ) {
      const carry =
        st === LeviathanState.RIDING
          ? 0.96
          : st === LeviathanState.DISMOUNTING
          ? this._nomadGrounded
            ? 0.88
            : 0.96
          : 0.95;
      this._camAnchorPos.addScaledVector(this._vTmp2, carry);
    }
    const anchorOmega =
      st === LeviathanState.RIDING ? 20.0 : st === LeviathanState.DISMOUNTING ? 22.0 : 18.0;
    this._stepSpringVec3(this._camAnchorPos, this._camAnchorVel, this._nomadPos, anchorOmega, dt);

    // Distance-scaled monumental Colossus proximity blend (starts pulling wide from 165m -> full awe on breach!)
    let colossusTarget = 0;
    if (st === LeviathanState.BREACHING) {
      colossusTarget = 1.0;
    } else if (st === LeviathanState.APPROACHING) {
      colossusTarget = Math.pow(
        THREE.MathUtils.clamp((165.0 - this._state.approachDistance) / 148.0, 0, 1),
        1.2
      );
    }
    this._colossusCamBlend +=
      (colossusTarget - this._colossusCamBlend) * (1 - Math.exp(-3.4 * dt));

    let targetFov = 54;
    let rideMicroRumble = 0;
    let lowFreqTremor = 0;
    let footCadenceY = 0;
    let footCadenceX = 0;
    let directOrbit = true;

    if (this._mountCamHandoffTimer > 0) {
      this._mountCamHandoffTimer = Math.max(0, this._mountCamHandoffTimer - dt);
    }
    if (this._dismountCamHandoffTimer > 0) {
      this._dismountCamHandoffTimer = Math.max(0, this._dismountCamHandoffTimer - dt);
    }
    if (st === LeviathanState.DISMOUNTING) {
      this._dismountElapsed += dt;
      // Hold vault framing while airborne, then smoothly ease into exact DORMANT follow offset upon landing
      const targetDismountBlend = this._nomadGrounded ? 0.0 : 1.0;
      const blendRate = this._nomadGrounded ? 2.2 : 5.0;
      this._dismountBlend +=
        (targetDismountBlend - this._dismountBlend) * (1 - Math.exp(-blendRate * dt));
    } else if (this._dismountBlend > 0.001) {
      // Smoothly finish any remaining blend across the DISMOUNTING -> DORMANT transition (zero snap!)
      this._dismountBlend *= Math.exp(-3.5 * dt);
      if (this._dismountBlend < 0.001) this._dismountBlend = 0;
    }

    if (st === LeviathanState.MOUNTING) {
      directOrbit = false;
      const t = this._state.mountProgress;
      const fwd = this._state.leviathanForward;

      const levBackYaw = Math.atan2(-fwd.x, -fwd.z);
      let yawDiff = levBackYaw - this._camYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      this._camYaw += yawDiff * (1 - Math.exp(-8.5 * dt));
      this._camPitch += (0.14 - this._camPitch) * (1 - Math.exp(-7.5 * dt));

      this._vTmp.subVectors(this._vAnchorPos, this._nomadPos);
      const distToAnchor = this._vTmp.length();
      if (distToAnchor > 0.5) {
        this._vTmp.divideScalar(distToAnchor);
      } else {
        this._vTmp.copy(fwd);
      }
      this._vRight.crossVectors(this._vTmp, this._vUp).normalize();
      if (this._vRight.lengthSq() < 0.01) {
        this._vRight.set(1, 0, 0);
      }

      // Low, aggressive flank-hugging diagonal whip-grapple camera blending straight into Colossus RIDING
      this._vMountCam
        .copy(this._camAnchorPos)
        .addScaledVector(this._vTmp, -6.2)
        .addScaledVector(this._vRight, this._mountSideSign * 2.45);
      this._vMountCam.y = this._camAnchorPos.y + 2.05;

      this._vMountTarget.lerpVectors(this._camAnchorPos, this._vAnchorPos, 0.52);
      this._vMountTarget.y += 1.35;

      this._computeRidingCameraPose(this._camAnchorPos, dt);
      const handoffRaw = THREE.MathUtils.clamp((t - 0.42) / 0.58, 0, 1);
      const handoff = handoffRaw * handoffRaw * (3 - 2 * handoffRaw);
      this._vDesiredCam.lerpVectors(this._vMountCam, this._vRideCam, handoff);
      this._vDesiredTarget.lerpVectors(this._vMountTarget, this._vRideTarget, handoff);

      const kick = Math.sin(t * Math.PI);
      targetFov = 61 + kick * 10.5 + handoff * 2.0;
      rideMicroRumble = 0.025;
    } else if (st === LeviathanState.RIDING) {
      // Smoothly finish spring handoff during the 0.42s after latch (zero snap when entering RIDING!)
      if (this._mountCamHandoffTimer > 0 && lookMag <= 0.2) {
        directOrbit = false;
      }
      const surge = Math.min(1.4, this._state.leviathanSurgeFactor);
      const airborne = this._state.leviathanAirborneFactor;
      const boost = this._state.leviathanBreachBoost;
      const diveDepth = this._state.leviathanDiveDepth;
      const carveFactor = this._state.leviathanCarveFactor;
      const straightLean = this._state.leviathanStraightLean || 0;
      const fwd = this._state.leviathanForward;

      if (this._orbitIdleTimer > 0.95) {
        const levBackYaw = Math.atan2(-fwd.x, -fwd.z);
        let yawDiff = levBackYaw - this._camYaw;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        const alignRate = 3.8 + carveFactor * 2.6;
        this._camYaw += yawDiff * (1 - Math.exp(-alignRate * dt));
        this._camPitch += (0.14 - this._camPitch) * (1 - Math.exp(-2.8 * dt));
      }

      this._computeRidingCameraPose(this._camAnchorPos, dt);
      this._vDesiredCam.copy(this._vRideCam);
      this._vDesiredTarget.copy(this._vRideTarget);

      // Wide Colossus FOV (62-66°) swelling dramatically to 73°-76° during Heroic Low-Flank R-Turns & breaches
      targetFov = THREE.MathUtils.clamp(
        62 +
          surge * 4.5 +
          straightLean * 4.2 +
          carveFactor * 12.0 +
          airborne * 9.5 +
          boost * 3.5 -
          diveDepth * 3.0,
        57,
        76
      );

      // Weighted desert thunder rumble scaling smoothly with speed, dives, and explosive R-turns
      const speedNorm = Math.min(1.35, this._state.leviathanSpeed / 36);
      rideMicroRumble =
        speedNorm * speedNorm * 0.02 * (1.0 - airborne * 0.7) +
        diveDepth * 0.036 +
        surge * 0.014 +
        carveFactor * 0.042;
      lowFreqTremor = carveFactor * 0.062;
    } else {
      // === ON-FOOT EXPLORATION, DISMOUNT TRACKING & MONUMENTAL COLOSSUS FRAMING ===
      const colBlend = this._colossusCamBlend;
      const isDismounting = st === LeviathanState.DISMOUNTING;
      const dBlend = this._dismountBlend;

      // Smooth spring handoff out of RIDING on dismount launch (zero abrupt target snap)
      if (isDismounting && this._dismountCamHandoffTimer > 0 && lookMag <= 0.2) {
        directOrbit = false;
      }

      // Gently orbit yaw behind the Nomad to frame the Leviathan diving away into its sand crater
      // in the background WITHOUT ever pulling the camera lookAt target off the rider!
      if (isDismounting && this._orbitIdleTimer > 0.35) {
        const refX = this._hasDismountCrater
          ? this._dismountCraterPos.x
          : this._state.leviathanHeadPosition.x;
        const refZ = this._hasDismountCrater
          ? this._dismountCraterPos.z
          : this._state.leviathanHeadPosition.z;
        const toLevX = refX - this._nomadPos.x;
        const toLevZ = refZ - this._nomadPos.z;
        const toLevDist = Math.hypot(toLevX, toLevZ);
        if (toLevDist > 4.0) {
          const desiredYaw = Math.atan2(-toLevX, -toLevZ);
          let yawDiff = desiredYaw - this._camYaw;
          while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
          while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
          const yawGuideRate = this._nomadGrounded ? 1.5 * dBlend : 2.8;
          if (yawGuideRate > 0.05) {
            this._camYaw += yawDiff * (1 - Math.exp(-yawGuideRate * dt));
          }
        }
        const desiredPitch = 0.08 + dBlend * 0.06;
        this._camPitch += (desiredPitch - this._camPitch) * (1 - Math.exp(-2.6 * dt));
      }

      // Monumental Colossus scale: pull wider & lower near the dunes so the 28.5m-tall breaching giant looms overhead!
      const baseDist = 3.95 + colBlend * 1.15 + dBlend * 1.45;
      const dist = THREE.MathUtils.clamp(baseDist + this._camZoomBias, 3.0, 7.6);

      const targetLat = 0.72 + colBlend * 0.22 - dBlend * 0.24;
      this._camLateralOffset += (targetLat - this._camLateralOffset) * (1 - Math.exp(-7.5 * dt));

      const sinY = Math.sin(this._camYaw);
      const cosY = Math.cos(this._camYaw);
      const cosP = Math.cos(this._camPitch);
      const sinP = Math.sin(this._camPitch);

      const shoulderH = 1.56 - colBlend * 0.56 + dBlend * 0.1;

      // Subtle grounded cadence bob (kept crisp, never sloppy)
      const hSpeed = this._state.nomadSpeed;
      if (this._nomadGrounded && hSpeed > 0.45 && !this._state.driftStepActive) {
        const cadenceAmp = Math.min(1, hSpeed / 11.0);
        footCadenceY = Math.abs(Math.sin(this._nomadStride)) * 0.04 * cadenceAmp;
        footCadenceX = Math.cos(this._nomadStride) * 0.02 * cadenceAmp;
      } else if (this._nomadGrounded) {
        footCadenceY = Math.sin(this._state.elapsedTime * 1.85) * 0.012;
      }

      const rightX = cosY;
      const rightZ = -sinY;
      const lat = this._camLateralOffset + footCadenceX;

      this._vDesiredCam.set(
        this._camAnchorPos.x + sinY * cosP * dist + rightX * lat,
        this._camAnchorPos.y + shoulderH + sinP * dist + footCadenceY,
        this._camAnchorPos.z + cosY * cosP * dist + rightZ * lat
      );

      // Continuously lock target onto the Nomad throughout vault, landing, and DORMANT transition
      const lookAhead = 2.4 - dBlend * 0.9;
      const targetLatWeight = 0.68 - dBlend * 0.18;
      const targetYOffset = 1.22 + colBlend * 0.34 - dBlend * 0.08;
      const pitchDrop = sinP * (1.15 * (1 - dBlend * 0.55));
      this._vDesiredTarget.set(
        this._camAnchorPos.x - sinY * lookAhead + rightX * (lat * targetLatWeight),
        this._camAnchorPos.y + targetYOffset - pitchDrop + footCadenceY * 0.4,
        this._camAnchorPos.z - cosY * lookAhead + rightZ * (lat * targetLatWeight)
      );

      if (st === LeviathanState.BREACHING) {
        this._vTmp.copy(this._state.leviathanHeadPosition);
        const bias = this._orbitIdleTimer > 0.4 ? 0.28 : 0.09;
        this._vDesiredTarget.lerp(this._vTmp, bias);
        targetFov = 65;
        lowFreqTremor = 0.18;
      } else if (st === LeviathanState.APPROACHING) {
        this._vTmp.copy(this._state.wakePosition);
        this._vTmp.y += 7.5;
        const bias = this._orbitIdleTimer > 0.4 ? 0.2 : 0.07;
        this._vDesiredTarget.lerp(this._vTmp, bias);
        targetFov = 54 + colBlend * 7.5;
        lowFreqTremor = colBlend * 0.13;
      } else {
        const sprintNorm = THREE.MathUtils.clamp((hSpeed - 6.5) / 7.0, 0, 1);
        targetFov = 54 + sprintNorm * 4.2 + dBlend * 4.0;
      }
    }

    // True displaced-sand camera clearance: sample BOTH camera position AND midpoint to anchor
    // against live GPU-mirrored berms (+5.15m), bow-wall (+6.4m), and waves so camera NEVER clips under sand!
    const camGroundAtCam = this._state.getDisplacedSandHeight(
      this._vDesiredCam.x,
      this._vDesiredCam.z
    );
    const camGroundAtMid = this._state.getDisplacedSandHeight(
      (this._vDesiredCam.x + this._camAnchorPos.x) * 0.5,
      (this._vDesiredCam.z + this._camAnchorPos.z) * 0.5
    );
    const camGround = Math.max(camGroundAtCam, camGroundAtMid);
    const isDiveActive = st === LeviathanState.RIDING && this._state.leviathanDiveDepth > 0.08;
    const minClearance = isDiveActive
      ? 1.65
      : st === LeviathanState.RIDING && this._state.leviathanCarveFactor > 0.12
      ? 1.45
      : 1.15;
    if (this._vDesiredCam.y < camGround + minClearance) {
      this._vDesiredCam.y = camGround + minClearance;
    }

    if (directOrbit) {
      // Zero-lag direct application: mouse look is 100% crisp with ZERO jelly overshoot!
      this._camPos.copy(this._vDesiredCam);
      this._camTarget.copy(this._vDesiredTarget);
      this._camPosVel.set(0, 0, 0);
      this._camTargetVel.set(0, 0, 0);
    } else {
      // Carry spring camera cleanly along rapid dismount vault so handoff never falls behind the Nomad
      if (st === LeviathanState.DISMOUNTING) {
        this._camPos.addScaledVector(this._vTmp2, 0.94);
        this._camTarget.addScaledVector(this._vTmp2, 0.94);
      }
      // Smooth high-omega critically damped handoff during MOUNTING grapple & DISMOUNT launch
      const posOmega = st === LeviathanState.DISMOUNTING ? 18.0 : 17.5;
      const tgtOmega = st === LeviathanState.DISMOUNTING ? 22.0 : 20.0;
      this._stepSpringVec3(this._camPos, this._camPosVel, this._vDesiredCam, posOmega, dt);
      this._stepSpringVec3(this._camTarget, this._camTargetVel, this._vDesiredTarget, tgtOmega, dt);
    }

    // Advance tightly damped Colossus camera weight (critically damped vertical dip + crisp FOV punch, 0 wobble)
    const dipOmega = 15.0;
    const dipF = 1.0 + 2.0 * dt * dipOmega;
    const dipHoo = dt * dipOmega * dipOmega;
    const dipInv = 1.0 / (dipF + dt * dipHoo);
    const nextDip = (dipF * this._camDipOffset + dt * this._camDipVel) * dipInv;
    const nextDipVel = (this._camDipVel - dipHoo * this._camDipOffset) * dipInv;
    if (Math.abs(nextDip) < 0.0002 && Math.abs(nextDipVel) < 0.002) {
      this._camDipOffset = 0;
      this._camDipVel = 0;
    } else {
      this._camDipOffset = THREE.MathUtils.clamp(nextDip, -0.55, 0.2);
      this._camDipVel = nextDipVel;
    }

    this._camFovPunch *= Math.exp(-9.5 * dt);
    if (this._camFovPunch < 0.02) this._camFovPunch = 0;
    const effectiveTargetFov = Math.min(80.0, targetFov + this._camFovPunch);

    if (Math.abs(effectiveTargetFov - this._camFov) > 0.05) {
      const fovRate = this._camFovPunch > 0.2 ? 12.0 : 6.5;
      this._camFov += (effectiveTargetFov - this._camFov) * (1 - Math.exp(-fovRate * dt));
      this._camera.fov = this._camFov;
      this._camera.updateProjectionMatrix();
    }

    // Dynamic cinematic banking roll: ~1.8° on normal turns -> 4°-5° (up to ~0.085 rad) during Heroic Low-Flank R-Turns
    const targetCamRoll =
      st === LeviathanState.RIDING
        ? -this._state.leviathanTurnInput * 0.028 - this._state.leviathanCarveSigned * 0.058
        : 0;
    this._camRoll += (targetCamRoll - this._camRoll) * (1 - Math.exp(-7.2 * dt));

    this._trauma = Math.max(0, this._trauma - dt * 1.45);
    const shake = this._trauma * this._trauma;
    const t = this._state.elapsedTime * 34.0;
    const lowT = this._state.elapsedTime;
    const tremorX = lowFreqTremor > 0.001 ? Math.sin(lowT * 7.6) * lowFreqTremor * 0.65 : 0;
    const tremorY = lowFreqTremor > 0.001 ? Math.cos(lowT * 11.2) * lowFreqTremor : 0;
    const shakeX = Math.sin(t * 1.13) * (shake * 0.72 + rideMicroRumble) + tremorX;
    const shakeY = Math.cos(t * 1.47) * (shake * 0.58 + rideMicroRumble * 0.8) + tremorY;

    const finalCamX = this._camPos.x + shakeX;
    const finalCamZ = this._camPos.z;
    const finalGroundAtCam = this._state.getDisplacedSandHeight(finalCamX, finalCamZ);
    const finalGroundAtMid = this._state.getDisplacedSandHeight(
      (finalCamX + this._camAnchorPos.x) * 0.5,
      (finalCamZ + this._camAnchorPos.z) * 0.5
    );
    const finalFloor = Math.max(finalGroundAtCam, finalGroundAtMid) + (isDiveActive ? 1.65 : 1.15);
    const finalCamY = Math.max(finalFloor, this._camPos.y + shakeY + this._camDipOffset);

    this._camera.position.set(finalCamX, finalCamY, finalCamZ);
    this._camera.lookAt(this._camTarget);
    if (Math.abs(this._camRoll) > 0.0004) {
      this._camera.rotateZ(this._camRoll);
    }
    this._state.cameraPosition.copy(this._camera.position);
    this._state.cameraQuaternion.copy(this._camera.quaternion);
  }

  /**
   * Keeps the tight 80m directional sun shadow frustum centered on Nomad,
   * snapped to exact light-space texel increments to prevent shadow swimming (zero GC).
   */
  _updateLightingFocus() {
    const focus = this._state.focusPosition;
    focus.copy(this._nomadPos);

    const texelSize = (this._shadowExtent * 2) / this._shadowMapSize;
    const projRight = Math.round(focus.dot(this._sunRight) / texelSize) * texelSize;
    const projUp = Math.round(focus.dot(this._sunUp) / texelSize) * texelSize;
    const projDir = focus.dot(this._sunDir);

    this._vSunSnap
      .set(0, 0, 0)
      .addScaledVector(this._sunRight, projRight)
      .addScaledVector(this._sunUp, projUp)
      .addScaledVector(this._sunDir, projDir);

    this._sunLight.target.position.copy(this._vSunSnap);
    this._sunLight.position
      .copy(this._vSunSnap)
      .addScaledVector(this._sunDir, 130);
  }

  /**
   * Lightweight dynamic resolution governor on real GPUs to guarantee locked 59-60 FPS
   * in fullscreen even on integrated laptops.
   * @param {number} fps
   */
  _updateAdaptivePixelRatio(fps) {
    if (this._isSoftwareGl || !this._renderer) return;
    if (fps < 54) {
      this._lowFpsStreak++;
      this._highFpsStreak = 0;
      if (this._lowFpsStreak >= 1 && this._currentDpr > 0.85) {
        const step = fps < 42 ? 0.15 : 0.1;
        this._currentDpr = Math.max(0.85, Number((this._currentDpr - step).toFixed(2)));
        this._renderer.setPixelRatio(this._currentDpr);
        this._lowFpsStreak = 0;
      }
    } else if (fps >= 59) {
      this._highFpsStreak++;
      this._lowFpsStreak = 0;
      if (this._highFpsStreak >= 8 && this._currentDpr < this._maxDpr) {
        this._currentDpr = Math.min(this._maxDpr, Number((this._currentDpr + 0.05).toFixed(2)));
        this._renderer.setPixelRatio(this._currentDpr);
        this._highFpsStreak = 0;
      }
    } else {
      this._lowFpsStreak = 0;
    }
  }

  /**
   * Schedules next frame on software WebGL via fenceSync + pause so headless Chromium never stalls.
   * @param {() => void} cb
   */
  _afterDraw(cb) {
    const gl = this._renderer.getContext();
    const isWebGL2 =
      typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
    if (!isWebGL2 || typeof gl.fenceSync !== 'function') {
      this._frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this._disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this._frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this._frameId = window.setTimeout(cb, 80);
      }
    };
    this._frameId = window.setTimeout(poll, 5);
  }

  _tick() {
    if (this._disposed) return;

    const rawDt = this._clock.getDelta();
    const dt = Math.min(rawDt, 0.05);

    this._fpsFrames++;
    this._fpsAccum += Math.max(0.0001, rawDt);
    if (this._fpsAccum >= 0.45) {
      this._state.fps = this._fpsFrames / this._fpsAccum;
      this._updateAdaptivePixelRatio(this._state.fps);
      this._fpsFrames = 0;
      this._fpsAccum = 0;
    }

    this._state.pointerLocked = this._input.isPointerLocked();
    this._processActionInputs();

    if (this._state.appMode !== AppMode.PAUSED) {
      this._stepSimulation(dt);
    }

    this._audio.update(dt);
    this._input.endFrame();

    this._hudTimer += dt;
    this._emitHud(false);

    this._renderer.render(this._scene, this._camera);

    if (this._isSoftwareGl) {
      this._afterDraw(this._tick);
    } else {
      this._frameId = window.requestAnimationFrame(this._tick);
    }
  }

  _processActionInputs() {
    if (this._state.appMode === AppMode.TITLE) {
      if (
        this._input.consumeJustPressed('confirm') ||
        this._input.consumeJustPressed('jump')
      ) {
        this.start();
      }
      return;
    }

    if (this._state.appMode === AppMode.PLAYING) {
      // KeyP opens Pause modal; ESC releases Pointer Lock cleanly so player sees "Click to Resume Control"
      if (this._input.consumeJustPressed('pause')) {
        this.pause();
      } else if (this._input.consumeJustPressed('escape')) {
        if (this._input.isPointerLocked()) {
          this._input.exitPointerLock();
        }
      } else if (this._input.consumeJustPressed('mute')) {
        this.toggleMute();
      } else if (this._input.consumeJustPressed('reset')) {
        this.reset();
      } else {
        if (this._input.consumeJustPressed('driftStep')) {
          const onFoot =
            this._state.leviathanState !== LeviathanState.RIDING &&
            this._state.leviathanState !== LeviathanState.MOUNTING;
          if (onFoot) {
            this._state.driftStepActive = !this._state.driftStepActive;
            if (this._state.driftStepActive) {
              this._driftCadence.reset();
            }
          }
        }
        if (this._input.consumeJustPressed('stake')) {
          this._events.emit('input:plantStake');
        }
        const hookTapped = this._input.consumeJustPressed('hook');
        const hookHoldMount =
          this._state.canMount &&
          this._input.isDown('hook') &&
          this._input.isDown('jump');
        if (hookTapped || hookHoldMount) {
          this._events.emit('input:toggleHook');
        }
      }
      return;
    }

    if (this._state.appMode === AppMode.PAUSED) {
      if (
        this._input.consumeJustPressed('pause') ||
        this._input.consumeJustPressed('escape')
      ) {
        this.resume();
      } else if (this._input.consumeJustPressed('mute')) {
        this.toggleMute();
      } else if (this._input.consumeJustPressed('reset')) {
        this.reset();
      }
    }
  }

  /**
   * Advances simulation subsystems by dt seconds.
   * @param {number} dt
   */
  _stepSimulation(dt) {
    this._state.elapsedTime += dt;
    this._state.pointerLocked = this._input.isPointerLocked();

    let simDt = dt;
    if (this._hitstopTimer > 0) {
      this._hitstopTimer = Math.max(0, this._hitstopTimer - dt);
      simDt = 0;
    }

    let steer = 0;
    let throttle = 0;
    const isPlaying = this._state.appMode === AppMode.PLAYING;
    const isRiding = this._state.leviathanState === LeviathanState.RIDING;
    if (isPlaying) {
      if (this._input.isDown('left')) steer -= 1;
      if (this._input.isDown('right')) steer += 1;
      if (this._input.isDown('forward')) throttle += 1;
      if (this._input.isDown('backward')) throttle -= 1;
    }
    this._controlInput.steerInput = steer;
    this._controlInput.throttle = throttle;
    this._controlInput.surge = isPlaying && this._input.isDown('sprint');
    this._controlInput.brake = throttle < 0;
    this._controlInput.diveHeld = isPlaying && isRiding && this._input.isDown('jump');
    this._controlInput.diveTapped =
      isPlaying && isRiding && this._input.consumeJustPressed('jump');
    this._controlInput.powerCarve = isPlaying && isRiding && this._input.isDown('apexStance');

    if (simDt > 0) {
      this._leviathan.update(simDt, this._controlInput);
      this._updateNomad(simDt);
      this._updateLightingFocus();
      this._sandFloor.update(simDt);
    }
    this._updateCamera(dt);
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;
    window.cancelAnimationFrame(this._frameId);
    window.clearTimeout(this._frameId);
    window.removeEventListener('resize', this._onResize);

    this._sandFloor.dispose();
    this._leviathan.dispose();
    this._audio.dispose();
    this._nomad?.dispose();
    this._input?.dispose();
    this._events.clear();
    this._envRT?.dispose();

    if (this._renderer) {
      this._renderer.domElement.removeEventListener('webglcontextlost', this._onContextLost);
      this._renderer.dispose();
      this._renderer.domElement.remove();
    }
    delete window.__LEVIATHAN_GYM__;
  }
}
