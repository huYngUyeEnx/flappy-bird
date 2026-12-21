import React, { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowClockwise,
  Bank,
  Buildings,
  ClockCounterClockwise,
  Coins,
  DiceFive,
  Gift,
  House,
  Key,
  LockSimple,
  Minus,
  Plus,
  Prohibit,
  Question,
  Trophy,
  Warning,
  WifiSlash,
  X,
} from "@phosphor-icons/react";
import {
  COLOR_GROUPS,
  MAX_HOUSES_PER_PROPERTY,
} from "../constants";
import {
  canBuildHouse,
  canMortgageProperty,
  canSellHouse,
  canUnmortgageProperty,
  getTileById,
  getUnmortgageCost,
  hasCompleteColorGroup,
} from "../engine/gameReducer";
import { Card, GameLogType, GameState, Player } from "../types";
import { CharacterSprite } from "./CharacterSprite";

interface ActionModalProps {
  state: GameState;
  currentPlayer: Player | null;
  winner: Player | null;
  activeCardModal: Card | null;
  isManageAssetsOpen: boolean;
  isJailModalOpen: boolean;
  isFullLogOpen: boolean;
  canControlTurn?: boolean;
  isOnlineMode?: boolean;
  hostDisconnectedReason?: string | null;
  onDismissCard: () => void;
  onCloseManageAssets: () => void;
  onCloseJailModal: () => void;
  onCloseFullLog: () => void;
  onBuyProperty: () => void;
  onSkipBuy: () => void;
  onPayJailFine: () => void;
  onUseJailCard: () => void;
  onRollFromJail: () => void;
  onBuildHouse: (tileId: number) => void;
  onSellHouse: (tileId: number) => void;
  onMortgageProperty: (tileId: number) => void;
  onUnmortgageProperty: (tileId: number) => void;
  onDeclareBankruptcy: () => void;
  onResetGame: () => void;
}

function getLogBadgeClass(type: GameLogType): string {
  switch (type) {
    case "PURCHASE":
    case "BUILD":
      return "text-[#166534]";
    case "RENT":
    case "BANKRUPT":
      return "text-[#991b1b]";
    case "CARD":
    case "MORTGAGE":
    case "JAIL":
      return "text-[#92400e]";
    default:
      return "text-[#44403c]";
  }
}

export const ActionModal: React.FC<ActionModalProps> = ({
  state,
  currentPlayer,
  winner,
  activeCardModal,
  isManageAssetsOpen,
  isJailModalOpen,
  isFullLogOpen,
  canControlTurn,
  isOnlineMode = false,
  hostDisconnectedReason = null,
  onDismissCard,
  onCloseManageAssets,
  onCloseJailModal,
  onCloseFullLog,
  onBuyProperty,
  onSkipBuy,
  onPayJailFine,
  onUseJailCard,
  onRollFromJail,
  onBuildHouse,
  onSellHouse,
  onMortgageProperty,
  onUnmortgageProperty,
  onDeclareBankruptcy,
  onResetGame,
}) => {
  const fullLogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isFullLogOpen && fullLogRef.current) {
      fullLogRef.current.scrollTop = fullLogRef.current.scrollHeight;
    }
  }, [isFullLogOpen, state.logs.length]);

  const isHumanTurn =
    canControlTurn ?? (currentPlayer !== null && !currentPlayer.isBot);

  const showHostDisconnected = hostDisconnectedReason !== null;
  const showGameOver = !showHostDisconnected && state.phase === "GAME_OVER";
  const showCard = !showHostDisconnected && !showGameOver && activeCardModal !== null;
  const showBuyModal =
    !showHostDisconnected &&
    !showGameOver &&
    !showCard &&
    !isManageAssetsOpen &&
    !isFullLogOpen &&
    isHumanTurn &&
    state.phase === "ACTION_REQUIRED" &&
    state.pendingAction?.type === "BUY_OR_SKIP";
  const showJailModal =
    !showHostDisconnected &&
    !showGameOver &&
    !showCard &&
    !isManageAssetsOpen &&
    !isFullLogOpen &&
    !showBuyModal &&
    isJailModalOpen &&
    isHumanTurn &&
    currentPlayer !== null &&
    currentPlayer.inJail &&
    state.phase === "PRE_ROLL";
  const showManageAssets =
    !showHostDisconnected &&
    !showGameOver &&
    !showCard &&
    isManageAssetsOpen &&
    isHumanTurn;
  const showFullLog =
    !showHostDisconnected && !showGameOver && !showCard && isFullLogOpen;

  const buyTile =
    showBuyModal && state.pendingAction?.type === "BUY_OR_SKIP"
      ? getTileById(state.pendingAction.tileId)
      : null;

  const ownedProperties =
    currentPlayer !== null
      ? Object.entries(state.properties)
          .filter(([, prop]) => prop.ownerId === currentPlayer.id)
          .map(([key, prop]) => ({
            tileId: Number(key),
            tile: getTileById(Number(key)),
            prop,
          }))
          .sort((a, b) => a.tileId - b.tileId)
      : [];

  return (
    <AnimatePresence>
      {/* 0. HOST DISCONNECTED MODAL (ONLINE CLIENT) */}
      {showHostDisconnected && (
        <motion.div
          key="monopoly-host-disconnected"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            className="w-full max-w-sm bg-[#faf7ef] text-[#1c1917] border-2 border-[#cfc6b4] rounded-2xl p-6 shadow-[0_30px_70px_rgba(0,0,0,0.7)] flex flex-col items-center text-center gap-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#c43536]/15 border border-[#c43536]/35 text-[#c43536] flex items-center justify-center">
              <WifiSlash size={26} weight="bold" />
            </div>
            <div>
              <span className="text-[10.5px] font-mono font-bold uppercase tracking-[0.18em] text-[#991b1b]">
                Mất kết nối phòng
              </span>
              <h3 className="text-xl font-extrabold text-[#1c1917] mt-1">
                Phòng chơi đã kết thúc
              </h3>
              <p className="text-xs sm:text-sm text-[#44403c] mt-1.5 leading-relaxed">
                {hostDisconnectedReason}
              </p>
            </div>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onResetGame}
              className="w-full py-2.5 rounded-xl bg-[#1c1917] hover:bg-[#292524] active:translate-y-[1px] border-b-[3px] border-black text-[#faf7ef] font-bold text-sm transition-all"
            >
              Quay về Lobby
            </button>
          </motion.div>
        </motion.div>
      )}

      {/* 1. GAME OVER MODAL */}
      {showGameOver && (
        <motion.div
          key="monopoly-gameover"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            className="w-full max-w-md bg-[#faf7ef] text-[#1c1917] border-2 border-[#cfc6b4] rounded-2xl p-6 shadow-[0_30px_70px_rgba(0,0,0,0.65)] flex flex-col gap-5"
          >
            <div className="flex flex-col items-center text-center gap-2">
              <div className="w-14 h-14 rounded-2xl bg-[#d49e1c]/20 border border-[#d49e1c]/40 text-[#b45309] flex items-center justify-center">
                <Trophy size={30} weight="fill" />
              </div>
              <span className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#2b7a4b]">
                Ván đấu kết thúc
              </span>
              <h3 className="text-2xl font-extrabold text-[#1c1917]">
                {winner ? `${winner.name} chiến thắng!` : "Kết thúc"}
              </h3>
              <p className="text-sm text-[#57534e]">
                Hoàn tất sau {state.turnNumber} lượt đi.
              </p>
            </div>

            <div className="border border-[#d6d0c4] rounded-xl divide-y divide-[#e2dccf] bg-[#f4f0e6]">
              {state.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3.5 py-2.5 text-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <CharacterSprite
                      avatar={p.avatar}
                      color={p.isBankrupt ? "#78716c" : p.color}
                      mode="portrait"
                      size={22}
                    />
                    <span
                      className={
                        p.isBankrupt
                          ? "text-[#78716c] line-through"
                          : "text-[#1c1917] font-bold"
                      }
                    >
                      {p.name}
                    </span>
                  </div>
                  <span className="font-mono font-bold text-xs text-[#292524]">
                    {p.isBankrupt ? "Phá sản" : `$${p.money.toLocaleString()}`}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onResetGame}
              className="w-full py-3 rounded-xl bg-[#2b7a4b] hover:bg-[#23693f] active:translate-y-[1px] border-b-[4px] border-[#184e2e] text-[#faf7ef] font-bold text-sm flex items-center justify-center gap-2 transition-all"
            >
              <ArrowClockwise size={16} weight="bold" />
              <span>{isOnlineMode ? "Rời phòng · Về Lobby" : "Chơi ván mới"}</span>
            </button>
          </motion.div>
        </motion.div>
      )}

      {/* 2. DRAWN CARD MODAL (CHANCE / COMMUNITY CHEST) */}
      {showCard && activeCardModal && (
        <motion.div
          key="monopoly-card"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, rotate: -2, y: 16 }}
            animate={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: "spring", stiffness: 320, damping: 24 }}
            className="w-full max-w-sm bg-[#faf7ef] text-[#1c1917] border-2 border-[#cfc6b4] rounded-2xl overflow-hidden shadow-[0_28px_65px_rgba(0,0,0,0.65)]"
          >
            <div
              className={`px-5 py-3.5 flex items-center gap-3 text-white ${
                activeCardModal.deck === "CHANCE"
                  ? "bg-[#dc6e28]"
                  : "bg-[#234278]"
              }`}
            >
              <span className="w-9 h-9 rounded-xl bg-black/20 flex items-center justify-center shrink-0">
                {activeCardModal.deck === "CHANCE" ? (
                  <Question size={22} weight="bold" />
                ) : (
                  <Gift size={22} weight="fill" />
                )}
              </span>
              <div>
                <span className="text-[10px] font-mono uppercase tracking-[0.2em] opacity-85 block">
                  {activeCardModal.deck === "CHANCE"
                    ? "Thẻ Cơ Hội"
                    : "Thẻ Khí Vận"}
                </span>
                <h3 className="text-lg font-extrabold leading-tight">
                  {activeCardModal.title}
                </h3>
              </div>
            </div>

            <div className="p-5 flex flex-col gap-4">
              <p className="text-sm text-[#292524] leading-relaxed bg-[#f0eadc] border border-[#d6d0c4] rounded-xl p-4 font-medium">
                {activeCardModal.description}
              </p>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onDismissCard}
                className="w-full py-2.5 rounded-xl bg-[#1c1917] hover:bg-[#292524] active:translate-y-[1px] border-b-[3px] border-black text-[#faf7ef] font-bold text-sm transition-all"
              >
                Tiếp tục
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* 3. BUY PROPERTY TITLE DEED MODAL */}
      {showBuyModal && buyTile && currentPlayer && (
        <motion.div
          key="monopoly-buy"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 14 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            className="w-full max-w-md bg-[#faf7ef] text-[#1c1917] border-2 border-[#cfc6b4] rounded-2xl overflow-hidden shadow-[0_28px_65px_rgba(0,0,0,0.65)]"
          >
            {/* Title Deed Colored Header */}
            <div
              className="px-5 py-4 flex items-start justify-between gap-3 text-white border-b border-black/15"
              style={{
                backgroundColor: buyTile.colorGroup
                  ? COLOR_GROUPS[buyTile.colorGroup].hex
                  : "#292524",
              }}
            >
              <div>
                <span className="text-[10px] font-mono uppercase tracking-[0.2em] opacity-85 block">
                  Sổ Đỏ · Chưa có chủ
                </span>
                <h3 className="text-xl font-extrabold leading-tight mt-0.5">
                  {buyTile.name}
                </h3>
              </div>
              <div className="text-right font-mono bg-black/20 px-3 py-1.5 rounded-xl">
                <div className="text-[10px] uppercase opacity-80">Giá mua</div>
                <div className="text-lg font-extrabold">${buyTile.price}</div>
              </div>
            </div>

            <div className="p-5 flex flex-col gap-4">
              {buyTile.type === "PROPERTY" && buyTile.rent && (
                <div className="border border-[#d6d0c4] rounded-xl divide-y divide-[#e2dccf] bg-[#f4f0e6] text-xs">
                  <div className="flex justify-between px-3.5 py-2">
                    <span className="text-[#57534e]">
                      Tiền thuê gốc / Đủ bộ
                    </span>
                    <span className="font-mono font-bold text-[#1c1917]">
                      ${buyTile.rent[0]} / ${buyTile.rent[0] * 2}
                    </span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2">
                    <span className="text-[#57534e]">1 – 4 nhà</span>
                    <span className="font-mono font-bold text-[#292524]">
                      ${buyTile.rent[1]} · ${buyTile.rent[2]} · $
                      {buyTile.rent[3]} · ${buyTile.rent[4]}
                    </span>
                  </div>
                  <div className="flex justify-between px-3.5 py-2">
                    <span className="text-[#57534e]">
                      Khách sạn (Xây nhà: ${buyTile.houseCost})
                    </span>
                    <span className="font-mono font-extrabold text-[#1c1917]">
                      ${buyTile.rent[5]}
                    </span>
                  </div>
                </div>
              )}

              {buyTile.type === "RAILROAD" && (
                <div className="bg-[#f4f0e6] border border-[#d6d0c4] rounded-xl p-3.5 text-xs text-[#292524] font-mono font-semibold">
                  Tiền thuê Nhà Ga: 1 ga $25 · 2 ga $50 · 3 ga $100 · 4 ga $200
                </div>
              )}

              {buyTile.type === "UTILITY" && (
                <div className="bg-[#f4f0e6] border border-[#d6d0c4] rounded-xl p-3.5 text-xs text-[#292524] font-mono font-semibold">
                  Tiền thuê Công Ty: 1 công ty = 4× xúc xắc · 2 công ty = 10×
                  xúc xắc
                </div>
              )}

              {/* Balance Preview */}
              <div className="flex items-center justify-between text-xs font-mono px-3.5 py-2.5 rounded-xl bg-[#ebe4d3] border border-[#d6d0c4]">
                <span className="text-[#57534e]">
                  Hiện có: <strong>${currentPlayer.money.toLocaleString()}</strong>
                </span>
                <span className="text-[#1c1917] font-bold">
                  Còn lại: $
                  {(
                    currentPlayer.money - (buyTile.price ?? 0)
                  ).toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onSkipBuy}
                  className="py-2.5 rounded-xl bg-[#e5decb] hover:bg-[#dad1bc] border-b-[3px] border-[#c2b8a3] active:translate-y-[1px] text-[#292524] text-sm font-bold transition-all"
                >
                  Bỏ qua
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={onBuyProperty}
                  className="py-2.5 rounded-xl bg-[#2b7a4b] hover:bg-[#23693f] border-b-[3px] border-[#184e2e] active:translate-y-[1px] text-[#faf7ef] text-sm font-bold transition-all"
                >
                  Mua đất (${buyTile.price})
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* 4. JAIL CHOICE MODAL */}
      {showJailModal && currentPlayer && (
        <motion.div
          key="monopoly-jail"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-40 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            className="w-full max-w-sm bg-[#faf7ef] text-[#1c1917] border-2 border-[#cfc6b4] rounded-2xl p-6 shadow-[0_28px_65px_rgba(0,0,0,0.65)] flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="w-10 h-10 rounded-xl bg-[#d49e1c]/20 border border-[#d49e1c]/40 text-[#92400e] flex items-center justify-center">
                  <LockSimple size={20} weight="bold" />
                </span>
                <div>
                  <span className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-[#92400e]">
                    Lượt {currentPlayer.jailTurns + 1} / 3 trong tù
                  </span>
                  <h3 className="text-lg font-extrabold text-[#1c1917]">
                    Tùy chọn ra tù
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onCloseJailModal}
                aria-label="Đóng hộp thoại nhà tù"
                className="p-1 text-[#78716c] hover:text-[#1c1917] rounded-md"
              >
                <X size={16} weight="bold" />
              </button>
            </div>

            <p className="text-xs text-[#44403c] leading-relaxed">
              Chọn cách thoát khỏi Nhà Tù. Nếu đổ xúc xắc thất bại ở lượt thứ 3,
              bạn sẽ đóng phạt bắt buộc ${state.settings.jailBail} và di chuyển.
            </p>

            <div className="flex flex-col gap-2">
              {currentPlayer.getOutOfJailCards > 0 && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onUseJailCard();
                    onCloseJailModal();
                  }}
                  className="w-full py-2.5 px-3 rounded-xl bg-[#d49e1c] hover:bg-[#be8b14] border-b-[3px] border-[#92680c] active:translate-y-[1px] text-[#1c1917] text-sm font-bold flex items-center justify-center gap-2 transition-all"
                >
                  <Key size={16} weight="bold" />
                  <span>
                    Dùng Thẻ Miễn Tù (còn {currentPlayer.getOutOfJailCards})
                  </span>
                </button>
              )}

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                disabled={currentPlayer.money < state.settings.jailBail}
                onClick={() => {
                  onPayJailFine();
                  onCloseJailModal();
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-[#e5decb] hover:bg-[#dad1bc] disabled:opacity-40 disabled:cursor-not-allowed border-b-[3px] border-[#c2b8a3] active:translate-y-[1px] text-[#1c1917] text-sm font-bold flex items-center justify-center gap-2 transition-all"
              >
                <Coins size={16} weight="bold" />
                <span>Trả bảo lãnh (${state.settings.jailBail})</span>
              </button>

              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onCloseJailModal();
                  onRollFromJail();
                }}
                className="w-full py-2.5 px-3 rounded-xl bg-[#2b7a4b] hover:bg-[#23693f] border-b-[3px] border-[#184e2e] active:translate-y-[1px] text-[#faf7ef] text-sm font-bold flex items-center justify-center gap-2 transition-all"
              >
                <DiceFive size={16} weight="fill" />
                <span>Tung xúc xắc thử đổ đôi</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* 5. ASSET MANAGEMENT MODAL */}
      {showManageAssets && currentPlayer && (
        <motion.div
          key="monopoly-assets"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            className="w-full max-w-2xl max-h-[85dvh] bg-[#faf7ef] text-[#1c1917] border-2 border-[#cfc6b4] rounded-2xl shadow-[0_28px_65px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 bg-[#f0eadc] border-b border-[#d6d0c4] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-9 h-10 rounded-xl flex items-center justify-center bg-[#faf7ef] border border-[#d6d0c4]"
                  style={{ boxShadow: `inset 0 -3px 0 ${currentPlayer.color}` }}
                >
                  <CharacterSprite
                    avatar={currentPlayer.avatar}
                    color={currentPlayer.color}
                    mode="portrait"
                    size={24}
                  />
                </div>
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-[0.18em] text-[#78716c] font-semibold">
                    Hồ sơ tài sản · {currentPlayer.name}
                  </span>
                  <div className="flex items-center gap-2.5 mt-0.5">
                    <h3 className="text-lg font-extrabold text-[#1c1917]">
                      Quản lý Bất động sản
                    </h3>
                    <span
                      className={`text-sm font-mono font-extrabold px-2 py-0.5 rounded-md border ${
                        currentPlayer.money < 0
                          ? "bg-[#c43536]/15 border-[#c43536]/40 text-[#991b1b]"
                          : "bg-[#2b7a4b]/15 border-[#2b7a4b]/35 text-[#166534]"
                      }`}
                    >
                      ${currentPlayer.money.toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onCloseManageAssets}
                aria-label="Đóng quản lý tài sản"
                className="p-1.5 text-[#57534e] hover:text-[#1c1917] hover:bg-[#e5decb] rounded-lg transition-colors"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            {/* Debt Warning Strip */}
            {state.phase === "DEBT_RESOLUTION" && (
              <div className="px-5 py-2.5 bg-[#c43536]/12 border-b border-[#c43536]/30 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-[#991b1b] font-mono font-bold">
                  <Warning size={15} weight="fill" />
                  <span>
                    Cần thu hồi thêm ${Math.abs(currentPlayer.money)} để thoát
                    trạng thái nợ.
                  </span>
                </div>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onCloseManageAssets();
                    onDeclareBankruptcy();
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#c43536] hover:bg-[#a8292a] text-white font-bold flex items-center gap-1 transition-colors"
                >
                  <Prohibit size={13} weight="bold" />
                  <span>Tuyên bố phá sản</span>
                </button>
              </div>
            )}

            {/* Property List */}
            <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
              {ownedProperties.length === 0 ? (
                <div className="py-12 text-center border-2 border-dashed border-[#d6d0c4] rounded-xl bg-[#f4f0e6]">
                  <Bank
                    size={30}
                    className="mx-auto text-[#78716c] mb-2"
                    weight="duotone"
                  />
                  <p className="text-sm font-medium text-[#57534e]">
                    Bạn chưa sở hữu bất động sản nào.
                  </p>
                </div>
              ) : (
                ownedProperties.map(({ tileId, tile, prop }) => {
                  const colorMeta = tile.colorGroup
                    ? COLOR_GROUPS[tile.colorGroup]
                    : null;
                  const hasMonopoly =
                    tile.colorGroup !== undefined &&
                    hasCompleteColorGroup(
                      state.properties,
                      currentPlayer.id,
                      tile.colorGroup
                    );

                  const buildAllowed =
                    state.phase !== "DEBT_RESOLUTION" &&
                    canBuildHouse(state, currentPlayer.id, tileId);
                  const sellAllowed = canSellHouse(
                    state,
                    currentPlayer.id,
                    tileId
                  );
                  const mortgageAllowed = canMortgageProperty(
                    state,
                    currentPlayer.id,
                    tileId
                  );
                  const unmortgageAllowed =
                    state.phase !== "DEBT_RESOLUTION" &&
                    canUnmortgageProperty(state, currentPlayer.id, tileId);

                  const unmortgageCost = getUnmortgageCost(tile);
                  const sellRefund = Math.floor((tile.houseCost ?? 0) / 2);

                  return (
                    <div
                      key={tileId}
                      className="bg-[#f4f0e6] border border-[#d6d0c4] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-3 h-11 rounded-md shrink-0 border border-black/15"
                          style={{
                            backgroundColor: prop.isMortgaged
                              ? "#a8a29e"
                              : colorMeta?.hex ?? "#57534e",
                          }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`text-sm font-bold ${
                                prop.isMortgaged
                                  ? "text-[#78716c] line-through"
                                  : "text-[#1c1917]"
                              }`}
                            >
                              {tile.name}
                            </span>
                            {hasMonopoly && !prop.isMortgaged && (
                              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-[#2b7a4b]/15 border border-[#2b7a4b]/35 text-[#166534]">
                                Đủ bộ
                              </span>
                            )}
                            {prop.isMortgaged && (
                              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-600/15 border border-amber-700/35 text-amber-900">
                                Đang cầm cố
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3 text-[11px] font-mono text-[#57534e] mt-1">
                            <span>Giá ${tile.price}</span>
                            {tile.houseCost && (
                              <span>Xây ${tile.houseCost}</span>
                            )}
                            {prop.houses > 0 && (
                              <span className="inline-flex items-center gap-1 font-bold text-[#166534]">
                                {prop.houses === MAX_HOUSES_PER_PROPERTY ? (
                                  <>
                                    <Buildings
                                      size={12}
                                      weight="fill"
                                      className="text-[#c43536]"
                                    />
                                    <span className="text-[#991b1b]">
                                      Khách sạn
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <House size={12} weight="fill" />
                                    <span>{prop.houses} nhà</span>
                                  </>
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Controls */}
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {tile.type === "PROPERTY" && (
                          <>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              disabled={!buildAllowed}
                              onClick={() => onBuildHouse(tileId)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#2b7a4b] hover:bg-[#23693f] disabled:opacity-30 disabled:cursor-not-allowed text-white text-xs font-mono font-bold flex items-center gap-1 transition-colors"
                              title="Xây nhà (cần đủ bộ màu và xây đều)"
                            >
                              <Plus size={12} weight="bold" />
                              <span>Xây (-${tile.houseCost})</span>
                            </button>

                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              disabled={!sellAllowed}
                              onClick={() => onSellHouse(tileId)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#e5decb] hover:bg-[#dad1bc] disabled:opacity-30 disabled:cursor-not-allowed border border-[#c7bfb0] text-[#292524] text-xs font-mono font-bold flex items-center gap-1 transition-colors"
                              title="Bán 1 nhà nhận lại 50% giá xây"
                            >
                              <Minus size={12} weight="bold" />
                              <span>Bán (+${sellRefund})</span>
                            </button>
                          </>
                        )}

                        {!prop.isMortgaged ? (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            disabled={!mortgageAllowed}
                            onClick={() => onMortgageProperty(tileId)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#d49e1c]/20 hover:bg-[#d49e1c]/35 disabled:opacity-30 disabled:cursor-not-allowed border border-[#b45309]/40 text-[#92400e] text-xs font-mono font-bold transition-colors"
                            title="Cầm cố nhận 50% giá trị đất"
                          >
                            Cầm cố (+${tile.mortgageValue})
                          </button>
                        ) : (
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            disabled={!unmortgageAllowed}
                            onClick={() => onUnmortgageProperty(tileId)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#1c1917] hover:bg-[#292524] disabled:opacity-30 disabled:cursor-not-allowed text-[#faf7ef] text-xs font-mono font-bold transition-colors"
                            title="Chuộc lại bằng 55% giá trị gốc"
                          >
                            Chuộc (-${unmortgageCost})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 bg-[#f0eadc] border-t border-[#d6d0c4] flex items-center justify-between text-xs text-[#57534e]">
              <span className="font-mono">
                {state.settings.buildWithoutMonopoly
                  ? "Luật xây tự do: có thể xây nhà ngay không cần đủ bộ màu."
                  : "Xây/bán nhà tuân theo luật cân bằng trong cùng bộ màu."}
              </span>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onCloseManageAssets}
                className="px-4 py-1.5 rounded-lg bg-[#1c1917] hover:bg-[#292524] text-[#faf7ef] font-bold transition-colors"
              >
                Đóng
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}

      {/* 6. EXPANDED FULL HISTORY LOG MODAL */}
      {showFullLog && (
        <motion.div
          key="monopoly-full-log"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            className="w-full max-w-lg max-h-[80dvh] bg-[#faf7ef] text-[#1c1917] border-2 border-[#cfc6b4] rounded-2xl shadow-[0_28px_65px_rgba(0,0,0,0.65)] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#f0eadc] border-b border-[#d6d0c4] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ClockCounterClockwise
                  size={18}
                  weight="bold"
                  className="text-[#44403c]"
                />
                <h3 className="text-base font-extrabold text-[#1c1917]">
                  Lịch sử ván đấu ({state.logs.length})
                </h3>
              </div>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onCloseFullLog}
                aria-label="Đóng lịch sử"
                className="p-1 text-[#57534e] hover:text-[#1c1917] hover:bg-[#e5decb] rounded-lg transition-colors"
              >
                <X size={18} weight="bold" />
              </button>
            </div>

            <div
              ref={fullLogRef}
              className="flex-1 overflow-y-auto p-4 space-y-2 text-xs font-mono"
            >
              {state.logs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start gap-2 pb-2 border-b border-[#e5decb] last:border-b-0"
                >
                  <span className="px-1.5 py-0.5 rounded bg-[#ebe4d3] text-[#57534e] font-bold shrink-0">
                    #{entry.turn}
                  </span>
                  <span
                    className={`leading-relaxed font-medium ${getLogBadgeClass(entry.type)}`}
                  >
                    {entry.message}
                  </span>
                </div>
              ))}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
