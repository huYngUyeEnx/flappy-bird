export type CameraMode = "FPS" | "TPS";

export type GraphicsQuality = "low" | "medium" | "high";

export interface AssetLoadStatus {
  loaded: number;
  total: number;
  ready: boolean;
  usedExternalCount: number;
  hasHdri: boolean;
}

export type GamePhase = "TITLE" | "PLAYING" | "GAME_OVER";

export type CraftRecipeId = "CAMPFIRE" | "TORCH" | "FENCE";

export type PlacementKind = "CAMPFIRE" | "FENCE";

export type DropKind = "WOOD" | "STONE" | "BERRY";

export type TreeKind =
  | "sapling_short"
  | "pine_tall"
  | "broadleaf_round"
  | "oak_wide"
  | "ancient_giant";

export type MonsterAIState =
  | "PATROL"
  | "CHASE"
  | "FLEE_LIGHT"
  | "ATTACK_PLAYER"
  | "ATTACK_FENCE";

export interface TreeNode {
  id: string;
  instanceIndex: number;
  kind: TreeKind;
  x: number;
  y: number;
  z: number;
  height: number;
  trunkRadius: number;
  scale: number;
  yaw: number;
  leanX: number;
  leanZ: number;
  seedOffset: number;
  hp: number;
  maxHp: number;
  woodYield: number;
  fallReachFactor: number;
  alive: boolean;
}

export interface FallingTreeAnim {
  id: string;
  kind: TreeKind;
  x: number;
  y: number;
  z: number;
  height: number;
  trunkRadius: number;
  scale: number;
  yaw: number;
  leanX: number;
  leanZ: number;
  woodYield: number;
  fallReachFactor: number;
  fallDirX: number;
  fallDirZ: number;
  timer: number;
  duration: number;
}

export interface RockNode {
  id: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  collected: boolean;
}

export interface BerryBushNode {
  id: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  hasBerries: boolean;
  regrowTimer: number;
}

export interface WorldDrop {
  id: string;
  kind: DropKind;
  amount: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
}

export interface StructureEntity {
  id: string;
  kind: PlacementKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  /** Remaining burn fuel in seconds (CAMPFIRE only; 0 for FENCE) */
  fuel: number;
  maxFuel: number;
}

export interface MonsterEntity {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  aiState: MonsterAIState;
  targetFenceId: string | null;
  attackCooldown: number;
  attackAnimTimer: number;
  hitFlashTimer: number;
  growlCooldown: number;
  patrolAngle: number;
  patrolTimer: number;
}

export interface PlayerState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Azimuth in radians; 0 looks toward -Z (skyline overlook) */
  yaw: number;
  /** Pitch in radians; positive looks up, negative looks down */
  pitch: number;
  grounded: boolean;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  warmth: number;
  maxWarmth: number;
  wood: number;
  stone: number;
  berries: number;
  hasTorch: boolean;
  torchLit: boolean;
  swingTimer: number;
  swingDuration: number;
  swingHitApplied: boolean;
  interactCooldown: number;
  stepAccum: number;
  hurtFlashTimer: number;
  isMoving: boolean;
  isSprinting: boolean;
  nearCampfire: boolean;
}

export interface BlueprintPreview {
  kind: PlacementKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  valid: boolean;
  reason: string | null;
}

export interface CrosshairPrompt {
  kind:
    | "TREE"
    | "ROCK"
    | "BERRY"
    | "DROP"
    | "CAMPFIRE"
    | "MONSTER"
    | "BLUEPRINT"
    | null;
  label: string;
  keyHint: string;
  targetId?: string;
}

export interface SurvivalInput {
  moveForward: -1 | 0 | 1;
  moveRight: -1 | 0 | 1;
  sprint: boolean;
  jump: boolean;
  primaryAction: boolean;
  cancelBlueprint: boolean;
  interact: boolean;
  eatBerry: boolean;
  toggleTorch: boolean;
  rotateBlueprintRad: number;
  cameraMode: CameraMode;
  tpsCamDist: number;
}

export type SurvivalEvent =
  | { type: "CHOP"; x: number; y: number; z: number }
  | { type: "TREE_FALL"; treeId: string; x: number; y: number; z: number }
  | { type: "PICKUP"; kind: DropKind; amount: number }
  | { type: "BUILD"; kind: PlacementKind; id: string; x: number; y: number; z: number }
  | { type: "REFUEL"; structureId: string }
  | { type: "EAT_BERRY"; healed: number }
  | { type: "TOGGLE_TORCH"; lit: boolean }
  | { type: "PLAYER_SWING" }
  | { type: "MONSTER_HIT"; monsterId: string; x: number; y: number; z: number }
  | { type: "MONSTER_DEAD"; monsterId: string; x: number; y: number; z: number }
  | { type: "MONSTER_GROWL"; dist: number }
  | { type: "PLAYER_HURT"; damage: number; cause: "MONSTER" | "COLD" }
  | { type: "FENCE_HIT"; structureId: string; x: number; y: number; z: number }
  | { type: "FENCE_BROKEN"; structureId: string }
  | { type: "FOOTSTEP"; sprint: boolean }
  | { type: "NIGHT_START"; nightNumber: number }
  | { type: "DAWN_SURVIVED"; nightsSurvived: number; isNewRecord: boolean }
  | { type: "NEW_RECORD"; bestNights: number }
  | { type: "GAME_OVER"; nightsSurvived: number; cause: "MONSTER" | "COLD" };

export interface WorldState {
  worldSeed: number;
  phase: GamePhase;
  /** Elapsed time inside current 180s day/night cycle */
  dayTime: number;
  dayNumber: number;
  nightsSurvived: number;
  bestNights: number;
  isNight: boolean;
  gameOverCause: "MONSTER" | "COLD" | null;
  player: PlayerState;
  trees: TreeNode[];
  fallingTrees: FallingTreeAnim[];
  rocks: RockNode[];
  berryBushes: BerryBushNode[];
  drops: WorldDrop[];
  structures: StructureEntity[];
  monsters: MonsterEntity[];
  placementMode: PlacementKind | null;
  blueprintYaw: number;
  blueprintPreview: BlueprintPreview | null;
  crosshairPrompt: CrosshairPrompt | null;
  monsterSpawnTimer: number;
  rngState: number;
  nextEntitySeq: number;
}

export interface SimulationResult {
  state: WorldState;
  events: SurvivalEvent[];
}

export interface SurvivalSettings {
  cameraMode: CameraMode;
  mouseSensitivity: number;
  muted: boolean;
  volume: number;
  graphicsQuality: GraphicsQuality;
  cameraShake: boolean;
}

export interface CraftRecipeSpec {
  id: CraftRecipeId;
  name: string;
  description: string;
  woodCost: number;
  stoneCost: number;
  isPlacement: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  dayTime: number;
  dayNumber: number;
  nightsSurvived: number;
  bestNights: number;
  isNight: boolean;
  secondsToPhaseFlip: number;
  gameOverCause: "MONSTER" | "COLD" | null;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  warmth: number;
  maxWarmth: number;
  wood: number;
  stone: number;
  berries: number;
  hasTorch: boolean;
  torchLit: boolean;
  nearCampfire: boolean;
  hurtFlash: boolean;
  placementMode: PlacementKind | null;
  blueprintValid: boolean;
  blueprintReason: string | null;
  crosshairPrompt: CrosshairPrompt | null;
  activeMonstersCount: number;
  activeCampfiresCount: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
}
