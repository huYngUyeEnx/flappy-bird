import React, { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  CaretDown,
  Check,
  ClockCounterClockwise,
  Coins,
  Copy,
  Crown,
  Globe,
  Lightning,
  Minus,
  Play,
  Plus,
  Robot,
  SignOut,
  SlidersHorizontal,
  Sparkle,
  Trash,
  User,
  Users,
  Warning,
  WifiHigh,
  X,
} from "@phosphor-icons/react";
import {
  DEFAULT_GAME_SETTINGS,
  GAME_PRESETS,
  GO_SALARY_OPTIONS,
  JAIL_BAIL_OPTIONS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  RENT_MULTIPLIER_OPTIONS,
  STARTING_MONEY_OPTIONS,
} from "../constants";
import { SavedGameSummary } from "../hooks/useMonopoly";
import {
  normalizeRoomCode,
  UseOnlineMonopolyReturn,
} from "../hooks/useOnlineMonopoly";
import {
  GamePresetId,
  GameSettings,
  PlayerSetupInput,
} from "../types";
import {
  CHARACTER_OPTIONS,
  CharacterId,
  CharacterSprite,
  PLAYER_COLORS,
} from "./CharacterSprite";

export type LobbyMode = "offline" | "online";

interface LobbySetupProps {
  mode: LobbyMode;
  onModeChange: (mode: LobbyMode) => void;
  savedGameSummary: SavedGameSummary | null;
  onStartOfflineGame: (
    players: PlayerSetupInput[],
    settings: GameSettings
  ) => void;
  onResumeSavedGame: () => void;
  onDiscardSavedGame: () => void;
  online: UseOnlineMonopolyReturn;
}

interface SlotDraft {
  id: string;
  name: string;
  avatar: CharacterId;
  color: string;
  isBot: boolean;
}

const OFFLINE_BOT_PRESET_NAMES: readonly string[] = [
  "Bot Minh",
  "Bot Lan",
  "Bot Hùng",
  "Bot An",
  "Bot Vy",
  "Bot Khoa",
  "Bot Nhi",
  "Bot Đạt",
] as const;

const INITIAL_OFFLINE_SLOTS: readonly SlotDraft[] = [
  {
    id: "p1",
    name: "Người chơi 1",
    avatar: "tycoon",
    color: PLAYER_COLORS[0],
    isBot: false,
  },
  {
    id: "p2",
    name: "Bot Minh",
    avatar: "backpacker",
    color: PLAYER_COLORS[1],
    isBot: true,
  },
  {
    id: "p3",
    name: "Bot Lan",
    avatar: "scholar",
    color: PLAYER_COLORS[2],
    isBot: true,
  },
];

function createNextOfflineSlot(existing: SlotDraft[]): SlotDraft {
  const usedIds = new Set(existing.map((s) => s.id));
  const usedColors = new Set(existing.map((s) => s.color));
  const usedAvatars = new Set(existing.map((s) => s.avatar));
  const usedNames = new Set(existing.map((s) => s.name));

  let id = `p${existing.length + 1}`;
  for (let i = 1; i <= MAX_PLAYERS; i++) {
    const candidate = `p${i}`;
    if (!usedIds.has(candidate)) {
      id = candidate;
      break;
    }
  }

  const color =
    PLAYER_COLORS.find((c) => !usedColors.has(c)) ??
    PLAYER_COLORS[existing.length % PLAYER_COLORS.length];

  const avatar =
    CHARACTER_OPTIONS.find((c) => !usedAvatars.has(c.id))?.id ??
    CHARACTER_OPTIONS[existing.length % CHARACTER_OPTIONS.length].id;

  const name =
    OFFLINE_BOT_PRESET_NAMES.find((n) => !usedNames.has(n)) ??
    `Bot ${existing.length + 1}`;

  return {
    id,
    name,
    avatar,
    color,
    isBot: true,
  };
}

function settingsEqual(a: GameSettings, b: GameSettings): boolean {
  return (
    a.startingMoney === b.startingMoney &&
    a.goSalary === b.goSalary &&
    a.doubleGoOnLand === b.doubleGoOnLand &&
    a.rentMultiplier === b.rentMultiplier &&
    a.jailBail === b.jailBail &&
    a.freeParkingJackpot === b.freeParkingJackpot &&
    a.buildWithoutMonopoly === b.buildWithoutMonopoly
  );
}

function detectPresetId(settings: GameSettings): GamePresetId | "custom" {
  for (const preset of GAME_PRESETS) {
    if (settingsEqual(settings, preset.settings)) {
      return preset.id;
    }
  }
  return "custom";
}

function renderPresetIcon(id: GamePresetId, active: boolean) {
  const cls = active ? "text-[#1e2d24]" : "text-[#d49e1c]";
  switch (id) {
    case "classic":
      return <Crown size={16} weight="fill" className={cls} />;
    case "blitz":
      return <Lightning size={16} weight="fill" className={cls} />;
    case "tycoon":
      return <Coins size={16} weight="fill" className={cls} />;
  }
}

interface ToggleRowProps {
  label: string;
  description: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  label,
  description,
  checked,
  disabled = false,
  onChange,
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    disabled={disabled}
    onMouseDown={(e) => e.preventDefault()}
    onClick={() => !disabled && onChange(!checked)}
    className={`w-full text-left px-3.5 py-2.5 rounded-xl border flex items-center justify-between gap-3 transition-colors ${
      disabled ? "cursor-default opacity-85" : ""
    } ${
      checked
        ? "bg-[#2b7a4b]/15 border-[#2b7a4b]/50"
        : "bg-[#181b23] border-white/10 hover:border-white/20"
    }`}
  >
    <div className="min-w-0">
      <div className="text-xs font-bold text-[#faf7ef]">{label}</div>
      <div className="text-[11px] text-zinc-400 leading-snug mt-0.5">
        {description}
      </div>
    </div>
    <span
      className={`relative w-10 h-5 rounded-full shrink-0 transition-colors ${
        checked ? "bg-[#2b7a4b]" : "bg-zinc-700"
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-[#faf7ef] shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </span>
  </button>
);

interface HouseRulesSectionProps {
  settings: GameSettings;
  playerSlotCount: number;
  readOnly?: boolean;
  onChange: (next: GameSettings) => void;
}

const HouseRulesSection: React.FC<HouseRulesSectionProps> = ({
  settings,
  playerSlotCount,
  readOnly = false,
  onChange,
}) => {
  const [isCustomOpen, setIsCustomOpen] = useState<boolean>(false);
  const activePresetId = detectPresetId(settings);
  const showLargeTableTip = playerSlotCount >= 6;

  const updateField = <K extends keyof GameSettings>(
    key: K,
    value: GameSettings[K]
  ) => {
    if (readOnly) return;
    onChange({ ...settings, [key]: value });
  };

  const activePresetName =
    activePresetId === "custom"
      ? "Tùy chỉnh"
      : (GAME_PRESETS.find((p) => p.id === activePresetId)?.name ?? "Cổ điển");

  if (readOnly) {
    return (
      <div className="pt-5 border-t border-white/10 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <SlidersHorizontal
              size={14}
              weight="bold"
              className="text-[#d49e1c]"
            />
            <span className="text-xs font-mono font-bold uppercase tracking-[0.16em] text-zinc-300">
              Luật chơi của phòng
            </span>
            <span className="text-[10.5px] font-mono font-bold px-2 py-0.5 rounded-md bg-[#d49e1c]/20 border border-[#d49e1c]/45 text-[#f3ca63]">
              {activePresetName}
            </span>
          </div>
          <span className="text-[11px] font-mono text-zinc-500">
            Chỉ chủ phòng mới có thể chỉnh sửa
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
          <div className="px-3 py-2 rounded-xl bg-[#12141a] border border-white/10">
            <div className="text-[10px] text-zinc-500">Vốn khởi điểm</div>
            <div className="text-sm font-bold text-[#faf7ef] mt-0.5">
              ${settings.startingMoney.toLocaleString()}
            </div>
          </div>
          <div className="px-3 py-2 rounded-xl bg-[#12141a] border border-white/10">
            <div className="text-[10px] text-zinc-500">Qua Xuất Phát</div>
            <div className="text-sm font-bold text-emerald-400 mt-0.5">
              +${settings.goSalary}
              {settings.doubleGoOnLand ? " (×2)" : ""}
            </div>
          </div>
          <div className="px-3 py-2 rounded-xl bg-[#12141a] border border-white/10">
            <div className="text-[10px] text-zinc-500">Hệ số thuê</div>
            <div className="text-sm font-bold text-[#faf7ef] mt-0.5">
              {settings.rentMultiplier}×
            </div>
          </div>
          <div className="px-3 py-2 rounded-xl bg-[#12141a] border border-white/10">
            <div className="text-[10px] text-zinc-500">Bảo lãnh tù</div>
            <div className="text-sm font-bold text-[#faf7ef] mt-0.5">
              ${settings.jailBail}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
          <span
            className={`px-2.5 py-1 rounded-lg border ${
              settings.doubleGoOnLand
                ? "bg-[#2b7a4b]/20 border-[#2b7a4b]/50 text-emerald-300"
                : "bg-[#12141a] border-white/10 text-zinc-500"
            }`}
          >
            Đáp GO ×2: {settings.doubleGoOnLand ? "Bật" : "Tắt"}
          </span>
          <span
            className={`px-2.5 py-1 rounded-lg border ${
              settings.freeParkingJackpot
                ? "bg-[#d49e1c]/20 border-[#d49e1c]/50 text-[#f3ca63]"
                : "bg-[#12141a] border-white/10 text-zinc-500"
            }`}
          >
            Quỹ Đỗ Xe Jackpot: {settings.freeParkingJackpot ? "Bật" : "Tắt"}
          </span>
          <span
            className={`px-2.5 py-1 rounded-lg border ${
              settings.buildWithoutMonopoly
                ? "bg-[#2b7a4b]/20 border-[#2b7a4b]/50 text-emerald-300"
                : "bg-[#12141a] border-white/10 text-zinc-500"
            }`}
          >
            Xây nhà tự do: {settings.buildWithoutMonopoly ? "Bật" : "Tắt"}
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-5 pb-6 border-t border-white/10 flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-xs font-mono font-bold uppercase tracking-[0.16em] text-zinc-300">
            Luật chơi (Chế độ)
          </span>
          <span
            className={`text-[10.5px] font-mono font-bold px-2 py-0.5 rounded-md border ${
              activePresetId === "custom"
                ? "bg-[#d49e1c]/20 border-[#d49e1c]/50 text-[#f3ca63]"
                : "bg-white/5 border-white/15 text-zinc-300"
            }`}
          >
            {activePresetName}
          </span>
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setIsCustomOpen((prev) => !prev)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#12141a] hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-200 transition-colors"
        >
          <SlidersHorizontal
            size={14}
            weight="bold"
            className="text-[#d49e1c]"
          />
          <span>Tùy chỉnh chi tiết</span>
          <CaretDown
            size={13}
            weight="bold"
            className={`transition-transform duration-200 ${
              isCustomOpen ? "rotate-180" : ""
            }`}
          />
        </button>
      </div>

      {/* Subtle Recommendation for 6–8 Player Matches */}
      {showLargeTableTip && (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#d49e1c]/12 border border-[#d49e1c]/35 text-[11px] text-[#f3ca63]">
          <Sparkle size={13} weight="fill" className="shrink-0" />
          <span>
            Bàn {playerSlotCount} người: nên chọn chế độ{" "}
            <strong>Tốc chiến</strong> hoặc bật <strong>Xây nhà tự do</strong>{" "}
            để tránh ván đấu kéo dài.
          </span>
        </div>
      )}

      {/* 3 Quick Preset Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {GAME_PRESETS.map((preset) => {
          const isSelected = activePresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange({ ...preset.settings })}
              className={`text-left p-3.5 rounded-xl border transition-all flex flex-col gap-1.5 ${
                isSelected
                  ? "bg-[#f4f0e6] text-[#1c1917] border-[#cfc6b4] shadow-md"
                  : "bg-[#12141a] text-zinc-200 border-white/10 hover:border-white/25 hover:bg-white/[0.04]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {renderPresetIcon(preset.id, isSelected)}
                  <span className="text-sm font-extrabold">{preset.name}</span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                      isSelected
                        ? "bg-[#1e2d24]/15 text-[#1e2d24] font-bold"
                        : "bg-white/10 text-zinc-400"
                    }`}
                  >
                    {preset.tagline}
                  </span>
                </div>
                {isSelected && (
                  <Check
                    size={15}
                    weight="bold"
                    className="text-[#2b7a4b] shrink-0"
                  />
                )}
              </div>
              <p
                className={`text-[11px] font-mono leading-snug ${
                  isSelected ? "text-[#57534e]" : "text-zinc-500"
                }`}
              >
                {preset.summary}
              </p>
            </button>
          );
        })}
      </div>

      {/* Expandable Detailed House Rules Panel */}
      <AnimatePresence initial={false}>
        {isCustomOpen && (
          <motion.div
            key="custom-rules-drawer"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-1 p-4 rounded-xl bg-[#12141a] border border-white/10 flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Starting Money */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    Vốn khởi điểm
                  </span>
                  <div className="grid grid-cols-5 gap-1 bg-[#181b23] p-1 rounded-lg border border-white/10">
                    {STARTING_MONEY_OPTIONS.map((amount) => {
                      const active = settings.startingMoney === amount;
                      return (
                        <button
                          key={amount}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => updateField("startingMoney", amount)}
                          className={`py-1.5 text-[11px] font-mono font-bold rounded-md transition-colors ${
                            active
                              ? "bg-[#f4f0e6] text-[#1c1917]"
                              : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5"
                          }`}
                        >
                          ${amount >= 1000 ? `${amount / 1000}K` : amount}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* GO Salary */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    Tiền qua Xuất Phát
                  </span>
                  <div className="grid grid-cols-4 gap-1 bg-[#181b23] p-1 rounded-lg border border-white/10">
                    {GO_SALARY_OPTIONS.map((amount) => {
                      const active = settings.goSalary === amount;
                      return (
                        <button
                          key={amount}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => updateField("goSalary", amount)}
                          className={`py-1.5 text-[11px] font-mono font-bold rounded-md transition-colors ${
                            active
                              ? "bg-[#f4f0e6] text-[#1c1917]"
                              : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5"
                          }`}
                        >
                          +${amount}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Rent Multiplier */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    Hệ số tiền thuê đất
                  </span>
                  <div className="grid grid-cols-4 gap-1 bg-[#181b23] p-1 rounded-lg border border-white/10">
                    {RENT_MULTIPLIER_OPTIONS.map((mult) => {
                      const active = settings.rentMultiplier === mult;
                      return (
                        <button
                          key={mult}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => updateField("rentMultiplier", mult)}
                          className={`py-1.5 text-[11px] font-mono font-bold rounded-md transition-colors ${
                            active
                              ? "bg-[#f4f0e6] text-[#1c1917]"
                              : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5"
                          }`}
                        >
                          {mult}×
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Jail Bail */}
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                    Tiền bảo lãnh ra tù
                  </span>
                  <div className="grid grid-cols-3 gap-1 bg-[#181b23] p-1 rounded-lg border border-white/10">
                    {JAIL_BAIL_OPTIONS.map((bail) => {
                      const active = settings.jailBail === bail;
                      return (
                        <button
                          key={bail}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => updateField("jailBail", bail)}
                          className={`py-1.5 text-[11px] font-mono font-bold rounded-md transition-colors ${
                            active
                              ? "bg-[#f4f0e6] text-[#1c1917]"
                              : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5"
                          }`}
                        >
                          ${bail}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Boolean Toggles */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-2 border-t border-white/5">
                <ToggleRow
                  label="Đáp Xuất Phát ×2"
                  description={`Dừng đúng ô #0 nhận +$${settings.goSalary * 2}`}
                  checked={settings.doubleGoOnLand}
                  onChange={(val) => updateField("doubleGoOnLand", val)}
                />
                <ToggleRow
                  label="Quỹ Đỗ Xe Jackpot"
                  description="Thuế & tiền phạt dồn vào ô Đỗ Xe"
                  checked={settings.freeParkingJackpot}
                  onChange={(val) => updateField("freeParkingJackpot", val)}
                />
                <ToggleRow
                  label="Xây nhà tự do"
                  description="Xây nhà ngay không cần gom đủ bộ màu"
                  checked={settings.buildWithoutMonopoly}
                  onChange={(val) => updateField("buildWithoutMonopoly", val)}
                />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const LobbySetup: React.FC<LobbySetupProps> = ({
  mode,
  onModeChange,
  savedGameSummary,
  onStartOfflineGame,
  onResumeSavedGame,
  onDiscardSavedGame,
  online,
}) => {
  // Offline Dynamic Slots State (2..8)
  const [slots, setSlots] = useState<SlotDraft[]>(() => [
    ...INITIAL_OFFLINE_SLOTS,
  ]);
  const [offlineSettings, setOfflineSettings] = useState<GameSettings>(() => ({
    ...DEFAULT_GAME_SETTINGS,
  }));

  // Online Join / Create Profile State
  const [onlineName, setOnlineName] = useState<string>("Người chơi");
  const [onlineAvatar, setOnlineAvatar] = useState<CharacterId>("tycoon");
  const [joinCodeInput, setJoinCodeInput] = useState<string>("");
  const [copiedCode, setCopiedCode] = useState<boolean>(false);

  const isWaitingRoom = mode === "online" && online.status === "waiting";
  const isConnecting = mode === "online" && online.status === "connecting";
  const isOfflineCompact = slots.length > 4;
  const isOnlineCompact = online.maxPlayers > 4;

  const addOfflineSlot = () => {
    setSlots((prev) => {
      if (prev.length >= MAX_PLAYERS) return prev;
      return [...prev, createNextOfflineSlot(prev)];
    });
  };

  const removeOfflineSlot = (index: number) => {
    setSlots((prev) => {
      if (prev.length <= MIN_PLAYERS) return prev;
      return prev.filter((_, idx) => idx !== index);
    });
  };

  const updateSlot = (index: number, patch: Partial<SlotDraft>) => {
    setSlots((prev) =>
      prev.map((slot, idx) => (idx === index ? { ...slot, ...patch } : slot))
    );
  };

  const toggleBot = (index: number) => {
    setSlots((prev) =>
      prev.map((slot, idx) => {
        if (idx !== index) return slot;
        const nextIsBot = !slot.isBot;
        const isDefaultName =
          slot.name.startsWith("Người chơi ") || slot.name.startsWith("Bot ");
        return {
          ...slot,
          isBot: nextIsBot,
          name: isDefaultName
            ? nextIsBot
              ? OFFLINE_BOT_PRESET_NAMES[
                  idx % OFFLINE_BOT_PRESET_NAMES.length
                ]
              : `Người chơi ${idx + 1}`
            : slot.name,
        };
      })
    );
  };

  const handleStartOffline = () => {
    const cleaned: PlayerSetupInput[] = slots.map((slot, idx) => ({
      id: slot.id,
      name:
        slot.name.trim() ||
        (slot.isBot ? `Bot ${idx + 1}` : `Người chơi ${idx + 1}`),
      avatar: slot.avatar,
      color: slot.color,
      isBot: slot.isBot,
    }));
    onStartOfflineGame(cleaned, offlineSettings);
  };

  const handleCopyRoomCode = async () => {
    if (!online.roomCode) return;
    try {
      await navigator.clipboard.writeText(online.roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Fallback ignored in restricted clipboard environments
    }
  };

  const handleSwitchMode = (nextMode: LobbyMode) => {
    if (nextMode === mode) return;
    if (mode === "online" && online.status !== "idle") {
      online.leaveRoom();
    }
    onModeChange(nextMode);
  };

  const minOnlineMaxPlayers = Math.max(MIN_PLAYERS, online.slots.length);

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="w-full max-w-4xl mx-auto my-auto py-2 flex flex-col gap-4"
    >
      {/* TOP MODE SWITCHER: OFFLINE vs ONLINE */}
      <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-[#181b23]/95 border border-white/10 shadow-lg max-w-md mx-auto w-full">
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => handleSwitchMode("offline")}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
            mode === "offline"
              ? "bg-[#f4f0e6] text-[#1c1917] shadow-sm"
              : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5"
          }`}
        >
          <Users size={16} weight="bold" />
          <span>Chơi Offline</span>
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => handleSwitchMode("online")}
          className={`py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
            mode === "online"
              ? "bg-[#f4f0e6] text-[#1c1917] shadow-sm"
              : "text-zinc-400 hover:text-zinc-100 hover:bg-white/5"
          }`}
        >
          <Globe size={16} weight="bold" />
          <span>Chơi Online</span>
        </button>
      </div>

      {/* ==================================================================== */}
      {/* TAB 1: OFFLINE MODE (2..8 PLAYERS) */}
      {/* ==================================================================== */}
      {mode === "offline" && (
        <>
          {/* SAVED GAME RESUME BANNER */}
          {savedGameSummary && (
            <div className="bg-[#f4f0e6] text-[#1c1917] border-2 border-[#cfc6b4] rounded-2xl p-4 sm:p-5 shadow-[0_14px_34px_rgba(0,0,0,0.45)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-[#2b7a4b]/15 border border-[#2b7a4b]/30 text-[#2b7a4b] flex items-center justify-center shrink-0">
                  <ClockCounterClockwise size={20} weight="bold" />
                </span>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-[#1c1917]">
                      Có ván Cờ Tỷ Phú đang chơi dở
                    </span>
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-[#e5decb] text-[#44403c]">
                      Lượt #{savedGameSummary.turnNumber}
                    </span>
                  </div>
                  <p className="text-xs text-[#57534e] mt-1">
                    {savedGameSummary.playerNames.join(" · ")} — Đang tới lượt{" "}
                    <strong className="text-[#1c1917]">
                      {savedGameSummary.activePlayerName}
                    </strong>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onDiscardSavedGame}
                  title="Xóa bản lưu"
                  className="p-2.5 rounded-xl bg-[#e5decb] hover:bg-[#d8cfb9] text-[#57534e] hover:text-[#991b1b] transition-colors"
                >
                  <Trash size={16} weight="bold" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onResumeSavedGame}
                  className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-[#2b7a4b] hover:bg-[#23693f] active:translate-y-[1px] border-b-[3px] border-[#184e2e] text-[#faf7ef] font-bold text-sm flex items-center justify-center gap-2 transition-all whitespace-nowrap"
                >
                  <span>Tiếp tục ván cũ</span>
                  <ArrowRight size={15} weight="bold" />
                </button>
              </div>
            </div>
          )}

          {/* MAIN OFFLINE SETUP BOX */}
          <div className="bg-[#181b23]/95 border border-white/10 rounded-2xl p-5 sm:p-7 shadow-[0_24px_60px_rgba(0,0,0,0.55)]">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-white/10">
              <div>
                <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#d49e1c] font-semibold">
                  Pass &amp; Play · Bot AI
                </span>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#faf7ef] mt-1">
                  Mở bàn Cờ Tỷ Phú
                </h2>
                <p className="text-sm text-zinc-400 mt-1.5 max-w-[52ch]">
                  Chọn {MIN_PLAYERS} đến {MAX_PLAYERS} người chơi trên cùng
                  thiết bị hoặc đấu Bot AI, chọn nhân vật và tùy chỉnh luật
                  chơi.
                </p>
              </div>

              {/* Offline Slot Count Stepper & Add Slot */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center gap-1.5 bg-[#12141a] px-2.5 py-1.5 rounded-xl border border-white/10">
                  <span className="text-[11px] font-mono text-zinc-400 mr-1">
                    Số người:
                  </span>
                  <button
                    type="button"
                    disabled={slots.length <= MIN_PLAYERS}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => removeOfflineSlot(slots.length - 1)}
                    aria-label="Giảm số người chơi"
                    className="w-7 h-7 rounded-lg bg-[#181b23] hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-zinc-200 transition-colors"
                  >
                    <Minus size={13} weight="bold" />
                  </button>
                  <span className="w-10 text-center font-mono text-sm font-extrabold text-[#f4f0e6]">
                    {slots.length}/{MAX_PLAYERS}
                  </span>
                  <button
                    type="button"
                    disabled={slots.length >= MAX_PLAYERS}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={addOfflineSlot}
                    aria-label="Tăng số người chơi"
                    className="w-7 h-7 rounded-lg bg-[#f4f0e6] hover:bg-white disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-[#1c1917] transition-colors"
                  >
                    <Plus size={13} weight="bold" />
                  </button>
                </div>
              </div>
            </div>

            {/* Offline Player Slots (2-col on Desktop, compact when 5-8 players) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 my-5">
              {slots.map((slot, index) => (
                <div
                  key={slot.id}
                  className={`bg-[#12141a] border border-white/10 rounded-xl flex flex-col ${
                    isOfflineCompact ? "p-3 gap-2.5" : "p-4 gap-3.5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`rounded-xl flex items-center justify-center border border-white/15 bg-[#f4f0e6] shrink-0 ${
                          isOfflineCompact ? "w-9 h-10" : "w-11 h-12"
                        }`}
                        style={{
                          boxShadow: `inset 0 -3px 0 ${slot.color}`,
                        }}
                      >
                        <CharacterSprite
                          avatar={slot.avatar}
                          color={slot.color}
                          mode="portrait"
                          size={isOfflineCompact ? 24 : 30}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: slot.color }}
                          />
                          <span className="text-xs font-mono font-semibold uppercase tracking-wider text-zinc-300">
                            Người #{index + 1}
                          </span>
                        </div>
                        <span className="text-[11px] text-zinc-500 truncate block">
                          {
                            CHARACTER_OPTIONS.find((c) => c.id === slot.avatar)
                              ?.label
                          }
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => toggleBot(index)}
                        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          slot.isBot
                            ? "bg-zinc-900 border-zinc-700 text-zinc-200 hover:bg-zinc-800"
                            : "bg-[#2b7a4b]/20 border-[#2b7a4b]/50 text-emerald-300 hover:bg-[#2b7a4b]/30"
                        }`}
                      >
                        {slot.isBot ? (
                          <>
                            <Robot size={13} weight="bold" />
                            <span>Bot AI</span>
                          </>
                        ) : (
                          <>
                            <User size={13} weight="bold" />
                            <span>Người</span>
                          </>
                        )}
                      </button>

                      {slots.length > MIN_PLAYERS && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => removeOfflineSlot(index)}
                          title="Xóa slot này"
                          aria-label={`Xóa người chơi ${index + 1}`}
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors"
                        >
                          <X size={14} weight="bold" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <input
                      id={`monopoly-player-name-${slot.id}`}
                      type="text"
                      maxLength={18}
                      value={slot.name}
                      onChange={(e) =>
                        updateSlot(index, { name: e.target.value })
                      }
                      aria-label={`Tên người chơi ${index + 1}`}
                      className={`w-full px-3 bg-[#181b23] border border-white/10 focus:border-[#d49e1c] focus:outline-none rounded-lg text-sm text-[#faf7ef] placeholder:text-zinc-600 transition-colors ${
                        isOfflineCompact ? "py-1.5" : "py-2"
                      }`}
                      placeholder={`Người chơi ${index + 1}`}
                    />
                  </div>

                  {/* 8-Character Picker */}
                  <div className="grid grid-cols-8 gap-1">
                    {CHARACTER_OPTIONS.map((opt) => {
                      const selected = slot.avatar === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => updateSlot(index, { avatar: opt.id })}
                          title={`${opt.label} — ${opt.role}`}
                          aria-label={opt.label}
                          className={`rounded-lg flex items-center justify-center border transition-all ${
                            isOfflineCompact ? "h-9" : "h-10"
                          } ${
                            selected
                              ? "border-[#f4f0e6] bg-[#f4f0e6] scale-[1.03] shadow-md"
                              : "border-white/10 bg-[#181b23] hover:bg-white/10 opacity-75 hover:opacity-100"
                          }`}
                        >
                          <CharacterSprite
                            avatar={opt.id}
                            color={slot.color}
                            mode="portrait"
                            size={isOfflineCompact ? 19 : 22}
                          />
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Quick Add Slot Tile when under MAX_PLAYERS */}
              {slots.length < MAX_PLAYERS && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={addOfflineSlot}
                  className={`rounded-xl border border-dashed border-white/15 hover:border-[#d49e1c]/60 bg-[#12141a]/40 hover:bg-white/[0.04] text-zinc-400 hover:text-[#f4f0e6] flex items-center justify-center gap-2 text-xs font-semibold transition-all ${
                    isOfflineCompact ? "min-h-[112px]" : "min-h-[140px]"
                  }`}
                >
                  <Plus size={16} weight="bold" className="text-[#d49e1c]" />
                  <span>
                    Thêm người chơi / Bot ({slots.length}/{MAX_PLAYERS})
                  </span>
                </button>
              )}
            </div>

            <HouseRulesSection
              settings={offlineSettings}
              playerSlotCount={slots.length}
              onChange={setOfflineSettings}
            />

            <div className="pt-5 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono text-zinc-400">
                <span>
                  Vốn: ${offlineSettings.startingMoney.toLocaleString()}
                </span>
                <span>
                  GO: +${offlineSettings.goSalary}
                  {offlineSettings.doubleGoOnLand ? " (×2)" : ""}
                </span>
                <span>Thuê: {offlineSettings.rentMultiplier}×</span>
                <span>Bảo lãnh: ${offlineSettings.jailBail}</span>
              </div>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleStartOffline}
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#2b7a4b] hover:bg-[#23693f] active:translate-y-[1px] border-b-[4px] border-[#184e2e] text-[#faf7ef] font-bold text-sm flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(24,78,46,0.35)] transition-all whitespace-nowrap"
              >
                <Play size={16} weight="fill" />
                <span>Bắt đầu ván mới ({slots.length}P)</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* ==================================================================== */}
      {/* TAB 2: ONLINE MODE (CREATE / JOIN OR WAITING ROOM 2..8 SLOTS) */}
      {/* ==================================================================== */}
      {mode === "online" && (
        <div className="bg-[#181b23]/95 border border-white/10 rounded-2xl p-5 sm:p-7 shadow-[0_24px_60px_rgba(0,0,0,0.55)]">
          {/* ONLINE ENTRY (Create Room / Join Room by Code) */}
          {!isWaitingRoom && (
            <div className="flex flex-col gap-6">
              <div className="pb-5 border-b border-white/10">
                <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-[#d49e1c] font-semibold">
                  Supabase Realtime · Chơi Online Đa Mạng
                </span>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#faf7ef] mt-1">
                  Chơi Online qua Mã phòng
                </h2>
                <p className="text-sm text-zinc-400 mt-1.5 max-w-[54ch]">
                  Tạo phòng nhận mã 6 ký tự gửi bạn bè, hoặc nhập mã phòng để
                  tham gia cùng tối đa {MAX_PLAYERS} người/Bot.
                </p>
              </div>

              {/* Error Alert */}
              {online.error && (
                <div className="px-4 py-3 rounded-xl bg-rose-950/60 border border-rose-800/70 text-rose-200 text-xs sm:text-sm flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Warning
                      size={17}
                      weight="fill"
                      className="shrink-0 text-rose-400"
                    />
                    <span>{online.error}</span>
                  </div>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={online.clearError}
                    className="p-1 text-rose-300 hover:text-white"
                  >
                    <X size={15} weight="bold" />
                  </button>
                </div>
              )}

              {/* Step 1: Player Profile (Name + 8 Stylized Characters) */}
              <div className="p-4 sm:p-5 rounded-xl bg-[#12141a] border border-white/10 flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <div
                  className="w-16 h-18 rounded-2xl bg-[#f4f0e6] border-2 border-[#cfc6b4] flex items-center justify-center shrink-0 p-2"
                  style={{
                    boxShadow: `inset 0 -4px 0 ${PLAYER_COLORS[0]}`,
                  }}
                >
                  <CharacterSprite
                    avatar={onlineAvatar}
                    color={PLAYER_COLORS[0]}
                    mode="portrait"
                    size={42}
                  />
                </div>

                <div className="flex-1 w-full flex flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="monopoly-online-name"
                      className="text-[10.5px] font-mono uppercase tracking-wider text-zinc-400"
                    >
                      Tên của bạn trong phòng
                    </label>
                    <input
                      id="monopoly-online-name"
                      type="text"
                      maxLength={18}
                      value={onlineName}
                      disabled={isConnecting}
                      onChange={(e) => setOnlineName(e.target.value)}
                      className="w-full px-3.5 py-2 bg-[#181b23] border border-white/10 focus:border-[#d49e1c] focus:outline-none rounded-lg text-sm text-[#faf7ef] placeholder:text-zinc-600"
                      placeholder="Nhập tên hiển thị..."
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <span className="text-[10.5px] font-mono uppercase tracking-wider text-zinc-400">
                      Chọn nhân vật đại diện ({CHARACTER_OPTIONS.length} mẫu)
                    </span>
                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 max-w-lg">
                      {CHARACTER_OPTIONS.map((opt) => {
                        const selected = onlineAvatar === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={isConnecting}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setOnlineAvatar(opt.id)}
                            title={`${opt.label} — ${opt.role}`}
                            className={`h-11 rounded-lg flex items-center justify-center border transition-all ${
                              selected
                                ? "border-[#f4f0e6] bg-[#f4f0e6] scale-[1.03] shadow-md"
                                : "border-white/10 bg-[#181b23] hover:bg-white/10 opacity-75 hover:opacity-100"
                            }`}
                          >
                            <CharacterSprite
                              avatar={opt.id}
                              color={PLAYER_COLORS[0]}
                              mode="portrait"
                              size={24}
                            />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Step 2: Create Room vs Join Room Split */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-5 rounded-xl bg-[#12141a] border border-white/10 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-bold text-[#faf7ef]">
                      <Crown
                        size={18}
                        weight="fill"
                        className="text-[#d49e1c]"
                      />
                      <span>Tạo phòng mới (Chủ phòng)</span>
                    </div>
                    <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                      Mở bàn mặc định 4 slot (có thể mở rộng lên tới{" "}
                      {MAX_PLAYERS} slot trong phòng chờ), chọn luật chơi và
                      thêm Bot AI.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isConnecting}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      online.createRoom({
                        name: onlineName,
                        avatar: onlineAvatar,
                      })
                    }
                    className="w-full py-3 rounded-xl bg-[#2b7a4b] hover:bg-[#23693f] disabled:opacity-50 active:translate-y-[1px] border-b-[4px] border-[#184e2e] text-[#faf7ef] font-bold text-sm flex items-center justify-center gap-2 transition-all"
                  >
                    <Globe size={17} weight="bold" />
                    <span>
                      {isConnecting && online.role === "host"
                        ? "Đang khởi tạo phòng..."
                        : "Tạo phòng ngay"}
                    </span>
                  </button>
                </div>

                <div className="p-5 rounded-xl bg-[#12141a] border border-white/10 flex flex-col justify-between gap-4">
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#faf7ef]">
                      <WifiHigh
                        size={18}
                        weight="bold"
                        className="text-emerald-400"
                      />
                      <span>Vào phòng bằng mã</span>
                    </div>
                    <input
                      type="text"
                      maxLength={6}
                      value={joinCodeInput}
                      disabled={isConnecting}
                      onChange={(e) =>
                        setJoinCodeInput(normalizeRoomCode(e.target.value))
                      }
                      onKeyDown={(e) => {
                        if (
                          e.key === "Enter" &&
                          joinCodeInput.length === 6 &&
                          !isConnecting
                        ) {
                          online.joinRoom(joinCodeInput, {
                            name: onlineName,
                            avatar: onlineAvatar,
                          });
                        }
                      }}
                      placeholder="VD: K8M2P9"
                      className="w-full px-4 py-2.5 bg-[#181b23] border border-white/15 focus:border-[#d49e1c] focus:outline-none rounded-xl text-center font-mono text-lg font-extrabold tracking-[0.28em] text-[#f4f0e6] uppercase placeholder:text-zinc-600 placeholder:tracking-[0.15em]"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={isConnecting || joinCodeInput.length !== 6}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() =>
                      online.joinRoom(joinCodeInput, {
                        name: onlineName,
                        avatar: onlineAvatar,
                      })
                    }
                    className="w-full py-3 rounded-xl bg-[#f4f0e6] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed active:translate-y-[1px] border-b-[4px] border-[#b8ae99] text-[#1c1917] font-extrabold text-sm flex items-center justify-center gap-2 transition-all"
                  >
                    <ArrowRight size={16} weight="bold" />
                    <span>
                      {isConnecting && online.role === "client"
                        ? "Đang kết nối tới phòng..."
                        : "Vào phòng"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ONLINE WAITING ROOM */}
          {isWaitingRoom && online.roomCode && (
            <div className="flex flex-col gap-5">
              {/* Room Code Banner */}
              <div className="bg-[#f4f0e6] text-[#1c1917] border-2 border-[#cfc6b4] rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-[#1e2d24] text-[#faf7ef]">
                      <WifiHigh
                        size={11}
                        weight="bold"
                        className="text-emerald-400"
                      />
                      {online.role === "host" ? "Chủ phòng (Host)" : "Thành viên"}
                    </span>
                    <span className="text-xs font-mono font-bold text-[#57534e]">
                      {online.slots.length}/{online.maxPlayers} vị trí
                    </span>
                  </div>
                  <div className="flex items-baseline gap-3 mt-1.5">
                    <span className="text-xs font-mono uppercase tracking-wider text-[#57534e]">
                      Mã phòng:
                    </span>
                    <span className="text-3xl sm:text-4xl font-mono font-black tracking-[0.22em] text-[#1c1917]">
                      {online.roomCode}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleCopyRoomCode}
                  className={`px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center justify-center gap-2 border-b-[3px] active:translate-y-[1px] transition-all shrink-0 ${
                    copiedCode
                      ? "bg-[#2b7a4b] border-[#184e2e] text-[#faf7ef]"
                      : "bg-[#1c1917] hover:bg-[#292524] border-black text-[#faf7ef]"
                  }`}
                >
                  {copiedCode ? (
                    <>
                      <Check size={16} weight="bold" />
                      <span>Đã sao chép</span>
                    </>
                  ) : (
                    <>
                      <Copy size={16} weight="bold" />
                      <span>Copy mã phòng</span>
                    </>
                  )}
                </button>
              </div>

              {/* Waiting Room Players Header + Host Max Slot Stepper + Add Bot */}
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-mono font-bold uppercase tracking-[0.16em] text-zinc-300">
                    Danh sách người chơi trong phòng
                  </span>

                  {online.role === "host" && (
                    <div className="flex flex-wrap items-center gap-2">
                      {/* Dynamic Max Slots Control (2..8) */}
                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#12141a] border border-white/15">
                        <span className="text-[11px] font-mono text-zinc-400">
                          Số slot:
                        </span>
                        <button
                          type="button"
                          disabled={online.maxPlayers <= minOnlineMaxPlayers}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            online.updateMaxPlayers(online.maxPlayers - 1)
                          }
                          title={
                            online.maxPlayers <= online.slots.length
                              ? "Không thể giảm thấp hơn số người đang trong phòng"
                              : "Giảm số slot"
                          }
                          aria-label="Giảm số slot phòng"
                          className="w-6 h-6 rounded-md bg-[#181b23] hover:bg-white/10 disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-zinc-200 transition-colors"
                        >
                          <Minus size={12} weight="bold" />
                        </button>
                        <span className="w-5 text-center font-mono text-xs font-extrabold text-[#f4f0e6]">
                          {online.maxPlayers}
                        </span>
                        <button
                          type="button"
                          disabled={online.maxPlayers >= MAX_PLAYERS}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() =>
                            online.updateMaxPlayers(online.maxPlayers + 1)
                          }
                          title={`Mở thêm slot (tối đa ${MAX_PLAYERS})`}
                          aria-label="Tăng số slot phòng"
                          className="w-6 h-6 rounded-md bg-[#f4f0e6] hover:bg-white disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center text-[#1c1917] transition-colors"
                        >
                          <Plus size={12} weight="bold" />
                        </button>
                      </div>

                      {online.slots.length < online.maxPlayers && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={online.addBot}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#12141a] hover:bg-white/10 border border-white/15 text-xs font-semibold text-zinc-200 transition-colors"
                        >
                          <Plus size={13} weight="bold" />
                          <Robot
                            size={14}
                            weight="bold"
                            className="text-[#d49e1c]"
                          />
                          <span>Thêm Bot AI</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* 2-Column Responsive Slot Grid (compact padding when 5–8 slots) */}
                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 ${
                    isOnlineCompact ? "gap-2" : "gap-3"
                  }`}
                >
                  {Array.from({ length: online.maxPlayers }).map((_, idx) => {
                    const slot = online.slots[idx];
                    if (!slot) {
                      return (
                        <div
                          key={`empty-${idx}`}
                          className={`rounded-xl border border-dashed border-white/15 bg-[#12141a]/50 flex items-center justify-between gap-2 text-xs text-zinc-500 ${
                            isOnlineCompact ? "px-3 py-2.5" : "p-4"
                          }`}
                        >
                          <span className="font-mono">
                            Slot #{idx + 1} · Đang chờ người chơi...
                          </span>
                          {online.role === "host" && (
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={online.addBot}
                              className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/15 text-zinc-300 text-[11px] font-semibold flex items-center gap-1 transition-colors"
                            >
                              <Plus size={11} weight="bold" />
                              <span>Bot</span>
                            </button>
                          )}
                        </div>
                      );
                    }

                    const isMe = slot.id === online.localPlayerId;

                    return (
                      <div
                        key={slot.id}
                        className={`rounded-xl border flex items-center justify-between gap-3 ${
                          isOnlineCompact ? "px-3 py-2" : "p-3.5"
                        } ${
                          isMe
                            ? "bg-[#1e2330] border-[#d49e1c]/60"
                            : "bg-[#12141a] border-white/10"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={`rounded-xl bg-[#f4f0e6] border border-black/15 flex items-center justify-center shrink-0 ${
                              isOnlineCompact ? "w-8 h-9" : "w-10 h-11"
                            }`}
                            style={{
                              boxShadow: `inset 0 -3px 0 ${slot.color}`,
                            }}
                          >
                            <CharacterSprite
                              avatar={slot.avatar}
                              color={slot.color}
                              mode="portrait"
                              size={isOnlineCompact ? 22 : 28}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-sm font-bold text-[#faf7ef] truncate">
                                {slot.name}
                              </span>
                              {slot.isHost && (
                                <span className="px-1.5 py-0.5 rounded bg-[#d49e1c]/20 border border-[#d49e1c]/40 text-[#f3ca63] text-[9.5px] font-mono font-bold">
                                  Host
                                </span>
                              )}
                              {isMe && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[9.5px] font-mono font-bold">
                                  Bạn
                                </span>
                              )}
                              {slot.isBot && (
                                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/10 text-zinc-300 text-[9.5px] font-mono font-bold">
                                  <Robot size={9} weight="bold" />
                                  Bot
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-[11px] font-mono text-emerald-400 mt-0.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              <span>
                                {slot.isBot ? "Sẵn sàng (AI)" : "Đã kết nối"}
                              </span>
                            </div>
                          </div>
                        </div>

                        {online.role === "host" && slot.isBot && (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => online.removeBot(slot.id)}
                            title="Xóa Bot"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-950/40 transition-colors"
                          >
                            <X size={15} weight="bold" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Synchronized House Rules (Editable for Host, Read-Only for Client) */}
              <HouseRulesSection
                settings={online.roomSettings}
                playerSlotCount={online.maxPlayers}
                readOnly={online.role !== "host"}
                onChange={online.updateRoomSettings}
              />

              {/* Waiting Room Footer Actions */}
              <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={online.leaveRoom}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-[#12141a] hover:bg-rose-950/50 border border-white/10 hover:border-rose-800/60 text-zinc-300 hover:text-rose-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                >
                  <SignOut size={16} weight="bold" />
                  <span>Rời phòng</span>
                </button>

                {online.role === "host" ? (
                  <button
                    type="button"
                    disabled={online.slots.length < MIN_PLAYERS}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={online.startOnlineGame}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#2b7a4b] hover:bg-[#23693f] disabled:opacity-40 disabled:cursor-not-allowed active:translate-y-[1px] border-b-[4px] border-[#184e2e] text-[#faf7ef] font-bold text-sm flex items-center justify-center gap-2 transition-all whitespace-nowrap"
                  >
                    <Play size={16} weight="fill" />
                    <span>
                      {online.slots.length < MIN_PLAYERS
                        ? `Cần tối thiểu ${MIN_PLAYERS} người / Bot`
                        : `Bắt đầu ván đấu (${online.slots.length}P)`}
                    </span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-mono text-zinc-400">
                    <span className="w-2 h-2 rounded-full bg-[#d49e1c] animate-pulse" />
                    <span>Đang chờ chủ phòng bắt đầu ván đấu...</span>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
};
