import {
  ArrowCounterClockwise,
  ArrowsClockwise,
  Compass,
  Crown,
  Flame,
  GameController,
  Shield,
  ShieldSlash,
  SpeakerHigh,
  SpeakerSlash,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { ROUNDS_TO_WIN } from "../constants";
import {
  BotDifficulty,
  HudCallout,
  HudCalloutKind,
  MatchSnapshot,
} from "../types";

interface FighterHUDProps {
  snapshot: MatchSnapshot;
  showFightBanner: boolean;
  callouts: HudCallout[];
  isMuted: boolean;
  onToggleMute: () => void;
  onRematch: () => void;
  onReturnToLobby: () => void;
}

const DIFFICULTY_LABELS: Record<BotDifficulty, string> = {
  EASY: "DỄ",
  MEDIUM: "VỪA",
  HARD: "KHÓ",
};

const CALLOUT_STYLES: Record<HudCalloutKind, string> = {
  PARRY:
    "border-amber-200/80 bg-amber-400/20 text-amber-100 shadow-[0_0_20px_rgba(251,191,36,0.45)]",
  COUNTER:
    "border-orange-400/80 bg-orange-600/25 text-orange-100 shadow-[0_0_18px_rgba(249,115,22,0.45)]",
  GUARD_BREAK:
    "border-sky-300/80 bg-sky-500/25 text-sky-100 shadow-[0_0_18px_rgba(56,189,248,0.45)]",
  SPECIAL:
    "border-red-400/85 bg-red-600/30 text-amber-200 shadow-[0_0_22px_rgba(239,68,68,0.55)]",
};

function RoundPips({ wins, align }: { wins: number; align: "left" | "right" }) {
  const slots = Array.from({ length: ROUNDS_TO_WIN }, (_, idx) => idx);
  return (
    <div
      className={`flex items-center gap-1.5 ${
        align === "right" ? "flex-row-reverse" : "flex-row"
      }`}
    >
      {slots.map((slot) => {
        const filled = slot < wins;
        return (
          <span
            key={slot}
            className={`h-2.5 w-2.5 rotate-45 border transition-all duration-300 ${
              filled
                ? "border-amber-200 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.75)]"
                : "border-zinc-500/70 bg-zinc-900/80"
            }`}
          />
        );
      })}
    </div>
  );
}

function OrbitCompass({ cameraYaw }: { cameraYaw: number }) {
  const degrees = Math.round(((cameraYaw * 180) / Math.PI + 360) % 360);
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-zinc-700/70 bg-[#0d0f14]/80 px-2.5 py-1.5 backdrop-blur-md">
      <div className="relative flex h-9 w-9 items-center justify-center rounded-full border border-zinc-600/80 bg-zinc-950/90">
        <div
          className="absolute inset-0 flex items-center justify-center transition-transform duration-75"
          style={{ transform: `rotate(${-cameraYaw}rad)` }}
        >
          <span className="absolute top-0.5 text-[8px] font-bold tracking-tighter text-amber-300">
            B
          </span>
          <span className="absolute bottom-0.5 text-[7px] font-semibold text-zinc-500">
            N
          </span>
          <span className="absolute left-1 text-[7px] font-semibold text-zinc-500">
            T
          </span>
          <span className="absolute right-1 text-[7px] font-semibold text-zinc-500">
            Đ
          </span>
        </div>
        <Compass weight="duotone" className="h-3.5 w-3.5 text-zinc-200" />
      </div>
      <div className="hidden sm:block">
        <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          <ArrowsClockwise className="h-3 w-3 text-amber-400" />
          <span>Góc 3D</span>
        </div>
        <div className="font-mono text-xs font-semibold tabular-nums text-zinc-100">
          {degrees}°
        </div>
      </div>
    </div>
  );
}

export default function FighterHUD({
  snapshot,
  showFightBanner,
  callouts,
  isMuted,
  onToggleMute,
  onRematch,
  onReturnToLobby,
}: FighterHUDProps) {
  const p1HpPct = Math.max(
    0,
    Math.min(100, (snapshot.p1.hp / snapshot.p1.maxHp) * 100)
  );
  const p2HpPct = Math.max(
    0,
    Math.min(100, (snapshot.p2.hp / snapshot.p2.maxHp) * 100)
  );
  const p1StamPct = Math.max(
    0,
    Math.min(100, (snapshot.p1.stamina / snapshot.p1.maxStamina) * 100)
  );
  const p2StamPct = Math.max(
    0,
    Math.min(100, (snapshot.p2.stamina / snapshot.p2.maxStamina) * 100)
  );
  const p1RagePct = Math.max(
    0,
    Math.min(100, (snapshot.p1.rage / snapshot.p1.maxRage) * 100)
  );
  const p2RagePct = Math.max(
    0,
    Math.min(100, (snapshot.p2.rage / snapshot.p2.maxRage) * 100)
  );

  const p1RageReady = p1RagePct >= 100;
  const p2RageReady = p2RagePct >= 100;

  const p1Callout = callouts.find((c) => c.side === "p1") ?? null;
  const p2Callout = callouts.find((c) => c.side === "p2") ?? null;

  const displayTimer = Math.max(0, Math.ceil(snapshot.roundTimer));
  const isTimeLow = displayTimer <= 15 && snapshot.phase === "FIGHTING";

  const isKoRoundOver =
    snapshot.phase === "ROUND_OVER" &&
    (snapshot.p1.hp <= 0 || snapshot.p2.hp <= 0);

  const roundWinnerLabel =
    snapshot.roundWinner === "p1"
      ? `${snapshot.p1.name} thắng hiệp ${snapshot.roundNumber}`
      : snapshot.roundWinner === "p2"
        ? `${snapshot.p2.name} thắng hiệp ${snapshot.roundNumber}`
        : "Hòa hiệp";

  const matchWinnerName =
    snapshot.matchWinner === "p1"
      ? snapshot.p1.name
      : snapshot.matchWinner === "p2"
        ? snapshot.p2.name
        : "";

  const p1SpecialKey = snapshot.mode === "VS_BOT" ? "U" : "R";
  const p2SpecialKey = "P";

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 top-12 z-20 flex flex-col justify-between px-3 pb-3 pt-1 sm:px-5 sm:pb-4">
      {/* Subtle dramatic vignette border during KO Slow-Motion */}
      <AnimatePresence>
        {snapshot.koSlowMoActive && (
          <motion.div
            key="ko-slowmo-vignette"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="pointer-events-none fixed inset-0 z-10 shadow-[inset_0_0_120px_rgba(245,158,11,0.35)]"
          />
        )}
      </AnimatePresence>

      {/* TOP FIGHTER BARS + CLOCK */}
      <div className="relative z-20 mx-auto w-full max-w-5xl">
        <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2.5 sm:gap-4">
          {/* P1 BAR */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#d9463b] shadow-[0_0_8px_rgba(217,70,59,0.6)]" />
                <span className="truncate text-xs font-bold tracking-wider text-zinc-100 drop-shadow sm:text-sm">
                  {snapshot.p1.name}
                </span>
                {snapshot.p1.guardBroken ? (
                  <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-200">
                    <ShieldSlash weight="fill" className="h-3 w-3" />
                    Vỡ giáp
                  </span>
                ) : (
                  snapshot.p1.action === "BLOCK" && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-300">
                      <Shield weight="fill" className="h-3 w-3" />
                      Đỡ
                    </span>
                  )
                )}
              </div>
              <RoundPips wins={snapshot.p1Wins} align="left" />
            </div>

            {/* P1 HP Track */}
            <div className="relative h-5 w-full overflow-hidden rounded-sm border border-zinc-600/80 bg-[#0c0e13]/85 shadow-[0_4px_14px_rgba(0,0,0,0.45)] sm:h-6">
              <div
                className="absolute inset-y-0 right-0 bg-amber-300/85 transition-all duration-700 ease-out"
                style={{ width: `${p1HpPct}%` }}
              />
              <div
                className="absolute inset-y-0 right-0 bg-gradient-to-l from-[#e05242] via-[#c93734] to-[#982224] transition-all duration-100"
                style={{ width: `${p1HpPct}%` }}
              />
              <div className="absolute inset-x-0 top-0 h-1.5 bg-white/15" />
              <span className="absolute left-2 top-1/2 -translate-y-1/2 font-mono text-[11px] font-bold tabular-nums text-white/90 drop-shadow">
                {Math.ceil(snapshot.p1.hp)}
              </span>
            </div>

            {/* P1 Stamina Track */}
            <div className="relative ml-auto h-1.5 w-[84%] overflow-hidden rounded-full bg-zinc-900/85">
              <div
                className={`ml-auto h-full transition-all duration-100 ${
                  snapshot.p1.guardBroken
                    ? "bg-sky-400/70"
                    : "bg-gradient-to-l from-amber-300 to-amber-500"
                }`}
                style={{ width: `${p1StamPct}%` }}
              />
            </div>

            {/* P1 Rage / Special Meter */}
            <div className="ml-auto flex w-[76%] items-center justify-end gap-2">
              {p1RageReady ? (
                <motion.span
                  animate={{ opacity: [0.75, 1, 0.75], scale: [0.98, 1.03, 0.98] }}
                  transition={{ repeat: Infinity, duration: 0.9 }}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-300/70 bg-red-600/35 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.45)]"
                >
                  <Flame weight="fill" className="h-3 w-3 text-amber-300" />
                  <span>{p1SpecialKey} · NỘ</span>
                </motion.span>
              ) : (
                <span className="shrink-0 font-mono text-[9px] font-semibold uppercase tracking-wider text-zinc-400 tabular-nums">
                  NỘ {Math.floor(p1RagePct)}%
                </span>
              )}
              <div
                className={`relative h-2 flex-1 overflow-hidden rounded-sm border bg-zinc-950/90 transition-colors ${
                  p1RageReady
                    ? "border-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.6)]"
                    : "border-zinc-700/80"
                }`}
              >
                <div
                  className="ml-auto h-full bg-gradient-to-l from-amber-300 via-orange-500 to-red-600 transition-all duration-150"
                  style={{ width: `${p1RagePct}%` }}
                />
              </div>
            </div>

            {/* P1 Combo & Feedback Callouts (Left edge, never covers center fighters) */}
            <div className="mt-0.5 flex min-h-[30px] flex-wrap items-center gap-1.5">
              <AnimatePresence mode="popLayout">
                {snapshot.p1.comboCount >= 2 && (
                  <motion.div
                    key={`p1-combo-${snapshot.p1.comboCount}`}
                    initial={{ opacity: 0, x: -12, scale: 0.8 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, x: -8, scale: 0.9 }}
                    transition={{ duration: 0.14 }}
                    className="inline-flex items-baseline gap-1 rounded border border-amber-400/60 bg-[#17120c]/90 px-2.5 py-0.5 backdrop-blur-sm"
                  >
                    <span className="font-mono text-base font-black tabular-nums text-amber-300">
                      {snapshot.p1.comboCount}
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-widest text-amber-100">
                      HITS!
                    </span>
                  </motion.div>
                )}

                {p1Callout && (
                  <motion.div
                    key={`p1-callout-${p1Callout.id}`}
                    initial={{ opacity: 0, y: -6, scale: 0.82 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.92 }}
                    transition={{ duration: 0.16 }}
                    className={`rounded border px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider backdrop-blur-sm ${CALLOUT_STYLES[p1Callout.kind]}`}
                  >
                    {p1Callout.label}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          {/* CENTER ROUND CLOCK */}
          <div className="flex flex-col items-center gap-1">
            <div className="flex min-w-[68px] flex-col items-center rounded-lg border border-zinc-600/80 bg-[#0d0f15]/90 px-3 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.5)] backdrop-blur-md sm:min-w-[82px]">
              <span className="text-[9px] font-bold uppercase tracking-[0.18em] text-amber-300/90">
                HIỆP {snapshot.roundNumber}
              </span>
              <span
                className={`font-mono text-2xl font-black leading-none tabular-nums sm:text-3xl ${
                  isTimeLow ? "text-red-400" : "text-zinc-50"
                }`}
              >
                {String(displayTimer).padStart(2, "0")}
              </span>
            </div>
            {snapshot.mode === "VS_BOT" && (
              <span className="rounded border border-zinc-700/70 bg-[#0d0f14]/80 px-2 py-0.5 text-[9px] font-bold uppercase tracking-widest text-zinc-300 backdrop-blur-sm">
                BOT · {DIFFICULTY_LABELS[snapshot.difficulty]}
              </span>
            )}
          </div>

          {/* P2 BAR */}
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <RoundPips wins={snapshot.p2Wins} align="right" />
              <div className="flex items-center gap-1.5 sm:gap-2">
                {snapshot.p2.guardBroken ? (
                  <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/25 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-sky-200">
                    <ShieldSlash weight="fill" className="h-3 w-3" />
                    Vỡ giáp
                  </span>
                ) : (
                  snapshot.p2.action === "BLOCK" && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-300">
                      <Shield weight="fill" className="h-3 w-3" />
                      Đỡ
                    </span>
                  )
                )}
                <span className="truncate text-xs font-bold tracking-wider text-zinc-100 drop-shadow sm:text-sm">
                  {snapshot.p2.name}
                </span>
                <span className="h-2.5 w-2.5 rounded-sm bg-[#3b7be3] shadow-[0_0_8px_rgba(59,123,227,0.6)]" />
              </div>
            </div>

            {/* P2 HP Track */}
            <div className="relative h-5 w-full overflow-hidden rounded-sm border border-zinc-600/80 bg-[#0c0e13]/85 shadow-[0_4px_14px_rgba(0,0,0,0.45)] sm:h-6">
              <div
                className="absolute inset-y-0 left-0 bg-amber-300/85 transition-all duration-700 ease-out"
                style={{ width: `${p2HpPct}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#4b8bf4] via-[#2b5fb8] to-[#1e3c78] transition-all duration-100"
                style={{ width: `${p2HpPct}%` }}
              />
              <div className="absolute inset-x-0 top-0 h-1.5 bg-white/15" />
              <span className="absolute right-2 top-1/2 -translate-y-1/2 font-mono text-[11px] font-bold tabular-nums text-white/90 drop-shadow">
                {Math.ceil(snapshot.p2.hp)}
              </span>
            </div>

            {/* P2 Stamina Track */}
            <div className="relative mr-auto h-1.5 w-[84%] overflow-hidden rounded-full bg-zinc-900/85">
              <div
                className={`h-full transition-all duration-100 ${
                  snapshot.p2.guardBroken
                    ? "bg-sky-400/70"
                    : "bg-gradient-to-r from-amber-300 to-amber-500"
                }`}
                style={{ width: `${p2StamPct}%` }}
              />
            </div>

            {/* P2 Rage / Special Meter */}
            <div className="mr-auto flex w-[76%] items-center gap-2">
              <div
                className={`relative h-2 flex-1 overflow-hidden rounded-sm border bg-zinc-950/90 transition-colors ${
                  p2RageReady
                    ? "border-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.6)]"
                    : "border-zinc-700/80"
                }`}
              >
                <div
                  className="h-full bg-gradient-to-r from-amber-300 via-orange-500 to-red-600 transition-all duration-150"
                  style={{ width: `${p2RagePct}%` }}
                />
              </div>
              {p2RageReady ? (
                <motion.span
                  animate={{ opacity: [0.75, 1, 0.75], scale: [0.98, 1.03, 0.98] }}
                  transition={{ repeat: Infinity, duration: 0.9 }}
                  className="inline-flex shrink-0 items-center gap-1 rounded border border-amber-300/70 bg-red-600/35 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.45)]"
                >
                  <Flame weight="fill" className="h-3 w-3 text-amber-300" />
                  <span>
                    {snapshot.mode === "LOCAL_2P"
                      ? `${p2SpecialKey} · NỘ`
                      : "NỘ ĐẦY"}
                  </span>
                </motion.span>
              ) : (
                <span className="shrink-0 font-mono text-[9px] font-semibold uppercase tracking-wider text-zinc-400 tabular-nums">
                  NỘ {Math.floor(p2RagePct)}%
                </span>
              )}
            </div>

            {/* P2 Combo & Feedback Callouts */}
            <div className="mt-0.5 flex min-h-[30px] flex-wrap items-center justify-end gap-1.5">
              <AnimatePresence mode="popLayout">
                {p2Callout && (
                  <motion.div
                    key={`p2-callout-${p2Callout.id}`}
                    initial={{ opacity: 0, y: -6, scale: 0.82 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.92 }}
                    transition={{ duration: 0.16 }}
                    className={`rounded border px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider backdrop-blur-sm ${CALLOUT_STYLES[p2Callout.kind]}`}
                  >
                    {p2Callout.label}
                  </motion.div>
                )}

                {snapshot.p2.comboCount >= 2 && (
                  <motion.div
                    key={`p2-combo-${snapshot.p2.comboCount}`}
                    initial={{ opacity: 0, x: 12, scale: 0.8 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0, x: 8, scale: 0.9 }}
                    transition={{ duration: 0.14 }}
                    className="inline-flex items-baseline gap-1 rounded border border-sky-400/60 bg-[#0d141d]/90 px-2.5 py-0.5 backdrop-blur-sm"
                  >
                    <span className="font-mono text-base font-black tabular-nums text-sky-300">
                      {snapshot.p2.comboCount}
                    </span>
                    <span className="text-[10px] font-black uppercase tracking-widest text-sky-100">
                      HITS!
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>

      {/* CENTER PHASE BANNERS / MATCH OVER CARD */}
      <div className="relative z-20 flex flex-1 items-center justify-center">
        <AnimatePresence mode="wait">
          {snapshot.phase === "INTRO" && (
            <motion.div
              key={`intro-${snapshot.roundNumber}`}
              initial={{ opacity: 0, scale: 0.82, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 1.08 }}
              transition={{ duration: 0.25 }}
              className="flex flex-col items-center rounded-xl border border-amber-300/35 bg-[#0c0e14]/75 px-8 py-4 backdrop-blur-md"
            >
              <span className="text-[11px] font-semibold uppercase tracking-[0.28em] text-amber-300">
                CHUẨN BỊ
              </span>
              <span className="mt-1 text-4xl font-black tracking-wider text-zinc-50 drop-shadow sm:text-5xl">
                ROUND {snapshot.roundNumber}
              </span>
            </motion.div>
          )}

          {snapshot.phase === "FIGHTING" && showFightBanner && (
            <motion.div
              key="fight-banner"
              initial={{ opacity: 0, scale: 0.65 }}
              animate={{ opacity: 1, scale: 1.04 }}
              exit={{ opacity: 0, scale: 1.25 }}
              transition={{ duration: 0.2 }}
              className="rounded-xl border border-red-400/50 bg-[#1a0d0e]/75 px-10 py-3 backdrop-blur-sm"
            >
              <span className="text-5xl font-black italic tracking-widest text-amber-300 drop-shadow-[0_4px_20px_rgba(245,158,11,0.55)] sm:text-6xl">
                FIGHT!
              </span>
            </motion.div>
          )}

          {snapshot.phase === "ROUND_OVER" && (
            <motion.div
              key={`round-over-${snapshot.roundNumber}`}
              initial={{ opacity: 0, scale: 0.75 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.92 }}
              transition={{ duration: 0.22 }}
              className="flex flex-col items-center rounded-xl border border-zinc-600/70 bg-[#0d0f15]/82 px-9 py-4 backdrop-blur-md"
            >
              <span className="text-4xl font-black tracking-[0.16em] text-amber-300 drop-shadow sm:text-5xl">
                {isKoRoundOver ? "K.O.!" : "HẾT GIỜ"}
              </span>
              <span className="mt-1.5 text-sm font-semibold tracking-wide text-zinc-200">
                {roundWinnerLabel}
              </span>
            </motion.div>
          )}

          {snapshot.phase === "MATCH_OVER" && (
            <motion.div
              key="match-over"
              initial={{ opacity: 0, y: 16, scale: 0.94 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ duration: 0.26 }}
              className="pointer-events-auto flex w-full max-w-md flex-col items-center rounded-2xl border border-zinc-700/90 bg-[#0b0d12]/92 p-6 text-center shadow-[0_24px_64px_rgba(0,0,0,0.72)] backdrop-blur-md"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/15 text-amber-300">
                <Crown weight="fill" className="h-6 w-6" />
              </div>
              <span className="mt-3 text-[11px] font-bold uppercase tracking-[0.26em] text-amber-300">
                VICTORY
              </span>
              <h2 className="mt-1 text-2xl font-black tracking-wide text-zinc-50 sm:text-3xl">
                {matchWinnerName} CHIẾN THẮNG
              </h2>
              <p className="mt-1.5 font-mono text-sm font-semibold tabular-nums text-zinc-400">
                Tỷ số hiệp: {snapshot.p1Wins} – {snapshot.p2Wins}
              </p>

              <div className="mt-6 flex w-full flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onRematch}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-zinc-100 px-4 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-white active:scale-[0.98]"
                >
                  <ArrowCounterClockwise weight="bold" className="h-4 w-4" />
                  Đấu lại
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onReturnToLobby}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800 active:scale-[0.98]"
                >
                  <GameController weight="bold" className="h-4 w-4" />
                  Đổi chế độ
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* BOTTOM CONTROL HINTS + MUTE BUTTON + 3D ORBIT COMPASS */}
      <div className="relative z-20 mx-auto flex w-full max-w-5xl items-end justify-between gap-2.5">
        <div className="rounded-lg border border-zinc-700/65 bg-[#0d0f14]/82 px-3 py-2 text-[11px] text-zinc-300 backdrop-blur-md">
          {snapshot.mode === "VS_BOT" ? (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span>
                <kbd className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-100">
                  A/D
                </kbd>{" "}
                Trái/Phải
              </span>
              <span>
                <kbd className="rounded border border-amber-500/50 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                  W/S
                </kbd>{" "}
                Xoay 3D
              </span>
              <span>
                <kbd className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-100">
                  J
                </kbd>{" "}
                Đấm (×3 Combo)
              </span>
              <span>
                <kbd className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-100">
                  K
                </kbd>{" "}
                Đá / Đá xoay
              </span>
              <span>
                <kbd className="rounded border border-sky-400/50 bg-sky-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-200">
                  L
                </kbd>{" "}
                Đỡ / Parry
              </span>
              <span>
                <kbd className="rounded border border-red-400/55 bg-red-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-200">
                  U
                </kbd>{" "}
                Chiêu ĐB
              </span>
              <span>
                <kbd className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-100">
                  Space
                </kbd>{" "}
                Nhảy
              </span>
              <span>
                <kbd className="rounded border border-zinc-600 bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-100">
                  Shift
                </kbd>{" "}
                Lướt
              </span>
            </div>
          ) : (
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-[#e6695d]">P1:</span>
                <span>
                  WASD · V Nhảy · F/G Đấm/Đá · H Đỡ/Parry ·{" "}
                  <strong className="text-amber-200">R ĐB</strong> · LShift
                </span>
              </div>
              <span className="hidden text-zinc-600 sm:inline">|</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-bold text-[#6fa3f7]">P2:</span>
                <span>
                  Mũi tên · O Nhảy · J/K Đấm/Đá · L Đỡ/Parry ·{" "}
                  <strong className="text-amber-200">P ĐB</strong> · RShift
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-end gap-2">
          {/* Audio Mute Toggle */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onToggleMute}
            title={isMuted ? "Bật âm thanh" : "Tắt âm thanh"}
            className="pointer-events-auto flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-lg border border-zinc-700/75 bg-[#0d0f14]/82 text-zinc-200 backdrop-blur-md transition hover:border-zinc-500 hover:bg-zinc-900 hover:text-white active:scale-95"
          >
            {isMuted ? (
              <SpeakerSlash weight="duotone" className="h-5 w-5 text-zinc-500" />
            ) : (
              <SpeakerHigh weight="duotone" className="h-5 w-5 text-amber-300" />
            )}
          </button>

          <OrbitCompass cameraYaw={snapshot.cameraYaw} />
        </div>
      </div>
    </div>
  );
}
