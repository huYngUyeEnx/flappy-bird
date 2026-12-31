import {
  Camera,
  FloppyDisk,
  Gauge,
  Monitor,
  SlidersHorizontal,
  Sparkle,
  SpeakerHigh,
  SpeakerSlash,
  Waves,
  X,
} from "@phosphor-icons/react";
import { AnimatePresence, motion } from "motion/react";
import { GRAPHICS_PRESETS } from "../constants";
import type { GraphicsQuality, SurvivalSettings } from "../types";

interface SettingsModalProps {
  open: boolean;
  settings: SurvivalSettings;
  canQuickSave?: boolean;
  onQuickSave?: () => void;
  onUpdate: (patch: Partial<SurvivalSettings>) => void;
  onClose: () => void;
}

export default function SettingsModal({
  open,
  settings,
  canQuickSave = false,
  onQuickSave,
  onUpdate,
  onClose,
}: SettingsModalProps) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="settings-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.18 }}
            className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3.5">
              <div className="flex items-center gap-2">
                <SlidersHorizontal
                  weight="duotone"
                  className="h-5 w-5 text-amber-300"
                />
                <h2 className="text-lg font-bold text-zinc-50">
                  Cài đặt Sương Rừng
                </h2>
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onClose}
                aria-label="Đóng cài đặt"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-100"
              >
                <X weight="bold" className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 max-h-[70dvh] space-y-4 overflow-y-auto pr-0.5">
              {/* Camera Mode Switch */}
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200">
                    <Camera className="h-4 w-4 text-zinc-400" />
                    Góc nhìn Camera
                  </span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    Phím nhanh: V
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {(
                    [
                      { id: "FPS", label: "Thứ nhất (FPS)" },
                      { id: "TPS", label: "Thứ ba (TPS)" },
                    ] as const
                  ).map((opt) => {
                    const active = settings.cameraMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onUpdate({ cameraMode: opt.id })}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                          active
                            ? "border-amber-400/75 bg-amber-400/15 text-amber-200"
                            : "border-zinc-800 bg-[#0d0e11] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Graphics Quality Preset (Low / Medium / High) */}
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-200">
                    <Monitor className="h-4 w-4 text-zinc-400" />
                    Chất lượng đồ họa
                  </span>
                  <span className="font-mono text-[10px] uppercase tracking-wider text-amber-300/90">
                    {GRAPHICS_PRESETS[settings.graphicsQuality].label}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-3 gap-2">
                  {(["low", "medium", "high"] as readonly GraphicsQuality[]).map(
                    (tier) => {
                      const active = settings.graphicsQuality === tier;
                      return (
                        <button
                          key={tier}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => onUpdate({ graphicsQuality: tier })}
                          className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                            active
                              ? "border-amber-400/75 bg-amber-400/15 text-amber-200"
                              : "border-zinc-800 bg-[#0d0e11] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                          }`}
                        >
                          {GRAPHICS_PRESETS[tier].label}
                        </button>
                      );
                    }
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-zinc-400">
                  {GRAPHICS_PRESETS[settings.graphicsQuality].summary}
                </p>
              </div>

              {/* Auto-Quality Fallback Toggle */}
              <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-[#0d0e11] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Sparkle className="h-4 w-4 text-zinc-400" />
                  <div>
                    <div className="text-xs font-semibold text-zinc-200">
                      Tự hạ đồ họa khi tụt FPS
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      Hạ 1 bậc nếu FPS &lt; 38 liên tục 4 giây
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    onUpdate({
                      autoQualityFallback: !settings.autoQualityFallback,
                    })
                  }
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    settings.autoQualityFallback
                      ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                      : "border-zinc-700 bg-zinc-900 text-zinc-400"
                  }`}
                >
                  {settings.autoQualityFallback ? "Đang bật" : "Đang tắt"}
                </button>
              </div>

              {/* Perf Telemetry Overlay Toggle */}
              <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-[#0d0e11] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Gauge className="h-4 w-4 text-zinc-400" />
                  <div>
                    <div className="text-xs font-semibold text-zinc-200">
                      Bộ đếm FPS · Draw Calls · Triangles
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      Hiển thị thông số hiệu năng WebGL góc trái trên
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    onUpdate({ showPerfOverlay: !settings.showPerfOverlay })
                  }
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    settings.showPerfOverlay
                      ? "border-emerald-400/50 bg-emerald-400/15 text-emerald-200"
                      : "border-zinc-700 bg-zinc-900 text-zinc-400"
                  }`}
                >
                  {settings.showPerfOverlay ? "Đang bật" : "Đang tắt"}
                </button>
              </div>

              {/* Camera Shake Toggle */}
              <div className="flex items-center justify-between rounded-xl border border-zinc-800 bg-[#0d0e11] px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <Waves className="h-4 w-4 text-zinc-400" />
                  <div>
                    <div className="text-xs font-semibold text-zinc-200">
                      Rung camera nhẹ
                    </div>
                    <div className="text-[10px] text-zinc-500">
                      Phản hồi khi chặt cây &amp; giao chiến
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onUpdate({ cameraShake: !settings.cameraShake })}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                    settings.cameraShake
                      ? "border-amber-400/50 bg-amber-400/15 text-amber-200"
                      : "border-zinc-700 bg-zinc-900 text-zinc-400"
                  }`}
                >
                  {settings.cameraShake ? "Đang bật" : "Đang tắt"}
                </button>
              </div>

              {/* Mouse Sensitivity */}
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-200">
                    Độ nhạy chuột
                  </span>
                  <span className="font-mono tabular-nums text-zinc-400">
                    {(settings.mouseSensitivity * 1000).toFixed(1)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0.0008}
                  max={0.005}
                  step={0.0002}
                  value={settings.mouseSensitivity}
                  onChange={(e) =>
                    onUpdate({
                      mouseSensitivity: Number.parseFloat(e.target.value),
                    })
                  }
                  className="mt-2 w-full accent-amber-400"
                />
              </div>

              {/* Audio Mute & Volume */}
              <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-[#0d0e11] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-200">
                    Âm thanh Web Audio
                  </span>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onUpdate({ muted: !settings.muted })}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                      settings.muted
                        ? "border-zinc-700 bg-zinc-900 text-zinc-400"
                        : "border-amber-400/50 bg-amber-400/15 text-amber-200"
                    }`}
                  >
                    {settings.muted ? (
                      <>
                        <SpeakerSlash className="h-3.5 w-3.5" />
                        Đang tắt
                      </>
                    ) : (
                      <>
                        <SpeakerHigh className="h-3.5 w-3.5" />
                        Đang bật
                      </>
                    )}
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    disabled={settings.muted}
                    value={settings.volume}
                    onChange={(e) =>
                      onUpdate({
                        volume: Number.parseFloat(e.target.value),
                      })
                    }
                    className="w-full accent-amber-400 disabled:opacity-40"
                  />
                  <span className="w-9 text-right font-mono text-xs tabular-nums text-zinc-400">
                    {Math.round(settings.volume * 100)}%
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              {canQuickSave && onQuickSave && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onQuickSave}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-amber-400/45 bg-amber-400/15 py-2.5 text-sm font-bold text-amber-200 transition hover:bg-amber-400/25"
                >
                  <FloppyDisk weight="duotone" className="h-4 w-4" />
                  Lưu nhanh tiến độ (Save)
                </button>
              )}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onClose}
                className="w-full rounded-xl bg-zinc-100 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-white"
              >
                Áp dụng &amp; Tiếp tục
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
