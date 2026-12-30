import type {
  CraftRecipeId,
  CraftRecipeSpec,
  GraphicsQuality,
  SurvivalInput,
  SurvivalSettings,
  TreeKind,
} from "./types";

// ============================================================================
// World & Deterministic Generation Constants (Ready for Online Delta-Sync)
// ============================================================================
export const WORLD_SEED = 20260405;
export const WORLD_RADIUS = 58; // Playable plateau radius in meters
export const TERRAIN_SIZE = 180; // Rendered mesh span (extends over misty slopes)
export const CLEARING_RADIUS = 8.5; // Safe open glade at spawn (0, 0)
export const INITIAL_TREE_COUNT = 115;
export const INITIAL_ROCK_COUNT = 34;
export const INITIAL_BERRY_BUSH_COUNT = 24;

// ============================================================================
// Day / Night Cycle (180s full cycle; starts at dusk 55s before full nightfall)
// ============================================================================
export const DAY_CYCLE_SECONDS = 180;
export const DAY_DURATION_SECONDS = 100; // 0..100s = Day & Dusk; 100..180s = Night (80s)
export const START_DAY_TIME_SECONDS = 45; // 55s before nightfall for tense 60s opening!

// ============================================================================
// Player Physics & Vitals (3 Core Survival Bars)
// ============================================================================
export const PLAYER_EYE_HEIGHT = 1.64;
export const PLAYER_RADIUS = 0.42;
export const PLAYER_WALK_SPEED = 4.9;
export const PLAYER_SPRINT_SPEED = 7.8;
export const PLAYER_JUMP_VELOCITY = 6.8;
export const GRAVITY = -19.5;

export const MAX_HP = 100;
export const MAX_STAMINA = 100;
export const MAX_WARMTH = 100;

export const STAMINA_SPRINT_DRAIN = 21;
export const STAMINA_SWING_COST = 9;
export const STAMINA_REGEN_IDLE = 24;
export const STAMINA_REGEN_WALK = 13;

export const WARMTH_DAY_REGEN = 3.2;
export const WARMTH_NIGHT_BASE_DRAIN = 2.15;
export const WARMTH_NIGHT_ESCALATION = 0.32; // Colder each subsequent night
export const WARMTH_CAMPFIRE_REGEN = 15.5;
export const WARMTH_TORCH_REGEN = 2.6;
export const HYPOTHERMIA_HP_DRAIN = 4.6;

// ============================================================================
// Combat, Gathering & Resource Yields
// ============================================================================
export const AXE_SWING_DURATION = 0.44;
export const AXE_HIT_TIME = 0.17;
export const AXE_RANGE = 3.35;
export const AXE_MONSTER_DAMAGE = 20;
export const INTERACT_RANGE = 3.6;
export const INTERACT_COOLDOWN = 0.12;
export const DROP_MAGNET_RANGE = 1.85;

export const TREE_MAX_HP = 4; // Base swings for standard pine_tall
export const TREE_FALL_DURATION = 1.2;
export const FALLING_TREE_LENGTH = 4.5; // Legacy fallback reach
export const WOOD_PER_TREE = 3; // Base wood yield for standard pine_tall
export const STONE_PER_ROCK = 2;
export const BERRIES_PER_BUSH = 2;
export const BERRY_REGROW_SECONDS = 165;
export const BERRY_HEAL_AMOUNT = 25;

// ============================================================================
// 5 Deterministic Tree Archetypes (1-to-1 Synced Between Engine & Painterly Scene)
// ============================================================================

export interface TreeArchetypeSpec {
  kind: TreeKind;
  label: string;
  weight: number;
  /** Reference prototype mesh height (m) for scaleY = height / baseHeight */
  baseHeight: number;
  /** Reference prototype trunk radius (m) for scaleXZ = trunkRadius / baseTrunkRadius */
  baseTrunkRadius: number;
  minHeight: number;
  maxHeight: number;
  minTrunkRadius: number;
  maxTrunkRadius: number;
  hpMultiplier: number;
  woodYield: number;
  /** Portion of full tree height forming ground collision reach while toppling */
  fallReachFactor: number;
  /** Extra trunk-to-trunk spacing pad (m) accounting for crown breadth */
  minSpacingPad: number;
  /** Minimum radial distance from spawn clearing center (m) */
  minDistFromSpawn: number;
  /** Max subtle natural lean angle (rad) */
  maxLeanRad: number;
  /** Alpha-cutout rosette leaf card count per tree across graphics presets */
  cardsByQuality: Readonly<Record<GraphicsQuality, number>>;
}

export const TREE_KIND_ORDER: readonly TreeKind[] = [
  "sapling_short",
  "pine_tall",
  "broadleaf_round",
  "oak_wide",
  "ancient_giant",
];

export const TREE_ARCHETYPES: Readonly<Record<TreeKind, TreeArchetypeSpec>> = {
  sapling_short: {
    kind: "sapling_short",
    label: "Cây non",
    weight: 0.22,
    baseHeight: 4.4,
    baseTrunkRadius: 0.22,
    minHeight: 3.5,
    maxHeight: 5.2,
    minTrunkRadius: 0.18,
    maxTrunkRadius: 0.27,
    hpMultiplier: 0.75,
    woodYield: 2,
    fallReachFactor: 0.72,
    minSpacingPad: 2.35,
    minDistFromSpawn: 10.0,
    maxLeanRad: 0.055,
    cardsByQuality: { low: 30, medium: 48, high: 72 },
  },
  pine_tall: {
    kind: "pine_tall",
    label: "Cây thông",
    weight: 0.32,
    baseHeight: 9.2,
    baseTrunkRadius: 0.34,
    minHeight: 7.6,
    maxHeight: 11.2,
    minTrunkRadius: 0.28,
    maxTrunkRadius: 0.42,
    hpMultiplier: 1.0,
    woodYield: 3,
    fallReachFactor: 0.64,
    minSpacingPad: 3.05,
    minDistFromSpawn: 10.0,
    maxLeanRad: 0.032,
    cardsByQuality: { low: 70, medium: 115, high: 170 },
  },
  broadleaf_round: {
    kind: "broadleaf_round",
    label: "Cây tán tròn",
    weight: 0.22,
    baseHeight: 8.2,
    baseTrunkRadius: 0.4,
    minHeight: 6.8,
    maxHeight: 9.8,
    minTrunkRadius: 0.33,
    maxTrunkRadius: 0.49,
    hpMultiplier: 1.25,
    woodYield: 4,
    fallReachFactor: 0.66,
    minSpacingPad: 3.45,
    minDistFromSpawn: 11.5,
    maxLeanRad: 0.045,
    cardsByQuality: { low: 85, medium: 140, high: 210 },
  },
  oak_wide: {
    kind: "oak_wide",
    label: "Cây sồi tán rộng",
    weight: 0.14,
    baseHeight: 10.8,
    baseTrunkRadius: 0.66,
    minHeight: 9.4,
    maxHeight: 12.6,
    minTrunkRadius: 0.56,
    maxTrunkRadius: 0.78,
    hpMultiplier: 1.75,
    woodYield: 6,
    fallReachFactor: 0.68,
    minSpacingPad: 4.55,
    minDistFromSpawn: 18.5,
    maxLeanRad: 0.038,
    cardsByQuality: { low: 110, medium: 180, high: 260 },
  },
  ancient_giant: {
    kind: "ancient_giant",
    label: "Cây cổ thụ",
    weight: 0.1,
    baseHeight: 17.5,
    baseTrunkRadius: 0.92,
    minHeight: 15.2,
    maxHeight: 20.5,
    minTrunkRadius: 0.78,
    maxTrunkRadius: 1.1,
    hpMultiplier: 2.5,
    woodYield: 9,
    fallReachFactor: 0.62,
    minSpacingPad: 5.5,
    minDistFromSpawn: 20.0,
    maxLeanRad: 0.022,
    cardsByQuality: { low: 130, medium: 210, high: 300 },
  },
};

// ============================================================================
// Crafting Recipes & Structures (MVP: Campfire, Hand Torch, Wooden Fence)
// ============================================================================
export const RECIPES: Record<CraftRecipeId, CraftRecipeSpec> = {
  CAMPFIRE: {
    id: "CAMPFIRE",
    name: "Lửa trại",
    description: "Giữ ấm nhanh và tạo vùng sáng đẩy lùi sinh vật đêm. Bấm E nạp thêm Gỗ.",
    woodCost: 4,
    stoneCost: 2,
    isPlacement: true,
  },
  TORCH: {
    id: "TORCH",
    name: "Đuốc cầm tay",
    description: "Phát sáng di động, giữ ấm chậm và dọa quái lùi lại khi bật bằng phím F.",
    woodCost: 2,
    stoneCost: 0,
    isPlacement: false,
  },
  FENCE: {
    id: "FENCE",
    name: "Hàng rào cọc gỗ",
    description: "Đặt hàng rào chặn đường quái (xoay bằng phím R hoặc cuộn chuột).",
    woodCost: 2,
    stoneCost: 0,
    isPlacement: true,
  },
};

export const RECIPE_LIST: readonly CraftRecipeSpec[] = [
  RECIPES.CAMPFIRE,
  RECIPES.TORCH,
  RECIPES.FENCE,
];

export const CAMPFIRE_INITIAL_FUEL = 120;
export const CAMPFIRE_MAX_FUEL = 180;
export const CAMPFIRE_REFUEL_SECONDS = 45;
export const CAMPFIRE_WARMTH_RADIUS = 9.5;
export const CAMPFIRE_FEAR_RADIUS = 7.4;
export const CAMPFIRE_COLLISION_RADIUS = 0.72;

export const TORCH_FEAR_RADIUS = 4.3;

export const FENCE_MAX_HP = 100;
export const FENCE_HALF_WIDTH = 1.55; // 3.1m wide wooden palisade segment
export const FENCE_COLLISION_RADIUS = 1.15;

export const PLACEMENT_DISTANCE = 3.8;
export const MIN_PLACEMENT_DISTANCE = 1.9;
export const MAX_PLACEMENT_DISTANCE = 5.6;
export const PLACEMENT_ROTATE_STEP_RAD = Math.PI / 12; // 15 deg per R press / wheel tick

// TPS Over-the-Shoulder Camera Geometry (shared between Scene & Engine raycast)
export const TPS_DESIRED_DIST = 4.0;
export const TPS_SHOULDER_OFFSET = 0.44;
export const TPS_HEIGHT_OFFSET = 0.3;
export const TPS_CONVERGENCE_DIST = 14.0;

// ============================================================================
// Night Forest Stalker AI & Escalation
// ============================================================================
export const MONSTER_BASE_HP = 48;
export const MONSTER_HP_PER_NIGHT = 10;
export const MONSTER_BASE_SPEED = 3.45;
export const MONSTER_SPEED_PER_NIGHT = 0.22;
export const MONSTER_MAX_SPEED = 5.2;
export const MONSTER_BASE_DAMAGE = 11;
export const MONSTER_DAMAGE_PER_NIGHT = 2;
export const MONSTER_FENCE_DAMAGE = 16;
export const MONSTER_ATTACK_RANGE = 1.9;
export const MONSTER_ATTACK_COOLDOWN = 1.35;
export const MONSTER_DETECT_RADIUS = 30;
export const MONSTER_SPAWN_INTERVAL = 11;

// ============================================================================
// Storage Keys & Default Settings
// ============================================================================
export const BEST_NIGHTS_STORAGE_KEY = "misty_ridge_best_nights";
export const SETTINGS_STORAGE_KEY = "misty_ridge_settings_v1";

export const DEFAULT_SETTINGS: SurvivalSettings = {
  cameraMode: "FPS",
  mouseSensitivity: 0.0022,
  muted: false,
  volume: 0.75,
  graphicsQuality: "medium",
  cameraShake: true,
};

// ============================================================================
// Graphics Quality Presets & External `.glb` / `.hdr` Normalization Targets
// ============================================================================

export interface GraphicsPresetConfig {
  label: string;
  summary: string;
  maxPixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  particleScale: number;
  dustCount: number;
  foliageCardsPerTree: number;
  grassBlades: number;
  floraScale: number;
}

export const GRAPHICS_PRESETS: Readonly<
  Record<GraphicsQuality, GraphicsPresetConfig>
> = {
  low: {
    label: "Thấp",
    summary: "Tắt bóng & Bloom · 2.000 cỏ · 5 dáng cây (nhẹ)",
    maxPixelRatio: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    bloomEnabled: false,
    bloomStrength: 0,
    bloomRadius: 0,
    bloomThreshold: 1.5,
    particleScale: 0.4,
    dustCount: 28,
    foliageCardsPerTree: 85,
    grassBlades: 2000,
    floraScale: 0.4,
  },
  medium: {
    label: "Vừa",
    summary: "Bóng 1024 · Bloom dịu · 5.500 cỏ · 5 dáng cây",
    maxPixelRatio: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    bloomEnabled: true,
    bloomStrength: 0.28,
    bloomRadius: 0.42,
    bloomThreshold: 1.12,
    particleScale: 0.72,
    dustCount: 68,
    foliageCardsPerTree: 145,
    grassBlades: 5500,
    floraScale: 0.75,
  },
  high: {
    label: "Cao",
    summary: "Bóng 2048 · Bloom + 11.000 cỏ · 5 dáng cây dày",
    maxPixelRatio: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    bloomEnabled: true,
    bloomStrength: 0.42,
    bloomRadius: 0.5,
    bloomThreshold: 1.08,
    particleScale: 1.0,
    dustCount: 118,
    foliageCardsPerTree: 220,
    grassBlades: 11000,
    floraScale: 1.0,
  },
};

/**
 * Toggle to `true` in Stage 2B once `.glb` / `.hdr` assets are placed under
 * `public/assets/misty-ridge/`. Keeping `false` by default avoids unnecessary
 * 404/HTML network probes and starts immediately on procedural visuals.
 */
export const ENABLE_EXTERNAL_ASSETS = false;

/** Target normalized dimensions (in meters, grounded at y = 0, facing +Z) for Stage 2B `.glb` models */
export const ASSET_TARGET_HEIGHTS = {
  pineTree: 8.8,
  rock: 0.72,
  berryBush: 1.02,
  campfire: 0.85,
  fence: 2.25,
  survivor: 1.76,
  stalker: 2.08,
} as const;

/** Target horizontal width along local X (~3.1m) for `wood_fence.glb` to match palisade collision */
export const FENCE_TARGET_WIDTH = FENCE_HALF_WIDTH * 2;

export const NEUTRAL_INPUT: SurvivalInput = {
  moveForward: 0,
  moveRight: 0,
  sprint: false,
  jump: false,
  primaryAction: false,
  cancelBlueprint: false,
  interact: false,
  eatBerry: false,
  toggleTorch: false,
  rotateBlueprintRad: 0,
  cameraMode: "FPS",
  tpsCamDist: TPS_DESIRED_DIST,
};
