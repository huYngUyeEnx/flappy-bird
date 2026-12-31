import {
  ArrowCounterClockwise,
  ArrowLeft,
  CircleNotch,
  GearSix,
  Play,
  TreeEvergreen,
  Trophy,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router-dom";
import type { AssetLoadStatus, CameraMode, SaveSummaryInfo } from "../types";

interface TitleOverlayProps {
  bestNights: number;
  cameraMode: CameraMode;
  assetStatus: AssetLoadStatus;
  saveSummary: SaveSummaryInfo | null;
  onStart: () => void;
  onContinue: () => void;
  onOpenSettings: () => void;
}

export default function TitleOverlay({
  bestNights,
  cameraMode,
  assetStatus,
  saveSummary,
  onStart,
  onContinue,
  onOpenSettings,
}: TitleOverlayProps) {
  const progressPct =
    assetStatus.total > 0
      ? Math.min(100, Math.round((assetStatus.loaded / assetStatus.total) * 100))
      : 100;

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between bg-gradient-to-b from-[#091320]/40 via-[#091320]/15 to-[#060a12]/85 p-4 sm:p-6">
      {/* Focused Bottom Scrim Gradient so Controls & Hint stay sharp while letting the bright Ghibli sky shine */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 h-[36vh] bg-gradient-to-t from-[#05080f]/95 via-[#070b14]/70 to-transparent" />

      {/* Top Bar */}
      <div className="relative z-10 flex items-center justify-between">
        <Link
          to="/"
          onMouseDown={(e) => e.preventDefault()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-950/70 px-3 py-1.5 text-xs font-semibold text-zinc-100 shadow-sm backdrop-blur-md transition hover:border-white/30 hover:bg-zinc-900/85 hover:text-white"
        >
          <ArrowLeft weight="bold" className="h-3.5 w-3.5" />
          Portal
        </Link>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-950/70 px-3 py-1.5 text-xs font-semibold text-zinc-100 shadow-sm backdrop-blur-md transition hover:border-white/30 hover:bg-zinc-900/85 hover:text-white"
        >
          <GearSix weight="bold" className="h-4 w-4 text-amber-300" />
          Cài đặt ({cameraMode})
        </button>
      </div>

      {/* Center Hero Card */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="relative z-10 mx-auto flex w-full max-w-xl flex-col items-center text-center"
      >
        <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/35 bg-zinc-950/75 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200 backdrop-blur-md">
          <TreeEvergreen weight="duotone" className="h-3.5 w-3.5 text-emerald-400" />
          <span>Sương Rừng · 3D Survival</span>
        </div>

        <h1 className="mt-4 text-4xl font-black tracking-tight text-zinc-50 drop-shadow-[0_6px_28px_rgba(6,12,24,0.85)] sm:text-6xl">
          SƯƠNG RỪNG
        </h1>
        <p className="mt-1 font-mono text-xs font-semibold uppercase tracking-[0.28em] text-amber-200 drop-shadow-[0_2px_10px_rgba(6,12,24,0.9)]">
          MISTY RIDGE
        </p>

        <p className="mt-3 max-w-md rounded-xl border border-white/10 bg-zinc-950/55 px-4 py-2 text-sm leading-relaxed text-zinc-100 backdrop-blur-sm drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
          Sinh tồn vô tận trên sườn đồi rừng thông sương mù nhìn xuống chân trời
          đô thị. Chặt gỗ dựng Lửa trại trước khi đêm xuống và giữ vững phòng
          tuyến trước bóng tối.
        </p>

        {bestNights > 0 && (
          <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-950/65 px-4 py-1.5 text-xs font-semibold text-amber-200 backdrop-blur-md">
            <Trophy weight="fill" className="h-4 w-4 text-amber-300" />
            <span>Kỷ lục cá nhân: {bestNights} đêm sống sót</span>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {saveSummary ? (
            <>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onContinue}
                className="inline-flex items-center gap-2.5 rounded-xl bg-amber-300 px-7 py-3.5 text-sm font-bold text-zinc-950 shadow-[0_14px_34px_rgba(0,0,0,0.6)] transition hover:bg-amber-200 active:scale-[0.98]"
              >
                <Play weight="fill" className="h-4 w-4" />
                Tiếp tục (Ngày {saveSummary.dayNumber} · {saveSummary.activeZone === "CAVE" ? "Hang Sâu" : "Rừng"})
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onStart}
                className="inline-flex items-center gap-2 rounded-xl border border-white/25 bg-zinc-950/80 px-5 py-3.5 text-sm font-semibold text-zinc-100 backdrop-blur-md transition hover:border-white/45 hover:bg-zinc-900"
              >
                <ArrowCounterClockwise weight="bold" className="h-4 w-4" />
                Chơi mới
              </button>
            </>
          ) : (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onStart}
              className="inline-flex items-center gap-2.5 rounded-xl bg-zinc-100 px-8 py-3.5 text-sm font-bold text-zinc-950 shadow-[0_14px_34px_rgba(0,0,0,0.6)] transition hover:bg-white active:scale-[0.98]"
            >
              <Play weight="fill" className="h-4 w-4" />
              Vào rừng sinh tồn
            </button>
          )}
        </div>

        {/* Non-blocking Asset Manifest Check Indicator (auto-hides once ready/fallback) */}
        <AnimatePresence>
          {!assetStatus.ready && (
            <motion.div
              key="asset-loading-pill"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="mt-3 flex w-full max-w-xs flex-col items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950/80 px-3.5 py-2 backdrop-blur-md"
            >
              <div className="flex w-full items-center justify-between text-[10px] font-mono text-zinc-300">
                <span className="inline-flex items-center gap-1.5">
                  <CircleNotch className="h-3 w-3 animate-spin text-amber-300" />
                  Đang nạp tài nguyên 3D...
                </span>
                <span className="tabular-nums text-zinc-400">
                  {assetStatus.loaded}/{assetStatus.total}
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-amber-400 transition-all duration-150"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Compact PC Controls Guide (high-contrast card over dark scrim) */}
        <div className="mt-6 grid w-full grid-cols-2 gap-2.5 rounded-2xl border border-zinc-700/80 bg-[#080a10]/90 p-3.5 text-left text-[11px] text-zinc-200 shadow-[0_14px_36px_rgba(0,0,0,0.65)] backdrop-blur-md sm:grid-cols-3">
          <div>
            <span className="font-mono font-bold text-zinc-50">WASD · Shift</span>
            <div className="text-zinc-300/90">Di chuyển / Chạy nhanh</div>
          </div>
          <div>
            <span className="font-mono font-bold text-zinc-50">Chuột trái (Giữ)</span>
            <div className="text-zinc-300/90">Chặt / Đánh mạnh (0.35s)</div>
          </div>
          <div>
            <span className="font-mono font-bold text-sky-300">Chuột phải</span>
            <div className="text-zinc-300/90">Đỡ đòn · Parry chuẩn (0.22s)</div>
          </div>
          <div>
            <span className="font-mono font-bold text-amber-200">B / Tab · 1–6</span>
            <div className="text-zinc-300/90">Chế tạo 3 tầng / Đổi Hotbar</div>
          </div>
          <div>
            <span className="font-mono font-bold text-zinc-50">E · Q · F</span>
            <div className="text-zinc-300/90">Nhặt-Ngủ / Hồi máu / Đèn</div>
          </div>
          <div>
            <span className="font-mono font-bold text-emerald-300">V · R</span>
            <div className="text-zinc-300/90">Đổi FPS-TPS / Xoay Blueprint</div>
          </div>
        </div>
      </motion.div>

      <div className="relative z-10 text-center font-mono text-[10px] font-medium uppercase tracking-widest text-zinc-300/85 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
        Tối ưu cho bàn phím &amp; chuột (Pointer Lock)
      </div>
    </div>
  );
}
