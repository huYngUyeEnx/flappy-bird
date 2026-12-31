import type {
  BeastAssetConfig,
  BeastCatalogEntry,
  BeastCreditEntry,
  BeastModelSlot,
  BeastRushSettings,
  BeastSlotAssetConfig,
  BiomeId,
  GraphicsQuality,
  PlayableBeastId,
  PlayableBeastSpec,
} from "./types";

// ============================================================================
// BeastRush (Linh Thú Tốc Chiến) — Centralized Data-Driven Constants
// ============================================================================

export const KMH_TO_MS = 1 / 3.6;
export const MS_TO_KMH = 3.6;

export const RACE_SEED = 20260419;
export const TRACK_LENGTH = 2600;
export const TRACK_SAMPLE_STEP = 2; // 2m spline LUT step -> 1,301 samples
export const ROAD_WIDTH = 13.0;
export const ROAD_HALF_WIDTH = ROAD_WIDTH * 0.5;
export const LANE_CLAMP_U = 5.6;

// 4 Seamless Biomes along the 2,600m Spline
export const BIOME_FOREST_END = 650;
export const BIOME_CHASM_END = 950;
export const BIOME_SAKURA_END = 1750;
export const BIOME_OCEAN_END = TRACK_LENGTH;

export const BIOME_META: Readonly<
  Record<BiomeId, { label: string; subtitle: string; accentClass: string }>
> = {
  FOREST_HILLS: {
    label: "Đồi Rừng Xanh",
    subtitle: "0m – 650m · Khởi động & gom Ngọc Năng Lượng",
    accentClass: "text-emerald-300",
  },
  CHASM_JUMP: {
    label: "Vực Gió Đá",
    subtitle: "650m – 950m · Bệ phóng vượt vực trên không",
    accentClass: "text-amber-300",
  },
  SAKURA_TUNNEL: {
    label: "Hầm Hoa Anh Đào",
    subtitle: "950m – 1.750m · Xuyên chuỗi Vòng Vàng tăng tốc",
    accentClass: "text-pink-300",
  },
  OCEAN_BRIDGE: {
    label: "Cầu Biển Ngọc",
    subtitle: "1.750m – 2.600m · Nước rút cuối tới Vạch Đích",
    accentClass: "text-cyan-300",
  },
};

// ============================================================================
// Kinematics, Jump Forgiveness, Evolution & Skills
// ============================================================================

export const COUNTDOWN_SECONDS = 2.4;

// Base speeds (m/s, converted cleanly from km/h)
export const STAGE1_MIN_SPEED = 95 * KMH_TO_MS; // 95 km/h
export const STAGE1_MAX_SPEED = 130 * KMH_TO_MS; // 130 km/h
export const STAGE2_MIN_SPEED = 125 * KMH_TO_MS; // 125 km/h
export const STAGE2_MAX_SPEED = 160 * KMH_TO_MS; // 160 km/h

export const STAGE1_SCALE = 1.0;
export const STAGE2_SCALE = 1.26;

export const ACCEL_RATE = 14.5; // m/s^2 smooth natural acceleration
export const LATERAL_SPEED = 12.8; // m/s crisp lane switching
export const LATERAL_ACCEL = 58.0; // m/s^2 responsive steering
export const MAX_BANK_ANGLE_RAD = 0.28; // ~16 deg banking tilt into turns

export const GRAVITY = -31.0; // m/s^2 snappy arcade jump arc
export const JUMP_VELOCITY = 13.8; // m/s
export const COYOTE_TIME = 0.12; // seconds
export const JUMP_BUFFER_TIME = 0.12; // seconds
export const CHASM_FALL_THRESHOLD_Y = -6.2;
export const CHASM_RECOVER_DURATION = 0.55;
export const CHASM_RECOVER_SPEED_MULT = 0.72; // gentle slowdown, never game over

// Evolution & Energy
export const EVOLUTION_ENERGY_TARGET = 10;
export const ORB_ENERGY_VALUE = 1;
export const ORB_ULT_VALUE = 6.5;
export const RING_ENERGY_VALUE = 2;
export const RING_ULT_VALUE = 15;
export const RING_BOOST_ADD_MS = 42 * KMH_TO_MS; // +42 km/h brief burst
export const RING_BOOST_DURATION = 1.35;
export const PASSIVE_ULT_CHARGE_PER_SEC = 2.6; // guarantees >= 1 Ultimate per race

// Skill 1: Lướt Gió (Wind Dash)
export const SKILL1_COOLDOWN = 4.0;
export const SKILL1_DURATION = 1.4;
export const SKILL1_BONUS_MS = 55 * KMH_TO_MS; // +55 km/h
export const SKILL1_ULT_GAIN = 9;
export const SKILL1_PUSH_RANGE_S = 8.5;
export const SKILL1_PUSH_RANGE_U = 4.4;
export const SKILL1_PUSH_IMPULSE = 14.5;

// Ultimate: Bộc Phá Siêu Tốc (Hyper Surge)
export const ULT_WINDUP_DURATION = 0.45;
export const ULT_ACTIVE_DURATION = 4.5;
export const ULT_SPEED_MIN_MS = 340 * KMH_TO_MS; // 340 km/h
export const ULT_SPEED_MAX_MS = 385 * KMH_TO_MS; // 385 km/h
export const SPEED_LINES_THRESHOLD_KMH = 200;

// Obstacle Stumble (fair penalty, never dead stop)
export const OBSTACLE_STUMBLE_DURATION = 0.55;
export const OBSTACLE_SPEED_MULT = 0.68;

// Sliding Window Culling for WebGL Props
export const SLIDING_WINDOW_BACK = 45;
export const SLIDING_WINDOW_AHEAD = 220;

// ============================================================================
// Unified Single-Source Beast Catalog (Display + Asset Config + Credits in 1 place!)
// To add ANY future `.glb`: drop file in public/assets/beast-rush/, add ID to BeastModelSlot,
// and append 1 entry below — UI cards, 3D thumbnails, loader & credits update automatically!
// ============================================================================

export const ENABLE_EXTERNAL_BEAST_ASSETS = true;

const DEFAULT_CLIP_ALIASES = {
  run: [
    "run cycle",
    "running",
    "run",
    "runcycle",
    "gallop",
    "sprint",
    "fly",
    "mixamo",
    "take 001",
  ],
  walk: ["walk cycle", "walk", "walkcycle"],
  idle: ["idle animation", "idle", "stand", "breath", "take 001"],
  creep: ["creep animation", "creep"],
  jump: ["jump", "leap", "fly", "hop"],
  skill: ["attack", "roar", "dash", "skill", "bite"],
} as const;

export const BEAST_CATALOG: readonly BeastCatalogEntry[] = [
  {
    id: "wolf",
    name: "Phong Lang",
    speciesLabel: "Sói Phong Linh",
    locomotion: "GROUND",
    tagline: "Chạy đất linh hoạt · Nước rút sắc bén",
    titleStage1: "Phong Lang · Bậc 1",
    titleStage2: "Thiên Phong Lang · Bậc 2",
    colorHex: 0x2ec4b6,
    accentHex: 0xfde047,
    rimHex: 0x7dd3fc,
    modelSlot: "wolf",
    badgeColorClass: "from-teal-400 to-cyan-300",
    stats: { speed: 88, agility: 94, surge: 86 },
    asset: {
      url: "/assets/beast-rush/wolf.glb",
      yawOffsetRad: Math.PI / 2, // Nose faces -X -> +PI/2 aligns to +Z
      targetLength: 2.35,
      targetHeight: 1.45,
      hoverHeight: 0,
      groundOffsetY: 0,
      runClipSpeedScale: 1.22,
      clipAliases: DEFAULT_CLIP_ALIASES,
    },
    credit: {
      title: "Wolf with Animations",
      author: "3DHaupt",
      license: "CC Attribution-NonCommercial-ShareAlike (Non-Commercial)",
      sourceUrl: "https://sketchfab.com/",
    },
  },
  {
    id: "phoenix",
    name: "Hỏa Phượng",
    speciesLabel: "Phượng Hoàng Lửa",
    locomotion: "AIR",
    tagline: "Lướt không uy nghi · Cánh lửa rực cháy",
    titleStage1: "Hỏa Phượng · Bậc 1",
    titleStage2: "Bất Tử Phượng Hoàng · Bậc 2",
    colorHex: 0xf97316,
    accentHex: 0xfde047,
    rimHex: 0xfdba74,
    modelSlot: "phoenix",
    badgeColorClass: "from-orange-400 to-amber-300",
    stats: { speed: 92, agility: 86, surge: 96 },
    asset: {
      url: "/assets/beast-rush/phoenix_bird.glb",
      yawOffsetRad: -Math.PI / 2, // Beak +X, wings ±Z -> -PI/2 aligns beak to +Z
      targetLength: 3.25,
      targetHeight: 1.35,
      hoverHeight: 0.3, // Lowest wingbeat tip clears road by >= 0.16m even during idle bob; body hovers ~1.05m
      groundOffsetY: 0,
      runClipSpeedScale: 1.15,
      clipAliases: DEFAULT_CLIP_ALIASES,
    },
    credit: {
      title: "Phoenix Bird",
      author: "NORBERTO-3D",
      license: "CC-BY-4.0",
      sourceUrl:
        "https://sketchfab.com/3d-models/phoenix-bird-844ba0cf144a413ea92c779f18912042",
    },
  },
  {
    id: "duc_anh",
    name: "Đức Anh",
    speciesLabel: "Chiến Binh Tốc Độ",
    locomotion: "GROUND",
    tagline: "Nhân vật đặc biệt · Bứt phá không phanh",
    titleStage1: "Đức Anh · Bậc 1",
    titleStage2: "Siêu Đức Anh · Bậc 2",
    colorHex: 0x3b82f6,
    accentHex: 0x38bdf8,
    rimHex: 0x93c5fd,
    modelSlot: "duc_anh",
    badgeColorClass: "from-blue-400 to-indigo-300",
    stats: { speed: 95, agility: 92, surge: 95 },
    asset: {
      url: "/assets/beast-rush/duc_anh_running/Running.fbx",
      pbrTextures: {
        map: "/assets/beast-rush/duc_anh_running/Meshy_AI_game_character_male_20261231_image-to-3d-texture.png",
        normalMap:
          "/assets/beast-rush/duc_anh_running/Meshy_AI_game_character_male_20261231_image-to-3d-texture_normal.png",
        roughnessMap:
          "/assets/beast-rush/duc_anh_running/Meshy_AI_game_character_male_20261231_image-to-3d-texture_roughness.png",
        metalnessMap:
          "/assets/beast-rush/duc_anh_running/Meshy_AI_game_character_male_20261231_image-to-3d-texture_metallic.png",
      },
      yawOffsetRad: 0, // Verified +Z forward from Mixamo toe & head bones!
      targetLength: 2.0,
      targetHeight: 1.92,
      hoverHeight: 0,
      groundOffsetY: 0, // Fine-tune 1-line vertical tweak (e.g. -0.03) if needed by eye
      runClipSpeedScale: 1.38,
      clipAliases: DEFAULT_CLIP_ALIASES,
    },
  },
  {
    id: "duc_quang",
    name: "Đức Quang",
    speciesLabel: "Hiệp Khách Áo Đỏ",
    locomotion: "GROUND",
    tagline: "Tốc hành cổ phong · Bứt tốc thần tốc",
    titleStage1: "Đức Quang · Bậc 1",
    titleStage2: "Thần Hành Đức Quang · Bậc 2",
    colorHex: 0xdc2626,
    accentHex: 0xfbbf24,
    rimHex: 0xfca5a5,
    modelSlot: "duc_quang",
    badgeColorClass: "from-red-500 to-amber-300",
    stats: { speed: 94, agility: 93, surge: 94 },
    asset: {
      url: "/assets/beast-rush/duc_quang_run/Run.fbx",
      pbrTextures: {
        map: "/assets/beast-rush/duc_quang_run/Meshy_AI_traditional_red_tunic_man_20261231_image-to-3d-texture.png",
        normalMap:
          "/assets/beast-rush/duc_quang_run/Meshy_AI_traditional_red_tunic_man_20261231_image-to-3d-texture_normal.png",
        roughnessMap:
          "/assets/beast-rush/duc_quang_run/Meshy_AI_traditional_red_tunic_man_20261231_image-to-3d-texture_roughness.png",
        metalnessMap:
          "/assets/beast-rush/duc_quang_run/Meshy_AI_traditional_red_tunic_man_20261231_image-to-3d-texture_metallic.png",
      },
      yawOffsetRad: 0, // Verified +Z forward from Mixamo toe & head bones!
      targetLength: 2.0,
      targetHeight: 1.92,
      hoverHeight: 0,
      groundOffsetY: 0,
      runClipSpeedScale: 1.18,
      clipAliases: DEFAULT_CLIP_ALIASES,
    },
  },
  {
    id: "duy_dat",
    name: "Duy Đạt",
    speciesLabel: "Quý Ông Tốc Biến",
    locomotion: "GROUND",
    tagline: "Vest chỉnh tề · Lao đi không ngại va chạm",
    titleStage1: "Duy Đạt · Bậc 1",
    titleStage2: "Siêu Cấp Duy Đạt · Bậc 2",
    colorHex: 0x10b981,
    accentHex: 0x34d399,
    rimHex: 0x6ee7b7,
    modelSlot: "duy_dat",
    badgeColorClass: "from-emerald-400 to-teal-300",
    stats: { speed: 93, agility: 91, surge: 96 },
    asset: {
      url: "/assets/beast-rush/duy_dat_run/Zombie%20Running.fbx",
      pbrTextures: {
        map: "/assets/beast-rush/duy_dat_run/Meshy_AI_suit_young_man_apose_20261231_image-to-3d-texture.png",
        normalMap:
          "/assets/beast-rush/duy_dat_run/Meshy_AI_suit_young_man_apose_20261231_image-to-3d-texture_normal.png",
        roughnessMap:
          "/assets/beast-rush/duy_dat_run/Meshy_AI_suit_young_man_apose_20261231_image-to-3d-texture_roughness.png",
        metalnessMap:
          "/assets/beast-rush/duy_dat_run/Meshy_AI_suit_young_man_apose_20261231_image-to-3d-texture_metallic.png",
      },
      yawOffsetRad: 0, // Verified +Z forward from Mixamo toe, head & hips vectors!
      targetLength: 2.0,
      targetHeight: 1.92,
      hoverHeight: 0,
      groundOffsetY: 0,
      runClipSpeedScale: 1.15,
      clipAliases: DEFAULT_CLIP_ALIASES,
    },
  },
];

export const PLAYABLE_BEASTS: readonly PlayableBeastSpec[] = BEAST_CATALOG;

export function isPlayableBeastId(value: unknown): value is PlayableBeastId {
  return (
    typeof value === "string" && BEAST_CATALOG.some((entry) => entry.id === value)
  );
}

export function getPlayableBeastSpec(id: PlayableBeastId): PlayableBeastSpec {
  for (let i = 0; i < BEAST_CATALOG.length; i++) {
    if (BEAST_CATALOG[i].id === id) return BEAST_CATALOG[i];
  }
  return BEAST_CATALOG[0];
}

// ============================================================================
// 6 Racers Roster (1 Player + 5 Lightweight AI Rivals: Wolves & Phoenixes)
// ============================================================================

export interface RacerRosterEntry {
  id: string;
  name: string;
  titleStage1: string;
  titleStage2: string;
  isPlayer: boolean;
  colorHex: number;
  accentHex: number;
  rimHex: number;
  modelSlot: BeastModelSlot;
  startU: number;
  startS: number;
  aiBasePace: number;
}

export const RACER_ROSTER: readonly RacerRosterEntry[] = [
  {
    id: "player",
    name: "Phong Lang",
    titleStage1: "Phong Lang · Bậc 1",
    titleStage2: "Thiên Phong Lang · Bậc 2",
    isPlayer: true,
    colorHex: 0x2ec4b6,
    accentHex: 0xfde047,
    rimHex: 0x7dd3fc,
    modelSlot: "wolf",
    startU: 0,
    startS: 8,
    aiBasePace: 1.0,
  },
  {
    id: "rival_1",
    name: "Xích Phượng",
    titleStage1: "Xích Phượng · Bậc 1",
    titleStage2: "Hồng Liên Phượng · Bậc 2",
    isPlayer: false,
    colorHex: 0xea580c,
    accentHex: 0xfef08a,
    rimHex: 0xfdba74,
    modelSlot: "phoenix",
    startU: -3.2,
    startS: 14,
    aiBasePace: 1.025,
  },
  {
    id: "rival_2",
    name: "Bạch Lang",
    titleStage1: "Bạch Lang · Bậc 1",
    titleStage2: "Băng Sương Lang · Bậc 2",
    isPlayer: false,
    colorHex: 0xe2e8f0,
    accentHex: 0x38bdf8,
    rimHex: 0xbae6fd,
    modelSlot: "wolf",
    startU: 3.2,
    startS: 14,
    aiBasePace: 1.01,
  },
  {
    id: "rival_3",
    name: "Tử Lang",
    titleStage1: "Tử Lang · Bậc 1",
    titleStage2: "Lôi Ảnh Lang · Bậc 2",
    isPlayer: false,
    colorHex: 0x7c3aed,
    accentHex: 0xf472b6,
    rimHex: 0xd8b4fe,
    modelSlot: "wolf",
    startU: -1.7,
    startS: 19,
    aiBasePace: 0.985,
  },
  {
    id: "rival_4",
    name: "Kim Phượng",
    titleStage1: "Kim Phượng · Bậc 1",
    titleStage2: "Thái Dương Phượng · Bậc 2",
    isPlayer: false,
    colorHex: 0xd97706,
    accentHex: 0xfef9c3,
    rimHex: 0xfde68a,
    modelSlot: "phoenix",
    startU: 1.7,
    startS: 19,
    aiBasePace: 0.97,
  },
  {
    id: "rival_5",
    name: "Anh Đào Lang",
    titleStage1: "Anh Đào Lang · Bậc 1",
    titleStage2: "Huyền Anh Lang · Bậc 2",
    isPlayer: false,
    colorHex: 0xec4899,
    accentHex: 0xfce7f3,
    rimHex: 0xfbcfe8,
    modelSlot: "wolf",
    startU: -4.2,
    startS: 23,
    aiBasePace: 0.955,
  },
];

// Auto-derived Asset Config & Credits from BEAST_CATALOG (zero duplication!)
const derivedSlots = {} as Record<BeastModelSlot, BeastSlotAssetConfig>;
const derivedCredits: BeastCreditEntry[] = [];
for (let i = 0; i < BEAST_CATALOG.length; i++) {
  const item = BEAST_CATALOG[i];
  derivedSlots[item.modelSlot] = item.asset;
  if (item.credit) {
    derivedCredits.push({ slot: item.modelSlot, ...item.credit });
  }
}

export const BEAST_ASSET_CONFIG: BeastAssetConfig = {
  enabled: ENABLE_EXTERNAL_BEAST_ASSETS,
  loadTimeoutMs: 25000, // Generous guard for concurrent multi-FBX + 4K PBR PNG packs
  slots: derivedSlots,
  credits: derivedCredits,
};

// ============================================================================
// Graphics Quality Presets (Half-Res Bloom + DPR Guard)
// ============================================================================

export interface BeastGraphicsPreset {
  label: string;
  summary: string;
  maxPixelRatio: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  bloomEnabled: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  petalCount: number;
  treeDensityScale: number;
}

export const GRAPHICS_PRESETS: Readonly<
  Record<GraphicsQuality, BeastGraphicsPreset>
> = {
  low: {
    label: "Thấp",
    summary: "DPR 1.0 · Tắt bóng & Bloom · Tối ưu máy yếu",
    maxPixelRatio: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 512,
    bloomEnabled: false,
    bloomStrength: 0,
    bloomRadius: 0,
    bloomThreshold: 1.6,
    petalCount: 160,
    treeDensityScale: 0.6,
  },
  medium: {
    label: "Vừa",
    summary: "DPR 1.5 · Bóng 1024 · Half-res Bloom",
    maxPixelRatio: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    bloomEnabled: true,
    bloomStrength: 0.28,
    bloomRadius: 0.4,
    bloomThreshold: 1.32,
    petalCount: 360,
    treeDensityScale: 0.85,
  },
  high: {
    label: "Cao",
    summary: "DPR 1.75 · Bóng 2048 · Full VFX & Hoa bay",
    maxPixelRatio: 1.75,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    bloomEnabled: true,
    bloomStrength: 0.34,
    bloomRadius: 0.44,
    bloomThreshold: 1.28,
    petalCount: 620,
    treeDensityScale: 1.0,
  },
};

// ============================================================================
// LocalStorage Keys (used ONLY in hooks/useBeastRush.ts — never in engine/)
// ============================================================================

export const BEST_TIME_STORAGE_KEY = "beast_rush_best_time_v1";
export const SETTINGS_STORAGE_KEY = "beast_rush_settings_v1";

export const DEFAULT_SETTINGS: BeastRushSettings = {
  selectedBeastId: "wolf",
  graphicsQuality: "medium",
  muted: false,
  volume: 0.72,
};
