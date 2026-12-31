export type CameraMode = "FPS" | "TPS";

export type GraphicsQuality = "low" | "medium" | "high";

export interface AssetLoadStatus {
  loaded: number;
  total: number;
  ready: boolean;
  usedExternalCount: number;
  hasHdri: boolean;
}

export type GamePhase = "TITLE" | "PLAYING" | "VICTORY" | "GAME_OVER";

export type ZoneId = "SURFACE" | "CAVE";

export type CraftTab = "FIELD" | "WORKBENCH" | "FURNACE" | "TIER2";

export type CraftRecipeId =
  | "CAMPFIRE"
  | "COOK_MEAT"
  | "ROAST_BERRY"
  | "WORKBENCH"
  | "FENCE"
  | "TORCH"
  | "BANDAGE"
  | "STONE_PICKAXE"
  | "WOOD_SPEAR"
  | "WOOD_SHIELD"
  | "SPIKE_TRAP"
  | "SHELTER"
  | "FURNACE"
  | "FUR_COAT"
  | "IRON_INGOT"
  | "IRON_INGOT_COAL"
  | "IRON_AXE"
  | "IRON_PICKAXE"
  | "IRON_SHIELD"
  | "STONE_WALL"
  | "IRON_LANTERN";

export type PlacementKind =
  | "CAMPFIRE"
  | "FENCE"
  | "WORKBENCH"
  | "FURNACE"
  | "SPIKE_TRAP"
  | "SHELTER"
  | "STONE_WALL";

export type DropKind =
  | "WOOD"
  | "STONE"
  | "BERRY"
  | "FIBER"
  | "IRON_ORE"
  | "COAL"
  | "HIDE"
  | "RAW_MEAT"
  | "FROST_CRYSTAL"
  | "ANCIENT_CORE"
  | "FOREST_FANG";

export type MonsterKind =
  | "STALKER"
  | "FROST_WOLF"
  | "CAVE_BRUTE"
  | "ALPHA_STALKER";

export type MonsterAttackPattern = "HEAVY_SLAM" | "SWEEP";

export type FoodBuffKind = "BERRY" | "ROASTED_BERRY" | "COOKED_MEAT";

export interface FoodBuffSlot {
  kind: FoodBuffKind;
  label: string;
  remaining: number;
  duration: number;
  bonusMaxHp: number;
  bonusMaxStamina: number;
  hpRegenPerSec: number;
}

export interface BossesDefeatedState {
  alphaStalker: boolean;
  caveBrute: boolean;
}

export interface BossHudInfo {
  id: string;
  kind: MonsterKind;
  name: string;
  hp: number;
  maxHp: number;
  phase: 1 | 2;
  armored: boolean;
  armorBroken: boolean;
  windingUp: boolean;
  attackPattern: MonsterAttackPattern;
  distance: number;
}

export interface SaveSummaryInfo {
  dayNumber: number;
  nightsSurvived: number;
  activeZone: ZoneId;
  savedAtMs: number;
}

export type BeaconStatus = "UNLIT" | "DEFENDING" | "LIT";

export type ToolTier = "none" | "stone" | "iron";
export type SpearTier = "none" | "wood";
export type ShieldTier = "none" | "wood" | "iron";
export type LightGearTier = "none" | "torch" | "lantern";

export type HotbarSlot = 1 | 2 | 3 | 4 | 5 | 6;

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
  | "ATTACK_FENCE"
  | "STAGGERED";

export type MonsterAttackPhase = "IDLE" | "WINDUP" | "STRIKE" | "RECOVER";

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

export interface FiberNode {
  id: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  harvested: boolean;
  regrowTimer: number;
}

export interface IronVeinNode {
  id: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  hp: number;
  maxHp: number;
  depleted: boolean;
  regrowTimer: number;
}

export interface CoalVeinNode {
  id: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  hp: number;
  maxHp: number;
  depleted: boolean;
  regrowTimer: number;
}

export interface CavePillarNode {
  id: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
}

export interface SavedSurfacePose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface FrostCrystalNode {
  id: string;
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  harvested: boolean;
  regrowTimer: number;
}

export interface BeaconState {
  x: number;
  y: number;
  z: number;
  status: BeaconStatus;
  depositedIngots: number;
  depositedCrystals: number;
  depositedCores: number;
  defenseTimer: number;
  defenseDuration: number;
  waveSpawnTimer: number;
}

export interface WorldDrop {
  id: string;
  zone: ZoneId;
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
  /** Remaining burn fuel in seconds (CAMPFIRE / FURNACE; 0 for others) */
  fuel: number;
  maxFuel: number;
}

export interface MonsterEntity {
  id: string;
  zone: ZoneId;
  kind: MonsterKind;
  isBoss: boolean;
  bossPhase: 1 | 2;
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
  armored: boolean;
  armorBrokenTimer: number;
  aiState: MonsterAIState;
  attackPhase: MonsterAttackPhase;
  attackPattern: MonsterAttackPattern;
  attackPhaseTimer: number;
  attackWindupDuration: number;
  attackStrikeDealt: boolean;
  sweepCooldown: number;
  staggerTimer: number;
  slowTimer: number;
  trapTickAccum: number;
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
  // Core & Phase 3A Resources
  wood: number;
  stone: number;
  berries: number;
  fiber: number;
  ironOre: number;
  ironIngot: number;
  coal: number;
  hide: number;
  rawMeat: number;
  cookedMeat: number;
  roastedBerries: number;
  bandages: number;
  frostCrystal: number;
  ancientCore: number;
  hasForestFang: boolean;
  // Valheim Lite Food & Comfort Buffs
  foodBuffs: FoodBuffSlot[];
  restedTimer: number;
  restedBuildUp: number;
  // Tools, Armor & Lighting Gear
  axeTier: "stone" | "iron";
  pickaxeTier: ToolTier;
  spearTier: SpearTier;
  shieldTier: ShieldTier;
  lightGear: LightGearTier;
  hasFurCoat: boolean;
  hasTorch: boolean;
  torchLit: boolean;
  activeSlot: HotbarSlot;
  quickBuildKind: PlacementKind;
  // Combat, Block/Parry & Heavy Attack State
  swingTimer: number;
  swingDuration: number;
  swingHitApplied: boolean;
  swingIsHeavy: boolean;
  swingWeapon: "AXE" | "PICKAXE" | "SPEAR";
  swingBufferTimer: number;
  swingBufferHeavy: boolean;
  chargeTime: number;
  isBlocking: boolean;
  blockHeldTime: number;
  parryBonusTimer: number;
  parryFlashTimer: number;
  interactCooldown: number;
  stepAccum: number;
  hurtFlashTimer: number;
  isMoving: boolean;
  isSprinting: boolean;
  nearCampfire: boolean;
  nearShelter: boolean;
  nearFurnaceHeat: boolean;
  inSnowZone: boolean;
  isFrostbitten: boolean;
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
    | "IRON_VEIN"
    | "COAL_VEIN"
    | "FROST_CRYSTAL"
    | "BEACON"
    | "STONE_ALTAR"
    | "REPAIR_STRUCTURE"
    | "CAVE_ENTRANCE"
    | "CAVE_EXIT"
    | "FIBER"
    | "BERRY"
    | "DROP"
    | "CAMPFIRE"
    | "SHELTER"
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
  /** Instant primary trigger (blueprint placement, consumable, quick-build) */
  primaryAction: boolean;
  /** Continuous LMB held state (drives Heavy Attack charge >= 0.35s) */
  primaryHeld: boolean;
  /** Fires on LMB release (decides Light vs Heavy attack) */
  primaryReleased: boolean;
  /** Continuous RMB held state (Block & Timed Parry when no blueprint active) */
  secondaryHeld: boolean;
  /** Instant RMB press (cancels blueprint if active) */
  cancelBlueprint: boolean;
  interact: boolean;
  eatBerry: boolean;
  toggleTorch: boolean;
  selectSlot: HotbarSlot | null;
  rotateBlueprintRad: number;
  cameraMode: CameraMode;
  tpsCamDist: number;
}

export type SurvivalEvent =
  | { type: "CHOP"; x: number; y: number; z: number; heavy?: boolean }
  | { type: "MINE"; x: number; y: number; z: number; effective: boolean }
  | { type: "TREE_FALL"; treeId: string; x: number; y: number; z: number }
  | { type: "PICKUP"; kind: DropKind; amount: number }
  | {
      type: "BUILD";
      kind: PlacementKind;
      id: string;
      x: number;
      y: number;
      z: number;
    }
  | { type: "CRAFT"; recipeId: CraftRecipeId; name: string }
  | { type: "REFUEL"; structureId: string }
  | { type: "REPAIR"; structureId: string; kind: PlacementKind; x: number; y: number; z: number }
  | { type: "RESTED_GAINED"; duration: number }
  | { type: "EAT_BERRY"; healed: number; warmthGain: number; itemLabel: string }
  | { type: "SLEEP_TO_DAWN"; nightsSurvived: number; isNewRecord: boolean }
  | { type: "TOGGLE_TORCH"; lit: boolean; isLantern: boolean }
  | { type: "PLAYER_SWING"; heavy: boolean; weapon: "AXE" | "PICKAXE" | "SPEAR" }
  | {
      type: "PARRY";
      x: number;
      y: number;
      z: number;
      hasShield: boolean;
      monsterId: string;
    }
  | {
      type: "BLOCK_HIT";
      damage: number;
      x: number;
      y: number;
      z: number;
      hasShield: boolean;
    }
  | {
      type: "MONSTER_WINDUP";
      monsterId: string;
      x: number;
      y: number;
      z: number;
    }
  | {
      type: "MONSTER_HIT";
      monsterId: string;
      x: number;
      y: number;
      z: number;
      heavy: boolean;
      riposte: boolean;
    }
  | { type: "MONSTER_DEAD"; monsterId: string; x: number; y: number; z: number }
  | { type: "MONSTER_GROWL"; dist: number }
  | { type: "PLAYER_HURT"; damage: number; cause: "MONSTER" | "COLD" }
  | { type: "FENCE_HIT"; structureId: string; x: number; y: number; z: number }
  | { type: "FENCE_BROKEN"; structureId: string }
  | { type: "TRAP_TRIGGER"; x: number; y: number; z: number }
  | { type: "FOOTSTEP"; sprint: boolean }
  | { type: "NIGHT_START"; nightNumber: number }
  | { type: "DAWN_SURVIVED"; nightsSurvived: number; isNewRecord: boolean }
  | { type: "NEW_RECORD"; bestNights: number }
  | { type: "ZONE_TRANSITION_REQUEST"; targetZone: ZoneId }
  | { type: "ARMOR_BREAK"; monsterId: string; x: number; y: number; z: number }
  | { type: "BOSS_SPAWN"; kind: MonsterKind; name: string; x: number; y: number; z: number }
  | { type: "BOSS_PHASE_2"; kind: MonsterKind; name: string; x: number; y: number; z: number }
  | { type: "ALPHA_BOSS_DEAD"; x: number; y: number; z: number }
  | { type: "CAVE_BRUTE_DEAD"; x: number; y: number; z: number }
  | {
      type: "BEACON_DEPOSIT";
      ingotsAdded: number;
      crystalsAdded: number;
      coresAdded: number;
      depositedIngots: number;
      depositedCrystals: number;
      depositedCores: number;
    }
  | { type: "BEACON_IGNITE"; x: number; y: number; z: number }
  | { type: "VICTORY"; nightsSurvived: number; monstersSlain: number }
  | { type: "GAME_OVER"; nightsSurvived: number; cause: "MONSTER" | "COLD" };

export interface WorldState {
  worldSeed: number;
  phase: GamePhase;
  activeZone: ZoneId;
  savedSurfacePose: SavedSurfacePose;
  /** Elapsed time inside current 180s day/night cycle */
  dayTime: number;
  dayNumber: number;
  nightsSurvived: number;
  bestNights: number;
  monstersSlain: number;
  endlessMode: boolean;
  isNight: boolean;
  gameOverCause: "MONSTER" | "COLD" | null;
  hitstopTimer: number;
  player: PlayerState;
  beacon: BeaconState;
  trees: TreeNode[];
  fallingTrees: FallingTreeAnim[];
  rocks: RockNode[];
  berryBushes: BerryBushNode[];
  fibers: FiberNode[];
  ironVeins: IronVeinNode[];
  coalVeins: CoalVeinNode[];
  frostCrystals: FrostCrystalNode[];
  caveIronVeins: IronVeinNode[];
  caveCoalVeins: CoalVeinNode[];
  cavePillars: CavePillarNode[];
  bossesDefeated: BossesDefeatedState;
  caveBruteRespawnDay: number | null;
  drops: WorldDrop[];
  structures: StructureEntity[];
  monsters: MonsterEntity[];
  placementMode: PlacementKind | null;
  blueprintYaw: number;
  blueprintPreview: BlueprintPreview | null;
  crosshairPrompt: CrosshairPrompt | null;
  monsterSpawnTimer: number;
  snowMonsterSpawnTimer: number;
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
  autoQualityFallback: boolean;
  showPerfOverlay: boolean;
}

export interface PerfMetrics {
  fps: number;
  drawCalls: number;
  triangles: number;
  quality: GraphicsQuality;
}

export interface RecipeCosts {
  wood?: number;
  stone?: number;
  fiber?: number;
  ironOre?: number;
  ironIngot?: number;
  coal?: number;
  hide?: number;
  rawMeat?: number;
  berries?: number;
}

export interface CraftRecipeSpec {
  id: CraftRecipeId;
  tab: CraftTab;
  name: string;
  description: string;
  costs: RecipeCosts;
  requiresStation: "NONE" | "CAMPFIRE" | "WORKBENCH" | "FURNACE";
  placementKind?: PlacementKind;
  isPlacement: boolean;
}

export interface NearbyStationsState {
  nearLitCampfire: boolean;
  nearWorkbench: boolean;
  nearFurnace: boolean;
  nearShelter: boolean;
}

export interface HudSnapshot {
  phase: GamePhase;
  activeZone: ZoneId;
  dayTime: number;
  dayNumber: number;
  nightsSurvived: number;
  bestNights: number;
  monstersSlain: number;
  endlessMode: boolean;
  isNight: boolean;
  secondsToPhaseFlip: number;
  gameOverCause: "MONSTER" | "COLD" | null;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  warmth: number;
  maxWarmth: number;
  // Resources
  wood: number;
  stone: number;
  berries: number;
  fiber: number;
  ironOre: number;
  ironIngot: number;
  coal: number;
  hide: number;
  rawMeat: number;
  cookedMeat: number;
  roastedBerries: number;
  bandages: number;
  frostCrystal: number;
  ancientCore: number;
  hasForestFang: boolean;
  // Valheim Lite Buffs & Base Cap
  foodBuffs: FoodBuffSlot[];
  restedTimer: number;
  restedBuildUp: number;
  structureCount: number;
  maxStructures: number;
  // Gear & Hotbar
  axeTier: "stone" | "iron";
  pickaxeTier: ToolTier;
  spearTier: SpearTier;
  shieldTier: ShieldTier;
  lightGear: LightGearTier;
  hasFurCoat: boolean;
  hasTorch: boolean;
  torchLit: boolean;
  activeSlot: HotbarSlot;
  quickBuildKind: PlacementKind;
  // Combat Feedback
  isBlocking: boolean;
  chargeRatio: number;
  parryBonusActive: boolean;
  parryFlash: boolean;
  nearCampfire: boolean;
  nearShelter: boolean;
  nearFurnaceHeat: boolean;
  inSnowZone: boolean;
  isFrostbitten: boolean;
  beaconStatus: BeaconStatus;
  beaconDefenseTimer: number;
  beaconDepositedIngots: number;
  beaconDepositedCrystals: number;
  beaconDepositedCores: number;
  beaconRequiredIngots: number;
  beaconRequiredCrystals: number;
  beaconRequiredCores: number;
  beaconDistance: number;
  caveDistance: number;
  altarDistance: number;
  alphaBossDefeated: boolean;
  activeBossHud: BossHudInfo | null;
  caveBruteAlive: boolean;
  caveBruteHp: number;
  caveBruteMaxHp: number;
  caveBruteArmorBroken: boolean;
  nearbyStations: NearbyStationsState;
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
