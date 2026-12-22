import {
  ArrowCounterClockwise,
  ArrowLeft,
  List,
  WarningCircle,
} from "@phosphor-icons/react";
import { useRef } from "react";
import { Link } from "react-router-dom";
import FighterHUD from "./components/FighterHUD";
import LobbyOverlay from "./components/LobbyOverlay";
import { useStreetDuel } from "./hooks/useStreetDuel";

export default function StreetDuel3D() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const {
    webglSupported,
    isInLobby,
    snapshot,
    showFightBanner,
    callouts,
    isMuted,
    toggleMute,
    startMatch,
    rematch,
    returnToLobby,
  } = useStreetDuel(containerRef);

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#12141a] text-zinc-100 select-none">
      {/* Three.js Canvas Mount */}
      <div ref={containerRef} className="absolute inset-0 h-full w-full" />

      {/* Top Navigation Utility Bar */}
      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex h-12 items-center justify-between px-3 sm:px-5">
        <Link
          to="/"
          onMouseDown={(e) => e.preventDefault()}
          className="pointer-events-auto inline-flex items-center gap-2 rounded-lg border border-zinc-700/80 bg-[#0d0f14]/82 px-3 py-1.5 text-xs font-semibold text-zinc-200 backdrop-blur-md transition hover:border-zinc-500 hover:bg-zinc-900 hover:text-white"
        >
          <ArrowLeft weight="bold" className="h-3.5 w-3.5" />
          <span>Portal</span>
        </Link>

        {webglSupported && !isInLobby && (
          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={rematch}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-[#0d0f14]/82 px-3 py-1.5 text-xs font-semibold text-zinc-200 backdrop-blur-md transition hover:border-zinc-500 hover:bg-zinc-900 hover:text-white"
            >
              <ArrowCounterClockwise weight="bold" className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Đấu lại</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={returnToLobby}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-[#0d0f14]/82 px-3 py-1.5 text-xs font-semibold text-zinc-200 backdrop-blur-md transition hover:border-zinc-500 hover:bg-zinc-900 hover:text-white"
            >
              <List weight="bold" className="h-3.5 w-3.5" />
              <span>Chế độ</span>
            </button>
          </div>
        )}
      </header>

      {/* WebGL Unsupported Fallback */}
      {!webglSupported ? (
        <div className="relative z-20 flex h-full w-full items-center justify-center p-6">
          <div className="flex max-w-md flex-col items-center rounded-2xl border border-zinc-800 bg-zinc-950 p-7 text-center shadow-2xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-red-500/35 bg-red-500/10 text-red-400">
              <WarningCircle weight="duotone" className="h-7 w-7" />
            </div>
            <h1 className="mt-4 text-xl font-bold text-zinc-100">
              Trình duyệt không hỗ trợ WebGL
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              Street Duel 3D cần WebGL để hiển thị đấu trường 3D. Vui lòng bật
              Hardware Acceleration hoặc thử mở trên Chrome, Edge, hoặc Firefox
              phiên bản mới.
            </p>
            <Link
              to="/"
              onMouseDown={(e) => e.preventDefault()}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-zinc-100 px-5 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-white"
            >
              <ArrowLeft weight="bold" className="h-4 w-4" />
              Quay về trang chủ
            </Link>
          </div>
        </div>
      ) : isInLobby ? (
        <LobbyOverlay
          initialDifficulty={snapshot.difficulty}
          onStartMatch={startMatch}
        />
      ) : (
        <FighterHUD
          snapshot={snapshot}
          showFightBanner={showFightBanner}
          callouts={callouts}
          isMuted={isMuted}
          onToggleMute={toggleMute}
          onRematch={rematch}
          onReturnToLobby={returnToLobby}
        />
      )}
    </div>
  );
}
