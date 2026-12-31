import {
  FlagCheckered,
  Flame,
  House,
  Lightning,
  Sparkle,
  SpeakerHigh,
  SpeakerSlash,
  Wind,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { SPEED_LINES_THRESHOLD_KMH } from "../constants";
import type { RaceHudSnapshot } from "../types";
import { BeastCreditsStrip } from "./BeastPickerShared";

interface HudOverlayProps {
  hud: RaceHudSnapshot;
  muted: boolean;
  banner: { text: string; accent: string } | null;
  onToggleMute: () => void;
  onReturnToTitle: () => void;
  onTriggerSkill1: () => void;
  onTriggerUltimate: () => void;
}

function formatRaceTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(2, "0")}`;
}

export default function HudOverlay({
  hud,
  muted,
  banner,
  onToggleMute,
  onReturnToTitle,
  onTriggerSkill1,
  onTriggerUltimate,
}: HudOverlayProps) {
  if (hud.phase === "TITLE" || hud.phase === "FINISHED") return null;

  const evoPct =
    hud.evolutionStage === 2
      ? 100
      : Math.min(100, (hud.evolutionEnergy / hud.evolutionTarget) * 100);

  const skill1Ready = hud.skill1Cooldown <= 0.05 && hud.ultPhase === "NONE";
  const skill1Ratio =
    1 - Math.max(0, Math.min(1, hud.skill1Cooldown / hud.skill1MaxCooldown));

  const ultReady = hud.ultCharge >= 100 && hud.ultPhase === "NONE";
  const ultActive = hud.ultPhase === "ACTIVE" || hud.ultPhase === "WINDUP";
  const ultRatio = ultActive
    ? Math.max(0, Math.min(1, hud.ultTimer / hud.ultDuration))
    : hud.ultCharge / 100;

  const isHyperSpeed = hud.speedKmh >= SPEED_LINES_THRESHOLD_KMH;
  const speedColor = ultActive
    ? "text-amber-300 drop-shadow-[0_0_16px_rgba(251,191,36,0.75)]"
    : isHyperSpeed
      ? "text-cyan-300 drop-shadow-[0_0_12px_rgba(34,211,238,0.65)]"
      : "text-white";

  const ringCirc = 2 * Math.PI * 26;

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-5 select-none">
      {/* TOP BAR: Evolution (Left) | Track Progress + Rank (Center) | Controls (Right) */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[240px_1fr_auto] sm:items-start">
        {/* Top-Left: Beast Stage & Evolution Energy Bar */}
        <div className="rounded-2xl border border-white/15 bg-zinc-950/65 px-3.5 py-2.5 text-white shadow-lg backdrop-blur-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkle
                weight="fill"
                className={
                  hud.evolutionStage === 2
                    ? "h-4 w-4 text-amber-300"
                    : "h-4 w-4 text-cyan-300"
                }
              />
              <span className="text-xs font-bold tracking-wide text-zinc-100">
                {hud.beastName}
              </span>
            </div>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                hud.evolutionStage === 2
                  ? "bg-amber-400/25 text-amber-200 ring-1 ring-amber-300/50"
                  : "bg-cyan-400/20 text-cyan-200"
              }`}
            >
              {hud.evolutionStage === 2 ? "TIẾN HÓA MAX" : `${hud.evolutionEnergy}/${hud.evolutionTarget}`}
            </span>
          </div>

          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className={`h-full rounded-full transition-all duration-150 ${
                hud.evolutionStage === 2
                  ? "bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-400"
                  : "bg-gradient-to-r from-teal-400 to-cyan-300"
              }`}
              style={{ width: `${evoPct}%` }}
            />
          </div>
          <div className="mt-1 flex items-center justify-between text-[10px] text-zinc-300">
            <span>
              {hud.evolutionStage === 2
                ? "Tốc độ nền 125–160 km/h · Kích thước ×1.26"
                : "Gom 10 Ngọc / Vòng Vàng để Tiến hóa"}
            </span>
          </div>
        </div>

        {/* Top-Center: 0m -> 2600m Spline Progress Bar + 6 Racer Dots + Rank */}
        <div className="mx-auto w-full max-w-xl rounded-2xl border border-white/15 bg-zinc-950/65 px-4 py-2.5 text-white shadow-lg backdrop-blur-md">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <span className="rounded-lg bg-amber-400/20 px-2 py-0.5 font-mono text-sm font-black tabular-nums text-amber-200 ring-1 ring-amber-300/35">
                Hạng {hud.rank}/{hud.totalRacers}
              </span>
              <span className="hidden text-xs font-semibold text-zinc-200 sm:inline">
                {hud.biomeLabel}
              </span>
            </div>

            <div className="flex items-center gap-3 font-mono tabular-nums">
              <span className="text-zinc-200">
                {hud.distanceM.toLocaleString("vi-VN")}m /{" "}
                {hud.trackLengthM.toLocaleString("vi-VN")}m
              </span>
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-bold text-cyan-200">
                {formatRaceTime(hud.raceTime)}
              </span>
            </div>
          </div>

          {/* 4-Biome Segmented Track Rail with 6 Live Racer Markers */}
          <div className="relative mt-2.5 h-2.5 w-full rounded-full bg-white/10">
            <div className="flex h-full w-full overflow-hidden rounded-full opacity-55">
              <div className="h-full bg-emerald-400" style={{ width: "25%" }} />
              <div className="h-full bg-amber-400" style={{ width: "11.5%" }} />
              <div className="h-full bg-pink-400" style={{ width: "30.8%" }} />
              <div className="h-full bg-cyan-400" style={{ width: "32.7%" }} />
            </div>

            {hud.standings.map((r) => (
              <div
                key={r.id}
                className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 transition-all duration-100"
                style={{
                  left: `${Math.min(100, Math.max(0, r.progress * 100))}%`,
                  zIndex: r.isPlayer ? 20 : 10,
                }}
                title={r.name}
              >
                <div
                  className={
                    r.isPlayer
                      ? "h-3.5 w-3.5 rounded-full border-2 border-white shadow-[0_0_8px_rgba(255,255,255,0.95)]"
                      : "h-2.5 w-2.5 rounded-full border border-zinc-950/80 opacity-90"
                  }
                  style={{
                    backgroundColor: `#${r.colorHex.toString(16).padStart(6, "0")}`,
                  }}
                />
              </div>
            ))}

            <FlagCheckered
              weight="fill"
              className="absolute -right-1 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-amber-200"
            />
          </div>
        </div>

        {/* Top-Right: Mute & Menu Buttons */}
        <div className="pointer-events-auto flex items-center justify-end gap-2">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onToggleMute}
            aria-label={muted ? "Bật âm thanh" : "Tắt âm thanh"}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-zinc-950/65 text-zinc-100 shadow-lg backdrop-blur-md transition hover:bg-zinc-900/85"
          >
            {muted ? (
              <SpeakerSlash weight="bold" className="h-4 w-4 text-rose-300" />
            ) : (
              <SpeakerHigh weight="bold" className="h-4 w-4 text-cyan-300" />
            )}
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onReturnToTitle}
            aria-label="Về màn hình chính"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950/65 px-3 text-xs font-semibold text-zinc-100 shadow-lg backdrop-blur-md transition hover:bg-zinc-900/85"
          >
            <House weight="bold" className="h-4 w-4" />
            <span className="hidden sm:inline">Menu</span>
          </button>
        </div>
      </div>

      {/* CENTER: Dramatic Countdown 3-2-1 & Non-Blocking Biome / Evolution Banners */}
      <div className="pointer-events-none flex flex-col items-center justify-center gap-3">
        <AnimatePresence mode="wait">
          {hud.phase === "COUNTDOWN" && hud.countdownDigit > 0 && (
            <motion.div
              key={hud.countdownDigit}
              initial={{ scale: 1.5, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.7, opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-amber-300/60 bg-zinc-950/75 font-mono text-6xl font-black text-amber-200 shadow-[0_0_40px_rgba(251,191,36,0.45)] backdrop-blur-md"
            >
              {hud.countdownDigit}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {banner && (
            <motion.div
              key={banner.text}
              initial={{ opacity: 0, y: -12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.22 }}
              className={`rounded-full border border-white/20 bg-zinc-950/75 px-5 py-2 text-xs font-bold uppercase tracking-wider shadow-xl backdrop-blur-md sm:text-sm ${banner.accent}`}
            >
              {banner.text}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* BOTTOM AREA: Speedometer + Skill Buttons + Compact Responsive Credits Strip */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-end justify-between gap-3">
          {/* Bottom-Left: High-Contrast Speedometer (km/h) */}
          <div className="rounded-2xl border border-white/15 bg-zinc-950/65 px-4 py-3 text-white shadow-xl backdrop-blur-md">
            <div className="flex items-baseline gap-1.5">
              <span
                className={`font-mono text-4xl font-black tracking-tight tabular-nums transition-colors sm:text-5xl ${speedColor}`}
              >
                {hud.speedKmh}
              </span>
              <span className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-300">
                km/h
              </span>
            </div>
            <div className="mt-1 flex items-center gap-2 text-[10px] font-medium text-zinc-300">
              <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-zinc-100">
                A/D
              </span>
              <span>Lái</span>
              <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-zinc-100">
                Space
              </span>
              <span>Nhảy</span>
            </div>
          </div>

          {/* Bottom-Right: 2 Circular Skill Buttons (Skill 1 Wind Dash + Ultimate Hyper Surge) */}
          <div className="pointer-events-auto flex items-end gap-3">
          {/* Skill 1: Lướt Gió */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onTriggerSkill1}
            className="group relative flex h-16 w-16 flex-col items-center justify-center rounded-full border border-white/20 bg-zinc-950/75 text-white shadow-xl backdrop-blur-md transition active:scale-95 sm:h-[72px] sm:w-[72px]"
          >
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
              viewBox="0 0 64 64"
            >
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="4"
              />
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke={hud.skill1Active ? "#fde047" : "#38bdf8"}
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={ringCirc}
                strokeDashoffset={ringCirc * (1 - skill1Ratio)}
              />
            </svg>
            <Wind
              weight="fill"
              className={`h-5 w-5 ${
                hud.skill1Active
                  ? "text-amber-300"
                  : skill1Ready
                    ? "text-cyan-300"
                    : "text-zinc-500"
              }`}
            />
            <span className="mt-0.5 font-mono text-[10px] font-bold tabular-nums">
              {hud.skill1Cooldown > 0.05
                ? `${hud.skill1Cooldown.toFixed(1)}s`
                : "LƯỚT"}
            </span>
            <span className="absolute -bottom-2 rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[9px] font-bold text-cyan-200 ring-1 ring-white/15">
              E / LMB
            </span>
          </button>

          {/* Ultimate: Bộc Phá Siêu Tốc */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onTriggerUltimate}
            className={`group relative flex h-20 w-20 flex-col items-center justify-center rounded-full border-2 bg-zinc-950/80 text-white shadow-xl backdrop-blur-md transition active:scale-95 sm:h-[84px] sm:w-[84px] ${
              ultReady || ultActive
                ? "border-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.6)]"
                : "border-white/20"
            }`}
          >
            <svg
              className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
              viewBox="0 0 64 64"
            >
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="4.5"
              />
              <circle
                cx="32"
                cy="32"
                r="26"
                fill="none"
                stroke={ultActive || ultReady ? "#fbbf24" : "#22d3ee"}
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeDasharray={ringCirc}
                strokeDashoffset={ringCirc * (1 - ultRatio)}
              />
            </svg>
            {ultActive ? (
              <Flame weight="fill" className="h-6 w-6 text-amber-300" />
            ) : (
              <Lightning
                weight="fill"
                className={`h-6 w-6 ${
                  ultReady ? "text-amber-300" : "text-cyan-300/80"
                }`}
              />
            )}
            <span
              className={`mt-0.5 font-mono text-[11px] font-black tabular-nums ${
                ultReady || ultActive ? "text-amber-200" : "text-zinc-200"
              }`}
            >
              {ultActive
                ? `${hud.ultTimer.toFixed(1)}s`
                : ultReady
                  ? "MAX!"
                  : `${hud.ultCharge}%`}
            </span>
            <span className="absolute -bottom-2 rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200 ring-1 ring-amber-300/35">
              Q / RMB
            </span>
          </button>
        </div>
        </div>

        {/* Always-visible compact CC-BY / CC BY-NC-SA Credits strip (Desktop & Mobile, zero Skill overlap) */}
        {hud.externalAssetsActive && (
          <div className="mx-auto mt-1 rounded-lg border border-white/10 bg-zinc-950/60 px-2.5 py-0.5 backdrop-blur-sm">
            <BeastCreditsStrip compact />
          </div>
        )}
      </div>
    </div>
  );
}
