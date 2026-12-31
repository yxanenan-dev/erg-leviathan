import * as THREE from 'three';

/**
 * Canonical Leviathan gameplay states.
 */
export const LeviathanState = Object.freeze({
  DORMANT: 'DORMANT',
  SUMMONING: 'SUMMONING',
  APPROACHING: 'APPROACHING',
  BREACHING: 'BREACHING',
  CRUISING: 'CRUISING',
  MOUNTING: 'MOUNTING',
  RIDING: 'RIDING',
  DISMOUNTING: 'DISMOUNTING',
});

/**
 * Application shell states mirrored to document.body.dataset.state.
 */
export const AppMode = Object.freeze({
  TITLE: 'title',
  PLAYING: 'playing',
  PAUSED: 'paused',
});

export const FURROW_TRAIL_COUNT = 16;
export const PLOW_TRAIL_COUNT = 48;
export const LEVIATHAN_SEGMENT_COUNT = 54;

/**
 * Shared read-only-by-convention state registry so modules never import
 * sibling modules directly. Each module updates only its owned fields.
 */
export class GameState {
  constructor() {
    /** @type {'title' | 'playing' | 'paused'} */
    this.appMode = AppMode.TITLE;

    /** @type {boolean} */
    this.muted = false;

    /** @type {boolean} */
    this.pointerLocked = false;

    /** @type {number} 0 clear air -> 1 deeply submerged beneath fluid dune sand */
    this.sandSubmersion = 0;

    /** @type {number} */
    this.elapsedTime = 0;

    /** @type {number} */
    this.fps = 60;

    // Terrain interface registered by SandFloor
    /** @type {(x: number, z: number) => number} */
    this.getSandHeight = () => 0;
    /** @type {(x: number, z: number, out: THREE.Vector3) => THREE.Vector3} */
    this.getSandNormal = (_x, _z, out) => out.set(0, 1, 0);
    /** @type {(x: number, z: number) => number} */
    this.getDisplacedSandHeight = (x, z) => this.getSandHeight(x, z);

    // Solid mesa obstacle descriptors published by SandFloor (zero module coupling)
    /** @type {Array<{ x: number, z: number, radius: number, rx?: number, rz?: number, yaw?: number, height?: number }>} */
    this.obstacles = [];

    // Focus point & camera transform for desert mesh, foreground sand VFX & shadow frustum tracking
    this.focusPosition = new THREE.Vector3(0, 0, 0);
    this.cameraPosition = new THREE.Vector3(0, 3.2, 18);
    this.cameraQuaternion = new THREE.Quaternion();

    // Nomad (player) shared state
    this.nomadPosition = new THREE.Vector3(0, 0, 0);
    this.nomadVelocity = new THREE.Vector3(0, 0, 0);
    this.nomadForward = new THREE.Vector3(0, 0, -1);
    this.nomadSpeed = 0;
    this.nomadYaw = 0;
    this.nomadGrounded = true;
    this.nomadHandLeft = new THREE.Vector3(0, 1.3, 0);
    this.nomadHandRight = new THREE.Vector3(0, 1.3, 0);
    this.driftStepActive = false;
    this.seismicSignature = 0; // 0..1 ground vibration signature (flattens during Drift-Step)
    this.apexStanceFactor = 0; // 0..1 Power-Carve R-Turn flank suspension intensity while riding
    /** @type {'IDLE' | 'WALK' | 'SPRINT' | 'DRIFT_STEP' | 'JUMP' | 'SLIDE' | 'PLANT_STAKE' | 'RETRIEVE_STAKE'} */
    this.nomadState = 'IDLE';
    this.nomadSliding = false;
    this.nomadSlideIntensity = 0;
    this.nomadSlopeAngle = 0;
    /** @type {'BACK_MOUNTED' | 'IN_HAND' | 'PLANTED_IN_WORLD'} */
    this.pulseStakeState = 'BACK_MOUNTED';
    /** @type {'BELT_STOWED' | 'DUAL_HAND_READY'} */
    this.scaleHooksState = 'BELT_STOWED';
    /** @type {'THIRD_PERSON' | 'INSPECT'} */
    this.cameraMode = 'THIRD_PERSON';
    this.windDirection = new THREE.Vector3(0.76, 0.0, 0.65).normalize();
    this.windStrength = 1.0;

    // Leviathan shared state
    /** @type {string} */
    this.leviathanState = LeviathanState.DORMANT;
    this.leviathanHeadPosition = new THREE.Vector3(0, -30, -250);
    this.leviathanForward = new THREE.Vector3(0, 0, 1);
    this.leviathanSpeed = 0;
    this.leviathanTurnInput = 0;
    this.leviathanSurgeFactor = 0;
    this.leviathanPryLeft = 0;
    this.leviathanPryRight = 0;
    /** @type {'NONE' | 'DIVING' | 'BREACHING'} */
    this.leviathanDivePhase = 'NONE';
    this.leviathanDiveCharge = 0;
    this.leviathanDiveDepth = 0; // 0 surface -> 1 deeply submerged during active dive
    this.leviathanAirborneFactor = 0; // 0 surface -> 1 peak airborne porpoise breach
    this.leviathanBreachBoost = 0; // 0..1 temporary speed burst after re-entry slam
    this.leviathanRiderRoll = 0; // current dorsal/flank saddle angle in radians (up to ±85°)
    this.leviathanRiderSegPos = 6.22; // continuous axial spine index for dynamic 3.8m -> 14m tether payout
    this.leviathanCarveFactor = 0; // 0..1 active Power-Carve R-Turn flank suspension intensity
    this.leviathanCarveSigned = 0; // -1..+1 signed Power-Carve (+ = right turn / left outer flank)
    this.leviathanStraightLean = 0; // kept for telemetry compatibility (0 when side-flank swing active)

    // Subterranean wake tsunami descriptor (consumed by SandFloor GPU vertex shader without coupling)
    this.wakeActive = false;
    this.wakePosition = new THREE.Vector3(0, 0, 0);
    this.wakeRadius = 34;
    this.wakeAmplitude = 0;

    // Pre-allocated 48-slot GPU sand-plowing trail buffer: vec4(worldX, worldZ, bodyRadius, strength 0..1)
    // Populated by LeviathanSystem and consumed directly by SandFloor's GPU vertex/fragment shader (0 GC!)
    this.plowTrailActive = false;
    /** @type {THREE.Vector4[]} */
    this.plowTrailPosRad = Array.from(
      { length: PLOW_TRAIL_COUNT },
      () => new THREE.Vector4(0, 0, 10.0, 0)
    );
    // Live plowing bow-wall descriptor: vec4(bowWorldX, bowWorldZ, bodyRadius, plowIntensity 0..1.5)
    this.plowHead = new THREE.Vector4(0, 0, 9.6, 0);
    // Live plowing heading & dive descriptor: vec4(dirX, dirZ, speedNorm, isDiving 0..1)
    this.plowDir = new THREE.Vector4(0, 1, 0, 0);

    // Legacy furrow trail alias kept zero-allocated for backward compatibility
    this.furrowActive = false;
    /** @type {THREE.Vector4[]} */
    this.furrowPoints = Array.from(
      { length: FURROW_TRAIL_COUNT },
      () => new THREE.Vector4(0, 0, 0, 11.5)
    );

    // PulseStake shared state
    this.pulseStakeActive = false;
    this.pulseStakePosition = new THREE.Vector3(0, 0, 0);

    // Interaction / Mounting status
    this.distanceToLeviathan = Infinity;
    this.closestFlankPosition = new THREE.Vector3(0, 0, 0);
    this.canMount = false;
    this.mountProgress = 0;
    this.approachDistance = 250;

    // Riding anchor transform & exact curved dorsal surface solver registered by LeviathanSystem (zero coupling, zero GC)
    this.riderAnchorPosition = new THREE.Vector3(0, 0, 0);
    this.riderAnchorQuaternion = new THREE.Quaternion();
    /** @type {((ringIdx: number, lateralAngle: number, outPos: THREE.Vector3, outNormal: THREE.Vector3) => boolean) | null} */
    this.sampleDorsalSurface = null;

    // Pre-allocated 54-sphere Leviathan spine collision chain populated by LeviathanSystem (zero coupling, zero GC)
    /** @type {Array<{ x: number, y: number, z: number, radius: number, active: boolean }>} */
    this.leviathanColliders = Array.from({ length: LEVIATHAN_SEGMENT_COUNT }, () => ({
      x: 0,
      y: -100,
      z: 0,
      radius: 0,
      active: false,
    }));
  }

  /**
   * Returns the primary displayed speed (Nomad speed on foot, Leviathan speed when riding).
   * @returns {number}
   */
  getDisplaySpeed() {
    if (
      this.leviathanState === LeviathanState.RIDING ||
      this.leviathanState === LeviathanState.MOUNTING
    ) {
      return this.leviathanSpeed;
    }
    return this.nomadSpeed;
  }
}
