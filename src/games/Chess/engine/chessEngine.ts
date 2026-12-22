import { Chess, DEFAULT_POSITION, Move, validateFen } from "chess.js";
import { CAPTURED_SORT_ORDER, MATERIAL_POINTS } from "../constants";
import type {
  BoardPiece,
  CapturedPiecesMap,
  ChessPieceType,
  ChessSnapshot,
  ChessSquare,
  DrawReason,
  LastMoveInfo,
  LegalTarget,
  PromotionPiece,
} from "../types";

const STARTING_COUNTS: Record<ChessPieceType, number> = {
  p: 8,
  n: 2,
  b: 2,
  r: 2,
  q: 1,
  k: 1,
};

function sortCaptured(pieces: ChessPieceType[]): ChessPieceType[] {
  return [...pieces].sort(
    (a, b) => CAPTURED_SORT_ORDER[b] - CAPTURED_SORT_ORDER[a]
  );
}

function computeDrawReason(chess: Chess): DrawReason {
  if (chess.isStalemate()) return "stalemate";
  if (chess.isThreefoldRepetition()) return "threefold";
  if (chess.isDrawByFiftyMoves()) return "fifty-move";
  if (chess.isInsufficientMaterial()) return "insufficient";
  if (chess.isDraw()) return "draw";
  return null;
}

function computeCapturedAndMaterial(
  chess: Chess,
  historyVerbose: Move[]
): { capturedPieces: CapturedPiecesMap; materialAdvantage: number } {
  const board = chess.board();
  let whiteMaterial = 0;
  let blackMaterial = 0;

  const remainingW: Record<ChessPieceType, number> = {
    p: 0,
    n: 0,
    b: 0,
    r: 0,
    q: 0,
    k: 0,
  };
  const remainingB: Record<ChessPieceType, number> = {
    p: 0,
    n: 0,
    b: 0,
    r: 0,
    q: 0,
    k: 0,
  };

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const cell = board[r][c];
      if (!cell) continue;
      if (cell.color === "w") {
        whiteMaterial += MATERIAL_POINTS[cell.type];
        remainingW[cell.type] += 1;
      } else {
        blackMaterial += MATERIAL_POINTS[cell.type];
        remainingB[cell.type] += 1;
      }
    }
  }

  const capturedByWhite: ChessPieceType[] = [];
  const capturedByBlack: ChessPieceType[] = [];

  if (historyVerbose.length > 0) {
    // Exact capture log from played moves (handles promoted pieces accurately)
    for (const mv of historyVerbose) {
      if (mv.captured) {
        if (mv.color === "w") {
          capturedByWhite.push(mv.captured);
        } else {
          capturedByBlack.push(mv.captured);
        }
      }
    }
  } else {
    // Fallback diff when loaded directly from a custom FEN without history
    const pieceTypes: ChessPieceType[] = ["q", "r", "b", "n", "p"];
    for (const pt of pieceTypes) {
      const missingB = Math.max(0, STARTING_COUNTS[pt] - remainingB[pt]);
      for (let i = 0; i < missingB; i++) capturedByWhite.push(pt);
      const missingW = Math.max(0, STARTING_COUNTS[pt] - remainingW[pt]);
      for (let i = 0; i < missingW; i++) capturedByBlack.push(pt);
    }
  }

  return {
    capturedPieces: {
      w: sortCaptured(capturedByWhite),
      b: sortCaptured(capturedByBlack),
    },
    materialAdvantage: whiteMaterial - blackMaterial,
  };
}

function buildLegalTargetsMap(
  chess: Chess
): Partial<Record<ChessSquare, LegalTarget[]>> {
  const verboseMoves = chess.moves({ verbose: true });
  const map: Partial<Record<ChessSquare, LegalTarget[]>> = {};

  for (const mv of verboseMoves) {
    let list = map[mv.from];
    if (!list) {
      list = [];
      map[mv.from] = list;
    }

    // Deduplicate promotion moves sharing the same (from, to) destination
    const existing = list.find((item) => item.to === mv.to);
    if (existing) {
      if (mv.isPromotion()) existing.isPromotion = true;
      continue;
    }

    list.push({
      to: mv.to,
      isCapture: mv.isCapture() || mv.isEnPassant(),
      isPromotion: mv.isPromotion(),
      isEnPassant: mv.isEnPassant(),
      isCastle: mv.isKingsideCastle() || mv.isQueensideCastle(),
    });
  }

  return map;
}

export interface MoveResult {
  ok: boolean;
  move: LastMoveInfo | null;
  snapshot: ChessSnapshot;
  error?: string;
}

/**
 * Pure FIDE Chess engine wrapper around chess.js v1.4 (zero React / DOM imports).
 * Emits immutable snapshots for clean UI rendering & future Online sync.
 */
export class ChessEngine {
  private readonly chess: Chess;

  constructor(fen?: string) {
    this.chess = new Chess(fen ?? DEFAULT_POSITION);
  }

  public getSnapshot(): ChessSnapshot {
    const rawBoard = this.chess.board();
    const board: (BoardPiece | null)[][] = rawBoard.map((rank) =>
      rank.map((cell) =>
        cell
          ? {
              square: cell.square,
              type: cell.type,
              color: cell.color,
            }
          : null
      )
    );

    const historyVerbose = this.chess.history({ verbose: true });
    const historySan = historyVerbose.map((m) => m.san);
    const lastVerbose =
      historyVerbose.length > 0
        ? historyVerbose[historyVerbose.length - 1]
        : null;

    const lastMove: LastMoveInfo | null = lastVerbose
      ? {
          from: lastVerbose.from,
          to: lastVerbose.to,
          san: lastVerbose.san,
          color: lastVerbose.color,
          isCapture: lastVerbose.isCapture() || lastVerbose.isEnPassant(),
          isCastle:
            lastVerbose.isKingsideCastle() || lastVerbose.isQueensideCastle(),
          isPromotion: lastVerbose.isPromotion(),
        }
      : null;

    const turn = this.chess.turn();
    const isCheck = this.chess.isCheck();
    const inCheckSquare = isCheck
      ? (this.chess.findPiece({ type: "k", color: turn })[0] ?? null)
      : null;

    const { capturedPieces, materialAdvantage } = computeCapturedAndMaterial(
      this.chess,
      historyVerbose
    );

    const isGameOver = this.chess.isGameOver();
    const legalTargetsBySquare = isGameOver
      ? {}
      : buildLegalTargetsMap(this.chess);

    return {
      fen: this.chess.fen(),
      turn,
      board,
      lastMove,
      inCheckSquare,
      isCheck,
      isCheckmate: this.chess.isCheckmate(),
      isStalemate: this.chess.isStalemate(),
      isDraw: this.chess.isDraw(),
      isGameOver,
      drawReason: computeDrawReason(this.chess),
      moveHistorySan: historySan,
      capturedPieces,
      materialAdvantage,
      legalTargetsBySquare,
    };
  }

  public isPromotionMove(from: ChessSquare, to: ChessSquare): boolean {
    const moves = this.chess.moves({ square: from, verbose: true });
    return moves.some((m) => m.to === to && m.isPromotion());
  }

  public makeMove(
    from: ChessSquare,
    to: ChessSquare,
    promotion?: PromotionPiece
  ): MoveResult {
    try {
      const moved = this.chess.move(
        promotion ? { from, to, promotion } : { from, to }
      );
      const snapshot = this.getSnapshot();
      const moveInfo: LastMoveInfo = {
        from: moved.from,
        to: moved.to,
        san: moved.san,
        color: moved.color,
        isCapture: moved.isCapture() || moved.isEnPassant(),
        isCastle: moved.isKingsideCastle() || moved.isQueensideCastle(),
        isPromotion: moved.isPromotion(),
      };
      return { ok: true, move: moveInfo, snapshot };
    } catch (err) {
      return {
        ok: false,
        move: null,
        snapshot: this.getSnapshot(),
        error: err instanceof Error ? err.message : "Nước đi không hợp lệ",
      };
    }
  }

  public undoMove(): { undone: boolean; snapshot: ChessSnapshot } {
    const undoneMove = this.chess.undo();
    return {
      undone: undoneMove !== null,
      snapshot: this.getSnapshot(),
    };
  }

  public loadFen(fen: string): { ok: boolean; snapshot: ChessSnapshot; error?: string } {
    const check = validateFen(fen);
    if (!check.ok) {
      return {
        ok: false,
        snapshot: this.getSnapshot(),
        error: check.error ?? "FEN không hợp lệ",
      };
    }
    try {
      this.chess.load(fen);
      return { ok: true, snapshot: this.getSnapshot() };
    } catch (err) {
      return {
        ok: false,
        snapshot: this.getSnapshot(),
        error: err instanceof Error ? err.message : "Không thể tải FEN",
      };
    }
  }

  public loadPgn(pgn: string): { ok: boolean; snapshot: ChessSnapshot; error?: string } {
    try {
      this.chess.loadPgn(pgn);
      return { ok: true, snapshot: this.getSnapshot() };
    } catch (err) {
      return {
        ok: false,
        snapshot: this.getSnapshot(),
        error: err instanceof Error ? err.message : "Không thể tải PGN",
      };
    }
  }

  /**
   * Produces a read-only immutable snapshot at any historical ply (0..moveCount)
   * without mutating the active live game state (for Move Review).
   */
  public getSnapshotAtPly(ply: number): ChessSnapshot {
    const liveHistory = this.chess.history({ verbose: true });
    const clampedPly = Math.max(0, Math.min(liveHistory.length, Math.floor(ply)));

    if (clampedPly === liveHistory.length) {
      return this.getSnapshot();
    }

    const replay = new Chess(DEFAULT_POSITION);
    for (let i = 0; i < clampedPly; i++) {
      const mv = liveHistory[i];
      replay.move(
        mv.promotion
          ? { from: mv.from, to: mv.to, promotion: mv.promotion }
          : { from: mv.from, to: mv.to }
      );
    }

    const rawBoard = replay.board();
    const board: (BoardPiece | null)[][] = rawBoard.map((rank) =>
      rank.map((cell) =>
        cell
          ? {
              square: cell.square,
              type: cell.type,
              color: cell.color,
            }
          : null
      )
    );

    const replayVerbose = replay.history({ verbose: true });
    const lastVerbose =
      replayVerbose.length > 0 ? replayVerbose[replayVerbose.length - 1] : null;
    const lastMove: LastMoveInfo | null = lastVerbose
      ? {
          from: lastVerbose.from,
          to: lastVerbose.to,
          san: lastVerbose.san,
          color: lastVerbose.color,
          isCapture: lastVerbose.isCapture() || lastVerbose.isEnPassant(),
          isCastle:
            lastVerbose.isKingsideCastle() || lastVerbose.isQueensideCastle(),
          isPromotion: lastVerbose.isPromotion(),
        }
      : null;

    const turn = replay.turn();
    const isCheck = replay.isCheck();
    const inCheckSquare = isCheck
      ? (replay.findPiece({ type: "k", color: turn })[0] ?? null)
      : null;
    const { capturedPieces, materialAdvantage } = computeCapturedAndMaterial(
      replay,
      replayVerbose
    );

    return {
      fen: replay.fen(),
      turn,
      board,
      lastMove,
      inCheckSquare,
      isCheck,
      isCheckmate: replay.isCheckmate(),
      isStalemate: replay.isStalemate(),
      isDraw: replay.isDraw(),
      isGameOver: replay.isGameOver(),
      drawReason: computeDrawReason(replay),
      // Keep full live move history visible so user can click any move while reviewing
      moveHistorySan: liveHistory.map((m) => m.san),
      capturedPieces,
      materialAdvantage,
      // Lock piece moves while viewing history
      legalTargetsBySquare: {},
    };
  }

  public reset(): ChessSnapshot {
    this.chess.reset();
    return this.getSnapshot();
  }

  public getPgn(): string {
    return this.chess.pgn();
  }

  public getMoveCount(): number {
    return this.chess.history().length;
  }
}
