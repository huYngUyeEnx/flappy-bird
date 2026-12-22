import {
  ArrowsClockwise,
  Flame,
  Lightning,
  Robot,
  Users,
} from "@phosphor-icons/react";
import { motion } from "motion/react";
import { useState } from "react";
import { BotDifficulty, GameMode } from "../types";

interface LobbyOverlayProps {
  initialDifficulty: BotDifficulty;
  onStartMatch: (mode: GameMode, difficulty: BotDifficulty) => void;
}

const DIFFICULTY_OPTIONS: ReadonlyArray<{
  id: BotDifficulty;
  label: string;
  desc: string;
}> = [
  {
    id: "EASY",
    label: "Dễ",
    desc: "Ít đỡ đòn & hiếm nối combo — phù hợp làm quen nhịp đánh.",
  },
  {
    id: "MEDIUM",
    label: "Vừa",
    desc: "Biết lách vòng 3D, nối combo 2–3 đòn và tung Chiêu Đặc Biệt.",
  },
  {
    id: "HARD",
    label: "Khó",
    desc: "Biết Parry đúng nhịp, trừng phạt hụt đòn nặng & ép combo gắt.",
  },
];

export default function LobbyOverlay({
  initialDifficulty,
  onStartMatch,
}: LobbyOverlayProps) {
  const [difficulty, setDifficulty] =
    useState<BotDifficulty>(initialDifficulty);

  const selectedDiffInfo =
    DIFFICULTY_OPTIONS.find((d) => d.id === difficulty) ??
    DIFFICULTY_OPTIONS[1];

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-gradient-to-b from-[#0b0d12]/74 via-[#0b0d12]/44 to-[#0b0d12]/84 px-4 py-14">
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        className="pointer-events-auto flex w-full max-w-2xl flex-col items-center"
      >
        {/* Top Tag */}
        <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/35 bg-[#12141a]/82 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-amber-200 backdrop-blur-md">
          <ArrowsClockwise weight="bold" className="h-3.5 w-3.5 text-amber-300" />
          <span>3D Lock-On Arena · Combo &amp; Parry</span>
        </div>

        {/* Title */}
        <h1 className="mt-3.5 text-center text-4xl font-black tracking-tight text-zinc-50 drop-shadow-[0_6px_24px_rgba(0,0,0,0.65)] sm:text-6xl">
          STREET DUEL <span className="text-amber-300">3D</span>
        </h1>
        <p className="mt-2 max-w-lg text-center text-sm text-zinc-200/90 drop-shadow sm:text-base">
          Đối kháng góc phố buổi chiều nắng vàng. Lách vòng 360°, nối chuỗi
          combo, đỡ chuẩn Parry và bùng nổ Nộ.
        </p>

        {/* Mode Selection Cards */}
        <div className="mt-6 grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2">
          {/* VS BOT */}
          <div className="flex flex-col justify-between rounded-2xl border border-zinc-700/85 bg-[#0d1016]/90 p-5 text-left shadow-[0_14px_38px_rgba(0,0,0,0.52)] backdrop-blur-md">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-red-400/35 bg-[#c43536]/20 text-[#ef685c]">
                  <Robot weight="duotone" className="h-6 w-6" />
                </div>
                <span className="rounded-md border border-amber-400/35 bg-amber-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-200">
                  1P vs AI
                </span>
              </div>

              <h2 className="mt-3.5 text-lg font-bold tracking-wide text-zinc-50">
                Đấu với Bot AI
              </h2>

              {/* 3-Level Bot Difficulty Selector */}
              <div className="mt-3">
                <span className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                  Độ khó Bot
                </span>
                <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-lg border border-zinc-800 bg-zinc-950/90 p-1">
                  {DIFFICULTY_OPTIONS.map((opt) => {
                    const active = opt.id === difficulty;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => setDifficulty(opt.id)}
                        className={`rounded-md py-1.5 text-xs font-bold transition ${
                          active
                            ? opt.id === "HARD"
                              ? "bg-[#c43536] text-white shadow"
                              : opt.id === "EASY"
                                ? "bg-emerald-600 text-white shadow"
                                : "bg-amber-400 text-zinc-950 shadow"
                            : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 min-h-[32px] text-[11px] leading-relaxed text-zinc-400">
                  {selectedDiffInfo.desc}
                </p>
              </div>
            </div>

            <div className="mt-3 border-t border-zinc-800/90 pt-3">
              <div className="text-[11px] leading-relaxed text-zinc-300">
                <span className="font-semibold text-zinc-100">Phím:</span> WASD
                · J Đấm · K Đá · L Đỡ/Parry ·{" "}
                <span className="font-semibold text-amber-300">U Chiêu ĐB</span>
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onStartMatch("VS_BOT", difficulty)}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-100 px-4 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-white active:scale-[0.98]"
              >
                <Flame weight="fill" className="h-4 w-4 text-[#c43536]" />
                Vào trận ({selectedDiffInfo.label})
              </button>
            </div>
          </div>

          {/* LOCAL 2P */}
          <div className="flex flex-col justify-between rounded-2xl border border-zinc-700/85 bg-[#0d1016]/90 p-5 text-left shadow-[0_14px_38px_rgba(0,0,0,0.52)] backdrop-blur-md">
            <div>
              <div className="flex items-center justify-between">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-sky-400/35 bg-sky-500/15 text-sky-300">
                  <Users weight="duotone" className="h-6 w-6" />
                </div>
                <span className="rounded-md border border-zinc-700 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-300">
                  Pass &amp; Play
                </span>
              </div>

              <h2 className="mt-3.5 text-lg font-bold tracking-wide text-zinc-50">
                2 Người (Chung bàn phím)
              </h2>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                So tài trực tiếp trên cùng một máy với góc camera Side-Orbit 360°
                tự động, đầy đủ Combo, Parry &amp; Chiêu Đặc Biệt.
              </p>

              <div className="mt-3.5 space-y-1.5 rounded-lg border border-zinc-800/80 bg-zinc-950/75 p-2.5 text-[11px] text-zinc-300">
                <div>
                  <span className="font-bold text-[#ef685c]">P1:</span> WASD · V
                  Nhảy · F/G Đấm/Đá · H Đỡ ·{" "}
                  <span className="font-semibold text-amber-300">R ĐB</span> ·
                  LShift
                </div>
                <div>
                  <span className="font-bold text-sky-300">P2:</span> Mũi tên ·
                  O Nhảy · J/K Đấm/Đá · L Đỡ ·{" "}
                  <span className="font-semibold text-amber-300">P ĐB</span> ·
                  RShift
                </div>
              </div>
            </div>

            <div className="mt-3 border-t border-zinc-800/90 pt-3">
              <div className="text-[11px] leading-relaxed text-zinc-400">
                Combo: <span className="text-zinc-200">Đấm-Đấm-Đấm</span> (Hất
                tung) · <span className="text-zinc-200">Đấm-Đấm-Đá</span> (Đá
                xoay)
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onStartMatch("LOCAL_2P", difficulty)}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-sky-400/50 bg-sky-500/15 px-4 py-2.5 text-sm font-bold text-sky-100 transition hover:border-sky-300 hover:bg-sky-500/25 active:scale-[0.98]"
              >
                <Users weight="bold" className="h-4 w-4" />
                Đấu 2 Người
              </button>
            </div>
          </div>
        </div>

        {/* Combat Tech Tip */}
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-zinc-700/60 bg-[#0c0e14]/78 px-3.5 py-2 text-xs text-zinc-300 backdrop-blur-md">
          <Lightning weight="fill" className="h-4 w-4 shrink-0 text-amber-300" />
          <span>
            Mẹo: Nhấn giữ <strong className="text-sky-200">L</strong> đúng sát
            lúc địch đánh trúng (0.18s) để{" "}
            <strong className="text-amber-200">PARRY</strong> gây choáng &amp;
            cộng +18 Nộ.
          </span>
        </div>
      </motion.div>
    </div>
  );
}
