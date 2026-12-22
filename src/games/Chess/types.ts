import type { Color, PieceSymbol, Square } from "chess.js";

export type ChessColor = Color;
export type ChessPieceType = PieceSymbol;
export type ChessSquare = Square;
export type PromotionPiece = "q" | "r" | "b" | "n";

export type GameMode = "VS_BOT" | "LOCAL_2P";

export type BotDifficulty = "EASY" | "MEDIUM" | "HARD" | "VERY_HARD";

export type TimeControlId =
  | "UNLIMITED"
  | "BULLET_1_0"
  | "BLITZ_3_2"
  | "RAPID_10_0";

export type ColorPreference = "w" | "b" | "random";

export type DrawReason =
  | "stalemate"
  | "threefold"
  | "fifty-move"
  | "insufficient"
  | "draw"
  | null;

export type GameStatus = "LOBBY" | "PLAYING" | "GAME_OVER";

export type GameOverReason =
  | "checkmate"
  | "stalemate"
  | "threefold"
  | "fifty-move"
  | "insufficient"
  | "draw"
  | "agreement"
  | "timeout"
  | "resign"
  | "abandon"
  | null;

export interface BoardPiece {
  square: ChessSquare;
  type: ChessPieceType;
  color: ChessColor;
}

export interface LastMoveInfo {
  from: ChessSquare;
  to: ChessSquare;
  san: string;
  color: ChessColor;
  isCapture: boolean;
  isCastle: boolean;
  isPromotion: boolean;
}

export interface LegalTarget {
  to: ChessSquare;
  isCapture: boolean;
  isPromotion: boolean;
  isEnPassant: boolean;
  isCastle: boolean;
}

export interface CapturedPiecesMap {
  /** Pieces captured BY White (black piece symbols, sorted high -> low) */
  w: ChessPieceType[];
  /** Pieces captured BY Black (white piece symbols, sorted high -> low) */
  b: ChessPieceType[];
}

export interface ChessSnapshot {
  fen: string;
  turn: ChessColor;
  /** 8x8 matrix: row 0 = rank 8 .. row 7 = rank 1; col 0 = file a .. col 7 = file h */
  board: (BoardPiece | null)[][];
  lastMove: LastMoveInfo | null;
  inCheckSquare: ChessSquare | null;
  isCheck: boolean;
  isCheckmate: boolean;
  isStalemate: boolean;
  isDraw: boolean;
  isGameOver: boolean;
  drawReason: DrawReason;
  moveHistorySan: string[];
  capturedPieces: CapturedPiecesMap;
  /** Material difference in pawn units from White's perspective (>0 White ahead, <0 Black ahead) */
  materialAdvantage: number;
  legalTargetsBySquare: Partial<Record<ChessSquare, LegalTarget[]>>;
}

export interface GameConfig {
  mode: GameMode;
  playerColorPref: ColorPreference;
  difficulty: BotDifficulty;
  timeControl: TimeControlId;
  autoFlipLocal2P: boolean;
}

export interface TimeControlPreset {
  id: TimeControlId;
  label: string;
  shortLabel: string;
  initialMs: number | null;
  incrementMs: number;
}

export interface PendingPromotion {
  from: ChessSquare;
  to: ChessSquare;
  color: ChessColor;
}

export interface BotMoveCandidate {
  from: ChessSquare;
  to: ChessSquare;
  promotion?: PromotionPiece;
}

export interface BotWorkerRequest {
  requestId: number;
  fen: string;
  difficulty: BotDifficulty;
  seed: number;
}

export interface BotWorkerResponse {
  requestId: number;
  move: BotMoveCandidate | null;
  evalCp: number;
  depthReached: number;
}

export interface GameOverSummary {
  winner: ChessColor | "draw";
  reason: Exclude<GameOverReason, null>;
}

export interface OfflineChessSave {
  version: 1;
  savedAt: number;
  config: GameConfig;
  playerColor: ChessColor;
  flipped: boolean;
  pgn: string;
  fen: string;
  moveCount: number;
  turn: ChessColor;
  clocksMs: { w: number | null; b: number | null };
}

// ============================================================================
// Online 1v1 Multiplayer Types (Supabase Realtime Host-Authority)
// ============================================================================

export type OnlineRole = "host" | "guest";

export type OnlinePhase =
  | "IDLE"
  | "CONNECTING"
  | "WAITING"
  | "PLAYING"
  | "GAME_OVER";

export interface OnlineRoomConfig {
  hostColorPref: ColorPreference;
  timeControl: TimeControlId;
}

export interface OnlinePlayerSlot {
  clientId: string;
  name: string;
  color: ChessColor | null;
  connected: boolean;
}

export interface PendingDrawOffer {
  offerId: string;
  fromClientId: string;
  fromName: string;
}

export type OnlineChessMessage =
  | {
      type: "JOIN_REQUEST";
      payload: {
        senderClientId: string;
        name: string;
      };
    }
  | {
      type: "JOIN_ACCEPTED";
      targetClientId: string;
      payload: {
        roomCode: string;
        hostSlot: OnlinePlayerSlot;
        guestSlot: OnlinePlayerSlot;
        roomConfig: OnlineRoomConfig;
        phase: "WAITING" | "PLAYING" | "GAME_OVER";
        pgn: string;
        fen: string;
        ply: number;
        whiteMs: number | null;
        blackMs: number | null;
        clockAnchorMs: number;
        gameOver: GameOverSummary | null;
        rematchVotes: string[];
      };
    }
  | {
      type: "JOIN_REJECTED";
      targetClientId: string;
      payload: {
        reason: string;
      };
    }
  | {
      type: "SYNC_LOBBY";
      payload: {
        hostSlot: OnlinePlayerSlot;
        guestSlot: OnlinePlayerSlot | null;
        roomConfig: OnlineRoomConfig;
      };
    }
  | {
      type: "MOVE_REQUEST";
      payload: {
        senderClientId: string;
        from: ChessSquare;
        to: ChessSquare;
        promotion?: PromotionPiece;
        expectedPly: number;
        clientTs: number;
      };
    }
  | {
      type: "SYNC_MOVE";
      payload: {
        fen: string;
        pgn: string;
        lastMove: LastMoveInfo;
        san: string;
        ply: number;
        whiteMs: number | null;
        blackMs: number | null;
        clockAnchorMs: number;
        gameOver: GameOverSummary | null;
      };
    }
  | {
      type: "SYNC_STATE";
      payload: {
        phase: "WAITING" | "PLAYING" | "GAME_OVER";
        hostSlot: OnlinePlayerSlot;
        guestSlot: OnlinePlayerSlot | null;
        roomConfig: OnlineRoomConfig;
        fen: string;
        pgn: string;
        ply: number;
        whiteMs: number | null;
        blackMs: number | null;
        clockAnchorMs: number;
        gameOver: GameOverSummary | null;
        rematchVotes: string[];
      };
    }
  | {
      type: "REQUEST_SYNC";
      payload: {
        senderClientId: string;
        currentPly: number;
      };
    }
  | {
      type: "DRAW_OFFER";
      payload: {
        senderClientId: string;
        offerId: string;
      };
    }
  | {
      type: "DRAW_RESPONSE";
      payload: {
        senderClientId: string;
        offerId: string;
        accepted: boolean;
      };
    }
  | {
      type: "RESIGN_MATCH";
      payload: {
        senderClientId: string;
      };
    }
  | {
      type: "REMATCH_REQUEST";
      payload: {
        senderClientId: string;
      };
    }
  | {
      type: "CLAIM_ABANDON";
      payload: {
        senderClientId: string;
      };
    }
  | {
      type: "LEAVE_ROOM";
      payload: {
        senderClientId: string;
      };
    };
