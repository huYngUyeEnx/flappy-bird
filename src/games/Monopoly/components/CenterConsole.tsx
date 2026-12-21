import React from "react";
import { motion } from "motion/react";
import {
  Briefcase,
  Check,
  ClockCounterClockwise,
  Coins,
  DiceFive,
  Gift,
  Key,
  LockSimple,
  Prohibit,
  Question,
  Robot,
  Warning,
} from "@phosphor-icons/react";
import { getTileById } from "../engine/gameReducer";
import { GameLogType, GameState, Player } from "../types";
import { CharacterSprite } from "./CharacterSprite";
import { Dice3D } from "./Dice3D";

interface CenterConsoleProps {
  state: GameState;
  currentPlayer: Player | null;
  rollCount: number;
  canControlTurn?: boolean;
  isOnlineMode?: boolean;
  onRollDice: () => void;
  onEndTurn: () => void;
  onPayJailFine: () => void;
  onUseJailCard: () => void;
  onOpenManageAssets: () => void;
  onOpenFullLog: () => void;
  onDeclareBankruptcy: () => void;
}

function getLogAccentDot(type: GameLogType): string {
  switch (type) {
    case "PURCHASE":
    case "BUILD":
      return "bg-[#2b7a4b]";
    case "RENT":
    case "BANKRUPT":
      return "bg-[#c43536]";
    case "CARD":
    case "MORTGAGE":
    case "JAIL":
      return "bg-[#d49e1c]";
    default:
      return "bg-[#78716c]";
  }
}

interface CardStackProps {
  label: string;
  sublabel: string;
  variant: "chance" | "community";
  drawCount: number;
  isHighlighted: boolean;
}

/** Tactile 3D-layered card deck sitting on the parchment tabletop */
const PhysicalCardStack: React.FC<CardStackProps> = ({
  label,
  sublabel,
  variant,
  drawCount,
  isHighlighted,
}) => {
  const isChance = variant === "chance";

  return (
    <motion.div
      key={`${variant}-${drawCount}`}
      initial={
        drawCount > 0 ? { scale: 0.9, rotate: -18, y: 2 } : { rotate: -14 }
      }
      animate={
        isHighlighted && drawCount > 0
          ? {
              scale: [1, 1.07, 0.96, 1],
              rotate: [-14, -18, -11, -14],
              y: [0, -4, 1, 0],
            }
          : { scale: 1, rotate: -14, y: 0 }
      }
      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
      className={`select-none pointer-events-none w-[74px] h-[48px] sm:w-[104px] sm:h-[66px] rounded-lg border p-1 flex items-center justify-center ${
        isChance
          ? "bg-gradient-to-br from-[#dc6e28] to-[#b8322a] border-[#f4d3b8]/70 text-[#faf7ef]"
          : "bg-gradient-to-br from-[#2b528c] to-[#1b355e] border-[#c4d8f2]/70 text-[#faf7ef]"
      }`}
      style={{
        boxShadow: isChance
          ? "0 2px 0 #f4f0e6, 0 4px 0 #8a241e, 0 6px 0 #f4f0e6, 0 8px 0 #701c17, 0 12px 18px rgba(28,25,23,0.32)"
          : "0 2px 0 #f4f0e6, 0 4px 0 #15294a, 0 6px 0 #f4f0e6, 0 8px 0 #0f1e38, 0 12px 18px rgba(28,25,23,0.32)",
      }}
    >
      <div className="w-full h-full rounded-[5px] border border-white/35 flex flex-col items-center justify-center gap-0.5 px-1">
        {isChance ? (
          <Question size={16} weight="bold" className="text-[#fde68a]" />
        ) : (
          <Gift size={15} weight="fill" className="text-[#bfdbfe]" />
        )}
        <span className="text-[7.5px] sm:text-[9.5px] font-extrabold uppercase tracking-[0.12em] leading-none">
          {label}
        </span>
        <span className="hidden sm:inline text-[7px] font-mono uppercase tracking-wider opacity-75 leading-none">
          {sublabel}
        </span>
      </div>
    </motion.div>
  );
};

export const CenterConsole: React.FC<CenterConsoleProps> = ({
  state,
  currentPlayer,
  rollCount,
  canControlTurn,
  isOnlineMode = false,
  onRollDice,
  onEndTurn,
  onPayJailFine,
  onUseJailCard,
  onOpenManageAssets,
  onOpenFullLog,
  onDeclareBankruptcy,
}) => {
  const isHumanTurn =
    currentPlayer !== null && (canControlTurn ?? !currentPlayer.isBot);
  const isWaitingOtherOnlinePlayer =
    isOnlineMode &&
    currentPlayer !== null &&
    !currentPlayer.isBot &&
    !isHumanTurn;
  const isRolling = state.phase === "ROLLING";
  const isMoving = state.phase === "MOVING";
  const isDebt = state.phase === "DEBT_RESOLUTION";
  const isDoubles = state.dice[0] === state.dice[1] && state.hasRolledThisTurn;
  const currentTile = currentPlayer
    ? getTileById(currentPlayer.position)
    : null;

  const canHumanRoll =
    isHumanTurn &&
    state.phase === "PRE_ROLL" &&
    (!state.hasRolledThisTurn || state.canRollAgain);

  const canHumanEndTurn =
    isHumanTurn &&
    state.phase === "ACTION_REQUIRED" &&
    state.pendingAction === null &&
    currentPlayer.money >= 0;

  const canHumanManage =
    isHumanTurn &&
    (state.phase === "PRE_ROLL" ||
      state.phase === "ACTION_REQUIRED" ||
      state.phase === "DEBT_RESOLUTION");

  const recentLogs = state.logs.slice(-3);

  return (
    <div className="flex flex-col h-full w-full p-3 sm:p-5 justify-between gap-2 sm:gap-3 text-[#1c1917] relative">
      {/* TOP BAR: Compact Active Turn Header */}
      <div className="relative z-20 flex items-center justify-between gap-2 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-[#faf7ef]/95 border border-[#cfc6b4] shadow-[0_4px_12px_rgba(28,25,23,0.1)]">
        <div className="flex items-center gap-2 min-w-0">
          {currentPlayer && (
            <div
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center border border-black/15 shrink-0 overflow-hidden"
              style={{ backgroundColor: `${currentPlayer.color}22` }}
            >
              <CharacterSprite
                avatar={currentPlayer.avatar}
                color={currentPlayer.color}
                mode="portrait"
                size={22}
              />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs sm:text-sm font-bold text-[#1c1917] truncate">
                {currentPlayer?.name ?? "—"}
              </span>
              {currentPlayer?.isBot && (
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#292524] text-[#faf7ef] text-[9px] font-mono font-semibold">
                  <Robot size={9} weight="bold" />
                  BOT
                </span>
              )}
            </div>
            <p className="text-[10px] sm:text-[11px] font-mono text-[#57534e] truncate">
              Lượt #{state.turnNumber}
              {currentTile ? ` · ${currentTile.name}` : ""}
            </p>
          </div>
        </div>

        {currentPlayer && (
          <div className="text-right shrink-0">
            <div
              className={`text-sm sm:text-base font-mono font-extrabold tabular-nums ${
                currentPlayer.money < 0 ? "text-[#b91c1c]" : "text-[#1c1917]"
              }`}
            >
              ${currentPlayer.money.toLocaleString()}
            </div>
            <div className="text-[9.5px] font-mono uppercase tracking-wider text-[#78716c]">
              {isDoubles && !isRolling
                ? "Đổ đôi!"
                : currentPlayer.inJail
                  ? `Tù ${currentPlayer.jailTurns}/3`
                  : "Số dư"}
            </div>
          </div>
        )}
      </div>

      {/* CENTER STAGE: Diagonal Physical Decks + Recessed Felt Dice Tray */}
      <div className="relative flex-1 flex items-center justify-center min-h-0 py-1">
        {/* Top-Left Physical CHANCE Deck */}
        <div className="hidden sm:block absolute top-1 left-2 z-10">
          <PhysicalCardStack
            label="Cơ Hội"
            sublabel="Chance"
            variant="chance"
            drawCount={state.chanceDeckIndex}
            isHighlighted={state.lastDrawnCard?.deck === "CHANCE"}
          />
        </div>

        {/* Bottom-Right Physical COMMUNITY CHEST Deck */}
        <div className="hidden sm:block absolute bottom-1 right-2 z-10">
          <PhysicalCardStack
            label="Khí Vận"
            sublabel="Chest"
            variant="community"
            drawCount={state.communityDeckIndex}
            isHighlighted={state.lastDrawnCard?.deck === "COMMUNITY_CHEST"}
          />
        </div>

        {/* RECESSED FELT & WALNUT DICE TRAY */}
        <div
          className="relative z-20 w-full max-w-[300px] sm:max-w-[330px] rounded-2xl bg-[#1e2d24] border-[4px] border-[#59422e] ring-1 ring-inset ring-[#d4a84f]/35 px-3 py-3 sm:px-5 sm:py-4 flex flex-col items-center justify-center gap-2.5 sm:gap-3"
          style={{
            backgroundImage:
              "radial-gradient(ellipse at 50% 35%, rgba(62, 107, 78, 0.32) 0%, rgba(20, 32, 25, 0.92) 85%)",
            boxShadow:
              "inset 0 6px 20px rgba(0, 0, 0, 0.65), inset 0 -2px 6px rgba(255, 255, 255, 0.05), 0 12px 24px -6px rgba(28, 25, 23, 0.42)",
          }}
        >
          {/* 3D Resin Dice Pair */}
          <Dice3D
            values={state.dice}
            isRolling={isRolling}
            rollCount={rollCount}
            isDoubles={isDoubles}
            size={46}
          />

          {/* Crisp Status Cue on Dark Felt */}
          <p className="text-[11px] sm:text-xs font-medium text-[#e7e2d4] text-center leading-snug min-h-[16px]">
            {isRolling
              ? "Đang tung xúc xắc..."
              : isMoving
                ? `${currentPlayer?.name ?? "Người chơi"} đang di chuyển...`
                : isWaitingOtherOnlinePlayer
                  ? `Đang chờ lượt của ${currentPlayer?.name ?? "người chơi"}...`
                  : isDebt
                    ? "Số dư âm — Cần bán nhà, cầm cố hoặc phá sản"
                    : state.canRollAgain && state.phase === "PRE_ROLL"
                      ? "Đổ đôi! Được tung xúc xắc thêm một lần"
                      : currentPlayer?.isBot
                        ? `${currentPlayer.name} đang tính nước đi...`
                        : currentPlayer?.inJail && state.phase === "PRE_ROLL"
                          ? `Đang ở trong tù (lượt ${currentPlayer.jailTurns + 1}/3)`
                          : canHumanRoll
                            ? "Nhấn nút hoặc phím Space để tung xúc xắc"
                            : "Quản lý bất động sản hoặc kết thúc lượt"}
          </p>

          {/* Primary Action Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-2 w-full">
            {/* Jail Quick Options */}
            {isHumanTurn &&
              currentPlayer.inJail &&
              state.phase === "PRE_ROLL" && (
                <>
                  {currentPlayer.getOutOfJailCards > 0 && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={onUseJailCard}
                      className="px-3 py-1.5 rounded-xl bg-[#d49e1c] hover:bg-[#c08d15] active:translate-y-[1px] text-[#1c1917] border-b-[3px] border-[#8a610a] text-xs font-bold flex items-center gap-1.5 transition-all"
                    >
                      <Key size={14} weight="bold" />
                      <span>Thẻ Miễn Tù</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={onPayJailFine}
                    disabled={currentPlayer.money < state.settings.jailBail}
                    className="px-3 py-1.5 rounded-xl bg-[#f4f0e6] hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed text-[#1c1917] border-b-[3px] border-[#b8ae99] active:translate-y-[1px] text-xs font-bold flex items-center gap-1.5 transition-all"
                  >
                    <Coins size={14} weight="bold" />
                    <span>Bảo lãnh ${state.settings.jailBail}</span>
                  </button>
                </>
              )}

            {/* Primary Roll CTA */}
            {canHumanRoll && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onRollDice}
                className="px-5 py-2.5 rounded-xl bg-[#d49e1c] hover:bg-[#e0aa28] active:translate-y-[1px] text-[#1c1917] border-b-[4px] border-[#8f660c] shadow-[0_6px_16px_rgba(0,0,0,0.4)] font-extrabold text-xs sm:text-sm flex items-center gap-2 transition-all"
              >
                {currentPlayer.inJail ? (
                  <>
                    <LockSimple size={16} weight="bold" />
                    <span>Tung thử đổ đôi</span>
                  </>
                ) : (
                  <>
                    <DiceFive size={18} weight="fill" />
                    <span>
                      {state.canRollAgain ? "Tung tiếp (Đổ đôi)" : "Tung xúc xắc"}
                    </span>
                  </>
                )}
              </button>
            )}

            {/* Primary End Turn CTA */}
            {canHumanEndTurn && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onEndTurn}
                className="px-5 py-2.5 rounded-xl bg-[#f4f0e6] hover:bg-white active:translate-y-[1px] text-[#1c1917] border-b-[4px] border-[#b8ae99] shadow-[0_6px_16px_rgba(0,0,0,0.4)] font-extrabold text-xs sm:text-sm flex items-center gap-2 transition-all"
              >
                <Check size={16} weight="bold" />
                <span>Kết thúc lượt</span>
              </button>
            )}

            {/* Manage Properties CTA */}
            {canHumanManage && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onOpenManageAssets}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 active:translate-y-[1px] transition-all ${
                  isDebt
                    ? "bg-[#d49e1c] hover:bg-[#e0aa28] border-b-[3px] border-[#8f660c] text-[#1c1917]"
                    : "bg-white/10 hover:bg-white/20 border border-white/20 text-[#f4f0e6]"
                }`}
              >
                <Briefcase size={14} weight="bold" />
                <span>Tài sản</span>
              </button>
            )}

            {/* Declare Bankruptcy CTA */}
            {isHumanTurn && isDebt && (
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onDeclareBankruptcy}
                className="px-3.5 py-2 rounded-xl bg-[#c43536] hover:bg-[#d64243] active:translate-y-[1px] border-b-[3px] border-[#7f1d1d] text-[#faf7ef] text-xs font-bold flex items-center gap-1.5 transition-all"
              >
                <Prohibit size={14} weight="bold" />
                <span>Phá sản</span>
              </button>
            )}
          </div>

          {/* Debt Alert */}
          {isDebt && currentPlayer && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#c43536]/25 border border-[#f87171]/40 text-[#fecaca] text-[10.5px] font-mono font-semibold">
              <Warning size={13} weight="fill" className="shrink-0" />
              <span>
                Đang nợ ${Math.abs(currentPlayer.money)} — chưa thể kết thúc lượt
              </span>
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM BAR: Clean 2–3 Line Latest Feed + Expand History Button */}
      <div className="relative z-20 rounded-xl bg-[#faf7ef]/95 border border-[#cfc6b4] px-2.5 py-1.5 sm:px-3.5 sm:py-2 flex flex-col gap-1 shadow-[0_4px_12px_rgba(28,25,23,0.08)]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[9.5px] font-mono font-bold uppercase tracking-[0.14em] text-[#78716c]">
            Diễn biến gần nhất
          </span>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onOpenFullLog}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#e6decb] hover:bg-[#dcd3bc] text-[#292524] text-[10px] font-mono font-semibold transition-colors"
          >
            <ClockCounterClockwise size={11} weight="bold" />
            <span>Lịch sử ({state.logs.length})</span>
          </button>
        </div>

        <div className="space-y-0.5 text-[10px] sm:text-[11px] leading-snug text-[#292524]">
          {recentLogs.map((entry, idx) => (
            <div
              key={entry.id}
              className={`flex items-start gap-1.5 truncate ${
                idx === recentLogs.length - 1
                  ? "font-semibold text-[#1c1917]"
                  : "text-[#57534e]"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${getLogAccentDot(entry.type)}`}
              />
              <span className="truncate">{entry.message}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
