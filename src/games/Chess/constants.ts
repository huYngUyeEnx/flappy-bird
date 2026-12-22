import type {
  BotDifficulty,
  ChessPieceType,
  PromotionPiece,
  TimeControlId,
  TimeControlPreset,
} from "./types";

export const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
export const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"] as const;

export const PROMOTION_OPTIONS: ReadonlyArray<{
  type: PromotionPiece;
  label: string;
}> = [
  { type: "q", label: "Hậu" },
  { type: "r", label: "Xe" },
  { type: "b", label: "Tượng" },
  { type: "n", label: "Mã" },
];

// Centipawn piece values for AI evaluation
export const PIECE_VALUES_CP: Record<ChessPieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20000,
};

// Standard material points for HUD advantage display
export const MATERIAL_POINTS: Record<ChessPieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export const CAPTURED_SORT_ORDER: Record<ChessPieceType, number> = {
  q: 5,
  r: 4,
  b: 3,
  n: 2,
  p: 1,
  k: 0,
};

// Piece-Square Tables (64 squares, White perspective: index 0 = a8 .. index 63 = h1)
// For Black pieces, flip rank index: mirroredIdx = (7 - row) * 8 + col
export const PST_WHITE: Record<ChessPieceType, readonly number[]> = {
  p: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 22, 22, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  n: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  b: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 6, 10, 10, 6, 0, -10,
    -10, 6, 6, 10, 10, 6, 6, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  r: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  q: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  k: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

// AI Difficulty Configurations
export interface DifficultySpec {
  id: BotDifficulty;
  label: string;
  desc: string;
  depth: number;
  useQuiescence: boolean;
  quiescenceMaxDepth: number;
  timeLimitMs: number;
  noiseCp: number;
  topPoolSize: number;
  minThinkMs: number;
}

export const BOT_DIFFICULTIES: Record<BotDifficulty, DifficultySpec> = {
  EASY: {
    id: "EASY",
    label: "Dễ",
    desc: "Độ sâu 1, thỉnh thoảng bỏ sót nước — hợp người mới.",
    depth: 1,
    useQuiescence: false,
    quiescenceMaxDepth: 0,
    timeLimitMs: 300,
    noiseCp: 130,
    topPoolSize: 4,
    minThinkMs: 360,
  },
  MEDIUM: {
    id: "MEDIUM",
    label: "Vừa",
    desc: "Độ sâu 2, khai cuộc đa dạng, ít mắc lỗi đơn giản.",
    depth: 2,
    useQuiescence: false,
    quiescenceMaxDepth: 0,
    timeLimitMs: 650,
    noiseCp: 22,
    topPoolSize: 2,
    minThinkMs: 420,
  },
  HARD: {
    id: "HARD",
    label: "Khó",
    desc: "Độ sâu 3 + Alpha-Beta, bắt chiến thuật & ăn quân sắc.",
    depth: 3,
    useQuiescence: false,
    quiescenceMaxDepth: 0,
    timeLimitMs: 1100,
    noiseCp: 6,
    topPoolSize: 1,
    minThinkMs: 460,
  },
  VERY_HARD: {
    id: "VERY_HARD",
    label: "Rất khó",
    desc: "Độ sâu 3–4 + Quiescence kiểm tra đổi quân liên hoàn.",
    depth: 4,
    useQuiescence: true,
    quiescenceMaxDepth: 4,
    timeLimitMs: 1450,
    noiseCp: 0,
    topPoolSize: 1,
    minThinkMs: 500,
  },
};

export const DIFFICULTY_LIST: readonly DifficultySpec[] = [
  BOT_DIFFICULTIES.EASY,
  BOT_DIFFICULTIES.MEDIUM,
  BOT_DIFFICULTIES.HARD,
  BOT_DIFFICULTIES.VERY_HARD,
];

export const TIME_CONTROLS: Record<TimeControlId, TimeControlPreset> = {
  UNLIMITED: {
    id: "UNLIMITED",
    label: "Không giới hạn",
    shortLabel: "Tự do",
    initialMs: null,
    incrementMs: 0,
  },
  BULLET_1_0: {
    id: "BULLET_1_0",
    label: "Bullet 1+0",
    shortLabel: "1+0",
    initialMs: 60_000,
    incrementMs: 0,
  },
  BLITZ_3_2: {
    id: "BLITZ_3_2",
    label: "Blitz 3+2",
    shortLabel: "3+2",
    initialMs: 180_000,
    incrementMs: 2_000,
  },
  RAPID_10_0: {
    id: "RAPID_10_0",
    label: "Rapid 10+0",
    shortLabel: "10+0",
    initialMs: 600_000,
    incrementMs: 0,
  },
};

export const TIME_CONTROL_LIST: readonly TimeControlPreset[] = [
  TIME_CONTROLS.UNLIMITED,
  TIME_CONTROLS.BULLET_1_0,
  TIME_CONTROLS.BLITZ_3_2,
  TIME_CONTROLS.RAPID_10_0,
];
