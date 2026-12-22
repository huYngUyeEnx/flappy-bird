import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  ArrowsVertical,
  CaretLeft,
  CaretRight,
  Check,
  Copy,
  Crown,
  Flag,
  Handshake,
  Infinity as InfinityIcon,
  PlusCircle,
  SignOut,
  SkipBack,
  SkipForward,
  SpeakerHigh,
  SpeakerSlash,
  WifiSlash,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { BOT_DIFFICULTIES } from "../constants";
import type {
  ChessColor,
  ChessPieceType,
  ChessSnapshot,
  GameConfig,
  GameOverSummary,
  GameStatus,
  PendingDrawOffer,
} from "../types";
import { ChessPieceSvg } from "./ChessPieces";

export interface OnlineSidePanelMeta {
  myColor: ChessColor | null;
  myName: string;
  opponentName: string;
  opponentConnected: boolean;
  isMovePending: boolean;
  statusNotice: string | null;
  incomingDrawOffer: PendingDrawOffer | null;
  outgoingDrawPending: boolean;
  drawCooldownSec: number;
  hasVotedRematch: boolean;
  opponentVotedRematch: boolean;
  disconnectGraceSec: number | null;
  opponentLeftExplicitly: boolean;
  canClaimAbandon: boolean;
  onOfferDraw: () => void;
  onRespondDraw: (accepted: boolean) => void;
  onRequestRematch: () => void;
  onClaimAbandon: () => void;
  onLeaveRoom: () => void;
}

interface SidePanelProps {
  status: GameStatus;
  config: GameConfig;
  playerColor: ChessColor;
  liveSnapshot: ChessSnapshot;
  displayedSnapshot: ChessSnapshot;
  flipped: boolean;
  isBotThinking: boolean;
  canUndo: boolean;
  isReviewingHistory: boolean;
  viewedPly: number;
  totalPlies: number;
  clocksMs: { w: number | null; b: number | null };
  gameOver: GameOverSummary | null;
  isMuted: boolean;
  onlineMeta?: OnlineSidePanelMeta;
  onUndo: () => void;
  onFlip: () => void;
  onResign: () => void;
  onNewGame: () => void;
  onRematch: () => void;
  onToggleMute: () => void;
  onJumpToPly: (ply: number) => void;
  onJumpToStart: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onJumpToLive: () => void;
  getPgn: () => string;
}

function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped < 10_000) {
    const secs = Math.floor(clamped / 1000);
    const tenths = Math.floor((clamped % 1000) / 100);
    return `00:0${secs}.${tenths}`;
  }
  const totalSec = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function describeGameOver(summary: GameOverSummary): {
  title: string;
  subtitle: string;
} {
  const winnerLabel =
    summary.winner === "w"
      ? "Trắng thắng"
      : summary.winner === "b"
        ? "Đen thắng"
        : "Hòa cờ";

  const reasonMap: Record<GameOverSummary["reason"], string> = {
    checkmate: "Chiếu bí (Checkmate)",
    stalemate: "Hòa hết nước đi (Stalemate)",
    threefold: "Hòa lặp lại thế cờ 3 lần",
    "fifty-move": "Hòa theo luật 50 nước",
    insufficient: "Hòa do không đủ lực chiếu bí",
    agreement: "Hai bên đồng ý hòa cờ",
    draw: "Hòa theo luật FIDE",
    timeout: "Hết thời gian thi đấu",
    resign: "Đối thủ đầu hàng",
    abandon: "Đối thủ bỏ cuộc / mất kết nối",
  };

  return { title: winnerLabel, subtitle: reasonMap[summary.reason] };
}

async function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function PlayerStrip({
  color,
  label,
  isActiveTurn,
  isThinking,
  connectionDot,
  clockMs,
  capturedPieces,
  advantage,
}: {
  color: ChessColor;
  label: string;
  isActiveTurn: boolean;
  isThinking: boolean;
  connectionDot?: "online" | "offline";
  clockMs: number | null;
  capturedPieces: ChessPieceType[];
  advantage: number;
}) {
  const capturedPieceColor: ChessColor = color === "w" ? "b" : "w";
  const isLowTime = clockMs !== null && clockMs < 10_000;

  return (
    <div
      className={`rounded-xl border px-3 py-2 transition-colors ${
        isActiveTurn
          ? "border-zinc-600 bg-zinc-900/95"
          : "border-zinc-800/80 bg-[#0d0e11]"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-3 w-3 shrink-0 rounded-sm border ${
              color === "w"
                ? "border-zinc-400 bg-[#f4efe4]"
                : "border-zinc-500 bg-[#1d2027]"
            }`}
          />
          <span className="truncate text-xs font-bold text-zinc-100">
            {label}
          </span>
          {connectionDot && (
            <span
              title={
                connectionDot === "online" ? "Đang trực tuyến" : "Mất kết nối"
              }
              className={`h-2 w-2 shrink-0 rounded-full ${
                connectionDot === "online"
                  ? "bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.7)]"
                  : "animate-pulse bg-red-500"
              }`}
            />
          )}
          {isThinking && (
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
              Đang suy nghĩ...
            </span>
          )}
        </div>

        {/* Clock */}
        <div
          className={`flex min-w-[76px] shrink-0 items-center justify-center rounded-lg border px-2 py-1 font-mono text-sm font-bold tabular-nums ${
            clockMs === null
              ? "border-zinc-800 bg-zinc-950 text-zinc-500"
              : isLowTime && isActiveTurn
                ? "border-red-500/70 bg-red-500/15 text-red-300"
                : isActiveTurn
                  ? "border-amber-400/50 bg-zinc-950 text-amber-200"
                  : "border-zinc-800 bg-zinc-950 text-zinc-400"
          }`}
        >
          {clockMs === null ? (
            <InfinityIcon className="h-4 w-4" />
          ) : (
            formatClock(clockMs)
          )}
        </div>
      </div>

      {/* Captured Pieces & Material Diff */}
      <div className="mt-1.5 flex min-h-[18px] flex-wrap items-center gap-0.5">
        {capturedPieces.map((pt, idx) => (
          <span key={`${pt}-${idx}`} className="h-4 w-4">
            <ChessPieceSvg type={pt} color={capturedPieceColor} />
          </span>
        ))}
        {advantage > 0 && (
          <span className="ml-1 font-mono text-[11px] font-bold tabular-nums text-emerald-400">
            +{advantage}
          </span>
        )}
        {capturedPieces.length === 0 && advantage <= 0 && (
          <span className="text-[10px] text-zinc-600">Chưa ăn quân</span>
        )}
      </div>
    </div>
  );
}

export default function SidePanel({
  status,
  config,
  playerColor,
  liveSnapshot,
  displayedSnapshot,
  flipped,
  isBotThinking,
  canUndo,
  isReviewingHistory,
  viewedPly,
  totalPlies,
  clocksMs,
  gameOver,
  isMuted,
  onlineMeta,
  onUndo,
  onFlip,
  onResign,
  onNewGame,
  onRematch,
  onToggleMute,
  onJumpToPly,
  onJumpToStart,
  onStepBack,
  onStepForward,
  onJumpToLive,
  getPgn,
}: SidePanelProps) {
  const historyEndRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const resignConfirmTimerRef = useRef<number | null>(null);
  const [copiedKind, setCopiedKind] = useState<"pgn" | "fen" | null>(null);
  const [confirmingResign, setConfirmingResign] = useState<boolean>(false);

  const isOnline = onlineMeta !== undefined;

  useEffect(() => {
    if (!isReviewingHistory) {
      historyEndRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "end",
      });
    }
  }, [totalPlies, isReviewingHistory]);

  useEffect(() => {
    if (status !== "PLAYING") {
      setConfirmingResign(false);
    }
  }, [status]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (resignConfirmTimerRef.current !== null) {
        window.clearTimeout(resignConfirmTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async (kind: "pgn" | "fen") => {
    const content =
      kind === "pgn" ? getPgn() || liveSnapshot.fen : displayedSnapshot.fen;
    const ok = await copyTextSafe(content);
    if (!ok) return;
    setCopiedKind(kind);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedKind(null);
      copyTimerRef.current = null;
    }, 1600);
  };

  const handleResignClick = () => {
    if (!isOnline) {
      onResign();
      return;
    }
    if (confirmingResign) {
      setConfirmingResign(false);
      if (resignConfirmTimerRef.current !== null) {
        window.clearTimeout(resignConfirmTimerRef.current);
        resignConfirmTimerRef.current = null;
      }
      onResign();
      return;
    }
    // 2-step Online Resign confirmation (auto-resets after 4s)
    setConfirmingResign(true);
    if (resignConfirmTimerRef.current !== null) {
      window.clearTimeout(resignConfirmTimerRef.current);
    }
    resignConfirmTimerRef.current = window.setTimeout(() => {
      setConfirmingResign(false);
      resignConfirmTimerRef.current = null;
    }, 4000);
  };

  const topColor: ChessColor = flipped ? "w" : "b";
  const bottomColor: ChessColor = flipped ? "b" : "w";

  const labelForColor = (c: ChessColor): string => {
    const colorText = c === "w" ? "Trắng" : "Đen";
    if (onlineMeta) {
      if (onlineMeta.myColor === c) {
        return `Bạn (${colorText})`;
      }
      return `${onlineMeta.opponentName} (${colorText})`;
    }
    if (config.mode === "LOCAL_2P") {
      return `Người chơi (${colorText})`;
    }
    if (c === playerColor) {
      return `Bạn (${colorText})`;
    }
    return `Bot · ${BOT_DIFFICULTIES[config.difficulty].label} (${colorText})`;
  };

  const connectionDotFor = (c: ChessColor): "online" | "offline" | undefined => {
    if (!onlineMeta) return undefined;
    if (onlineMeta.myColor === c) return "online";
    return onlineMeta.opponentConnected ? "online" : "offline";
  };

  const advantageFor = (c: ChessColor): number => {
    if (c === "w") return Math.max(0, displayedSnapshot.materialAdvantage);
    return Math.max(0, -displayedSnapshot.materialAdvantage);
  };

  const movePairs: Array<{ num: number; w: string; b?: string }> = [];
  for (let i = 0; i < liveSnapshot.moveHistorySan.length; i += 2) {
    movePairs.push({
      num: Math.floor(i / 2) + 1,
      w: liveSnapshot.moveHistorySan[i],
      b: liveSnapshot.moveHistorySan[i + 1],
    });
  }

  const gameOverInfo = gameOver ? describeGameOver(gameOver) : null;

  return (
    <aside className="flex w-full flex-col gap-2.5 rounded-2xl border border-zinc-800 bg-zinc-950 p-3.5 shadow-xl lg:h-[min(82vh,680px)]">
      {/* Online Opponent Disconnect 30s Grace Banner */}
      {onlineMeta &&
        status === "PLAYING" &&
        (onlineMeta.disconnectGraceSec !== null ||
          onlineMeta.opponentLeftExplicitly) && (
          <div className="rounded-xl border border-red-500/45 bg-red-500/12 p-3 text-xs">
            <div className="flex items-center gap-2 font-bold text-red-300">
              <WifiSlash weight="bold" className="h-4 w-4 shrink-0" />
              <span>
                {onlineMeta.opponentLeftExplicitly
                  ? "Đối thủ đã rời khỏi phòng"
                  : onlineMeta.disconnectGraceSec !== null &&
                      onlineMeta.disconnectGraceSec > 0
                    ? `Đối thủ mất kết nối — chờ ${onlineMeta.disconnectGraceSec}s...`
                    : "Đối thủ không quay lại sau 30s"}
              </span>
            </div>
            {onlineMeta.canClaimAbandon && (
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onlineMeta.onClaimAbandon}
                  className="flex-1 rounded-lg bg-emerald-400 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-300"
                >
                  Nhận thắng
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onlineMeta.onLeaveRoom}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500"
                >
                  Rời phòng
                </button>
              </div>
            )}
          </div>
        )}

      {/* Online Incoming Draw Offer Banner */}
      {onlineMeta && status === "PLAYING" && onlineMeta.incomingDrawOffer && (
        <div className="rounded-xl border border-amber-400/50 bg-amber-500/12 p-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-amber-200">
            <Handshake weight="duotone" className="h-4 w-4 shrink-0" />
            <span>{onlineMeta.incomingDrawOffer.fromName} đề nghị hòa cờ</span>
          </div>
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onlineMeta.onRespondDraw(true)}
              className="flex-1 rounded-lg bg-amber-400 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-amber-300"
            >
              Chấp nhận hòa
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onlineMeta.onRespondDraw(false)}
              className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500"
            >
              Từ chối
            </button>
          </div>
        </div>
      )}

      {/* Status Banner / Game Over Summary */}
      {gameOverInfo ? (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-300">
              <Crown weight="fill" className="h-4 w-4 shrink-0" />
              <span className="text-sm font-bold">{gameOverInfo.title}</span>
            </div>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onToggleMute}
              title={isMuted ? "Bật âm thanh" : "Tắt âm thanh"}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-zinc-700 bg-zinc-900 text-zinc-400 transition hover:border-zinc-500 hover:text-zinc-100"
            >
              {isMuted ? (
                <SpeakerSlash className="h-3.5 w-3.5" />
              ) : (
                <SpeakerHigh className="h-3.5 w-3.5 text-amber-300" />
              )}
            </button>
          </div>
          <p className="mt-0.5 text-xs text-zinc-300">
            {gameOverInfo.subtitle}
          </p>

          {onlineMeta ? (
            <div className="mt-2.5 space-y-2">
              {onlineMeta.opponentVotedRematch && !onlineMeta.hasVotedRematch && (
                <p className="text-[11px] font-semibold text-emerald-300">
                  {onlineMeta.opponentName} muốn tái đấu (đổi màu quân)!
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={
                    onlineMeta.hasVotedRematch || !onlineMeta.opponentConnected
                  }
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onlineMeta.onRequestRematch}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-400 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <ArrowsClockwise weight="bold" className="h-3.5 w-3.5" />
                  {onlineMeta.hasVotedRematch
                    ? "Đang chờ đối thủ (1/2)..."
                    : onlineMeta.opponentVotedRematch
                      ? "Đồng ý tái đấu"
                      : "Tái đấu (đổi màu)"}
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onlineMeta.onLeaveRoom}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800"
                >
                  Rời phòng
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onRematch}
                className="flex-1 rounded-lg bg-zinc-100 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-white"
              >
                Đấu lại
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onNewGame}
                className="flex-1 rounded-lg border border-zinc-700 bg-zinc-900 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800"
              >
                Đổi chế độ
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#0d0e11] px-3 py-2">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                isBotThinking || onlineMeta?.isMovePending
                  ? "animate-pulse bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.85)]"
                  : liveSnapshot.isCheck
                    ? "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)]"
                    : liveSnapshot.turn === "w"
                      ? "bg-[#f4efe4]"
                      : "border border-zinc-500 bg-zinc-800"
              }`}
            />
            <span className="truncate font-semibold text-zinc-200">
              {onlineMeta?.isMovePending
                ? "Đang xác nhận nước đi..."
                : isBotThinking
                  ? "Bot đang suy nghĩ..."
                  : liveSnapshot.isCheck
                    ? `Chiếu Tướng! Lượt ${liveSnapshot.turn === "w" ? "Trắng" : "Đen"}`
                    : onlineMeta
                      ? liveSnapshot.turn === onlineMeta.myColor
                        ? "Tới lượt của bạn"
                        : `Đang chờ ${onlineMeta.opponentName}...`
                      : `Lượt đi: ${liveSnapshot.turn === "w" ? "Quân Trắng" : "Quân Đen"}`}
            </span>
          </div>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onToggleMute}
            title={isMuted ? "Bật âm thanh" : "Tắt âm thanh"}
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-100"
          >
            {isMuted ? (
              <SpeakerSlash className="h-3.5 w-3.5" />
            ) : (
              <SpeakerHigh className="h-3.5 w-3.5 text-amber-300" />
            )}
          </button>
        </div>
      )}

      {/* Brief Online Notice Toast */}
      {onlineMeta?.statusNotice && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/90 px-3 py-1.5 text-center text-[11px] text-zinc-300">
          {onlineMeta.statusNotice}
        </div>
      )}

      {/* Top Player Card */}
      <PlayerStrip
        color={topColor}
        label={labelForColor(topColor)}
        isActiveTurn={status === "PLAYING" && liveSnapshot.turn === topColor}
        isThinking={
          !isOnline &&
          isBotThinking &&
          config.mode === "VS_BOT" &&
          topColor !== playerColor
        }
        connectionDot={connectionDotFor(topColor)}
        clockMs={clocksMs[topColor]}
        capturedPieces={displayedSnapshot.capturedPieces[topColor]}
        advantage={advantageFor(topColor)}
      />

      {/* Move History + Review Controls + Copy PGN/FEN */}
      <div className="flex min-h-[165px] flex-1 flex-col overflow-hidden rounded-xl border border-zinc-800 bg-[#0c0d10]">
        <div className="flex items-center justify-between gap-1 border-b border-zinc-800/80 px-2.5 py-1.5">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
            Lịch sử ({viewedPly}/{totalPlies})
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void handleCopy("pgn")}
              disabled={totalPlies === 0}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-300 transition hover:border-zinc-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {copiedKind === "pgn" ? (
                <Check weight="bold" className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {copiedKind === "pgn" ? "Đã chép" : "PGN"}
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void handleCopy("fen")}
              className="inline-flex items-center gap-1 rounded border border-zinc-800 bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-300 transition hover:border-zinc-600 hover:text-white"
            >
              {copiedKind === "fen" ? (
                <Check weight="bold" className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              {copiedKind === "fen" ? "Đã chép" : "FEN"}
            </button>
          </div>
        </div>

        {isReviewingHistory && (
          <div className="flex items-center justify-between gap-2 border-b border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px]">
            <span className="font-medium text-amber-200">
              Xem nước {viewedPly}/{totalPlies}
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onJumpToLive}
              className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-zinc-950 transition hover:bg-amber-300"
            >
              Quay về hiện tại
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-2 py-1.5 font-mono text-xs">
          {movePairs.length === 0 ? (
            <div className="flex h-full items-center justify-center text-[11px] text-zinc-600">
              Chưa có nước đi nào
            </div>
          ) : (
            <div className="space-y-0.5">
              {movePairs.map((pair, idx) => {
                const whitePly = idx * 2 + 1;
                const blackPly = idx * 2 + 2;
                const whiteSelected = viewedPly === whitePly;
                const blackSelected =
                  pair.b !== undefined && viewedPly === blackPly;

                return (
                  <div
                    key={pair.num}
                    className="grid grid-cols-[30px_1fr_1fr] items-center gap-1 rounded px-1 py-0.5 odd:bg-zinc-900/35"
                  >
                    <span className="tabular-nums text-zinc-500">
                      {pair.num}.
                    </span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onJumpToPly(whitePly)}
                      className={`rounded px-1.5 py-0.5 text-left font-semibold transition ${
                        whiteSelected
                          ? "bg-amber-400/25 text-amber-200 ring-1 ring-amber-400/50"
                          : "text-zinc-100 hover:bg-zinc-800"
                      }`}
                    >
                      {pair.w}
                    </button>
                    {pair.b !== undefined ? (
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onJumpToPly(blackPly)}
                        className={`rounded px-1.5 py-0.5 text-left font-semibold transition ${
                          blackSelected
                            ? "bg-amber-400/25 text-amber-200 ring-1 ring-amber-400/50"
                            : "text-zinc-300 hover:bg-zinc-800"
                        }`}
                      >
                        {pair.b}
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                );
              })}
              <div ref={historyEndRef} />
            </div>
          )}
        </div>

        {/* Review Stepper Bar: |<  <  >  >| */}
        <div className="grid grid-cols-4 gap-1 border-t border-zinc-800/80 bg-zinc-950/70 p-1.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onJumpToStart}
            disabled={totalPlies === 0 || viewedPly === 0}
            title="Về nước đầu tiên"
            className="flex items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 py-1 text-zinc-300 transition hover:border-zinc-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <SkipBack weight="fill" className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onStepBack}
            disabled={totalPlies === 0 || viewedPly === 0}
            title="Lùi 1 nước (Phím ←)"
            className="flex items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 py-1 text-zinc-300 transition hover:border-zinc-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <CaretLeft weight="bold" className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onStepForward}
            disabled={!isReviewingHistory}
            title="Tiến 1 nước (Phím →)"
            className="flex items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 py-1 text-zinc-300 transition hover:border-zinc-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <CaretRight weight="bold" className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onJumpToLive}
            disabled={!isReviewingHistory}
            title="Quay về nước hiện tại"
            className="flex items-center justify-center rounded-md border border-zinc-800 bg-zinc-900 py-1 text-zinc-300 transition hover:border-zinc-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <SkipForward weight="fill" className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom Player Card */}
      <PlayerStrip
        color={bottomColor}
        label={labelForColor(bottomColor)}
        isActiveTurn={status === "PLAYING" && liveSnapshot.turn === bottomColor}
        isThinking={
          !isOnline &&
          isBotThinking &&
          config.mode === "VS_BOT" &&
          bottomColor !== playerColor
        }
        connectionDot={connectionDotFor(bottomColor)}
        clockMs={clocksMs[bottomColor]}
        capturedPieces={displayedSnapshot.capturedPieces[bottomColor]}
        advantage={advantageFor(bottomColor)}
      />

      {/* Action Controls */}
      <div className="grid grid-cols-2 gap-2 pt-0.5">
        {onlineMeta ? (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onlineMeta.onOfferDraw}
            disabled={
              status !== "PLAYING" ||
              onlineMeta.drawCooldownSec > 0 ||
              onlineMeta.outgoingDrawPending ||
              !onlineMeta.opponentConnected
            }
            className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 transition hover:border-amber-400/50 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Handshake weight="bold" className="h-3.5 w-3.5" />
            {onlineMeta.drawCooldownSec > 0
              ? `Cầu hòa (${onlineMeta.drawCooldownSec}s)`
              : "Cầu hòa"}
          </button>
        ) : (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onUndo}
            disabled={!canUndo}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowCounterClockwise weight="bold" className="h-3.5 w-3.5" />
            Đi lại
          </button>
        )}

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onFlip}
          title="Lật bàn cờ (Phím F)"
          className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-800"
        >
          <ArrowsVertical weight="bold" className="h-3.5 w-3.5" />
          Lật bàn
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={handleResignClick}
          disabled={status !== "PLAYING"}
          className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
            confirmingResign
              ? "border-red-500 bg-red-500/20 text-red-200"
              : "border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-red-500/50 hover:bg-red-500/10 hover:text-red-300"
          }`}
        >
          <Flag weight="bold" className="h-3.5 w-3.5" />
          {confirmingResign ? "Xác nhận thua?" : "Đầu hàng"}
        </button>

        {onlineMeta ? (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onlineMeta.onLeaveRoom}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/90 py-2 text-xs font-bold text-zinc-100 transition hover:border-zinc-500 hover:bg-zinc-700"
          >
            <SignOut weight="bold" className="h-3.5 w-3.5" />
            Rời phòng
          </button>
        ) : (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onNewGame}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/90 py-2 text-xs font-bold text-zinc-100 transition hover:border-zinc-500 hover:bg-zinc-700"
          >
            <PlusCircle weight="bold" className="h-3.5 w-3.5" />
            Ván mới
          </button>
        )}
      </div>
    </aside>
  );
}
