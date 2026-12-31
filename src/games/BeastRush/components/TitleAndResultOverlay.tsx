import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowsHorizontal,
  CaretLeft,
  CaretRight,
  CircleNotch,
  Crown,
  Gauge,
  Lightning,
  Play,
  Sparkle,
  SpeakerHigh,
  SpeakerSlash,
  SquaresFour,
  Trophy,
  Wind,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  GRAPHICS_PRESETS,
  PLAYABLE_BEASTS,
  getPlayableBeastSpec,
} from "../constants";
import type {
  BeastRushSettings,
  GraphicsQuality,
  PlayableBeastId,
  RaceHudSnapshot,
} from "../types";
import {
  BeastCreditsStrip,
  BeastFilterBar,
  type BeastFilterTab,
  BeastPortraitCard,
  LocomotionBadge,
} from "./BeastPickerShared";

interface TitleAndResultOverlayProps {
  hud: RaceHudSnapshot;
  settings: BeastRushSettings;
  beastThumbnails: Partial<Record<PlayableBeastId, string>>;
  loadingBeastSlots: Partial<Record<PlayableBeastId, boolean>>;
  onStartRace: () => void;
  onReturnToTitle: () => void;
  onSelectBeast: (id: PlayableBeastId) => void;
  onRotateTitleOrbit: (deltaRad: number) => void;
  onSelectQuality: (q: GraphicsQuality) => void;
  onToggleMute: () => void;
}

function formatTime(sec: number | null): string {
  if (sec === null) return "--:--.--";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.floor((sec % 1) * 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(2, "0")}`;
}

const QUALITY_ORDER: readonly GraphicsQuality[] = ["low", "medium", "high"];

export default function TitleAndResultOverlay({
  hud,
  settings,
  beastThumbnails,
  loadingBeastSlots,
  onStartRace,
  onReturnToTitle,
  onSelectBeast,
  onRotateTitleOrbit,
  onSelectQuality,
  onToggleMute,
}: TitleAndResultOverlayProps) {
  const [filterTab, setFilterTab] = useState<BeastFilterTab>("ALL");
  const [galleryOpen, setGalleryOpen] = useState(false);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{ active: boolean; lastX: number }>({
    active: false,
    lastX: 0,
  });

  useEffect(() => {
    if (!galleryOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Escape") setGalleryOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [galleryOpen]);

  if (hud.phase === "COUNTDOWN" || hud.phase === "RACING") return null;

  // --- TITLE / 3D BEAST HANGAR OVERLAY ---
  if (hud.phase === "TITLE") {
    const selectedBeast = getPlayableBeastSpec(settings.selectedBeastId);
    const selectedBeastLoading = Boolean(
      loadingBeastSlots[settings.selectedBeastId]
    );
    const filteredBeasts = PLAYABLE_BEASTS.filter(
      (b) => filterTab === "ALL" || b.locomotion === filterTab
    );
    const scrollStrip = (dir: -1 | 1) =>
      stripRef.current?.scrollBy({ left: dir * 240, behavior: "smooth" });

    return (
      <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-3 sm:p-5 select-none">
        <div className="pointer-events-none fixed inset-x-0 top-0 h-28 bg-gradient-to-b from-slate-950/65 to-transparent" />
        <div className="pointer-events-none fixed inset-x-0 bottom-0 h-60 bg-gradient-to-t from-slate-950/92 via-slate-950/55 to-transparent" />

        {/* Interactive 360° Turntable Drag Zone */}
        <div
          onPointerDown={(e) => {
            dragStateRef.current = { active: true, lastX: e.clientX };
            (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!dragStateRef.current.active) return;
            const dx = e.clientX - dragStateRef.current.lastX;
            dragStateRef.current.lastX = e.clientX;
            onRotateTitleOrbit(-dx * 0.009);
          }}
          onPointerUp={() => {
            dragStateRef.current.active = false;
          }}
          onPointerCancel={() => {
            dragStateRef.current.active = false;
          }}
          className="pointer-events-auto fixed inset-x-0 bottom-52 top-20 z-0 cursor-grab active:cursor-grabbing"
          aria-label="Kéo để xoay 360 độ xem Linh Thú 3D"
        />

        {/* TOP BAR */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
          <div className="pointer-events-auto flex items-center gap-2">
            <Link
              to="/"
              onMouseDown={(e) => e.preventDefault()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-zinc-950/70 px-3 py-2 text-xs font-semibold text-zinc-100 shadow-md backdrop-blur-md transition hover:bg-zinc-900/90"
            >
              <ArrowLeft weight="bold" className="h-3.5 w-3.5" />
              Portal
            </Link>

            <div className="hidden items-center gap-2 rounded-xl border border-white/15 bg-zinc-950/65 px-3 py-1.5 backdrop-blur-md sm:flex">
              <Wind weight="fill" className="h-4 w-4 text-amber-300" />
              <div>
                <div className="text-xs font-black tracking-wide text-white">
                  LINH THÚ TỐC CHIẾN
                </div>
                <div className="font-mono text-[9px] font-bold uppercase tracking-[0.22em] text-cyan-200">
                  BEAST RUSH · 2.600M
                </div>
              </div>
            </div>
          </div>

          <div className="hidden items-center gap-2 lg:flex">
            {hud.bestTimeSeconds !== null && (
              <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-amber-950/70 px-3 py-1 font-mono text-[11px] font-bold text-amber-200 backdrop-blur-md">
                <Trophy weight="fill" className="h-3.5 w-3.5 text-amber-300" />
                <span>Kỷ lục: {formatTime(hud.bestTimeSeconds)}</span>
              </div>
            )}
            <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-zinc-950/55 px-3 py-1 text-[11px] font-medium text-zinc-200 backdrop-blur-md">
              <ArrowsHorizontal weight="bold" className="h-3.5 w-3.5 text-cyan-300" />
              <span>Kéo ngang giữa màn hình để xoay 360°</span>
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-zinc-950/70 p-1 backdrop-blur-md">
              <Gauge
                weight="bold"
                className="ml-1.5 hidden h-3.5 w-3.5 text-cyan-300 sm:inline"
              />
              {QUALITY_ORDER.map((q) => (
                <button
                  key={q}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onSelectQuality(q)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                    settings.graphicsQuality === q
                      ? "bg-cyan-400/25 text-cyan-100 ring-1 ring-cyan-300/60"
                      : "text-zinc-300 hover:bg-white/10"
                  }`}
                >
                  {GRAPHICS_PRESETS[q].label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onToggleMute}
              aria-label={settings.muted ? "Bật âm thanh" : "Tắt âm thanh"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-zinc-950/70 text-zinc-100 shadow-md backdrop-blur-md transition hover:bg-zinc-900/90"
            >
              {settings.muted ? (
                <SpeakerSlash weight="bold" className="h-4 w-4 text-rose-300" />
              ) : (
                <SpeakerHigh weight="bold" className="h-4 w-4 text-cyan-300" />
              )}
            </button>
          </div>
        </div>

        {/* MIDDLE LEFT: Selected Beast Showcase Card */}
        <div className="relative z-10 my-auto flex items-center justify-between">
          <motion.div
            key={selectedBeast.id}
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.22 }}
            className="pointer-events-auto hidden w-64 rounded-2xl border border-white/15 bg-zinc-950/68 p-4 text-white shadow-xl backdrop-blur-md md:block"
          >
            <div className="flex items-center justify-between gap-2">
              <LocomotionBadge locomotion={selectedBeast.locomotion} />
              <span className="font-mono text-[10px] text-zinc-400">
                {selectedBeast.speciesLabel}
              </span>
            </div>

            <h2 className="mt-2 text-2xl font-black tracking-tight text-white">
              {selectedBeast.name}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-300">
              {selectedBeast.tagline}
            </p>

            <div className="mt-3 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 text-[11px]">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300">
                Tiến hóa Bậc 2 (10 Ngọc)
              </div>
              <div className="mt-0.5 font-bold text-zinc-100">
                {selectedBeast.titleStage2}
              </div>
            </div>

            <div className="mt-3 space-y-2 text-[11px]">
              {[
                { label: "Tốc độ", val: selectedBeast.stats.speed, bar: "from-cyan-400 to-teal-300" },
                { label: "Linh hoạt", val: selectedBeast.stats.agility, bar: "from-emerald-400 to-teal-300" },
                { label: "Bộc phá", val: selectedBeast.stats.surge, bar: "from-amber-400 to-orange-400" },
              ].map((s) => (
                <div key={s.label}>
                  <div className="flex justify-between text-[10px] text-zinc-300">
                    <span>{s.label}</span>
                    <span className="font-mono font-bold tabular-nums text-white">
                      {s.val}
                    </span>
                  </div>
                  <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${s.bar}`}
                      style={{ width: `${s.val}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>

        {/* BOTTOM DOCK */}
        <div className="pointer-events-auto relative z-10 mx-auto w-full max-w-6xl rounded-3xl border border-white/15 bg-zinc-950/78 p-3 shadow-2xl backdrop-blur-lg sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-white">
                <Sparkle weight="fill" className="h-4 w-4 text-amber-300" />
                Chọn Linh Thú ({PLAYABLE_BEASTS.length})
              </span>
              <BeastFilterBar value={filterTab} onChange={setFilterTab} />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setGalleryOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition hover:bg-white/15"
              >
                <SquaresFour weight="bold" className="h-3.5 w-3.5 text-cyan-300" />
                <span>Xem kho lưới</span>
              </button>
            </div>

            <div className="hidden items-center gap-3 text-[11px] text-zinc-300 xl:flex">
              <span>
                <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono font-bold text-white">
                  A/D
                </kbd>{" "}
                Lái
              </span>
              <span>
                <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono font-bold text-white">
                  Space
                </kbd>{" "}
                Nhảy
              </span>
              <span className="inline-flex items-center gap-1">
                <Wind weight="bold" className="h-3.5 w-3.5 text-cyan-300" />
                <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono font-bold text-cyan-200">
                  E / LMB
                </kbd>{" "}
                Lướt Gió
              </span>
              <span className="inline-flex items-center gap-1">
                <Lightning weight="bold" className="h-3.5 w-3.5 text-amber-300" />
                <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono font-bold text-amber-200">
                  Q / RMB
                </kbd>{" "}
                Bộc Phá 385 km/h
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex min-w-0 flex-1 items-center gap-1.5">
              {filteredBeasts.length > 3 && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => scrollStrip(-1)}
                  aria-label="Cuộn trái"
                  className="hidden h-10 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-zinc-200 hover:bg-white/15 sm:inline-flex"
                >
                  <CaretLeft weight="bold" className="h-4 w-4" />
                </button>
              )}

              <div
                ref={stripRef}
                className="flex flex-1 gap-2.5 overflow-x-auto pb-1 pt-0.5"
              >
                {filteredBeasts.map((beast, idx) => (
                  <BeastPortraitCard
                    key={beast.id}
                    beast={beast}
                    index={idx}
                    selected={settings.selectedBeastId === beast.id}
                    thumbnailUrl={beastThumbnails[beast.id]}
                    loading={Boolean(loadingBeastSlots[beast.id])}
                    compact
                    onSelect={() => onSelectBeast(beast.id)}
                  />
                ))}
              </div>

              {filteredBeasts.length > 3 && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => scrollStrip(1)}
                  aria-label="Cuộn phải"
                  className="hidden h-10 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-zinc-200 hover:bg-white/15 sm:inline-flex"
                >
                  <CaretRight weight="bold" className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex shrink-0 flex-col items-stretch justify-center gap-1.5 sm:w-52">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onStartRace}
                className="inline-flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-cyan-400 via-teal-300 to-amber-300 px-6 py-4 text-base font-black tracking-wide text-slate-950 shadow-[0_10px_30px_rgba(34,211,238,0.42)] transition hover:scale-[1.02] active:scale-[0.98]"
              >
                {selectedBeastLoading ? (
                  <CircleNotch weight="bold" className="h-5 w-5 animate-spin" />
                ) : (
                  <Play weight="fill" className="h-5 w-5" />
                )}
                {selectedBeastLoading ? "ĐANG TẢI 3D..." : "BẮT ĐẦU ĐUA"}
              </button>
              <div className="text-center text-[10px] text-zinc-400">
                {selectedBeastLoading ? (
                  <span className="text-cyan-200">
                    Đang tải mô hình {selectedBeast.name}...
                  </span>
                ) : (
                  <>
                    Xuất trận với{" "}
                    <strong className="text-zinc-100">
                      {selectedBeast.name}
                    </strong>{" "}
                    · 6 tay đua
                  </>
                )}
              </div>
            </div>
          </div>

          <BeastCreditsStrip className="mt-2 border-t border-white/10 pt-2" />
        </div>

        {/* EXPANDABLE FULL GALLERY MODAL */}
        <AnimatePresence>
          {galleryOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setGalleryOpen(false)}
              className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 10 }}
                transition={{ duration: 0.2 }}
                onClick={(e) => e.stopPropagation()}
                className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-zinc-950/95 text-white shadow-2xl"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
                  <div>
                    <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-amber-300">
                      <Sparkle weight="fill" className="h-4 w-4" />
                      Kho Linh Thú ({PLAYABLE_BEASTS.length})
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      Chọn linh thú xuất trận — ảnh 3D tự kết xuất từ model gốc.
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <BeastFilterBar
                      value={filterTab}
                      onChange={setFilterTab}
                      size="md"
                    />
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setGalleryOpen(false)}
                      aria-label="Đóng kho linh thú"
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-zinc-200 hover:bg-white/15"
                    >
                      <X weight="bold" className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 overflow-y-auto p-5 sm:grid-cols-3 md:grid-cols-4">
                  {filteredBeasts.map((beast, idx) => (
                    <BeastPortraitCard
                      key={beast.id}
                      beast={beast}
                      index={idx}
                      selected={settings.selectedBeastId === beast.id}
                      thumbnailUrl={beastThumbnails[beast.id]}
                      loading={Boolean(loadingBeastSlots[beast.id])}
                      onSelect={() => {
                        onSelectBeast(beast.id);
                        setGalleryOpen(false);
                      }}
                    />
                  ))}
                </div>
                <div className="border-t border-white/10 px-5 py-2.5">
                  <BeastCreditsStrip />
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // --- FINISH LEADERBOARD OVERLAY ---
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.28 }}
        className="w-full max-w-lg rounded-3xl border border-white/15 bg-zinc-950/90 p-6 text-white shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-amber-300">
              <Crown weight="fill" className="h-4 w-4" />
              <span>Hoàn thành đường đua 2.600m</span>
            </div>
            <h2 className="mt-1 text-3xl font-black tracking-tight">
              Hạng {hud.rank} / {hud.totalRacers}
            </h2>
          </div>

          <div className="text-right">
            <div className="font-mono text-2xl font-black tabular-nums text-cyan-300">
              {formatTime(hud.raceTime)}
            </div>
            {hud.isNewRecord ? (
              <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-200 ring-1 ring-amber-300/50">
                <Sparkle weight="fill" className="h-3 w-3" /> Kỷ lục mới!
              </span>
            ) : (
              <span className="text-[11px] font-mono text-zinc-400">
                Kỷ lục: {formatTime(hud.bestTimeSeconds)}
              </span>
            )}
          </div>
        </div>

        <div className="mt-5 space-y-1.5">
          {hud.standings.map((row) => (
            <div
              key={row.id}
              className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs ${
                row.isPlayer
                  ? "border-cyan-300/60 bg-cyan-400/15 font-bold text-white"
                  : "border-white/10 bg-white/5 text-zinc-200"
              }`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-lg font-mono text-xs font-black ${
                    row.rank === 1
                      ? "bg-amber-400 text-slate-950"
                      : row.rank === 2
                        ? "bg-slate-200 text-slate-950"
                        : row.rank === 3
                          ? "bg-amber-700 text-amber-100"
                          : "bg-white/10 text-zinc-300"
                  }`}
                >
                  {row.rank}
                </span>
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{
                    backgroundColor: `#${row.colorHex.toString(16).padStart(6, "0")}`,
                  }}
                />
                <span>
                  {row.name}{" "}
                  {row.isPlayer && (
                    <span className="ml-1 rounded bg-cyan-400/25 px-1.5 py-0.5 text-[10px] text-cyan-200">
                      Bạn
                    </span>
                  )}
                </span>
              </div>

              <div className="flex items-center gap-3 font-mono tabular-nums">
                <span className="text-[10px] text-zinc-400">
                  Bậc {row.evolutionStage}
                </span>
                <span className="w-20 text-right">
                  {row.finished
                    ? formatTime(row.finishTime)
                    : `${Math.round(row.progress * 100)}%`}
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onStartRace}
            className="flex flex-1 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 via-teal-300 to-amber-300 px-5 py-3 text-sm font-black text-slate-950 shadow-lg transition hover:brightness-105 active:scale-[0.98]"
          >
            <ArrowCounterClockwise weight="bold" className="h-4 w-4" />
            Đua lại ngay
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onReturnToTitle}
            className="rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-bold text-zinc-200 transition hover:bg-white/10"
          >
            Đổi Linh Thú
          </button>
        </div>
      </motion.div>
    </div>
  );
}
