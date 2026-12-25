import {
  ArrowLeft,
  GearSix,
  Play,
  TreeEvergreen,
  Trophy,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import { Link } from "react-router-dom";
import type { CameraMode } from "../types";

interface TitleOverlayProps {
  bestNights: number;
  cameraMode: CameraMode;
  onStart: () => void;
  onOpenSettings: () => void;
}

export default function TitleOverlay({
  bestNights,
  cameraMode,
  onStart,
  onOpenSettings,
}: TitleOverlayProps) {
  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between bg-gradient-to-b from-[#0b0e14]/72 via-[#0b0e14]/38 to-[#0b0e14]/86 p-4 sm:p-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between">
        <Link
          to="/"
          onMouseDown={(e) => e.preventDefault()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-[#0d1016]/80 px-3 py-1.5 text-xs font-semibold text-zinc-200 backdrop-blur-md transition hover:border-zinc-500 hover:text-white"
        >
          <ArrowLeft weight="bold" className="h-3.5 w-3.5" />
          Portal
        </Link>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onOpenSettings}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-[#0d1016]/80 px-3 py-1.5 text-xs font-semibold text-zinc-200 backdrop-blur-md transition hover:border-zinc-500 hover:text-white"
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
        className="mx-auto flex w-full max-w-xl flex-col items-center text-center"
      >
        <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/35 bg-[#12151c]/82 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200 backdrop-blur-md">
          <TreeEvergreen weight="duotone" className="h-3.5 w-3.5 text-emerald-400" />
          <span>3D Survival · Offline MVP</span>
        </div>

        <h1 className="mt-4 text-4xl font-black tracking-tight text-zinc-50 drop-shadow-[0_6px_26px_rgba(0,0,0,0.7)] sm:text-6xl">
          SƯƠNG RỪNG
        </h1>
        <p className="mt-1 font-mono text-xs uppercase tracking-[0.28em] text-amber-300/90">
          MISTY RIDGE
        </p>

        <p className="mt-3 max-w-md text-sm leading-relaxed text-zinc-200/90 drop-shadow">
          Sinh tồn vô tận trên sườn đồi rừng thông sương mù nhìn xuống chân trời
          đô thị. Chặt gỗ dựng Lửa trại trước khi đêm xuống và giữ vững phòng
          tuyến trước bóng tối.
        </p>

        {bestNights > 0 && (
          <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-amber-400/35 bg-amber-500/12 px-4 py-1.5 text-xs font-semibold text-amber-200 backdrop-blur-md">
            <Trophy weight="fill" className="h-4 w-4 text-amber-300" />
            <span>Kỷ lục cá nhân: {bestNights} đêm sống sót</span>
          </div>
        )}

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onStart}
          className="mt-6 inline-flex items-center gap-2.5 rounded-xl bg-zinc-100 px-8 py-3.5 text-sm font-bold text-zinc-950 shadow-[0_14px_34px_rgba(0,0,0,0.55)] transition hover:bg-white active:scale-[0.98]"
        >
          <Play weight="fill" className="h-4 w-4" />
          Vào rừng sinh tồn
        </button>

        {/* Compact PC Controls Guide */}
        <div className="mt-6 grid w-full grid-cols-2 gap-2 rounded-2xl border border-zinc-800/90 bg-[#0c0e14]/82 p-3.5 text-left text-[11px] text-zinc-300 backdrop-blur-md sm:grid-cols-3">
          <div>
            <span className="font-mono font-bold text-zinc-100">WASD · Shift</span>
            <div className="text-zinc-400">Di chuyển / Chạy nhanh</div>
          </div>
          <div>
            <span className="font-mono font-bold text-zinc-100">Chuột trái</span>
            <div className="text-zinc-400">Chặt thông / Đánh / Đặt</div>
          </div>
          <div>
            <span className="font-mono font-bold text-amber-200">B / Tab</span>
            <div className="text-zinc-400">Menu Chế tạo &amp; Xây dựng</div>
          </div>
          <div>
            <span className="font-mono font-bold text-zinc-100">E · Q · F</span>
            <div className="text-zinc-400">Nhặt-Nạp gỗ / Ăn quả / Đuốc</div>
          </div>
          <div>
            <span className="font-mono font-bold text-zinc-100">R / Cuộn chuột</span>
            <div className="text-zinc-400">Xoay Blueprint hàng rào</div>
          </div>
          <div>
            <span className="font-mono font-bold text-emerald-300">V</span>
            <div className="text-zinc-400">Đổi nhanh FPS / TPS</div>
          </div>
        </div>
      </motion.div>

      <div className="text-center font-mono text-[10px] uppercase tracking-widest text-zinc-500">
        Tối ưu cho bàn phím &amp; chuột (Pointer Lock)
      </div>
    </div>
  );
}
