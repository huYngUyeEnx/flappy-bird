import {
  Axe,
  Backpack,
  Broadcast,
  Camera,
  CoatHanger,
  Compass,
  Cube,
  Diamond,
  Fire,
  FirstAidKit,
  Flame,
  Gauge,
  GearSix,
  Hammer,
  Heart,
  Lamp,
  Leaf,
  Lightning,
  MoonStars,
  Shield,
  Skull,
  Snowflake,
  Sparkle,
  SunHorizon,
  Sword,
  Thermometer,
  TreeEvergreen,
  Trophy,
  Wall,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import {
  BEACON_DEFENSE_DURATION,
  GRAPHICS_PRESETS,
  STRUCTURE_LABELS,
} from "../constants";
import type { CameraMode, HudSnapshot, PerfMetrics } from "../types";

interface HudOverlayProps {
  snapshot: HudSnapshot;
  cameraMode: CameraMode;
  perfMetrics: PerfMetrics;
  showPerfOverlay: boolean;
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

function formatTris(tris: number): string {
  if (tris >= 1000) return `${(tris / 1000).toFixed(1)}k`;
  return String(tris);
}

export default function HudOverlay({
  snapshot,
  cameraMode,
  perfMetrics,
  showPerfOverlay,
  toastBanner,
  onOpenCraft,
  onOpenSettings,
}: HudOverlayProps) {
  const hpPct = Math.max(
    0,
    Math.min(100, (snapshot.hp / snapshot.maxHp) * 100)
  );
  const stamPct = Math.max(
    0,
    Math.min(100, (snapshot.stamina / snapshot.maxStamina) * 100)
  );
  const warmthPct = Math.max(
    0,
    Math.min(100, (snapshot.warmth / snapshot.maxWarmth) * 100)
  );
  const isCold = warmthPct < 28;
  const totalHeals =
    snapshot.cookedMeat +
    snapshot.bandages +
    snapshot.roastedBerries +
    snapshot.berries;
  const heavyReady = snapshot.chargeRatio >= 0.99;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3.5 sm:p-5">
      {/* Subtle Hurt / Parry / Frostbite / Cold Vignette */}
      {snapshot.parryFlash && (
        <div className="pointer-events-none fixed inset-0 z-10 shadow-[inset_0_0_120px_rgba(250,204,21,0.52)]" />
      )}
      {snapshot.hurtFlash && !snapshot.parryFlash && (
        <div className="pointer-events-none fixed inset-0 z-10 shadow-[inset_0_0_110px_rgba(220,38,38,0.52)]" />
      )}
      {snapshot.isFrostbitten && !snapshot.hurtFlash && !snapshot.parryFlash && (
        <div className="pointer-events-none fixed inset-0 z-10 shadow-[inset_0_0_125px_rgba(125,211,252,0.44)]" />
      )}
      {isCold &&
        !snapshot.isFrostbitten &&
        !snapshot.hurtFlash &&
        !snapshot.parryFlash && (
          <div className="pointer-events-none fixed inset-0 z-10 shadow-[inset_0_0_95px_rgba(56,189,248,0.28)]" />
        )}

      {/* TOP BAR: Day/Night Status, Perf Overlay & Quick Controls */}
      <div className="relative z-20 flex items-start justify-between gap-3">
        {/* Left: Day / Night Clock + Record + Optional Perf Counter */}
        <div className="flex flex-col items-start gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {snapshot.activeZone === "CAVE" ? (
              <div className="flex items-center gap-2 rounded-xl border border-cyan-400/40 bg-slate-950/85 px-3 py-2 text-cyan-100 shadow-sm backdrop-blur-md">
                <Compass weight="fill" className="h-4 w-4 text-cyan-300" />
                <div className="leading-tight">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-200">
                    Hang Sâu Hầm Mỏ
                  </div>
                  <div className="font-mono text-[10px] text-zinc-400">
                    {snapshot.torchLit
                      ? "Đang thắp sáng"
                      : snapshot.hasTorch
                        ? "Bấm [F] bật Đuốc/Đèn!"
                        : "Rất tối — lần theo tinh thể xanh"}
                  </div>
                </div>
              </div>
            ) : (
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
            )}

            <div className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950/65 px-3 py-2 text-xs shadow-sm backdrop-blur-md">
              <Trophy weight="fill" className="h-3.5 w-3.5 text-amber-300" />
              <span className="text-zinc-300">Kỷ lục:</span>
              <span className="font-mono font-bold tabular-nums text-zinc-100">
                {snapshot.bestNights} đêm
              </span>
            </div>

            {snapshot.hasFurCoat && (
              <div
                title="Áo khoác lông: chống Rét buốt đỉnh tuyết & giảm 45% tụt nhiệt"
                className="hidden items-center gap-1 rounded-xl border border-amber-400/30 bg-zinc-950/65 px-2.5 py-2 text-[11px] font-semibold text-amber-200 backdrop-blur-md sm:flex"
              >
                <CoatHanger weight="duotone" className="h-3.5 w-3.5" />
                <span>Áo lông</span>
              </div>
            )}

            {snapshot.isFrostbitten && (
              <div className="flex items-center gap-1.5 rounded-xl border border-sky-300/60 bg-sky-950/80 px-2.5 py-2 text-[11px] font-bold text-sky-200 shadow-sm backdrop-blur-md">
                <Snowflake weight="fill" className="h-3.5 w-3.5 animate-pulse text-sky-300" />
                <span>RÉT BUỐT ×2.2</span>
              </div>
            )}

            {snapshot.activeZone === "SURFACE" && !snapshot.alphaBossDefeated && (
              <div
                title="Bàn Tế Đá phía Tây: Dùng 2 Đá triệu hồi Boss Lãnh Chúa Sương Mù sớm (hoặc tự xuất hiện Đêm 3) để lấy Nanh Rừng -15% hao Thể lực!"
                className="hidden items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-zinc-950/65 px-2.5 py-2 text-[11px] text-emerald-200 backdrop-blur-md xl:flex"
              >
                <Skull weight="duotone" className="h-3.5 w-3.5 text-emerald-300" />
                <span>Bàn Tế</span>
                <span className="font-mono font-bold tabular-nums text-emerald-100">
                  {snapshot.altarDistance}m
                </span>
              </div>
            )}

            {snapshot.activeZone === "SURFACE" &&
              snapshot.ancientCore === 0 &&
              snapshot.beaconDepositedCores === 0 && (
                <div
                  title="Vào Hang Sâu Hầm Mỏ phía Đông-Bắc để đào Sắt/Than & hạ Khổng Lồ Đá lấy Lõi Cổ Đại"
                  className="hidden items-center gap-1.5 rounded-xl border border-teal-400/35 bg-zinc-950/65 px-2.5 py-2 text-[11px] text-teal-200 backdrop-blur-md lg:flex"
                >
                  <Compass weight="duotone" className="h-3.5 w-3.5 text-teal-300" />
                  <span>Cửa Hang</span>
                  <span className="font-mono font-bold tabular-nums text-teal-100">
                    {snapshot.caveDistance}m
                  </span>
                </div>
              )}

            {snapshot.beaconStatus === "UNLIT" && (
              <div
                title="Mục tiêu cuối: Nạp 3 Thỏi Sắt + 3 Tinh thể Băng + 1 Lõi Cổ Đại vào Cột Tín Hiệu trên Đỉnh Tuyết"
                className="hidden items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-zinc-950/65 px-2.5 py-2 text-[11px] text-cyan-200 backdrop-blur-md md:flex"
              >
                <Broadcast weight="duotone" className="h-3.5 w-3.5 text-cyan-300" />
                <span>Đỉnh Tuyết</span>
                <span className="font-mono font-bold tabular-nums text-cyan-100">
                  {snapshot.beaconDistance}m
                </span>
                <span className="text-zinc-500">·</span>
                <span className="font-mono text-[10px] text-zinc-300">
                  Fe {snapshot.beaconDepositedIngots}/{snapshot.beaconRequiredIngots} · Băng{" "}
                  {snapshot.beaconDepositedCrystals}/{snapshot.beaconRequiredCrystals} · Lõi{" "}
                  {snapshot.beaconDepositedCores}/{snapshot.beaconRequiredCores}
                </span>
              </div>
            )}

            {snapshot.beaconStatus === "LIT" && (
              <div className="hidden items-center gap-1.5 rounded-xl border border-amber-300/40 bg-amber-950/65 px-2.5 py-2 text-[11px] font-semibold text-amber-200 backdrop-blur-md md:flex">
                <Broadcast weight="fill" className="h-3.5 w-3.5 text-amber-300" />
                <span>Cột Tín Hiệu: Rực sáng (Endless)</span>
              </div>
            )}
          </div>

          {showPerfOverlay && (
            <div className="flex items-center gap-2 rounded-lg border border-white/15 bg-zinc-950/75 px-2.5 py-1 font-mono text-[10px] tabular-nums text-zinc-200 backdrop-blur-md">
              <Gauge weight="bold" className="h-3.5 w-3.5 text-emerald-400" />
              <span
                className={
                  perfMetrics.fps < 38
                    ? "font-bold text-rose-400"
                    : "font-bold text-emerald-300"
                }
              >
                {perfMetrics.fps} FPS
              </span>
              <span className="text-zinc-600">·</span>
              <span>{perfMetrics.drawCalls} DC</span>
              <span className="text-zinc-600">·</span>
              <span>{formatTris(perfMetrics.triangles)} tris</span>
              <span className="text-zinc-600">·</span>
              <span className="uppercase text-amber-300">
                {GRAPHICS_PRESETS[perfMetrics.quality].label}
              </span>
            </div>
          )}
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

      {/* UNIFIED BOSS HEALTH BAR (< 28m in Surface OR Cave: Alpha Stalker / Cave Brute!) */}
      {snapshot.activeBossHud && (
        <div className="pointer-events-none fixed inset-x-0 top-16 z-30 flex justify-center px-4">
          <div className="w-full max-w-md rounded-2xl border border-amber-400/45 bg-zinc-950/88 px-4 py-2.5 text-center shadow-2xl backdrop-blur-md">
            <div className="flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wider">
              <span className="flex items-center gap-1.5 text-zinc-100">
                <Skull
                  weight="fill"
                  className={`h-4 w-4 ${
                    snapshot.activeBossHud.phase === 2
                      ? "text-rose-400"
                      : "text-emerald-300"
                  }`}
                />
                {snapshot.activeBossHud.name}
                <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[9px] text-amber-300">
                  GĐ {snapshot.activeBossHud.phase}
                </span>
              </span>
              <span
                className={
                  snapshot.activeBossHud.windingUp
                    ? "animate-pulse text-rose-300"
                    : snapshot.activeBossHud.armorBroken
                      ? "text-amber-300"
                      : "text-cyan-300"
                }
              >
                {snapshot.activeBossHud.windingUp
                  ? snapshot.activeBossHud.attackPattern === "SWEEP"
                    ? "QUÉT VÒNG — NÉ RA!"
                    : "ĐÒN NẶNG — PARRY [RMB]!"
                  : snapshot.activeBossHud.armorBroken
                    ? "VỠ GIÁP — TẤN CÔNG!"
                    : snapshot.activeBossHud.armored
                      ? "GIÁP ĐÁ · Parry [RMB]"
                      : `${Math.ceil(snapshot.activeBossHud.hp)}/${snapshot.activeBossHud.maxHp} HP`}
              </span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-zinc-900">
              <div
                className={`h-full transition-all duration-150 ${
                  snapshot.activeBossHud.phase === 2
                    ? "bg-gradient-to-r from-rose-600 via-orange-500 to-amber-300"
                    : snapshot.activeBossHud.armorBroken
                      ? "bg-gradient-to-r from-amber-500 to-yellow-300"
                      : "bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-300"
                }`}
                style={{
                  width: `${Math.max(
                    0,
                    Math.min(
                      100,
                      (snapshot.activeBossHud.hp /
                        Math.max(1, snapshot.activeBossHud.maxHp)) *
                        100
                    )
                  )}%`,
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* SUMMIT BEACON 45s DEFENSE COUNTDOWN BANNER */}
      {snapshot.beaconStatus === "DEFENDING" &&
        snapshot.activeZone === "SURFACE" &&
        !snapshot.activeBossHud && (
          <div className="pointer-events-none fixed inset-x-0 top-16 z-30 flex justify-center px-4">
            <div className="w-full max-w-md rounded-2xl border border-cyan-300/50 bg-zinc-950/85 px-4 py-2.5 text-center shadow-2xl backdrop-blur-md">
              <div className="flex items-center justify-center gap-2 text-xs font-extrabold uppercase tracking-wider text-cyan-200">
                <Broadcast weight="fill" className="h-4 w-4 animate-pulse text-cyan-300" />
                <span>THỦ CỘT TÍN HIỆU · {formatCountdown(snapshot.beaconDefenseTimer)}</span>
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-zinc-900">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 via-sky-300 to-amber-200 transition-all duration-150"
                  style={{
                    width: `${Math.round(
                      ((BEACON_DEFENSE_DURATION - snapshot.beaconDefenseTimer) /
                        BEACON_DEFENSE_DURATION) *
                        100
                    )}%`,
                  }}
                />
              </div>
            </div>
          </div>
        )}

      {/* TRANSIENT ATMOSPHERIC TOAST */}
      <div
        className={`pointer-events-none fixed inset-x-0 z-30 flex justify-center px-4 ${
          snapshot.activeBossHud ||
          (snapshot.beaconStatus === "DEFENDING" && snapshot.activeZone === "SURFACE")
            ? "top-32"
            : "top-16"
        }`}
      >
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

      {/* CENTER CROSSHAIR, HEAVY CHARGE BAR, GUARD/PARRY STATUS & CONTEXT PROMPT */}
      <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center">
        <div
          className={`h-2 w-2 rounded-full border transition-transform ${
            snapshot.parryBonusActive
              ? "scale-150 border-amber-200 bg-amber-400 shadow-[0_0_12px_rgba(250,204,21,0.95)]"
              : snapshot.isBlocking
                ? "scale-125 border-sky-200 bg-sky-300 shadow-[0_0_10px_rgba(56,189,248,0.85)]"
                : snapshot.crosshairPrompt
                  ? "scale-125 border-amber-200 bg-amber-300/90 shadow-[0_0_8px_rgba(251,191,36,0.8)]"
                  : "border-zinc-900/80 bg-zinc-100/85"
          }`}
        />

        {/* Heavy Attack Charge Indicator */}
        {snapshot.chargeRatio > 0.08 && (
          <div className="mt-2.5 flex flex-col items-center gap-1">
            <div className="h-1.5 w-20 overflow-hidden rounded-full border border-white/20 bg-zinc-950/80">
              <div
                className={`h-full transition-all duration-75 ${
                  heavyReady
                    ? "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
                    : "bg-zinc-200"
                }`}
                style={{ width: `${Math.round(snapshot.chargeRatio * 100)}%` }}
              />
            </div>
            {heavyReady && (
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300 drop-shadow">
                Đòn mạnh x1.6 (Thả chuột)
              </span>
            )}
          </div>
        )}

        {/* Active Blocking or Post-Parry Riposte Pill */}
        {(snapshot.isBlocking || snapshot.parryBonusActive) && (
          <div className="mt-2.5 flex items-center gap-1.5 rounded-full border border-white/15 bg-zinc-950/75 px-3 py-1 text-[10px] font-bold uppercase tracking-wider backdrop-blur-md">
            {snapshot.parryBonusActive ? (
              <>
                <Sparkle weight="fill" className="h-3 w-3 text-amber-300" />
                <span className="text-amber-200">Phản đòn x1.8 sẵn sàng</span>
              </>
            ) : (
              <>
                <Shield weight="fill" className="h-3 w-3 text-sky-300" />
                <span className="text-sky-200">
                  Đang đỡ ({snapshot.shieldTier === "iron" ? "85%" : snapshot.shieldTier === "wood" ? "80%" : "65%"})
                </span>
              </>
            )}
          </div>
        )}

        {snapshot.crosshairPrompt && (
          <div className="mt-3.5 flex flex-col items-center gap-1 rounded-lg border border-white/15 bg-zinc-950/80 px-3 py-1.5 text-center shadow-md backdrop-blur-sm">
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

      {/* BOTTOM BAR: 3 Vitals (Left) + 6-Slot Hotbar (Center) + Resources (Right) */}
      <div className="relative z-20 flex flex-col gap-2.5 lg:flex-row lg:items-end lg:justify-between">
        {/* Bottom-Left: Valheim Lite Buffs (2 Food Slots + Rested + Forest Fang) & 3 Vitals */}
        <div className="flex w-full max-w-[252px] flex-col gap-1.5">
          {/* Active Food Buffs, Rested Comfort & Forest Fang Pills */}
          {(snapshot.foodBuffs.length > 0 ||
            snapshot.restedTimer > 0 ||
            snapshot.restedBuildUp > 0.2 ||
            snapshot.hasForestFang) && (
            <div className="flex flex-wrap items-center gap-1">
              {snapshot.restedTimer > 0 ? (
                <div
                  title="Ấm cúng (Rested): +35% hồi Thể lực · -20% tụt nhiệt"
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-300/45 bg-amber-950/75 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-200 backdrop-blur-md"
                >
                  <Fire weight="fill" className="h-3 w-3 text-amber-300" />
                  <span>Ấm cúng {formatCountdown(snapshot.restedTimer)}</span>
                </div>
              ) : (
                snapshot.restedBuildUp > 0.2 && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-amber-300/30 bg-zinc-950/75 px-2 py-0.5 font-mono text-[10px] text-amber-200/90 backdrop-blur-md">
                    <Fire weight="duotone" className="h-3 w-3 text-amber-300" />
                    <span>
                      Đang nghỉ {Math.min(100, Math.round((snapshot.restedBuildUp / 5) * 100))}%
                    </span>
                  </div>
                )
              )}

              {snapshot.foodBuffs.map((fb) => (
                <div
                  key={fb.kind}
                  title={`${fb.label}: +${fb.bonusMaxHp} Max HP · +${fb.bonusMaxStamina} Max Stamina · +${fb.hpRegenPerSec} HP/s`}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-400/35 bg-zinc-950/75 px-2 py-0.5 font-mono text-[10px] font-semibold text-rose-200 backdrop-blur-md"
                >
                  <Heart weight="fill" className="h-2.5 w-2.5 text-rose-400" />
                  <span>
                    {fb.label} {formatCountdown(fb.remaining)}
                  </span>
                </div>
              ))}

              {snapshot.hasForestFang && (
                <div
                  title="Nanh Rừng (Boss 1): -15% tiêu hao Thể lực vĩnh viễn"
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/45 bg-emerald-950/75 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-200 backdrop-blur-md"
                >
                  <Sparkle weight="fill" className="h-2.5 w-2.5 text-emerald-300" />
                  <span>Nanh Rừng -15%</span>
                </div>
              )}
            </div>
          )}

          <div className="space-y-2 rounded-xl border border-white/15 bg-zinc-950/75 p-2.5 shadow-md backdrop-blur-md">
            {/* HP */}
            <div className="flex items-center gap-2">
              <Heart weight="fill" className="h-3.5 w-3.5 shrink-0 text-red-400" />
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-900">
                <div
                  className="h-full bg-gradient-to-r from-red-600 to-rose-400 transition-all duration-150"
                  style={{ width: `${hpPct}%` }}
                />
              </div>
              <span className="w-12 text-right font-mono text-[10px] font-bold tabular-nums text-zinc-200">
                {Math.ceil(snapshot.hp)}/{Math.round(snapshot.maxHp)}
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
              <span className="w-12 text-right font-mono text-[10px] font-bold tabular-nums text-zinc-200">
                {Math.ceil(snapshot.stamina)}/{Math.round(snapshot.maxStamina)}
              </span>
            </div>

            {/* Warmth */}
            <div className="flex items-center gap-2">
              {snapshot.nearCampfire || snapshot.nearFurnaceHeat ? (
                <Fire weight="fill" className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              ) : snapshot.isFrostbitten ? (
                <Snowflake weight="fill" className="h-3.5 w-3.5 shrink-0 text-sky-300" />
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
              <span className="w-12 text-right font-mono text-[10px] font-bold tabular-nums text-zinc-200">
                {Math.ceil(snapshot.warmth)}
              </span>
            </div>
          </div>
        </div>

        {/* Bottom-Center: 6-Slot Hotbar (1-6 / Scroll Wheel) */}
        <div className="flex items-center gap-1.5 self-center rounded-2xl border border-white/15 bg-zinc-950/75 p-1.5 shadow-lg backdrop-blur-md">
          {/* Slot 1: Axe (Stone / Iron) */}
          <div
            className={`relative flex h-12 w-14 flex-col items-center justify-center rounded-xl border px-1 text-center transition ${
              snapshot.activeSlot === 1
                ? "border-amber-400/80 bg-zinc-800/90 text-zinc-50"
                : "border-white/10 bg-zinc-900/60 text-zinc-300"
            }`}
          >
            <span className="absolute left-1 top-0.5 font-mono text-[9px] text-zinc-400">
              1
            </span>
            <Axe
              weight="duotone"
              className={`h-4 w-4 ${snapshot.axeTier === "iron" ? "text-sky-300" : "text-zinc-200"}`}
            />
            <span className="mt-0.5 truncate text-[9px] font-semibold">
              {snapshot.axeTier === "iron" ? "Rìu Sắt" : "Rìu Đá"}
            </span>
          </div>

          {/* Slot 2: Pickaxe (Locked / Stone / Iron) */}
          <div
            className={`relative flex h-12 w-14 flex-col items-center justify-center rounded-xl border px-1 text-center transition ${
              snapshot.activeSlot === 2
                ? "border-amber-400/80 bg-zinc-800/90 text-zinc-50"
                : snapshot.pickaxeTier === "none"
                  ? "border-white/5 bg-zinc-950/50 text-zinc-600"
                  : "border-white/10 bg-zinc-900/60 text-zinc-300"
            }`}
          >
            <span className="absolute left-1 top-0.5 font-mono text-[9px] text-zinc-500">
              2
            </span>
            <Hammer
              weight="duotone"
              className={`h-4 w-4 ${
                snapshot.pickaxeTier === "iron"
                  ? "text-sky-300"
                  : snapshot.pickaxeTier === "stone"
                    ? "text-amber-300"
                    : "text-zinc-600"
              }`}
            />
            <span className="mt-0.5 truncate text-[9px] font-semibold">
              {snapshot.pickaxeTier === "iron"
                ? "Cuốc Sắt"
                : snapshot.pickaxeTier === "stone"
                  ? "Cuốc Đá"
                  : "Cuốc"}
            </span>
          </div>

          {/* Slot 3: Wood Spear */}
          <div
            className={`relative flex h-12 w-14 flex-col items-center justify-center rounded-xl border px-1 text-center transition ${
              snapshot.activeSlot === 3
                ? "border-amber-400/80 bg-zinc-800/90 text-zinc-50"
                : snapshot.spearTier === "none"
                  ? "border-white/5 bg-zinc-950/50 text-zinc-600"
                  : "border-white/10 bg-zinc-900/60 text-zinc-300"
            }`}
          >
            <span className="absolute left-1 top-0.5 font-mono text-[9px] text-zinc-500">
              3
            </span>
            <Sword
              weight="duotone"
              className={`h-4 w-4 ${snapshot.spearTier !== "none" ? "text-emerald-300" : "text-zinc-600"}`}
            />
            <span className="mt-0.5 truncate text-[9px] font-semibold">
              {snapshot.spearTier !== "none" ? "Giáo" : "Giáo"}
            </span>
          </div>

          {/* Slot 4: Offhand Shield + Torch/Lantern [F] */}
          <div
            className={`relative flex h-12 w-14 flex-col items-center justify-center rounded-xl border px-1 text-center transition ${
              snapshot.activeSlot === 4
                ? "border-amber-400/80 bg-zinc-800/90 text-zinc-50"
                : snapshot.torchLit
                  ? "border-amber-400/50 bg-amber-950/50 text-amber-200"
                  : "border-white/10 bg-zinc-900/60 text-zinc-300"
            }`}
          >
            <span className="absolute left-1 top-0.5 font-mono text-[9px] text-zinc-400">
              4
            </span>
            {snapshot.lightGear === "lantern" ? (
              <Lamp
                weight={snapshot.torchLit ? "fill" : "duotone"}
                className="h-4 w-4 text-amber-300"
              />
            ) : snapshot.shieldTier !== "none" && !snapshot.torchLit ? (
              <Shield
                weight="duotone"
                className={`h-4 w-4 ${snapshot.shieldTier === "iron" ? "text-sky-300" : "text-amber-300"}`}
              />
            ) : (
              <Flame
                weight={snapshot.torchLit ? "fill" : "regular"}
                className={`h-4 w-4 ${snapshot.hasTorch ? "text-amber-400" : "text-zinc-600"}`}
              />
            )}
            <span className="mt-0.5 truncate text-[9px] font-semibold">
              {snapshot.shieldTier !== "none"
                ? snapshot.shieldTier === "iron"
                  ? "Khiên Sắt"
                  : "Khiên Gỗ"
                : snapshot.lightGear === "lantern"
                  ? "Đèn [F]"
                  : snapshot.hasTorch
                    ? "Đuốc [F]"
                    : "Phụ [F]"}
            </span>
          </div>

          {/* Slot 5: Consumable Heals [Q] */}
          <div
            className={`relative flex h-12 w-14 flex-col items-center justify-center rounded-xl border px-1 text-center transition ${
              snapshot.activeSlot === 5
                ? "border-amber-400/80 bg-zinc-800/90 text-zinc-50"
                : "border-white/10 bg-zinc-900/60 text-zinc-300"
            }`}
          >
            <span className="absolute left-1 top-0.5 font-mono text-[9px] text-zinc-400">
              5
            </span>
            <span className="absolute right-1 top-0.5 font-mono text-[9px] font-bold tabular-nums text-rose-300">
              {totalHeals}
            </span>
            <FirstAidKit
              weight="duotone"
              className={`h-4 w-4 ${totalHeals > 0 ? "text-rose-400" : "text-zinc-600"}`}
            />
            <span className="mt-0.5 truncate text-[9px] font-semibold">
              Hồi [Q]
            </span>
          </div>

          {/* Slot 6: Quick Defense Build */}
          <div
            className={`relative flex h-12 w-14 flex-col items-center justify-center rounded-xl border px-1 text-center transition ${
              snapshot.activeSlot === 6 || snapshot.placementMode !== null
                ? "border-emerald-400/80 bg-emerald-950/60 text-emerald-100"
                : "border-white/10 bg-zinc-900/60 text-zinc-300"
            }`}
          >
            <span className="absolute left-1 top-0.5 font-mono text-[9px] text-zinc-400">
              6
            </span>
            <Wall weight="duotone" className="h-4 w-4 text-emerald-300" />
            <span className="mt-0.5 truncate text-[9px] font-semibold">
              {STRUCTURE_LABELS[snapshot.quickBuildKind].split(" ")[0]}
            </span>
          </div>
        </div>

        {/* Bottom-Right: Compact Resource Bag */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 rounded-xl border border-white/15 bg-zinc-950/75 px-3 py-2 text-xs shadow-md backdrop-blur-md">
          <div className="flex items-center gap-1" title="Gỗ">
            <TreeEvergreen weight="duotone" className="h-3.5 w-3.5 text-amber-400" />
            <span className="font-mono font-bold tabular-nums text-zinc-100">
              {snapshot.wood}
            </span>
          </div>
          <div className="flex items-center gap-1" title="Đá">
            <Cube weight="duotone" className="h-3.5 w-3.5 text-zinc-300" />
            <span className="font-mono font-bold tabular-nums text-zinc-100">
              {snapshot.stone}
            </span>
          </div>
          <div className="flex items-center gap-1" title="Sợi cỏ">
            <Leaf weight="duotone" className="h-3.5 w-3.5 text-lime-300" />
            <span className="font-mono font-bold tabular-nums text-zinc-100">
              {snapshot.fiber}
            </span>
          </div>
          <div
            className="flex items-center gap-1"
            title="Quặng Sắt / Thỏi Sắt"
          >
            <span className="font-mono text-[10px] font-bold text-sky-300">Fe</span>
            <span className="font-mono font-bold tabular-nums text-zinc-100">
              {snapshot.ironOre}/{snapshot.ironIngot}
            </span>
          </div>
          <div className="flex items-center gap-1" title="Than đá (Luyện Sắt ×2 / Nhiên liệu)">
            <span className="font-mono text-[10px] font-bold text-zinc-400">Than</span>
            <span className="font-mono font-bold tabular-nums text-zinc-100">
              {snapshot.coal}
            </span>
          </div>
          <div className="flex items-center gap-1" title="Da thú">
            <span className="text-[10px] font-semibold text-orange-300">Da</span>
            <span className="font-mono font-bold tabular-nums text-zinc-100">
              {snapshot.hide}
            </span>
          </div>
          <div className="flex items-center gap-1" title="Tinh thể Băng (Đỉnh Tuyết / Sói Băng)">
            <Snowflake weight="duotone" className="h-3.5 w-3.5 text-cyan-300" />
            <span className="font-mono font-bold tabular-nums text-cyan-100">
              {snapshot.frostCrystal}
            </span>
          </div>
          <div
            className={`flex items-center gap-1 ${
              snapshot.ancientCore > 0 ? "text-amber-200" : "text-zinc-500"
            }`}
            title="Lõi Cổ Đại (Rơi từ Khổng Lồ Đá trong Hang Sâu — dùng cho Cột Tín Hiệu)"
          >
            <Diamond weight="fill" className="h-3.5 w-3.5 text-amber-300" />
            <span className="font-mono font-bold tabular-nums">
              {snapshot.ancientCore}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
