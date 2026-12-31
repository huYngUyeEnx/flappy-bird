// ============================================================================
// BeastRush (Linh Thú Tốc Chiến) — Strict TypeScript Contracts (0 `any`)
// ============================================================================

export type BiomeId =
  | "FOREST_HILLS"
  | "CHASM_JUMP"
  | "SAKURA_TUNNEL"
  | "OCEAN_BRIDGE";

export type GraphicsQuality = "low" | "medium" | "high";

export type RacePhase = "TITLE" | "COUNTDOWN" | "RACING" | "FINISHED";

export type EvolutionStage = 1 | 2;

export type BeastAnimState = "IDLE" | "RUN" | "JUMP" | "SKILL" | "ULTIMATE";

export type UltimatePhase = "NONE" | "WINDUP" | "ACTIVE";

export type BeastModelSlot =
  | "wolf"
  | "phoenix"
  | "duc_anh"
  | "duc_quang"
  | "duy_dat";

export type PlayableBeastId = BeastModelSlot;

export type BeastLocomotion = "GROUND" | "AIR";

export interface PlayableBeastSpec {
  id: PlayableBeastId;
  name: string;
  speciesLabel: string;
  locomotion: BeastLocomotion;
  tagline: string;
  titleStage1: string;
  titleStage2: string;
  colorHex: number;
  accentHex: number;
  rimHex: number;
  modelSlot: BeastModelSlot;
  badgeColorClass: string;
  /** Visual profile bars (1..100) for showcase display */
  stats: {
    speed: number;
    agility: number;
    surge: number;
  };
}

export type ObstacleKind = "BOULDER" | "LOG" | "BARRIER";

export interface SplineSample {
  s: number;
  x: number;
  y: number;
  z: number;
  /** Unit forward tangent along the spline */
  tx: number;
  ty: number;
  tz: number;
  /** Unit horizontal right vector perpendicular to forward */
  rx: number;
  ry: number;
  rz: number;
  /** Unit up normal */
  ux: number;
  uy: number;
  uz: number;
  /** Signed horizontal curvature (rad/m) for banking & camera look-ahead */
  curvature: number;
  biome: BiomeId;
}

export interface TrackGap {
  id: string;
  rampStartS: number;
  rampEndS: number;
  gapStartS: number;
  gapEndS: number;
  rampHeight: number;
  launchVy: number;
  recoverS: number;
}

export interface TrackObstacle {
  id: string;
  s: number;
  u: number;
  width: number;
  height: number;
  length: number;
  kind: ObstacleKind;
  biome: BiomeId;
  /** Bitmask of racers who smashed through this obstacle during Ultimate */
  smashedMask: number;
}

export interface EnergyOrb {
  id: string;
  s: number;
  u: number;
  yOffset: number;
  biome: BiomeId;
  /** Bit 0 = player (controls visual visibility); bits 1..5 = AI rivals */
  collectedMask: number;
}

export interface BoostRing {
  id: string;
  s: number;
  u: number;
  yOffset: number;
  radius: number;
  biome: BiomeId;
  /** Bitmask preventing double-trigger per racer */
  triggeredMask: number;
}

export interface TrackData {
  length: number;
  sampleStep: number;
  samples: readonly SplineSample[];
  gaps: readonly TrackGap[];
  obstacles: TrackObstacle[];
  orbs: EnergyOrb[];
  rings: BoostRing[];
}

export interface RacerState {
  index: number;
  id: string;
  name: string;
  titleStage1: string;
  titleStage2: string;
  isPlayer: boolean;
  colorHex: number;
  accentHex: number;
  rimHex: number;
  modelSlot: BeastModelSlot;

  // Spline-local kinematics
  s: number;
  u: number;
  y: number;
  vy: number;
  /** Forward speed in m/s (1 m/s = 3.6 km/h) */
  speed: number;
  lateralVel: number;
  bankAngle: number;
  pitchAngle: number;
  grounded: boolean;
  coyoteTimer: number;
  jumpBufferTimer: number;

  // Evolution & Skills
  evolutionStage: EvolutionStage;
  evolutionEnergy: number;
  evolutionFlashTimer: number;
  skill1Cooldown: number;
  skill1ActiveTimer: number;
  ultCharge: number; // 0..100
  ultPhase: UltimatePhase;
  ultTimer: number;
  ringBoostTimer: number;
  stumbleTimer: number;
  recoverTimer: number;
  invulnTimer: number;

  // Visual animation state driven purely by engine kinematics
  animState: BeastAnimState;
  stridePhase: number;
  scale: number;

  // Race progress
  biome: BiomeId;
  rank: number;
  finished: boolean;
  finishTime: number | null;

  // Pure seeded AI fields (unused for player)
  aiTargetU: number;
  aiLaneTimer: number;
  aiPaceFactor: number;
  aiSkillTimer: number;
  aiJumpCooldown: number;
}

export interface RaceInput {
  /** -1 = left, 0 = straight, +1 = right */
  steer: -1 | 0 | 1;
  jumpPressed: boolean;
  skill1Pressed: boolean;
  ultPressed: boolean;
}

export type RaceEvent =
  | { type: "COUNTDOWN_TICK"; value: number }
  | { type: "RACE_START" }
  | { type: "JUMP"; racerIndex: number; isRampBoost: boolean }
  | { type: "LAND"; racerIndex: number; impactVy: number }
  | { type: "ORB_COLLECT"; racerIndex: number; s: number; u: number; y: number }
  | { type: "RING_BOOST"; racerIndex: number; s: number; u: number; y: number }
  | { type: "EVOLVE"; racerIndex: number; stage: EvolutionStage }
  | { type: "SKILL_DASH"; racerIndex: number }
  | { type: "RIVAL_PUSH"; victimIndex: number; dir: -1 | 1 }
  | { type: "ULT_WINDUP"; racerIndex: number }
  | { type: "ULT_BURST"; racerIndex: number }
  | { type: "OBSTACLE_HIT"; racerIndex: number; obstacleId: string }
  | { type: "OBSTACLE_SMASH"; racerIndex: number; obstacleId: string; s: number; u: number; y: number }
  | { type: "CHASM_RECOVER"; racerIndex: number }
  | { type: "BIOME_CHANGE"; biome: BiomeId }
  | { type: "FINISH"; racerIndex: number; rank: number; finishTime: number };

export interface RaceState {
  seed: number;
  rngState: number;
  phase: RacePhase;
  countdownTimer: number;
  lastCountdownDigit: number;
  raceTime: number;
  bestTimeSeconds: number | null;
  isNewRecord: boolean;
  track: TrackData;
  racers: RacerState[];
  cameraShake: number;
}

export interface RaceStepResult {
  state: RaceState;
  events: RaceEvent[];
}

export interface RacerStandingsRow {
  index: number;
  id: string;
  name: string;
  isPlayer: boolean;
  rank: number;
  progress: number; // 0..1
  evolutionStage: EvolutionStage;
  finished: boolean;
  finishTime: number | null;
  colorHex: number;
}

export interface RaceHudSnapshot {
  phase: RacePhase;
  countdownDigit: number;
  raceTime: number;
  bestTimeSeconds: number | null;
  isNewRecord: boolean;

  // Player telemetry
  speedKmh: number;
  distanceM: number;
  trackLengthM: number;
  rank: number;
  totalRacers: number;
  biome: BiomeId;
  biomeLabel: string;

  // Evolution & Skills
  beastName: string;
  evolutionStage: EvolutionStage;
  evolutionEnergy: number;
  evolutionTarget: number;
  skill1Cooldown: number;
  skill1MaxCooldown: number;
  skill1Active: boolean;
  ultCharge: number; // 0..100
  ultPhase: UltimatePhase;
  ultTimer: number;
  ultDuration: number;

  // Progress bar dots & final leaderboard
  standings: RacerStandingsRow[];
  externalAssetsActive: boolean;
}

export interface BeastRushSettings {
  selectedBeastId: PlayableBeastId;
  graphicsQuality: GraphicsQuality;
  muted: boolean;
  volume: number;
}

// ============================================================================
// Plug-and-Play External `.glb` Configuration Contracts
// ============================================================================

export interface BeastClipAliases {
  run: readonly string[];
  walk: readonly string[];
  idle: readonly string[];
  creep: readonly string[];
  jump: readonly string[];
  skill: readonly string[];
}

export interface BeastPbrTextureSet {
  map: string;
  normalMap?: string;
  roughnessMap?: string;
  metalnessMap?: string;
}

export interface BeastSlotAssetConfig {
  url: string;
  /** Optional external PBR textures (auto-attached to FBX/GLB meshes as MeshStandardMaterial) */
  pbrTextures?: BeastPbrTextureSet;
  /** Y-axis rotation compensation in radians if source model faces -Z or ±X instead of +Z */
  yawOffsetRad: number;
  /** Target nose-to-tail length in meters after automatic Box3 normalization */
  targetLength: number;
  /** Target shoulder/head height in meters (feet automatically grounded to y = 0) */
  targetHeight: number;
  /** Base vertical hover offset in meters (0 for ground runners, >0 for flying birds/dragons) */
  hoverHeight: number;
  /** Optional fine-tune manual ground contact offset in meters (default 0; e.g. -0.04 to sink slightly) */
  groundOffsetY?: number;
  /** Animation playback speed multiplier at Stage 1 base cruise */
  runClipSpeedScale: number;
  clipAliases: BeastClipAliases;
}

export interface BeastCreditEntry {
  slot: BeastModelSlot;
  title: string;
  author: string;
  license: string;
  sourceUrl: string;
}

export interface BeastCatalogEntry extends PlayableBeastSpec {
  asset: BeastSlotAssetConfig;
  credit?: Omit<BeastCreditEntry, "slot">;
}

export interface BeastAssetConfig {
  enabled: boolean;
  loadTimeoutMs: number;
  slots: Readonly<Record<BeastModelSlot, BeastSlotAssetConfig>>;
  credits: readonly BeastCreditEntry[];
}
