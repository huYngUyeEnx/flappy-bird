import { CircleNotch, Flame, PawPrint } from "@phosphor-icons/react";
import { BEAST_ASSET_CONFIG } from "../constants";
import type { BeastLocomotion, PlayableBeastSpec } from "../types";

export type BeastFilterTab = "ALL" | BeastLocomotion;

const FILTER_OPTIONS: ReadonlyArray<{ id: BeastFilterTab; label: string }> = [
  { id: "ALL", label: "Tất cả" },
  { id: "GROUND", label: "Chạy đất" },
  { id: "AIR", label: "Lướt không" },
];

export function LocomotionBadge({
  locomotion,
  compact = false,
  className = "",
}: {
  locomotion: BeastLocomotion;
  compact?: boolean;
  className?: string;
}) {
  const isAir = locomotion === "AIR";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-bold uppercase backdrop-blur-sm ${
        compact ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[10px]"
      } ${
        isAir
          ? "bg-orange-500/30 text-amber-200 ring-1 ring-amber-300/35"
          : "bg-teal-500/30 text-cyan-200 ring-1 ring-cyan-300/35"
      } ${className}`}
    >
      {isAir ? (
        <Flame weight="fill" className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} />
      ) : (
        <PawPrint weight="fill" className={compact ? "h-2.5 w-2.5" : "h-3 w-3"} />
      )}
      {compact ? (isAir ? "Bay" : "Đất") : isAir ? "Lướt không" : "Chạy đất"}
    </span>
  );
}

export function BeastFilterBar({
  value,
  onChange,
  size = "sm",
}: {
  value: BeastFilterTab;
  onChange: (next: BeastFilterTab) => void;
  size?: "sm" | "md";
}) {
  return (
    <div
      className={`flex items-center gap-1 bg-white/5 ${
        size === "md" ? "rounded-xl p-1 text-xs" : "rounded-lg p-0.5 text-[11px]"
      }`}
    >
      {FILTER_OPTIONS.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChange(tab.id)}
          className={`font-semibold transition ${
            size === "md" ? "rounded-lg px-2.5 py-1" : "rounded-md px-2 py-0.5"
          } ${
            value === tab.id
              ? "bg-white/20 text-white"
              : "text-zinc-400 hover:text-zinc-200"
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

export function BeastCreditsStrip({
  compact = false,
  className = "",
}: {
  compact?: boolean;
  className?: string;
}) {
  if (BEAST_ASSET_CONFIG.credits.length === 0) return null;
  return (
    <div
      className={`pointer-events-auto flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-zinc-400 ${
        compact ? "text-[9px] sm:text-[10px]" : "text-[10px]"
      } ${className}`}
    >
      <span className="font-semibold uppercase tracking-wider text-zinc-500">
        3D Credits:
      </span>
      {BEAST_ASSET_CONFIG.credits.map((c, idx) => (
        <span key={c.slot} className="inline-flex items-center gap-1">
          {idx > 0 && <span className="text-zinc-600">·</span>}
          {c.sourceUrl ? (
            <a
              href={c.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              onMouseDown={(e) => e.preventDefault()}
              className="underline decoration-white/25 underline-offset-2 transition hover:text-zinc-200"
            >
              {c.title}
            </a>
          ) : (
            <span>{c.title}</span>
          )}
          <span>
            by {c.author} ({c.license})
          </span>
        </span>
      ))}
    </div>
  );
}

export function BeastPortraitCard({
  beast,
  index,
  selected,
  thumbnailUrl,
  loading = false,
  compact = false,
  onSelect,
}: {
  beast: PlayableBeastSpec;
  index: number;
  selected: boolean;
  thumbnailUrl?: string;
  loading?: boolean;
  compact?: boolean;
  onSelect: () => void;
}) {
  const isAir = beast.locomotion === "AIR";
  const hex = `#${beast.colorHex.toString(16).padStart(6, "0")}`;

  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onSelect}
      className={`group relative flex shrink-0 flex-col overflow-hidden rounded-2xl border text-left transition-all ${
        compact ? "w-36 sm:w-40" : "w-full"
      } ${
        selected
          ? isAir
            ? "border-amber-300 bg-gradient-to-b from-orange-500/25 via-zinc-900/90 to-zinc-950/95 shadow-[0_0_22px_rgba(249,115,22,0.38)] ring-1 ring-amber-300/60"
            : "border-cyan-300 bg-gradient-to-b from-cyan-500/25 via-zinc-900/90 to-zinc-950/95 shadow-[0_0_22px_rgba(34,211,238,0.36)] ring-1 ring-cyan-300/60"
          : "border-white/15 bg-zinc-950/75 hover:border-white/35 hover:bg-zinc-900/85"
      }`}
    >
      <div
        className={`relative flex w-full items-center justify-center overflow-hidden ${
          compact ? "h-24 sm:h-28" : "h-36"
        }`}
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-45 transition-opacity group-hover:opacity-65"
          style={{
            background: `radial-gradient(circle at 50% 62%, ${hex}66 0%, transparent 72%)`,
          }}
        />
        <span className="absolute left-2 top-2 rounded-md bg-zinc-950/70 px-1.5 py-0.5 font-mono text-[10px] font-bold text-zinc-300 backdrop-blur-sm">
          {String(index + 1).padStart(2, "0")}
        </span>
        <LocomotionBadge
          locomotion={beast.locomotion}
          compact
          className="absolute right-2 top-2"
        />
        {loading ? (
          <div className="relative z-10 flex flex-col items-center gap-1.5 text-cyan-200">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-950/75 ring-1 ring-cyan-300/45 backdrop-blur-sm">
              <CircleNotch weight="bold" className="h-5 w-5 animate-spin text-cyan-300" />
            </div>
            <span className="rounded-full bg-zinc-950/75 px-2 py-0.5 text-[9px] font-bold tracking-wide text-cyan-200">
              Đang tải 3D...
            </span>
          </div>
        ) : thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt={beast.name}
            draggable={false}
            className={`relative z-10 h-full w-full object-contain p-1 transition-transform duration-300 ${
              selected ? "scale-110" : "group-hover:scale-105"
            }`}
          />
        ) : (
          <div className="relative z-10 flex flex-col items-center gap-1">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-zinc-950/60"
              style={{ boxShadow: `0 0 18px ${hex}55` }}
            >
              {isAir ? (
                <Flame weight="duotone" className="h-5 w-5 text-amber-300" />
              ) : (
                <PawPrint weight="duotone" className="h-5 w-5 text-cyan-300" />
              )}
            </div>
            <span className="rounded-full bg-zinc-950/65 px-2 py-0.5 text-[9px] font-semibold text-zinc-300">
              Chạm tải 3D
            </span>
          </div>
        )}
      </div>

      <div className="border-t border-white/10 bg-zinc-950/80 px-2.5 py-2">
        <div className="flex items-center justify-between gap-1">
          <span className="truncate text-xs font-extrabold text-white">
            {beast.name}
          </span>
          {selected && (
            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          )}
        </div>
        <div className="truncate text-[10px] text-zinc-400">
          {beast.speciesLabel}
        </div>
      </div>
    </button>
  );
}
