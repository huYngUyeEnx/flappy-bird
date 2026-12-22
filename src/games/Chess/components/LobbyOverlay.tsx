import {
  ArrowClockwise,
  ArrowsLeftRight,
  Check,
  CircleNotch,
  Clock,
  Copy,
  Globe,
  Play,
  Plus,
  Robot,
  Shuffle,
  SignIn,
  SignOut,
  Trash,
  Users,
  WarningCircle,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import {
  BOT_DIFFICULTIES,
  DIFFICULTY_LIST,
  TIME_CONTROLS,
  TIME_CONTROL_LIST,
} from "../constants";
import type { UseOnlineChessReturn } from "../hooks/useOnlineChess";
import type {
  BotDifficulty,
  ColorPreference,
  GameConfig,
  GameMode,
  OfflineChessSave,
  OnlineRoomConfig,
  TimeControlId,
} from "../types";
import { ChessPieceSvg } from "./ChessPieces";

interface LobbyOverlayProps {
  initialTab?: "offline" | "online";
  initialConfig: GameConfig;
  savedGame: OfflineChessSave | null;
  online: UseOnlineChessReturn;
  onStartOffline: (config: GameConfig) => void;
  onResumeSaved: () => void;
  onDiscardSaved: () => void;
}

export default function LobbyOverlay({
  initialTab = "offline",
  initialConfig,
  savedGame,
  online,
  onStartOffline,
  onResumeSaved,
  onDiscardSaved,
}: LobbyOverlayProps) {
  const isOnlineSessionActive =
    online.phase === "CONNECTING" || online.phase === "WAITING";
  const [activeTab, setActiveTab] = useState<"offline" | "online">(
    isOnlineSessionActive ? "online" : initialTab
  );

  // Offline setup state
  const [mode, setMode] = useState<GameMode>(initialConfig.mode);
  const [playerColorPref, setPlayerColorPref] = useState<ColorPreference>(
    initialConfig.playerColorPref
  );
  const [difficulty, setDifficulty] = useState<BotDifficulty>(
    initialConfig.difficulty
  );
  const [timeControl, setTimeControl] = useState<TimeControlId>(
    initialConfig.timeControl
  );
  const [autoFlipLocal2P, setAutoFlipLocal2P] = useState<boolean>(
    initialConfig.autoFlipLocal2P
  );

  // Online setup state
  const [playerName, setPlayerName] = useState<string>("Kỳ thủ");
  const [joinCodeInput, setJoinCodeInput] = useState<string>("");
  const [onlineColorPref, setOnlineColorPref] = useState<ColorPreference>("w");
  const [onlineTimeControl, setOnlineTimeControl] =
    useState<TimeControlId>("RAPID_10_0");
  const [copiedRoomCode, setCopiedRoomCode] = useState<boolean>(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (isOnlineSessionActive) {
      setActiveTab("online");
    }
  }, [isOnlineSessionActive]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const selectedDiff =
    DIFFICULTY_LIST.find((d) => d.id === difficulty) ?? DIFFICULTY_LIST[1];

  const handleStartOffline = () => {
    onStartOffline({
      mode,
      playerColorPref,
      difficulty,
      timeControl,
      autoFlipLocal2P,
    });
  };

  const handleCreateRoom = () => {
    online.clearError();
    const cfg: OnlineRoomConfig = {
      hostColorPref: onlineColorPref,
      timeControl: onlineTimeControl,
    };
    online.createRoom(playerName, cfg);
  };

  const handleJoinRoom = () => {
    online.clearError();
    online.joinRoom(joinCodeInput, playerName);
  };

  const handleCopyRoomCode = async () => {
    if (!online.roomCode) return;
    try {
      await navigator.clipboard.writeText(online.roomCode);
      setCopiedRoomCode(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedRoomCode(false);
        copyTimerRef.current = null;
      }, 1600);
    } catch {
      // Ignore clipboard denial
    }
  };

  const hostColorLabel = (pref: ColorPreference): string =>
    pref === "w" ? "Trắng" : pref === "b" ? "Đen" : "Ngẫu nhiên";

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-[#0a0a0a]/86 px-4 py-12 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.25, ease: "easeOut" }}
        className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-zinc-950 p-5 shadow-[0_28px_72px_rgba(0,0,0,0.82)] sm:p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800/90 pb-3.5">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-emerald-400">
              FIDE Standard · Offline &amp; Online 1v1
            </span>
            <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-zinc-50">
              Cờ Vua
            </h1>
          </div>
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 p-1.5">
            <ChessPieceSvg type="n" color="w" />
          </div>
        </div>

        {/* Top Offline vs Online Tabs */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-zinc-800 bg-[#0d0e11] p-1">
          <button
            type="button"
            disabled={isOnlineSessionActive}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setActiveTab("offline")}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-45 sm:text-sm ${
              activeTab === "offline"
                ? "bg-zinc-100 text-zinc-950 shadow"
                : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
            }`}
          >
            <Robot weight="duotone" className="h-4 w-4" />
            Chơi Offline
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setActiveTab("online")}
            className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition sm:text-sm ${
              activeTab === "online"
                ? "bg-emerald-400 text-zinc-950 shadow"
                : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
            }`}
          >
            <Globe weight="duotone" className="h-4 w-4" />
            Chơi Online (1v1)
          </button>
        </div>

        {/* ==================== OFFLINE TAB ==================== */}
        {activeTab === "offline" && (
          <div>
            {/* Resume Saved Offline Match Banner */}
            {savedGame && (
              <div className="mt-4 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                      Ván đấu Offline đang chơi dở
                    </p>
                    <p className="mt-1 text-xs text-zinc-200">
                      {savedGame.config.mode === "VS_BOT"
                        ? `Đấu Bot (${BOT_DIFFICULTIES[savedGame.config.difficulty].label})`
                        : "2 Người (Chung máy)"}{" "}
                      · {TIME_CONTROLS[savedGame.config.timeControl].shortLabel}{" "}
                      ·{" "}
                      <span className="font-mono font-semibold tabular-nums">
                        {savedGame.moveCount} nước
                      </span>{" "}
                      · Lượt {savedGame.turn === "w" ? "Trắng" : "Đen"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onDiscardSaved}
                    title="Xóa bản lưu cũ"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-zinc-700/80 bg-zinc-900/90 text-zinc-400 transition hover:border-red-500/50 hover:text-red-300"
                  >
                    <Trash className="h-3.5 w-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onResumeSaved}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-400 py-2 text-xs font-bold text-zinc-950 transition hover:bg-emerald-300 active:scale-[0.99]"
                >
                  <ArrowClockwise weight="bold" className="h-4 w-4" />
                  Tiếp tục ván dở
                </button>
              </div>
            )}

            {/* Offline Mode Switch */}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setMode("VS_BOT")}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition ${
                  mode === "VS_BOT"
                    ? "border-zinc-500 bg-zinc-900 text-zinc-50"
                    : "border-zinc-800 bg-[#0d0e11] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                <Robot weight="duotone" className="h-4 w-4" />
                Đấu với Bot
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setMode("LOCAL_2P")}
                className={`flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition ${
                  mode === "LOCAL_2P"
                    ? "border-zinc-500 bg-zinc-900 text-zinc-50"
                    : "border-zinc-800 bg-[#0d0e11] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                }`}
              >
                <Users weight="duotone" className="h-4 w-4" />2 Người (Chung
                máy)
              </button>
            </div>

            {mode === "VS_BOT" ? (
              <div className="mt-4 space-y-3.5">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Chọn quân cầm
                  </span>
                  <div className="mt-1.5 grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "w", label: "Trắng" },
                        { id: "random", label: "Ngẫu nhiên" },
                        { id: "b", label: "Đen" },
                      ] as const
                    ).map((opt) => {
                      const active = playerColorPref === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setPlayerColorPref(opt.id)}
                          className={`flex items-center justify-center gap-2 rounded-xl border py-2 text-xs font-semibold transition ${
                            active
                              ? "border-amber-400/70 bg-zinc-900 text-zinc-50"
                              : "border-zinc-800 bg-[#0d0e11] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                          }`}
                        >
                          {opt.id === "random" ? (
                            <Shuffle className="h-4 w-4 text-amber-300" />
                          ) : (
                            <span className="h-5 w-5">
                              <ChessPieceSvg type="k" color={opt.id} />
                            </span>
                          )}
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Độ khó Bot AI
                  </span>
                  <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                    {DIFFICULTY_LIST.map((spec) => {
                      const active = difficulty === spec.id;
                      return (
                        <button
                          key={spec.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setDifficulty(spec.id)}
                          className={`rounded-lg border py-2 text-xs font-bold transition ${
                            active
                              ? "border-amber-400/75 bg-amber-400/15 text-amber-200"
                              : "border-zinc-800 bg-[#0d0e11] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                          }`}
                        >
                          {spec.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] text-zinc-400">
                    {selectedDiff.desc}
                  </p>
                </div>
              </div>
            ) : (
              <div className="mt-4">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setAutoFlipLocal2P((v) => !v)}
                  className="flex w-full items-center justify-between rounded-xl border border-zinc-800 bg-[#0d0e11] px-4 py-3 text-left transition hover:border-zinc-700"
                >
                  <div className="flex items-center gap-3">
                    <ArrowsLeftRight
                      weight="duotone"
                      className="h-5 w-5 text-zinc-300"
                    />
                    <div>
                      <div className="text-xs font-bold text-zinc-100">
                        Tự động lật bàn theo lượt
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Xoay góc nhìn xuống phía người vừa đến lượt đi
                      </div>
                    </div>
                  </div>
                  <span
                    className={`flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                      autoFlipLocal2P ? "bg-emerald-500" : "bg-zinc-700"
                    }`}
                  >
                    <span
                      className={`h-4 w-4 rounded-full bg-white transition-transform ${
                        autoFlipLocal2P ? "translate-x-4" : "translate-x-0"
                      }`}
                    />
                  </span>
                </button>
              </div>
            )}

            {/* Time Control */}
            <div className="mt-4">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <Clock className="h-3.5 w-3.5" />
                <span>Thời gian thi đấu</span>
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {TIME_CONTROL_LIST.map((tc) => {
                  const active = timeControl === tc.id;
                  return (
                    <button
                      key={tc.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setTimeControl(tc.id)}
                      className={`rounded-lg border px-2 py-2 text-xs font-semibold transition ${
                        active
                          ? "border-zinc-300 bg-zinc-800 text-zinc-50"
                          : "border-zinc-800 bg-[#0d0e11] text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                      }`}
                    >
                      {tc.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleStartOffline}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-100 py-3 text-sm font-bold text-zinc-950 transition hover:bg-white active:scale-[0.99]"
            >
              <Play weight="fill" className="h-4 w-4" />
              {savedGame ? "Bắt đầu mới" : "Bắt đầu ván đấu"}
            </button>
          </div>
        )}

        {/* ==================== ONLINE TAB ==================== */}
        {activeTab === "online" && (
          <div className="mt-4">
            {!online.supabaseConfigured ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100">
                <div className="flex items-center gap-2 font-bold text-amber-300">
                  <WarningCircle weight="duotone" className="h-5 w-5 shrink-0" />
                  <span>Thiếu cấu hình Supabase Realtime</span>
                </div>
                <p className="mt-2 text-zinc-300">
                  Chế độ Chơi Online cần 2 biến môi trường{" "}
                  <code className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                    VITE_SUPABASE_URL
                  </code>{" "}
                  và{" "}
                  <code className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">
                    VITE_SUPABASE_ANON_KEY
                  </code>{" "}
                  trong file <code className="font-mono">.env</code> (hoặc
                  Environment Variables trên Vercel).
                </p>
                <p className="mt-2 text-zinc-400">
                  Bạn vẫn có thể chuyển sang tab{" "}
                  <strong className="text-zinc-200">Chơi Offline</strong> để đấu
                  Bot AI hoặc 2 người chung máy bình thường.
                </p>
              </div>
            ) : online.phase === "CONNECTING" ? (
              <div className="flex flex-col items-center rounded-xl border border-zinc-800 bg-[#0d0e11] px-5 py-8 text-center">
                <CircleNotch className="h-8 w-8 animate-spin text-emerald-400" />
                <p className="mt-3 text-sm font-bold text-zinc-100">
                  Đang kết nối phòng{" "}
                  <span className="font-mono tracking-widest text-emerald-300">
                    {online.roomCode}
                  </span>
                  ...
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  Đang đồng bộ kênh Supabase Realtime với chủ phòng
                </p>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={online.leaveRoom}
                  className="mt-5 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white"
                >
                  Hủy kết nối
                </button>
              </div>
            ) : online.phase === "WAITING" ? (
              /* WAITING ROOM (Host & Guest) */
              <div className="space-y-4">
                {/* Room Code Card */}
                <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/8 px-4 py-3">
                  <div>
                    <span className="font-mono text-[10px] uppercase tracking-widest text-emerald-300">
                      Mã phòng 1v1
                    </span>
                    <div className="mt-0.5 font-mono text-2xl font-black tracking-[0.22em] text-zinc-50">
                      {online.roomCode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => void handleCopyRoomCode()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-zinc-900 px-3 py-2 text-xs font-bold text-emerald-200 transition hover:border-emerald-300 hover:bg-zinc-800"
                  >
                    {copiedRoomCode ? (
                      <>
                        <Check weight="bold" className="h-4 w-4 text-emerald-400" />
                        Đã chép
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" />
                        Copy mã
                      </>
                    )}
                  </button>
                </div>

                {/* Player Slots (2/2) */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="flex items-center justify-between rounded-xl border border-zinc-700 bg-[#0d0e11] px-3.5 py-2.5">
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                        Chủ phòng {online.role === "host" ? "· Bạn" : ""}
                      </span>
                      <div className="truncate text-sm font-bold text-zinc-100">
                        {online.hostSlot?.name ?? "Chủ phòng"}
                      </div>
                    </div>
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]" />
                  </div>

                  <div
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${
                      online.guestSlot
                        ? "border-zinc-700 bg-[#0d0e11]"
                        : "border-dashed border-zinc-800 bg-zinc-950/60"
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                        Đối thủ {online.role === "guest" ? "· Bạn" : ""}
                      </span>
                      <div
                        className={`truncate text-sm font-bold ${
                          online.guestSlot ? "text-zinc-100" : "text-zinc-500"
                        }`}
                      >
                        {online.guestSlot
                          ? online.guestSlot.name
                          : "Đang chờ vào..."}
                      </div>
                    </div>
                    <span
                      className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                        online.guestSlot
                          ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
                          : "animate-pulse bg-zinc-600"
                      }`}
                    />
                  </div>
                </div>

                {/* Match Settings (Editable by Host, Read-Only for Guest) */}
                {online.role === "host" ? (
                  <div className="space-y-3 rounded-xl border border-zinc-800 bg-[#0d0e11] p-3.5">
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Chủ phòng cầm quân
                      </span>
                      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                        {(["w", "random", "b"] as const).map((pref) => (
                          <button
                            key={pref}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() =>
                              online.updateRoomConfig({
                                ...online.roomConfig,
                                hostColorPref: pref,
                              })
                            }
                            className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                              online.roomConfig.hostColorPref === pref
                                ? "border-amber-400/70 bg-zinc-800 text-zinc-50"
                                : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700"
                            }`}
                          >
                            {hostColorLabel(pref)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                        Thời gian
                      </span>
                      <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                        {TIME_CONTROL_LIST.map((tc) => (
                          <button
                            key={tc.id}
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() =>
                              online.updateRoomConfig({
                                ...online.roomConfig,
                                timeControl: tc.id,
                              })
                            }
                            className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold transition ${
                              online.roomConfig.timeControl === tc.id
                                ? "border-zinc-300 bg-zinc-800 text-zinc-50"
                                : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700"
                            }`}
                          >
                            {tc.shortLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-zinc-800 bg-[#0d0e11] px-3.5 py-3 text-xs text-zinc-300">
                    <div className="flex items-center justify-between">
                      <span className="text-zinc-400">Chủ phòng cầm:</span>
                      <span className="font-semibold text-zinc-100">
                        {hostColorLabel(online.roomConfig.hostColorPref)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between">
                      <span className="text-zinc-400">Thời gian:</span>
                      <span className="font-semibold text-zinc-100">
                        {TIME_CONTROLS[online.roomConfig.timeControl].label}
                      </span>
                    </div>
                    <p className="mt-2.5 border-t border-zinc-800 pt-2 text-center text-[11px] text-emerald-300">
                      Đã sẵn sàng — đang chờ chủ phòng bấm Bắt đầu...
                    </p>
                  </div>
                )}

                {online.statusNotice && (
                  <p className="text-center text-xs text-zinc-400">
                    {online.statusNotice}
                  </p>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={online.leaveRoom}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-zinc-300 transition hover:border-zinc-600 hover:text-white"
                  >
                    <SignOut className="h-4 w-4" />
                    Rời phòng
                  </button>
                  {online.role === "host" && (
                    <button
                      type="button"
                      disabled={!online.guestSlot}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={online.startMatch}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-400 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Play weight="fill" className="h-4 w-4" />
                      {online.guestSlot
                        ? "Bắt đầu trận đấu"
                        : "Chờ đủ 2 người (1/2)"}
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* IDLE ONLINE ENTRY: Create Room or Join Room */
              <div className="space-y-4">
                {online.errorMessage && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-500/45 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
                    <WarningCircle
                      weight="fill"
                      className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
                    />
                    <span>{online.errorMessage}</span>
                  </div>
                )}

                {/* Display Name */}
                <div>
                  <label className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Tên người chơi
                  </label>
                  <input
                    type="text"
                    maxLength={18}
                    value={playerName}
                    onChange={(e) => setPlayerName(e.target.value)}
                    placeholder="Nhập tên của bạn..."
                    className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-[#0d0e11] px-3.5 py-2.5 text-sm font-medium text-zinc-100 outline-none transition placeholder:text-zinc-600 focus:border-emerald-400/70"
                  />
                </div>

                {/* Join Existing Room by 6-char Code */}
                <div className="rounded-xl border border-zinc-800 bg-[#0d0e11] p-3.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Vào phòng bằng mã 6 ký tự
                  </span>
                  <div className="mt-2 flex gap-2">
                    <input
                      type="text"
                      maxLength={6}
                      value={joinCodeInput}
                      onChange={(e) =>
                        setJoinCodeInput(
                          e.target.value
                            .toUpperCase()
                            .replace(/[^A-Z0-9]/g, "")
                        )
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && joinCodeInput.length === 6) {
                          handleJoinRoom();
                        }
                      }}
                      placeholder="VD: K8M2P9"
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm font-bold uppercase tracking-[0.2em] text-zinc-100 outline-none placeholder:tracking-normal placeholder:font-normal placeholder:text-zinc-600 focus:border-emerald-400/70"
                    />
                    <button
                      type="button"
                      disabled={joinCodeInput.trim().length !== 6}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={handleJoinRoom}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-zinc-100 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <SignIn weight="bold" className="h-4 w-4" />
                      Vào phòng
                    </button>
                  </div>
                </div>

                {/* Create New Room */}
                <div className="rounded-xl border border-zinc-800 bg-[#0d0e11] p-3.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Hoặc tạo phòng mới (Chủ phòng)
                  </span>

                  <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                    {(["w", "random", "b"] as const).map((pref) => (
                      <button
                        key={pref}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setOnlineColorPref(pref)}
                        className={`rounded-lg border py-1.5 text-xs font-semibold transition ${
                          onlineColorPref === pref
                            ? "border-amber-400/70 bg-zinc-800 text-zinc-50"
                            : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700"
                        }`}
                      >
                        Cầm {hostColorLabel(pref)}
                      </button>
                    ))}
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {TIME_CONTROL_LIST.map((tc) => (
                      <button
                        key={tc.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setOnlineTimeControl(tc.id)}
                        className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-semibold transition ${
                          onlineTimeControl === tc.id
                            ? "border-zinc-300 bg-zinc-800 text-zinc-50"
                            : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700"
                        }`}
                      >
                        {tc.shortLabel}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleCreateRoom}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-400 py-2.5 text-xs font-bold text-zinc-950 transition hover:bg-emerald-300 active:scale-[0.99]"
                  >
                    <Plus weight="bold" className="h-4 w-4" />
                    Tạo phòng mới
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </motion.div>
    </div>
  );
}
