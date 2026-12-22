import {
  ArrowLeft,
  Check,
  ClockCounterClockwise,
  Copy,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import ChessBoard from "./components/ChessBoard";
import LobbyOverlay from "./components/LobbyOverlay";
import PromotionModal from "./components/PromotionModal";
import SidePanel, { type OnlineSidePanelMeta } from "./components/SidePanel";
import { BOT_DIFFICULTIES, TIME_CONTROLS } from "./constants";
import { useChess } from "./hooks/useChess";
import { useOnlineChess } from "./hooks/useOnlineChess";
import type { GameStatus } from "./types";

export default function Chess() {
  const offline = useChess();
  const online = useOnlineChess();

  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const isOnlineMatchActive =
    online.phase === "PLAYING" || online.phase === "GAME_OVER";
  const isOfflineMatchActive =
    !isOnlineMatchActive &&
    (offline.status === "PLAYING" || offline.status === "GAME_OVER");
  const showLobby = !isOnlineMatchActive && !isOfflineMatchActive;

  const activeStatus: GameStatus = isOnlineMatchActive
    ? online.phase === "GAME_OVER"
      ? "GAME_OVER"
      : "PLAYING"
    : offline.status;

  const displayedSnapshot = isOnlineMatchActive
    ? online.displayedSnapshot
    : offline.displayedSnapshot;
  const liveSnapshot = isOnlineMatchActive
    ? online.liveSnapshot
    : offline.liveSnapshot;
  const flipped = isOnlineMatchActive ? online.flipped : offline.flipped;
  const selectedSquare = isOnlineMatchActive
    ? online.selectedSquare
    : offline.selectedSquare;
  const pendingPromotion = isOnlineMatchActive
    ? online.pendingPromotion
    : offline.pendingPromotion;
  const canInteractBoard = isOnlineMatchActive
    ? online.canInteractBoard
    : offline.canInteractBoard;
  const isReviewingHistory = isOnlineMatchActive
    ? online.isReviewingHistory
    : offline.isReviewingHistory;
  const viewedPly = isOnlineMatchActive ? online.viewedPly : offline.viewedPly;
  const totalPlies = isOnlineMatchActive
    ? online.totalPlies
    : offline.totalPlies;

  const handleCopyHeaderCode = async () => {
    if (!online.roomCode) return;
    try {
      await navigator.clipboard.writeText(online.roomCode);
      setCopiedCode(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedCode(false);
        copyTimerRef.current = null;
      }, 1500);
    } catch {
      // Ignore clipboard denial
    }
  };

  const onlineMeta: OnlineSidePanelMeta | undefined = isOnlineMatchActive
    ? {
        myColor: online.myColor,
        myName: online.mySlot?.name ?? "Bạn",
        opponentName: online.opponentSlot?.name ?? "Đối thủ",
        opponentConnected: online.opponentSlot?.connected ?? false,
        isMovePending: online.isMovePending,
        statusNotice: online.statusNotice,
        incomingDrawOffer: online.incomingDrawOffer,
        outgoingDrawPending: online.outgoingDrawPending,
        drawCooldownSec: online.drawCooldownSec,
        hasVotedRematch: online.hasVotedRematch,
        opponentVotedRematch: online.opponentVotedRematch,
        disconnectGraceSec: online.disconnectGraceSec,
        opponentLeftExplicitly: online.opponentLeftExplicitly,
        canClaimAbandon: online.canClaimAbandon,
        onOfferDraw: online.offerDraw,
        onRespondDraw: online.respondDrawOffer,
        onRequestRematch: online.requestRematch,
        onClaimAbandon: online.claimAbandonWin,
        onLeaveRoom: online.leaveRoom,
      }
    : undefined;

  const offlineModeTag =
    offline.config.mode === "VS_BOT"
      ? `Bot · ${BOT_DIFFICULTIES[offline.config.difficulty].label}`
      : "2 Người";

  return (
    <div className="min-h-[100dvh] w-full overflow-x-hidden bg-[#0a0a0a] text-zinc-100">
      {/* Top Portal Header */}
      <header className="sticky top-0 z-30 border-b border-zinc-900 bg-[#0a0a0a]/92 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <Link
              to="/"
              onMouseDown={(e) => e.preventDefault()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-zinc-600 hover:bg-zinc-900 hover:text-white sm:px-3"
            >
              <ArrowLeft weight="bold" className="h-3.5 w-3.5" />
              Portal
            </Link>
            <div className="flex min-w-0 items-baseline gap-2">
              <h1 className="truncate text-sm font-bold tracking-tight text-zinc-50 sm:text-base">
                Cờ Vua
              </h1>
              <span className="hidden font-mono text-[10px] uppercase tracking-widest text-zinc-500 sm:inline">
                {isOnlineMatchActive ? "Online 1v1" : "FIDE Offline"}
              </span>
            </div>
          </div>

          {!showLobby && (
            <div className="flex shrink-0 items-center gap-1.5 font-mono text-[11px] text-zinc-400 sm:gap-2">
              {isOnlineMatchActive ? (
                <>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void handleCopyHeaderCode()}
                    title="Sao chép mã phòng"
                    className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-300 transition hover:border-emerald-400 sm:px-2.5 sm:text-[11px]"
                  >
                    {copiedCode ? (
                      <Check weight="bold" className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedCode ? "Đã chép" : online.roomCode}</span>
                  </button>
                  <span className="hidden rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] sm:inline">
                    {online.role === "host" ? "Host" : "Khách"} ·{" "}
                    {TIME_CONTROLS[online.roomConfig.timeControl].shortLabel}
                  </span>
                </>
              ) : (
                <>
                  {offline.isBotThinking && (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-400/35 bg-amber-400/10 px-2 py-1 text-[10px] font-semibold text-amber-300">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
                      <span className="hidden sm:inline">
                        Bot đang suy nghĩ...
                      </span>
                      <span className="sm:hidden">Bot...</span>
                    </span>
                  )}
                  <span className="rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] sm:px-2.5 sm:text-[11px]">
                    {offlineModeTag}
                  </span>
                  <span className="hidden rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 sm:inline">
                    {TIME_CONTROLS[offline.config.timeControl].shortLabel}
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main Tabletop Workspace */}
      <main className="mx-auto flex max-w-6xl flex-col items-center justify-center gap-4 px-3 py-4 sm:gap-5 sm:px-6 sm:py-6 lg:grid lg:grid-cols-[minmax(0,1fr)_352px] lg:items-center lg:gap-7">
        <div className="flex w-full flex-col items-center gap-2.5">
          {isReviewingHistory && (
            <div className="flex w-full max-w-[min(94vw,74vh,640px)] flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/40 bg-amber-500/12 px-3 py-2 text-xs sm:max-w-[min(86vw,78vh,640px)]">
              <div className="flex items-center gap-2 text-amber-200">
                <ClockCounterClockwise
                  weight="bold"
                  className="h-4 w-4 shrink-0"
                />
                <span>
                  Đang xem lại nước{" "}
                  <strong className="font-mono tabular-nums">
                    {viewedPly}/{totalPlies}
                  </strong>{" "}
                  (đã khóa di chuyển quân)
                </span>
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={
                  isOnlineMatchActive ? online.jumpToLive : offline.jumpToLive
                }
                className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-zinc-950 transition hover:bg-amber-300"
              >
                Quay về nước hiện tại
              </button>
            </div>
          )}

          <ChessBoard
            snapshot={displayedSnapshot}
            flipped={flipped}
            selectedSquare={isReviewingHistory ? null : selectedSquare}
            canInteract={canInteractBoard}
            onSelectSquare={
              isOnlineMatchActive ? online.selectSquare : offline.selectSquare
            }
            onAttemptMove={
              isOnlineMatchActive ? online.attemptMove : offline.attemptMove
            }
          />
        </div>

        <SidePanel
          status={activeStatus}
          config={offline.config}
          playerColor={offline.playerColor}
          liveSnapshot={liveSnapshot}
          displayedSnapshot={displayedSnapshot}
          flipped={flipped}
          isBotThinking={!isOnlineMatchActive && offline.isBotThinking}
          canUndo={!isOnlineMatchActive && offline.canUndo}
          isReviewingHistory={isReviewingHistory}
          viewedPly={viewedPly}
          totalPlies={totalPlies}
          clocksMs={isOnlineMatchActive ? online.clocksMs : offline.clocksMs}
          gameOver={isOnlineMatchActive ? online.gameOver : offline.gameOver}
          isMuted={isOnlineMatchActive ? online.isMuted : offline.isMuted}
          onlineMeta={onlineMeta}
          onUndo={offline.undoMove}
          onFlip={isOnlineMatchActive ? online.toggleFlip : offline.toggleFlip}
          onResign={isOnlineMatchActive ? online.resignMatch : offline.resign}
          onNewGame={offline.openLobby}
          onRematch={offline.rematch}
          onToggleMute={
            isOnlineMatchActive ? online.toggleMute : offline.toggleMute
          }
          onJumpToPly={
            isOnlineMatchActive ? online.jumpToPly : offline.jumpToPly
          }
          onJumpToStart={
            isOnlineMatchActive ? online.jumpToStart : offline.jumpToStart
          }
          onStepBack={
            isOnlineMatchActive ? online.stepReviewBack : offline.stepReviewBack
          }
          onStepForward={
            isOnlineMatchActive
              ? online.stepReviewForward
              : offline.stepReviewForward
          }
          onJumpToLive={
            isOnlineMatchActive ? online.jumpToLive : offline.jumpToLive
          }
          getPgn={isOnlineMatchActive ? online.getPgn : offline.getPgn}
        />
      </main>

      {/* Lobby Configuration & Online Waiting Room Overlay */}
      {showLobby && (
        <LobbyOverlay
          initialConfig={offline.config}
          savedGame={offline.savedGame}
          online={online}
          onStartOffline={offline.startGame}
          onResumeSaved={offline.resumeSavedGame}
          onDiscardSaved={offline.discardSavedGame}
        />
      )}

      {/* Pawn Promotion Picker */}
      <PromotionModal
        pending={pendingPromotion}
        onSelect={
          isOnlineMatchActive
            ? online.confirmPromotion
            : offline.confirmPromotion
        }
        onCancel={
          isOnlineMatchActive
            ? online.cancelPromotion
            : offline.cancelPromotion
        }
      />
    </div>
  );
}
