import {
  ArrowCounterClockwise,
  ArrowLeft,
  Backpack,
  Broadcast,
  Camera,
  CursorClick,
  FloppyDisk,
  GearSix,
  Infinity as InfinityIcon,
  Skull,
  Snowflake,
  Trophy,
  WarningCircle,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useRef } from "react";
import { Link } from "react-router-dom";
import CraftMenu from "./components/CraftMenu";
import HudOverlay from "./components/HudOverlay";
import SettingsModal from "./components/SettingsModal";
import TitleOverlay from "./components/TitleOverlay";
import { useMistyRidge } from "./hooks/useMistyRidge";

export default function MistyRidge() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const {
    webglSupported,
    assetStatus,
    snapshot,
    perfMetrics,
    settings,
    saveSummary,
    isPointerLocked,
    craftMenuOpen,
    settingsOpen,
    toastBanner,
    zoneFading,
    startGame,
    continueSavedGame,
    saveGameNow,
    restartGame,
    continueEndless,
    resumePointerLock,
    openCraftMenu,
    closeCraftMenu,
    openSettings,
    closeSettings,
    updateSettings,
    toggleCameraMode,
    craftRecipe,
  } = useMistyRidge(containerRef);

  const showPauseResumeOverlay =
    webglSupported &&
    snapshot.phase === "PLAYING" &&
    !isPointerLocked &&
    !craftMenuOpen &&
    !settingsOpen;

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[#0e131b] text-zinc-100 select-none">
      {/* Three.js Canvas Mount */}
      <div ref={containerRef} className="absolute inset-0 h-full w-full" />

      {/* Smooth ~0.35s Black Fade Curtain for Zero-Overlap Surface <-> Cave Transition */}
      <div
        className={`pointer-events-none fixed inset-0 z-50 bg-black transition-opacity duration-[170ms] ${
          zoneFading ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* WebGL Unsupported Fallback */}
      {!webglSupported ? (
        <div className="relative z-30 flex h-full w-full items-center justify-center p-6">
          <div className="flex max-w-md flex-col items-center rounded-2xl border border-zinc-800 bg-zinc-950 p-7 text-center shadow-2xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-red-500/35 bg-red-500/10 text-red-400">
              <WarningCircle weight="duotone" className="h-7 w-7" />
            </div>
            <h1 className="mt-4 text-xl font-bold text-zinc-100">
              Trình duyệt không hỗ trợ WebGL
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-zinc-400">
              Sương Rừng (Misty Ridge) cần WebGL để hiển thị thế giới 3D. Hãy
              bật Hardware Acceleration hoặc mở trên Chrome/Edge/Firefox bản
              mới.
            </p>
            <Link
              to="/"
              onMouseDown={(e) => e.preventDefault()}
              className="mt-6 inline-flex items-center gap-2 rounded-lg bg-zinc-100 px-5 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-white"
            >
              <ArrowLeft weight="bold" className="h-4 w-4" />
              Quay về Portal
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Title Overlay */}
          {snapshot.phase === "TITLE" && (
            <TitleOverlay
              bestNights={snapshot.bestNights}
              cameraMode={settings.cameraMode}
              assetStatus={assetStatus}
              saveSummary={saveSummary}
              onStart={startGame}
              onContinue={continueSavedGame}
              onOpenSettings={openSettings}
            />
          )}

          {/* Active Survival HUD */}
          {snapshot.phase === "PLAYING" && (
            <HudOverlay
              snapshot={snapshot}
              cameraMode={settings.cameraMode}
              perfMetrics={perfMetrics}
              showPerfOverlay={settings.showPerfOverlay}
              toastBanner={toastBanner}
              onOpenCraft={openCraftMenu}
              onOpenSettings={openSettings}
            />
          )}

          {/* Pointer Lock Released / Pause Resume Overlay */}
          {showPauseResumeOverlay && (
            <div
              onClick={resumePointerLock}
              className="fixed inset-0 z-30 flex cursor-pointer items-center justify-center bg-black/60 px-4 backdrop-blur-[3px]"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.16 }}
                onClick={(e) => e.stopPropagation()}
                className="flex w-full max-w-sm flex-col items-center rounded-2xl border border-zinc-700/90 bg-zinc-950/95 p-6 text-center shadow-2xl"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-full border border-amber-400/35 bg-amber-500/15 text-amber-300">
                  <CursorClick weight="duotone" className="h-6 w-6" />
                </div>
                <h2 className="mt-3 text-lg font-bold text-zinc-50">
                  Tạm dừng điều khiển chuột
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Bấm nút bên dưới (hoặc click vùng tối) để khóa lại chuột và
                  tiếp tục sinh tồn.
                </p>

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={resumePointerLock}
                  className="mt-4 w-full rounded-xl bg-zinc-100 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-white"
                >
                  Click để tiếp tục
                </button>

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={saveGameNow}
                  className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-400/15 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-400/25"
                >
                  <FloppyDisk weight="duotone" className="h-4 w-4" />
                  Lưu nhanh ván chơi (Ngày {snapshot.dayNumber})
                </button>

                <div className="mt-3 grid w-full grid-cols-2 gap-2">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={openCraftMenu}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-600"
                  >
                    <Backpack className="h-3.5 w-3.5 text-amber-300" />
                    Chế tạo (B)
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={toggleCameraMode}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-600"
                  >
                    <Camera className="h-3.5 w-3.5 text-emerald-300" />
                    Đổi {settings.cameraMode === "FPS" ? "TPS" : "FPS"}
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={openSettings}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-600"
                  >
                    <GearSix className="h-3.5 w-3.5" />
                    Cài đặt
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={restartGame}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-600"
                  >
                    <ArrowCounterClockwise className="h-3.5 w-3.5" />
                    Chơi lại
                  </button>
                </div>

                <Link
                  to="/"
                  onMouseDown={(e) => e.preventDefault()}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 transition hover:text-zinc-100"
                >
                  <ArrowLeft weight="bold" className="h-3.5 w-3.5" />
                  Thoát về Portal
                </Link>
              </motion.div>
            </div>
          )}

          {/* Summit Beacon Victory Screen (Choose Endless or Restart) */}
          {snapshot.phase === "VICTORY" && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 px-4 backdrop-blur-md">
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.28 }}
                className="flex w-full max-w-md flex-col items-center rounded-2xl border border-cyan-400/40 bg-zinc-950 p-6 text-center shadow-2xl"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-full border border-cyan-300/50 bg-cyan-500/15 text-cyan-300 shadow-[0_0_28px_rgba(34,211,238,0.35)]">
                  <Broadcast weight="duotone" className="h-7 w-7" />
                </div>

                <span className="mt-3 font-mono text-[11px] font-bold uppercase tracking-[0.26em] text-cyan-300">
                  CỘT TÍN HIỆU ĐÃ THẮP SÁNG
                </span>
                <h2 className="mt-1 text-2xl font-black text-zinc-50">
                  Chinh phục Đỉnh Sương Tuyết!
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  Tia sáng từ Đỉnh Tuyết đã xuyên qua màn đêm chạm tới bầu trời
                  Hà Nội. Bạn có thể tiếp tục sinh tồn vô tận hoặc bắt đầu hành
                  trình mới.
                </p>

                <div className="mt-4 grid w-full grid-cols-3 gap-2">
                  <div className="rounded-xl border border-zinc-800 bg-[#0d0e11] p-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                      Sống sót
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-black tabular-nums text-zinc-50">
                      {snapshot.nightsSurvived} đêm
                    </div>
                  </div>
                  <div className="rounded-xl border border-zinc-800 bg-[#0d0e11] p-2.5">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                      Đã hạ gục
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-black tabular-nums text-cyan-200">
                      {snapshot.monstersSlain} quái
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-2.5">
                    <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-amber-300">
                      <Trophy weight="fill" className="h-3 w-3" />
                      Kỷ lục
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-black tabular-nums text-amber-200">
                      {snapshot.bestNights} đêm
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex w-full flex-col gap-2.5 sm:flex-row">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={continueEndless}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-cyan-300 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-cyan-200"
                  >
                    <InfinityIcon weight="bold" className="h-4 w-4" />
                    Chơi tiếp (Endless)
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={restartGame}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 text-sm font-semibold text-zinc-100 transition hover:border-zinc-500 hover:bg-zinc-800"
                  >
                    <ArrowCounterClockwise weight="bold" className="h-4 w-4" />
                    Chơi lại
                  </button>
                </div>

                <Link
                  to="/"
                  onMouseDown={(e) => e.preventDefault()}
                  className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 transition hover:text-zinc-100"
                >
                  <ArrowLeft weight="bold" className="h-3.5 w-3.5" />
                  Về Portal
                </Link>
              </motion.div>
            </div>
          )}

          {/* Game Over Overlay */}
          {snapshot.phase === "GAME_OVER" && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 px-4 backdrop-blur-md">
              <motion.div
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className="flex w-full max-w-md flex-col items-center rounded-2xl border border-zinc-800 bg-zinc-950 p-6 text-center shadow-2xl"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-full border border-red-500/40 bg-red-500/15 text-red-400">
                  {snapshot.gameOverCause === "COLD" ? (
                    <Snowflake weight="duotone" className="h-6 w-6 text-sky-300" />
                  ) : (
                    <Skull weight="duotone" className="h-6 w-6" />
                  )}
                </div>

                <span className="mt-3 font-mono text-[11px] font-bold uppercase tracking-[0.24em] text-red-400">
                  KẾT THÚC HÀNH TRÌNH
                </span>
                <h2 className="mt-1 text-2xl font-black text-zinc-50">
                  {snapshot.gameOverCause === "COLD"
                    ? "Kiệt sức vì giá lạnh"
                    : "Bị sinh vật rừng hạ gục"}
                </h2>

                <div className="mt-4 grid w-full grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-zinc-800 bg-[#0d0e11] p-3">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                      Sống sót
                    </div>
                    <div className="mt-0.5 font-mono text-2xl font-black tabular-nums text-zinc-50">
                      {snapshot.nightsSurvived} đêm
                    </div>
                  </div>
                  <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3">
                    <div className="flex items-center justify-center gap-1 text-[10px] uppercase tracking-wider text-amber-300">
                      <Trophy weight="fill" className="h-3 w-3" />
                      Kỷ lục
                    </div>
                    <div className="mt-0.5 font-mono text-2xl font-black tabular-nums text-amber-200">
                      {snapshot.bestNights} đêm
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex w-full gap-2.5">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={restartGame}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-zinc-100 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-white"
                  >
                    <ArrowCounterClockwise weight="bold" className="h-4 w-4" />
                    Chơi lại
                  </button>
                  <Link
                    to="/"
                    onMouseDown={(e) => e.preventDefault()}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800"
                  >
                    <ArrowLeft weight="bold" className="h-4 w-4" />
                    Về Portal
                  </Link>
                </div>
              </motion.div>
            </div>
          )}

          {/* Craft & Build Modal (B / Tab) */}
          <CraftMenu
            open={craftMenuOpen}
            snapshot={snapshot}
            onCraft={craftRecipe}
            onClose={closeCraftMenu}
          />

          {/* Settings Modal (FPS/TPS, Sensitivity, Audio, Quick Save) */}
          <SettingsModal
            open={settingsOpen}
            settings={settings}
            canQuickSave={snapshot.phase === "PLAYING"}
            onQuickSave={saveGameNow}
            onUpdate={updateSettings}
            onClose={closeSettings}
          />
        </>
      )}
    </div>
  );
}
