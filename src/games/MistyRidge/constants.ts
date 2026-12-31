import type {
  CraftRecipeId,
  CraftRecipeSpec,
  CraftTab,
  GraphicsQuality,
  PlacementKind,
  SurvivalInput,
  SurvivalSettings,
  TreeKind,
} from "./types";

// ============================================================================
// World & Deterministic Generation Constants (Ready for Online Delta-Sync)
// ============================================================================
export const WORLD_SEED = 20260405;
export const WORLD_RADIUS = 108; // Expanded 108m plateau + Northern Snow Peak Summit
export const TERRAIN_SIZE = 300; // Single unified heightmap terrain mesh span
export const CLEARING_RADIUS = 8.5; // Safe open glade at spawn (0, 0)
export const INITIAL_TREE_COUNT = 165;
export const INITIAL_ROCK_COUNT = 46;
export const INITIAL_BERRY_BUSH_COUNT = 26;
export const INITIAL_FIBER_COUNT = 34;
export const INITIAL_IRON_VEIN_COUNT = 18;
export const INITIAL_SURFACE_COAL_COUNT = 10;
export const INITIAL_FROST_CRYSTAL_COUNT = 10;

// Deep Mine Cave Constants (Zero-Overlap Swapped Space)
export const CAVE_ENTRANCE_X = 30;
export const CAVE_ENTRANCE_Z = -34;
export const CAVE_ENTRANCE_CLEARING_RADIUS = 7.5;
export const CAVE_INTERACT_RADIUS = 4.6;
export const CAVE_EXIT_X = 0;
export const CAVE_EXIT_Z = 5.8;
export const CAVE_SPAWN_X = 0;
export const CAVE_SPAWN_Z = 3.2;
export const CAVE_BOSS_X = 1.5;
export const CAVE_BOSS_Z = -66;
export const CAVE_FADE_HALF_MS = 170; // ~0.34s total smooth black fade transition

// Valheim Lite: Stone Altar (Mini-Boss 1 Summon) & Soft Base Limit
export const ALTAR_X = -28;
export const ALTAR_Z = -16;
export const ALTAR_CLEARING_RADIUS = 7.2;
export const ALTAR_INTERACT_RADIUS = 4.5;
export const ALTAR_SUMMON_STONE_COST = 2;
export const MAX_STRUCTURES = 96; // Soft base structure limit protecting WebGL FPS/memory

// Valheim Lite: Food Buffs (2 Active Slots), Rested Comfort Buff & Forest Fang Relic
export const MAX_FOOD_BUFF_SLOTS = 2;
export const RESTED_COMFORT_RADIUS = 5.0; // Campfire + (Shelter OR Workbench) within 5m
export const RESTED_BUILDUP_SECONDS = 5.0; // Stand comfortably 5s -> earn 240s Rested
export const RESTED_DURATION_SECONDS = 240;
export const RESTED_STAMINA_REGEN_MULT = 1.35; // +35% Stamina recovery
export const RESTED_WARMTH_REDUCTION = 0.2; // -20% Warmth drain
export const FOREST_FANG_STAMINA_DISCOUNT = 0.15; // -15% stamina drain passive relic!

export const FOOD_BUFF_SPECS = {
  BERRY: {
    kind: "BERRY" as const,
    label: "Quả mọng",
    duration: 180,
    bonusMaxHp: 15,
    bonusMaxStamina: 12,
    hpRegenPerSec: 1.1,
  },
  ROASTED_BERRY: {
    kind: "ROASTED_BERRY" as const,
    label: "Quả nướng",
    duration: 210,
    bonusMaxHp: 28,
    bonusMaxStamina: 25,
    hpRegenPerSec: 2.0,
  },
  COOKED_MEAT: {
    kind: "COOKED_MEAT" as const,
    label: "Thịt chín",
    duration: 240,
    bonusMaxHp: 45,
    bonusMaxStamina: 35,
    hpRegenPerSec: 3.0,
  },
} as const;

// Snow Peak Summit & Frostbite Zone Constants (Single Heightmap)
export const SUMMIT_X = -24;
export const SUMMIT_Z = -72;
export const SUMMIT_CLEARING_RADIUS = 9.5;
export const SNOW_LINE_Y = 7.2; // Frostbite & snow ground transition elevation
export const SNOW_WEATHER_START_Y = 5.5; // GPU snowfall Points activates above this altitude
export const WARMTH_FROSTBITE_MULT = 2.2; // 2.2x warmth drain on Snow Peak without Fur Coat / Heat
export const FURNACE_WARMTH_RADIUS = 8.0; // Stone Furnace also warms against mountain frostbite!
export const PROP_SHADOW_CULL_DIST = 45.0; // Disable prop castShadow beyond 45m for WebGL FPS

// Summit Beacon Objective (45s Defense Finale -> Victory / Endless)
export const BEACON_REQUIRED_INGOTS = 3;
export const BEACON_REQUIRED_CRYSTALS = 3;
export const BEACON_REQUIRED_CORES = 1; // Ancient Core dropped by Cave Brute in Deep Mine Cave!
export const BEACON_DEFENSE_DURATION = 45;
export const BEACON_COLLISION_RADIUS = 1.45;
export const BEACON_INTERACT_RADIUS = 4.5;
export const FROST_CRYSTAL_REGROW_SECONDS = 180;

export const RESOURCE_REGROW_SAFE_CAMP_RADIUS = 12.0; // Respawn nodes outside > 12m from camp/spawn
export const FIBER_PER_NODE = 2;
export const FIBER_REGROW_SECONDS = 135;
export const IRON_VEIN_MAX_HP = 5;
export const IRON_ORE_PER_VEIN = 3;
export const IRON_VEIN_REGROW_SECONDS = 240;
export const COAL_VEIN_MAX_HP = 4;
export const COAL_PER_VEIN = 3;
export const COAL_VEIN_REGROW_SECONDS = 210;
export const CAMPFIRE_COAL_REFUEL_SECONDS = 75;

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
export const PLAYER_BLOCK_SPEED_MULT = 0.45; // 45% movement speed while holding RMB Block
export const PLAYER_JUMP_VELOCITY = 6.8;
export const GRAVITY = -19.5;

export const MAX_HP = 100;
export const MAX_STAMINA = 100;
export const MAX_WARMTH = 100;

export const STAMINA_SPRINT_DRAIN = 21;
export const STAMINA_SWING_COST = 9;
export const STAMINA_HEAVY_SWING_COST = 18;
export const STAMINA_BLOCK_HIT_COST = 11;
export const STAMINA_PARRY_REFUND = 15;
export const STAMINA_REGEN_IDLE = 24;
export const STAMINA_REGEN_WALK = 13;
export const STAMINA_REGEN_BLOCK = 6;

export const WARMTH_DAY_REGEN = 3.2;
export const WARMTH_NIGHT_BASE_DRAIN = 2.15;
export const WARMTH_NIGHT_ESCALATION = 0.32; // Colder each subsequent night
export const WARMTH_CAMPFIRE_REGEN = 15.5;
export const WARMTH_TORCH_REGEN = 2.6;
export const WARMTH_LANTERN_REGEN = 4.2;
export const SHELTER_WARMTH_REDUCTION = 0.6; // Shelter reduces night warmth loss by 60%
export const FUR_COAT_WARMTH_REDUCTION = 0.45; // Fur coat reduces night warmth loss by 45%
export const HYPOTHERMIA_HP_DRAIN = 4.6;

// ============================================================================
// Combat, Block/Parry, Heavy Attack & Resource Yields
// ============================================================================
export const AXE_SWING_DURATION = 0.44;
export const SPEAR_SWING_DURATION = 0.36;
export const HEAVY_SWING_DURATION = 0.54;
export const AXE_HIT_TIME = 0.17;
export const HEAVY_CHARGE_THRESHOLD = 0.35; // Hold LMB >= 0.35s for Heavy Attack
export const HEAVY_DAMAGE_MULT = 1.6;
export const PARRY_BASE_WINDOW = 0.22; // First 0.22s of RMB hold triggers Timed Parry
export const PARRY_WOOD_SHIELD_BONUS = 0.04; // +0.04s -> 0.26s
export const PARRY_IRON_SHIELD_BONUS = 0.06; // +0.06s -> 0.28s
export const PARRY_STAGGER_DURATION = 1.6;
export const PARRY_RIPOSTE_MULT = 1.8; // Next hit after Parry deals x1.8 damage
export const PARRY_RIPOSTE_WINDOW = 3.2;
export const PARRY_HITSTOP_SECONDS = 0.06; // ~60ms tactile hitstop on Timed Parry

export const BLOCK_REDUCTION_WEAPON = 0.65; // 65% damage reduction with Axe/Spear
export const BLOCK_REDUCTION_WOOD_SHIELD = 0.8; // 80% with Wood Shield
export const BLOCK_REDUCTION_IRON_SHIELD = 0.85; // 85% with Iron Shield

export const AXE_RANGE = 3.25;
export const IRON_AXE_RANGE = 3.35;
export const SPEAR_RANGE = 3.75; // Clearly out-ranges Axe & stalker claws
export const AXE_MONSTER_DAMAGE = 20;
export const IRON_AXE_MONSTER_DAMAGE = 29;
export const PICKAXE_MONSTER_DAMAGE = 16;
export const IRON_PICKAXE_MONSTER_DAMAGE = 22;
export const SPEAR_MONSTER_DAMAGE = 25;

export const INTERACT_RANGE = 3.6;
export const INTERACT_COOLDOWN = 0.12;
export const DROP_MAGNET_RANGE = 1.85;

export const TREE_MAX_HP = 4; // Base swings for standard pine_tall
export const TREE_FALL_DURATION = 1.2;
export const FALLING_TREE_LENGTH = 4.5;
export const WOOD_PER_TREE = 3;
export const STONE_PER_ROCK = 2;
export const BERRIES_PER_BUSH = 2;
export const BERRY_REGROW_SECONDS = 165;

export const BERRY_HEAL_AMOUNT = 22;
export const ROASTED_BERRY_HEAL_AMOUNT = 34;
export const ROASTED_BERRY_WARMTH_GAIN = 12;
export const BANDAGE_HEAL_AMOUNT = 35;
export const COOKED_MEAT_HEAL_AMOUNT = 45;
export const COOKED_MEAT_WARMTH_GAIN = 20;

// ============================================================================
// 5 Deterministic Tree Archetypes (1-to-1 Synced Between Engine & Painterly Scene)
// ============================================================================

export interface TreeArchetypeSpec {
  kind: TreeKind;
  label: string;
  weight: number;
  baseHeight: number;
  baseTrunkRadius: number;
  minHeight: number;
  maxHeight: number;
  minTrunkRadius: number;
  maxTrunkRadius: number;
  hpMultiplier: number;
  woodYield: number;
  fallReachFactor: number;
  minSpacingPad: number;
  minDistFromSpawn: number;
  maxLeanRad: number;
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
// 3-Tier Crafting Recipes & Stations (4 Tabs, <= 4.5m proximity)
// ============================================================================

export const STATION_INTERACT_RADIUS = 4.5;

export const CRAFT_TABS: ReadonlyArray<{
  id: CraftTab;
  label: string;
  stationNote: string;
}> = [
  { id: "FIELD", label: "Tại chỗ", stationNote: "Chế tạo tay & nấu trên Lửa trại" },
  { id: "WORKBENCH", label: "Bàn chế tạo", stationNote: "Yêu cầu gần Bàn chế tạo (≤ 4.5m)" },
  { id: "FURNACE", label: "Lò nung", stationNote: "Yêu cầu gần Lò nung (≤ 4.5m)" },
  { id: "TIER2", label: "Bậc 2 (Sắt)", stationNote: "Yêu cầu Bàn chế tạo (≤ 4.5m) + Thỏi Sắt" },
];

export const RECIPES: Readonly<Record<CraftRecipeId, CraftRecipeSpec>> = {
  // --- TAB 1: FIELD & CAMPFIRE (Valheim Lite 6-10 min web opening!) ---
  CAMPFIRE: {
    id: "CAMPFIRE",
    tab: "FIELD",
    name: "Lửa trại",
    description: "Giữ ấm, nấu đồ ăn buff Max HP/Stamina & kích hoạt Rested (+35% hồi lực). E nạp Gỗ/Than.",
    costs: { wood: 3, stone: 2 },
    requiresStation: "NONE",
    placementKind: "CAMPFIRE",
    isPlacement: true,
  },
  COOK_MEAT: {
    id: "COOK_MEAT",
    tab: "FIELD",
    name: "Nướng Thịt chín",
    description: "Nấu trên Lửa trại. Hồi +45 Máu & Buff 240s (+45 Max HP, +35 Max Stamina).",
    costs: { rawMeat: 1 },
    requiresStation: "CAMPFIRE",
    isPlacement: false,
  },
  ROAST_BERRY: {
    id: "ROAST_BERRY",
    tab: "FIELD",
    name: "Quả mọng nướng",
    description: "Nấu trên Lửa trại. Hồi +34 Máu & Buff 210s (+28 Max HP, +25 Max Stamina).",
    costs: { berries: 2 },
    requiresStation: "CAMPFIRE",
    isPlacement: false,
  },
  WORKBENCH: {
    id: "WORKBENCH",
    tab: "FIELD",
    name: "Bàn chế tạo",
    description: "Mở khóa vũ khí/giáp Bậc 1 & ghép cùng Lửa trại tạo vùng Rested (5m).",
    costs: { wood: 4, stone: 2 },
    requiresStation: "NONE",
    placementKind: "WORKBENCH",
    isPlacement: true,
  },
  FENCE: {
    id: "FENCE",
    tab: "FIELD",
    name: "Hàng rào gỗ",
    description: "Hàng rào cọc gỗ (140 HP, sửa bằng E +1 Gỗ, gom InstancedMesh cực nhẹ).",
    costs: { wood: 2 },
    requiresStation: "NONE",
    placementKind: "FENCE",
    isPlacement: true,
  },
  TORCH: {
    id: "TORCH",
    tab: "FIELD",
    name: "Đuốc cầm tay",
    description: "Ánh sáng di động khám phá Hang Sâu & dọa quái đêm (bật/tắt phím F).",
    costs: { wood: 2, fiber: 1 },
    requiresStation: "NONE",
    isPlacement: false,
  },
  BANDAGE: {
    id: "BANDAGE",
    tab: "FIELD",
    name: "Băng gạc sợi",
    description: "Quấn vết thương nhanh từ Sợi cỏ. Dùng phím Q hồi ngay +35 Máu.",
    costs: { fiber: 2 },
    requiresStation: "NONE",
    isPlacement: false,
  },

  // --- TAB 2: WORKBENCH ---
  STONE_PICKAXE: {
    id: "STONE_PICKAXE",
    tab: "WORKBENCH",
    name: "Cuốc đá",
    description: "Mở ô [2] Hotbar. Đào Vỉa Quặng Sắt & Than đá hiệu quả.",
    costs: { wood: 2, stone: 2, fiber: 1 },
    requiresStation: "WORKBENCH",
    isPlacement: false,
  },
  WOOD_SPEAR: {
    id: "WOOD_SPEAR",
    tab: "WORKBENCH",
    name: "Giáo gỗ",
    description: "Mở ô [3] Hotbar. Vũ khí tầm đánh xa (~3.75m), ra đòn nhanh dễ giữ khoảng cách.",
    costs: { wood: 3, fiber: 2 },
    requiresStation: "WORKBENCH",
    isPlacement: false,
  },
  WOOD_SHIELD: {
    id: "WOOD_SHIELD",
    tab: "WORKBENCH",
    name: "Khiên gỗ",
    description: "Đỡ RMB giảm 80% sát thương & mở rộng cửa sổ Parry (+0.04s) để săn Boss.",
    costs: { wood: 4, fiber: 1 },
    requiresStation: "WORKBENCH",
    isPlacement: false,
  },
  SPIKE_TRAP: {
    id: "SPIKE_TRAP",
    tab: "WORKBENCH",
    name: "Bẫy cọc gai",
    description: "Làm chậm quái 35% & gây sát thương liên tục (120 HP, sửa bằng E +1 Gỗ).",
    costs: { wood: 3, fiber: 1 },
    requiresStation: "WORKBENCH",
    placementKind: "SPIKE_TRAP",
    isPlacement: true,
  },
  SHELTER: {
    id: "SHELTER",
    tab: "WORKBENCH",
    name: "Lều trú ẩn",
    description: "Nghỉ qua sáng (tự lưu ván!), giảm tụt nhiệt 60% & kích hoạt buff Rested cạnh Lửa trại.",
    costs: { wood: 5, fiber: 3 },
    requiresStation: "WORKBENCH",
    placementKind: "SHELTER",
    isPlacement: true,
  },
  FURNACE: {
    id: "FURNACE",
    tab: "WORKBENCH",
    name: "Lò nung đá",
    description: "Nung Quặng Sắt thành Thỏi Sắt (nhân đôi khi dùng Than đá) & tỏa nhiệt ấm.",
    costs: { stone: 6, wood: 2 },
    requiresStation: "WORKBENCH",
    placementKind: "FURNACE",
    isPlacement: true,
  },
  FUR_COAT: {
    id: "FUR_COAT",
    tab: "WORKBENCH",
    name: "Áo khoác lông",
    description: "Chống Rét buốt đỉnh tuyết (×2.2) & giảm 45% tốc độ tụt thân nhiệt ban đêm.",
    costs: { hide: 3, fiber: 2 },
    requiresStation: "WORKBENCH",
    isPlacement: false,
  },

  // --- TAB 3: FURNACE ---
  IRON_INGOT: {
    id: "IRON_INGOT",
    tab: "FURNACE",
    name: "Nung Thỏi Sắt (Gỗ)",
    description: "Nung chảy Quặng Sắt + Gỗ trong Lò nung thành +1 Thỏi Sắt nguyên chất.",
    costs: { ironOre: 2, wood: 2 },
    requiresStation: "FURNACE",
    isPlacement: false,
  },
  IRON_INGOT_COAL: {
    id: "IRON_INGOT_COAL",
    tab: "FURNACE",
    name: "Luyện Sắt bằng Than đá (×2)",
    description: "Than đá cháy nhiệt cao: 2 Quặng Sắt + 1 Than đá luyện ngay +2 Thỏi Sắt!",
    costs: { ironOre: 2, coal: 1 },
    requiresStation: "FURNACE",
    isPlacement: false,
  },

  // --- TAB 4: TIER 2 (WORKBENCH + IRON) ---
  IRON_AXE: {
    id: "IRON_AXE",
    tab: "TIER2",
    name: "Rìu Sắt",
    description: "Nâng cấp ô [1]. Chặt cây nhanh gấp đôi và gây 29 sát thương cận chiến.",
    costs: { ironIngot: 2, wood: 2, hide: 1 },
    requiresStation: "WORKBENCH",
    isPlacement: false,
  },
  IRON_PICKAXE: {
    id: "IRON_PICKAXE",
    tab: "TIER2",
    name: "Cuốc Sắt",
    description: "Nâng cấp ô [2]. Đập vỡ Vỉa Quặng Sắt & Than đá cực nhanh.",
    costs: { ironIngot: 2, wood: 2, hide: 1 },
    requiresStation: "WORKBENCH",
    isPlacement: false,
  },
  IRON_SHIELD: {
    id: "IRON_SHIELD",
    tab: "TIER2",
    name: "Khiên Sắt",
    description: "Nâng cấp Khiên: đỡ RMB giảm 85% sát thương, +0.06s cửa sổ Parry.",
    costs: { ironIngot: 2, wood: 2, hide: 1 },
    requiresStation: "WORKBENCH",
    isPlacement: false,
  },
  STONE_WALL: {
    id: "STONE_WALL",
    tab: "TIER2",
    name: "Tường Đá gia cố",
    description: "Tường phòng thủ siêu bền (340 HP, sửa bằng E +1 Đá, gom InstancedMesh).",
    costs: { stone: 4, ironIngot: 1 },
    requiresStation: "WORKBENCH",
    placementKind: "STONE_WALL",
    isPlacement: true,
  },
  IRON_LANTERN: {
    id: "IRON_LANTERN",
    tab: "TIER2",
    name: "Lồng đèn sắt",
    description: "Thay thế Đuốc (phím F): soi sáng rõ Hang Sâu, giữ ấm tốt & dọa quái xa hơn.",
    costs: { ironIngot: 1, fiber: 2 },
    requiresStation: "WORKBENCH",
    isPlacement: false,
  },
};

export const RECIPE_LIST: readonly CraftRecipeSpec[] = Object.values(RECIPES);

export const STRUCTURE_LABELS: Readonly<Record<PlacementKind, string>> = {
  CAMPFIRE: "Lửa trại",
  FENCE: "Hàng rào gỗ",
  WORKBENCH: "Bàn chế tạo",
  FURNACE: "Lò nung đá",
  SPIKE_TRAP: "Bẫy cọc gai",
  SHELTER: "Lều trú ẩn",
  STONE_WALL: "Tường Đá",
};

export const CAMPFIRE_INITIAL_FUEL = 120;
export const CAMPFIRE_MAX_FUEL = 180;
export const CAMPFIRE_REFUEL_SECONDS = 45;
export const CAMPFIRE_WARMTH_RADIUS = 9.5;
export const CAMPFIRE_FEAR_RADIUS = 7.4;
export const CAMPFIRE_COLLISION_RADIUS = 0.72;

export const TORCH_FEAR_RADIUS = 4.3;
export const LANTERN_FEAR_RADIUS = 6.2;

export const FENCE_MAX_HP = 140;
export const STONE_WALL_MAX_HP = 340;
export const WORKBENCH_MAX_HP = 180;
export const FURNACE_MAX_HP = 260;
export const SHELTER_MAX_HP = 220;
export const SPIKE_TRAP_MAX_HP = 120;
export const SPIKE_TRAP_RADIUS = 1.45;
export const SPIKE_TRAP_DPS = 9;
export const SPIKE_TRAP_SLOW_FACTOR = 0.65; // 35% slow
export const SHELTER_WARMTH_RADIUS = 5.0;

export const FENCE_HALF_WIDTH = 1.55;
export const FENCE_COLLISION_RADIUS = 1.15;
export const WORKBENCH_COLLISION_RADIUS = 0.9;
export const FURNACE_COLLISION_RADIUS = 0.92;
export const SHELTER_COLLISION_RADIUS = 1.35;

export const PLACEMENT_DISTANCE = 3.8;
export const MIN_PLACEMENT_DISTANCE = 1.9;
export const MAX_PLACEMENT_DISTANCE = 5.6;
export const PLACEMENT_ROTATE_STEP_RAD = Math.PI / 12;

// TPS Over-the-Shoulder Camera Geometry (shared between Scene & Engine raycast)
export const TPS_DESIRED_DIST = 4.0;
export const TPS_SHOULDER_OFFSET = 0.44;
export const TPS_HEIGHT_OFFSET = 0.3;
export const TPS_CONVERGENCE_DIST = 14.0;

// ============================================================================
// Night Forest Stalker AI & Telegraph Escalation
// ============================================================================
export const MONSTER_BASE_HP = 52;
export const MONSTER_HP_PER_NIGHT = 12;
export const MONSTER_BASE_SPEED = 3.45;
export const MONSTER_SPEED_PER_NIGHT = 0.22;
export const MONSTER_MAX_SPEED = 5.2;
export const MONSTER_BASE_DAMAGE = 13;
export const MONSTER_DAMAGE_PER_NIGHT = 2;
export const MONSTER_FENCE_DAMAGE = 16;
export const MONSTER_ATTACK_RANGE = 2.05;
export const MONSTER_WINDUP_MIN = 0.52;
export const MONSTER_WINDUP_MAX = 0.64;
export const FROST_WOLF_SPEED_MULT = 1.28;
export const FROST_WOLF_HP_MULT = 0.92;
export const FROST_WOLF_DAMAGE_BONUS = 2;
export const FROST_WOLF_WINDUP_MIN = 0.48;
export const FROST_WOLF_WINDUP_MAX = 0.56;
export const CAVE_BRUTE_HP = 210;
export const CAVE_BRUTE_SPEED = 3.05;
export const CAVE_BRUTE_DAMAGE = 24;
export const CAVE_BRUTE_WINDUP_MIN = 0.78;
export const CAVE_BRUTE_WINDUP_MAX = 0.92;
export const CAVE_BRUTE_ARMOR_DMG_MULT = 0.45;
export const CAVE_BRUTE_ARMOR_BREAK_DURATION = 5.2;
export const CAVE_BRUTE_STAGGER_DURATION = 2.2;
export const CAVE_BRUTE_ATTACK_RANGE = 2.65;
export const ALPHA_STALKER_HP = 195;
export const ALPHA_STALKER_SPEED = 4.15;
export const ALPHA_STALKER_DAMAGE = 19;
export const ALPHA_STALKER_ATTACK_RANGE = 2.55;
export const BOSS_HUD_RANGE = 28.0;
export const BOSS_SWEEP_RADIUS_P1 = 4.1;
export const BOSS_SWEEP_RADIUS_P2 = 4.75;
export const BOSS_SWEEP_WINDUP_P1 = 0.92;
export const BOSS_SWEEP_WINDUP_P2 = 0.78;
export const BOSS_SWEEP_COOLDOWN = 7.5;
export const BOSS_PARRY_STAGGER_DURATION = 2.35;
export const MONSTER_STRIKE_DURATION = 0.16;
export const MONSTER_RECOVER_DURATION = 0.45;
export const MONSTER_ATTACK_COOLDOWN = 0.9;
export const MONSTER_DETECT_RADIUS = 30;
export const MONSTER_SPAWN_INTERVAL = 11;

// ============================================================================
// Storage Keys & Default Settings
// ============================================================================
export const BEST_NIGHTS_STORAGE_KEY = "misty_ridge_best_nights";
export const SETTINGS_STORAGE_KEY = "misty_ridge_settings_v1";
export const SAVE_STORAGE_KEY = "misty_ridge_save_v1";
export const SAVE_VERSION = 1;

export const DEFAULT_SETTINGS: SurvivalSettings = {
  cameraMode: "FPS",
  mouseSensitivity: 0.0022,
  muted: false,
  volume: 0.75,
  graphicsQuality: "medium",
  cameraShake: true,
  autoQualityFallback: true,
  showPerfOverlay: false,
};

// ============================================================================
// Graphics Quality Presets (Half-Res Bloom + DPR Guard + Grass Fade Culling)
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
  grassFadeStart: number;
  grassFadeEnd: number;
  floraScale: number;
}

export const GRAPHICS_PRESETS: Readonly<
  Record<GraphicsQuality, GraphicsPresetConfig>
> = {
  low: {
    label: "Thấp",
    summary: "DPR 1.0 · Tắt bóng & Bloom · 2.000 cỏ (20m)",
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
    grassFadeStart: 14.0,
    grassFadeEnd: 20.0,
    floraScale: 0.4,
  },
  medium: {
    label: "Vừa",
    summary: "DPR 1.35 · Bóng 1024 · Half-res Bloom · 5.500 cỏ (22m)",
    maxPixelRatio: 1.35,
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
    grassFadeStart: 16.0,
    grassFadeEnd: 22.0,
    floraScale: 0.75,
  },
  high: {
    label: "Cao",
    summary: "DPR 1.75 · Bóng 2048 · Half-res Bloom · 11.000 cỏ (24m)",
    maxPixelRatio: 1.75,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    bloomEnabled: true,
    bloomStrength: 0.4,
    bloomRadius: 0.48,
    bloomThreshold: 1.08,
    particleScale: 1.0,
    dustCount: 118,
    foliageCardsPerTree: 220,
    grassBlades: 11000,
    grassFadeStart: 18.0,
    grassFadeEnd: 24.0,
    floraScale: 1.0,
  },
};

export const MAX_DYNAMIC_POINT_LIGHTS = 4;

export const ENABLE_EXTERNAL_ASSETS = false;

export const ASSET_TARGET_HEIGHTS = {
  pineTree: 8.8,
  rock: 0.72,
  berryBush: 1.02,
  campfire: 0.85,
  fence: 2.25,
  survivor: 1.76,
  stalker: 2.08,
} as const;

export const FENCE_TARGET_WIDTH = FENCE_HALF_WIDTH * 2;

export const NEUTRAL_INPUT: SurvivalInput = {
  moveForward: 0,
  moveRight: 0,
  sprint: false,
  jump: false,
  primaryAction: false,
  primaryHeld: false,
  primaryReleased: false,
  secondaryHeld: false,
  cancelBlueprint: false,
  interact: false,
  eatBerry: false,
  toggleTorch: false,
  selectSlot: null,
  rotateBlueprintRad: 0,
  cameraMode: "FPS",
  tpsCamDist: TPS_DESIRED_DIST,
};
