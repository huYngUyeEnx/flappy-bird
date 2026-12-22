import { Chess, Move } from "chess.js";
import { BOT_DIFFICULTIES, PIECE_VALUES_CP, PST_WHITE } from "../constants";
import type {
  BotDifficulty,
  BotMoveCandidate,
  ChessPieceType,
  PromotionPiece,
} from "../types";

const MATE_SCORE = 100_000;
const INF = 1_000_000;

interface SearchContext {
  deadlineMs: number;
  nodes: number;
  aborted: boolean;
  quiescenceMaxDepth: number;
}

function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 123456789;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function isPromotionPiece(p: ChessPieceType | undefined): p is PromotionPiece {
  return p === "q" || p === "r" || p === "b" || p === "n";
}

/**
 * Evaluates board position from White's perspective in centipawns.
 * Combines standard material values + mirrored Piece-Square Tables.
 */
export function evaluateBoard(chess: Chess): number {
  const board = chess.board();
  let score = 0;

  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const piece = board[row][col];
      if (!piece) continue;

      const base = PIECE_VALUES_CP[piece.type];
      const pstTable = PST_WHITE[piece.type];
      if (piece.color === "w") {
        score += base + pstTable[row * 8 + col];
      } else {
        const mirroredIdx = (7 - row) * 8 + col;
        score -= base + pstTable[mirroredIdx];
      }
    }
  }

  return score;
}

/**
 * MVV-LVA + promotion move ordering score to maximize Alpha-Beta pruning.
 */
function scoreMoveForOrdering(move: Move): number {
  let score = 0;
  if (move.captured) {
    score +=
      10 * PIECE_VALUES_CP[move.captured] - PIECE_VALUES_CP[move.piece] + 1000;
  }
  if (move.promotion) {
    score += PIECE_VALUES_CP[move.promotion] + 800;
  }
  if (move.isKingsideCastle() || move.isQueensideCastle()) {
    score += 60;
  }
  return score;
}

function orderMoves(moves: Move[]): Move[] {
  return moves.sort((a, b) => scoreMoveForOrdering(b) - scoreMoveForOrdering(a));
}

function checkTimeExpired(ctx: SearchContext): boolean {
  ctx.nodes += 1;
  if ((ctx.nodes & 511) === 0 && performance.now() >= ctx.deadlineMs) {
    ctx.aborted = true;
  }
  return ctx.aborted;
}

/**
 * Quiescence Search (captures & promotions only, strictly depth-bounded)
 * Prevents horizon-effect blunders on VERY_HARD without ever hanging the worker.
 */
function quiescence(
  chess: Chess,
  alpha: number,
  beta: number,
  qDepth: number,
  colorSign: number,
  ctx: SearchContext
): number {
  if (checkTimeExpired(ctx)) {
    return colorSign * evaluateBoard(chess);
  }

  const standPat = colorSign * evaluateBoard(chess);
  if (standPat >= beta) return beta;
  let bestAlpha = alpha;
  if (standPat > bestAlpha) bestAlpha = standPat;

  if (qDepth >= ctx.quiescenceMaxDepth) {
    return bestAlpha;
  }

  const tacticalMoves = orderMoves(
    chess
      .moves({ verbose: true })
      .filter((m) => m.isCapture() || m.isEnPassant() || m.isPromotion())
  );

  for (const mv of tacticalMoves) {
    chess.move(mv);
    const score = -quiescence(
      chess,
      -beta,
      -bestAlpha,
      qDepth + 1,
      -colorSign,
      ctx
    );
    chess.undo();

    if (ctx.aborted) return bestAlpha;
    if (score >= beta) return beta;
    if (score > bestAlpha) bestAlpha = score;
  }

  return bestAlpha;
}

/**
 * Negamax with Alpha-Beta Pruning (colorSign: +1 for White, -1 for Black).
 */
function negamax(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  colorSign: number,
  useQuiescence: boolean,
  ctx: SearchContext
): number {
  if (checkTimeExpired(ctx)) {
    return colorSign * evaluateBoard(chess);
  }

  if (chess.isCheckmate()) {
    return -MATE_SCORE + ply;
  }
  if (chess.isDraw()) {
    return 0;
  }

  if (depth <= 0) {
    if (useQuiescence) {
      return quiescence(chess, alpha, beta, 0, colorSign, ctx);
    }
    return colorSign * evaluateBoard(chess);
  }

  const moves = orderMoves(chess.moves({ verbose: true }));
  if (moves.length === 0) {
    return chess.isCheck() ? -MATE_SCORE + ply : 0;
  }

  let bestAlpha = alpha;
  for (const mv of moves) {
    chess.move(mv);
    const score = -negamax(
      chess,
      depth - 1,
      -beta,
      -bestAlpha,
      ply + 1,
      -colorSign,
      useQuiescence,
      ctx
    );
    chess.undo();

    if (ctx.aborted) return bestAlpha;
    if (score >= beta) return beta;
    if (score > bestAlpha) bestAlpha = score;
  }

  return bestAlpha;
}

export interface BestMoveSearchResult {
  move: BotMoveCandidate | null;
  evalCp: number;
  depthReached: number;
}

/**
 * Finds the best move for the side to move in `fen` according to difficulty spec.
 * Runs synchronously inside the dedicated Web Worker so UI stays at 60fps.
 */
export function findBestMove(
  fen: string,
  difficulty: BotDifficulty,
  seed: number
): BestMoveSearchResult {
  const chess = new Chess(fen);
  const rawMoves = chess.moves({ verbose: true });

  if (rawMoves.length === 0) {
    return { move: null, evalCp: 0, depthReached: 0 };
  }

  const toCandidate = (mv: Move): BotMoveCandidate => ({
    from: mv.from,
    to: mv.to,
    promotion: isPromotionPiece(mv.promotion) ? mv.promotion : undefined,
  });

  if (rawMoves.length === 1) {
    return {
      move: toCandidate(rawMoves[0]),
      evalCp: evaluateBoard(chess),
      depthReached: 1,
    };
  }

  const spec = BOT_DIFFICULTIES[difficulty];
  const rng = createSeededRng(seed);
  const colorSign = chess.turn() === "w" ? 1 : -1;
  const startTime = performance.now();
  const deadlineMs = startTime + spec.timeLimitMs;

  const moves = orderMoves(rawMoves);

  // EASY / MEDIUM / HARD: direct fixed-depth search; VERY_HARD: iterative deepening 2 -> 4 with time cap
  const startDepth = difficulty === "VERY_HARD" ? 2 : spec.depth;
  const maxDepth = spec.depth;

  let bestResult: BestMoveSearchResult = {
    move: toCandidate(moves[0]),
    evalCp: 0,
    depthReached: 0,
  };

  for (let currentDepth = startDepth; currentDepth <= maxDepth; currentDepth++) {
    const ctx: SearchContext = {
      deadlineMs,
      nodes: 0,
      aborted: false,
      quiescenceMaxDepth: spec.quiescenceMaxDepth,
    };

    const scoredMoves: Array<{ move: Move; score: number }> = [];
    let alpha = -INF;
    const beta = INF;

    // On VERY_HARD iterative deepening, search previous best move first for maximal cutoffs
    if (bestResult.move && currentDepth > startDepth) {
      const prevIdx = moves.findIndex(
        (m) =>
          m.from === bestResult.move?.from &&
          m.to === bestResult.move?.to &&
          m.promotion === bestResult.move?.promotion
      );
      if (prevIdx > 0) {
        const [pv] = moves.splice(prevIdx, 1);
        moves.unshift(pv);
      }
    }

    for (const mv of moves) {
      chess.move(mv);
      const score = -negamax(
        chess,
        currentDepth - 1,
        -beta,
        -alpha,
        1,
        -colorSign,
        spec.useQuiescence,
        ctx
      );
      chess.undo();

      if (ctx.aborted) {
        break;
      }

      scoredMoves.push({ move: mv, score });
      // For deterministic hard/very_hard search, narrow alpha window strictly
      if (spec.topPoolSize === 1 && score > alpha) {
        alpha = score;
      }
    }

    if (ctx.aborted && scoredMoves.length === 0) {
      break;
    }

    if (!ctx.aborted || bestResult.depthReached === 0) {
      scoredMoves.sort((a, b) => b.score - a.score);

      // Apply controlled randomness / weighted pool for EASY & MEDIUM
      let chosen = scoredMoves[0];
      if (spec.noiseCp > 0 && scoredMoves.length > 1) {
        const poolSize = Math.min(spec.topPoolSize, scoredMoves.length);
        const topScore = scoredMoves[0].score;

        // Avoid throwing away a forced checkmate on MEDIUM, allow mild variance on EASY
        const candidates = scoredMoves.slice(0, poolSize).filter((item) => {
          if (topScore > MATE_SCORE - 100 && difficulty !== "EASY") {
            return item.score > MATE_SCORE - 100;
          }
          return topScore - item.score <= spec.noiseCp * 2.2;
        });

        if (candidates.length > 1) {
          let bestNoisy = candidates[0];
          let bestNoisyScore = -INF;
          for (const c of candidates) {
            const jitter = (rng() * 2 - 1) * spec.noiseCp;
            const noisy = c.score + jitter;
            if (noisy > bestNoisyScore) {
              bestNoisyScore = noisy;
              bestNoisy = c;
            }
          }
          chosen = bestNoisy;
        }
      }

      bestResult = {
        move: toCandidate(chosen.move),
        evalCp: colorSign * chosen.score,
        depthReached: currentDepth,
      };
    }

    if (ctx.aborted || performance.now() >= deadlineMs) {
      break;
    }
  }

  return bestResult;
}
