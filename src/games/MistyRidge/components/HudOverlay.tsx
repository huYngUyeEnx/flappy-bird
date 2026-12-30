import {
  Axe,
  Backpack,
  Camera,
  Cherries,
  Cube,
  Fire,
  Flame,
  GearSix,
  Heart,
  Lightning,
  MoonStars,
  SunHorizon,
  Thermometer,
  TreeEvergreen,
  Trophy,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import type { CameraMode, HudSnapshot } from "../types";

interface HudOverlayProps {
  snapshot: HudSnapshot;
  cameraMode: CameraMode;
  toastBanner: string | null;
  onOpenCraft: () => void;
  onOpenSettings: () => void;
}

function formatCountdown(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export default function HudOverlay({
  snapshot,
  cameraMode,
  toastBanner,
  onOpenCraft,
  onOpenSettings,
}: HudOverlayProps) {
  const hpPct = Math.max(0, Math.min(100, (snapshot.hp / snapshot.maxHp) * 100));
  const stamPct = Math.max(
    0,
    Math.min(100, (snapshot.stamina / snapshot.maxStamina) * 100)
  );
  const warmthPct = Math.max(
    0,
    Math.min(100, (snapshot.warmth / snapshot.maxWarmth) * 100)
  );
  const isCold = warmthPct < 28;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3.5 sm:p-5">
      {/* Subtle Hurt / Cold Vignette */}
      {snapshot.hurtFlash && (
        <div className="pointer-events-none fixed inset-0 z-10 shadow-[inset_0_0_110px_rgba(220,38,38,0.52)]" />
      )}
      {isCold && !snapshot.hurtFlash && (
        <div className="pointer-events-none fixed inset-0 z-10 shadow-[inset_0_0_95px_rgba(56,189,248,0.28)]" />
      )}

      {/* TOP BAR: Day/Night Status & Quick Controls */}
      <div className="relative z-20 flex items-start justify-between gap-3">
        {/* Left: Day / Night Clock + Record */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-2 shadow-sm backdrop-blur-md ${
              snapshot.isNight
                ? "border-sky-400/35 bg-zinc-950/75 text-sky-100"
                : "border-amber-300/35 bg-zinc-950/75 text-amber-100"
            }`}
          >
            {snapshot.isNight ? (
              <MoonStars weight="fill" className="h-4 w-4 text-sky-300" />
            ) : (
              <SunHorizon weight="fill" className="h-4 w-4 text-amber-300" />
            )}
            <div className="leading-tight">
              <div className="text-[11px] font-bold uppercase tracking-wider">
                {snapshot.isNight
                  ? `Đêm ${snapshot.dayNumber}`
                  : `Ngày ${snapshot.dayNumber}`}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-zinc-400">
                {snapshot.isNight ? "Tới bình minh" : "Tới đêm"}:{" "}
                <span className="font-semibold text-zinc-200">
                  {formatCountdown(snapshot.secondsToPhaseFlip)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950/65 px-3 py-2 text-xs shadow-sm backdrop-blur-md">
            <Trophy weight="fill" className="h-3.5 w-3.5 text-amber-300" />
            <span className="text-zinc-300">Kỷ lục:</span>
            <span className="font-mono font-bold tabular-nums text-zinc-100">
              {snapshot.bestNights} đêm
            </span>
          </div>
        </div>

        {/* Right: Camera pill + Craft & Settings quick triggers */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          <div className="hidden items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-950/65 px-2.5 py-1.5 font-mono text-[11px] text-zinc-100 shadow-sm backdrop-blur-md sm:flex">
            <Camera className="h-3.5 w-3.5 text-zinc-300" />
            <span>{cameraMode}</span>
            <span className="text-zinc-400">[V]</span>
          </div>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onOpenCraft}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-zinc-950/65 px-2.5 py-1.5 text-xs font-semibold text-zinc-100 shadow-sm backdrop-blur-md transition hover:border-white/30 hover:bg-zinc-900/85"
          >
            <Backpack weight="duotone" className="h-4 w-4 text-amber-300" />
            <span className="hidden sm:inline">Chế tạo</span>
            <kbd className="rounded bg-zinc-800/90 px-1 font-mono text-[10px] text-zinc-300">
              B
            </kbd>
          </button>

          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onOpenSettings}
            title="Cài đặt"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-zinc-950/65 text-zinc-100 shadow-sm backdrop-blur-md transition hover:border-white/30 hover:bg-zinc-900/85 hover:text-white"
          >
            <GearSix weight="bold" className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* TRANSIENT ATMOSPHERIC TOAST */}
      <div className="pointer-events-none fixed inset-x-0 top-16 z-30 flex justify-center px-4">
        <AnimatePresence>
          {toastBanner && (
            <motion.div
              key={toastBanner}
              initial={{ opacity: 0, y: -8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22 }}
              className="rounded-xl border border-white/15 bg-zinc-950/80 px-4 py-2 text-center text-xs font-semibold text-zinc-100 shadow-lg backdrop-blur-md sm:text-sm"
            >
              {toastBanner}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* CENTER CROSSHAIR & CONTEXT PROMPT */}
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center">
        <div
          className={`h-2 w-2 rounded-full border transition-transform ${
            snapshot.crosshairPrompt
              ? "scale-125 border-amber-200 bg-amber-300/90 shadow-[0_0_8px_rgba(251,191,36,0.8)]"
              : "border-zinc-900/80 bg-zinc-100/85"
          }`}
        />

        {snapshot.crosshairPrompt && (
          <div className="mt-4 flex flex-col items-center gap-1 rounded-lg border border-white/15 bg-zinc-950/80 px-3 py-1.5 text-center shadow-md backdrop-blur-sm">
            <span
              className={`text-xs font-bold ${
                snapshot.placementMode && !snapshot.blueprintValid
                  ? "text-red-300"
                  : "text-zinc-100"
              }`}
            >
              {snapshot.crosshairPrompt.label}
            </span>
            {snapshot.crosshairPrompt.keyHint && (
              <span className="font-mono text-[10px] text-amber-300/90">
                [{snapshot.crosshairPrompt.keyHint}]
              </span>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM BAR: 3 Survival Vitals + 3 Resources & Active Tools */}
      <div className="relative z-20 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        {/* Bottom-Left: 3 Survival Bars (HP, Stamina, Warmth) */}
        <div className="w-full max-w-[260px] space-y-2 rounded-xl border border-white/15 bg-zinc-950/75 p-3 shadow-md backdrop-blur-md">
          {/* HP */}
          <div className="flex items-center gap-2">
            <Heart weight="fill" className="h-3.5 w-3.5 shrink-0 text-red-400" />
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-900">
              <div
                className="h-full bg-gradient-to-r from-red-600 to-rose-400 transition-all duration-150"
                style={{ width: `${hpPct}%` }}
              />
            </div>
            <span className="w-8 text-right font-mono text-[11px] font-bold tabular-nums text-zinc-200">
              {Math.ceil(snapshot.hp)}
            </span>
          </div>

          {/* Stamina */}
          <div className="flex items-center gap-2">
            <Lightning
              weight="fill"
              className="h-3.5 w-3.5 shrink-0 text-emerald-400"
            />
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-900">
              <div
                className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-100"
                style={{ width: `${stamPct}%` }}
              />
            </div>
            <span className="w-8 text-right font-mono text-[11px] font-bold tabular-nums text-zinc-200">
              {Math.ceil(snapshot.stamina)}
            </span>
          </div>

          {/* Warmth */}
          <div className="flex items-center gap-2">
            {snapshot.nearCampfire ? (
              <Fire weight="fill" className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            ) : (
              <Thermometer
                weight="fill"
                className={`h-3.5 w-3.5 shrink-0 ${
                  isCold ? "text-sky-300" : "text-amber-300"
                }`}
              />
            )}
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-900">
              <div
                className={`h-full transition-all duration-150 ${
                  isCold
                    ? "bg-gradient-to-r from-sky-600 to-sky-300"
                    : "bg-gradient-to-r from-orange-600 to-amber-300"
                }`}
                style={{ width: `${warmthPct}%` }}
              />
            </div>
            <span className="w-8 text-right font-mono text-[11px] font-bold tabular-nums text-zinc-200">
              {Math.ceil(snapshot.warmth)}
            </span>
          </div>
        </div>

        {/* Bottom-Right: Equipped Tools & 3 Resource Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Hatchet (always equipped) */}
          <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950/75 px-2.5 py-2 text-xs shadow-md backdrop-blur-md">
            <Axe weight="duotone" className="h-4 w-4 text-zinc-100" />
            <span className="font-semibold text-zinc-100">Rìu</span>
          </div>

          {/* Hand Torch Status */}
          {snapshot.hasTorch && (
            <div
              className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs shadow-md backdrop-blur-md ${
                snapshot.torchLit
                  ? "border-amber-400/60 bg-amber-950/75 text-amber-200"
                  : "border-white/15 bg-zinc-950/75 text-zinc-300"
              }`}
            >
              <Flame
                weight={snapshot.torchLit ? "fill" : "regular"}
                className="h-4 w-4"
              />
              <span className="font-semibold">
                {snapshot.torchLit ? "Đuốc bật" : "Đuốc tắt"}
              </span>
              <kbd className="rounded bg-zinc-800/90 px-1 font-mono text-[10px] text-zinc-200">
                F
              </kbd>
            </div>
          )}

          {/* Resources: Wood, Stone, Berries */}
          <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-zinc-950/75 px-3.5 py-2 text-xs shadow-md backdrop-blur-md">
            <div className="flex items-center gap-1.5" title="Gỗ">
              <TreeEvergreen
                weight="duotone"
                className="h-4 w-4 text-amber-400"
              />
              <span className="font-mono font-bold tabular-nums text-zinc-100">
                {snapshot.wood}
              </span>
            </div>
            <span className="text-zinc-600">|</span>
            <div className="flex items-center gap-1.5" title="Đá">
              <Cube weight="duotone" className="h-4 w-4 text-zinc-300" />
              <span className="font-mono font-bold tabular-nums text-zinc-100">
                {snapshot.stone}
              </span>
            </div>
            <span className="text-zinc-600">|</span>
            <div
              className="flex items-center gap-1.5"
              title="Quả mọng — Bấm Q ăn hồi +25 Máu"
            >
              <Cherries weight="fill" className="h-4 w-4 text-rose-400" />
              <span className="font-mono font-bold tabular-nums text-zinc-100">
                {snapshot.berries}
              </span>
              <kbd className="rounded bg-zinc-800/90 px-1 font-mono text-[10px] text-zinc-300">
                Q
              </kbd>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
