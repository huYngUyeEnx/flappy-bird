import React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Buildings, House, LockSimple, X } from "@phosphor-icons/react";
import {
  BOARD_TILES,
  COLOR_GROUPS,
  MAX_HOUSES_PER_PROPERTY,
} from "../constants";
import { getUnmortgageCost } from "../engine/gameReducer";
import { GameState, Player, Tile as TileData } from "../types";
import { CharacterSprite } from "./CharacterSprite";
import { Tile } from "./Tile";

interface BoardProps {
  state: GameState;
  currentPlayer: Player | null;
  visualPositions: Record<string, number>;
  is3D: boolean;
  selectedTileId: number | null;
  onSelectTile: (tileId: number | null) => void;
  centerContent: React.ReactNode;
}

/** Maps tile ID (0..39) to 1-indexed CSS Grid coordinates on an 11x11 board */
function getTileGridPosition(tileId: number): {
  gridColumn: number;
  gridRow: number;
} {
  if (tileId >= 0 && tileId <= 10) {
    return { gridColumn: 11 - tileId, gridRow: 11 };
  }
  if (tileId >= 11 && tileId <= 20) {
    return { gridColumn: 1, gridRow: 11 - (tileId - 10) };
  }
  if (tileId >= 21 && tileId <= 30) {
    return { gridColumn: tileId - 19, gridRow: 1 };
  }
  return { gridColumn: 11, gridRow: tileId - 29 };
}

/** Flat, razor-sharp Physical Title Deed Card rendered outside the 3D perspective tilt */
function TileDetailPopover({
  tile,
  state,
  onClose,
}: {
  tile: TileData;
  state: GameState;
  onClose: () => void;
}) {
  const prop = state.properties[tile.id];
  const owner = prop
    ? state.players.find((p) => p.id === prop.ownerId)
    : undefined;
  const colorMeta = tile.colorGroup ? COLOR_GROUPS[tile.colorGroup] : null;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.94, y: 10 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className="absolute inset-x-3 top-3 sm:inset-auto sm:top-4 sm:right-4 z-50 sm:w-80 bg-[#faf7ef] text-[#1c1917] border-2 border-[#cfc6b4] rounded-xl shadow-[0_24px_50px_rgba(0,0,0,0.65)] overflow-hidden"
    >
      {/* Classic Title Deed Header Banner */}
      <div
        className="px-4 py-3 flex items-start justify-between gap-2 border-b border-black/15"
        style={{
          backgroundColor: colorMeta ? colorMeta.hex : "#292524",
          color: "#faf7ef",
        }}
      >
        <div>
          <span className="text-[10px] font-mono uppercase tracking-[0.18em] opacity-85 block">
            Ô #{tile.id} ·{" "}
            {colorMeta ? `Bộ ${colorMeta.label}` : tile.type.replace("_", " ")}
          </span>
          <h4 className="text-lg font-bold leading-tight mt-0.5">
            {tile.name}
          </h4>
        </div>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={onClose}
          aria-label="Đóng chi tiết ô đất"
          className="p-1 rounded-md bg-black/20 hover:bg-black/35 text-white transition-colors"
        >
          <X size={16} weight="bold" />
        </button>
      </div>

      <div className="p-4 flex flex-col gap-3">
        {/* Owner Badge */}
        {(tile.type === "PROPERTY" ||
          tile.type === "RAILROAD" ||
          tile.type === "UTILITY") && (
          <div className="flex items-center justify-between text-xs px-3 py-2 bg-[#f0eadc] border border-[#d6d0c4] rounded-lg">
            <span className="text-[#57534e] font-medium">Chủ sở hữu</span>
            {owner ? (
              <div className="flex items-center gap-2">
                <CharacterSprite
                  avatar={owner.avatar}
                  color={owner.color}
                  mode="portrait"
                  size={18}
                />
                <span className="font-bold text-[#1c1917]">{owner.name}</span>
                {prop?.isMortgaged && (
                  <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-amber-600/15 text-amber-800 border border-amber-700/30">
                    Cầm cố
                  </span>
                )}
              </div>
            ) : (
              <span className="font-mono font-bold text-[#2b7a4b]">
                Chưa có chủ
              </span>
            )}
          </div>
        )}

        {/* Rent Multiplier Notice when non-standard */}
        {state.settings.rentMultiplier !== 1 &&
          (tile.type === "PROPERTY" ||
            tile.type === "RAILROAD" ||
            tile.type === "UTILITY") && (
            <div className="text-[11px] font-mono font-bold px-2.5 py-1.5 rounded-lg bg-[#d49e1c]/15 border border-[#d49e1c]/40 text-[#92400e]">
              Đang áp dụng hệ số tiền thuê {state.settings.rentMultiplier}× (đã
              nhân vào bảng giá bên dưới).
            </div>
          )}

        {/* Property Pricing & Rent Schedule */}
        {tile.type === "PROPERTY" && tile.rent && (
          <div className="flex flex-col gap-2.5 text-xs">
            <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
              <div className="bg-[#f0eadc] border border-[#d6d0c4] rounded-lg p-2">
                <div className="text-[#78716c] text-[10px]">Giá mua</div>
                <div className="text-[#1c1917] font-bold text-sm">
                  ${tile.price}
                </div>
              </div>
              <div className="bg-[#f0eadc] border border-[#d6d0c4] rounded-lg p-2">
                <div className="text-[#78716c] text-[10px]">Xây nhà</div>
                <div className="text-[#1c1917] font-bold text-sm">
                  ${tile.houseCost}
                </div>
              </div>
              <div className="bg-[#f0eadc] border border-[#d6d0c4] rounded-lg p-2">
                <div className="text-[#78716c] text-[10px]">Cầm / Chuộc</div>
                <div className="text-[#1c1917] font-bold text-sm">
                  ${tile.mortgageValue}/{getUnmortgageCost(tile)}
                </div>
              </div>
            </div>

            <div className="border border-[#d6d0c4] rounded-lg divide-y divide-[#e2dccf] bg-[#f4f0e6]">
              <div className="flex items-center justify-between px-3 py-1.5">
                <span className="text-[#57534e]">Đất trống (×2 đủ bộ)</span>
                <span className="font-mono font-bold text-[#1c1917]">
                  ${Math.round(tile.rent[0] * state.settings.rentMultiplier)} / $
                  {Math.round(tile.rent[0] * 2 * state.settings.rentMultiplier)}
                </span>
              </div>
              {[1, 2, 3, 4].map((count) => {
                const isCurrentTier =
                  prop && !prop.isMortgaged && prop.houses === count;
                return (
                  <div
                    key={count}
                    className={`flex items-center justify-between px-3 py-1.5 ${
                      isCurrentTier
                        ? "bg-[#2b7a4b]/15 text-[#14532d] font-bold"
                        : ""
                    }`}
                  >
                    <span className="flex items-center gap-1.5 text-[#57534e]">
                      <House
                        size={13}
                        weight="fill"
                        className="text-[#16a34a]"
                      />
                      <span>{count} nhà</span>
                    </span>
                    <span className="font-mono font-bold text-[#1c1917]">
                      $
                      {Math.round(
                        (tile.rent?.[count] ?? 0) *
                          state.settings.rentMultiplier
                      )}
                    </span>
                  </div>
                );
              })}
              <div
                className={`flex items-center justify-between px-3 py-1.5 ${
                  prop &&
                  !prop.isMortgaged &&
                  prop.houses === MAX_HOUSES_PER_PROPERTY
                    ? "bg-[#c43536]/15 text-[#7f1d1d] font-bold"
                    : ""
                }`}
              >
                <span className="flex items-center gap-1.5 text-[#1c1917] font-semibold">
                  <Buildings
                    size={13}
                    weight="fill"
                    className="text-[#c43536]"
                  />
                  <span>Khách sạn</span>
                </span>
                <span className="font-mono font-bold text-[#1c1917]">
                  ${Math.round(tile.rent[5] * state.settings.rentMultiplier)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Railroad Details */}
        {tile.type === "RAILROAD" && (
          <div className="flex flex-col gap-2 text-xs">
            <div className="flex justify-between font-mono text-[11px] bg-[#f0eadc] border border-[#d6d0c4] rounded-lg px-3 py-2 font-semibold">
              <span>Giá: ${tile.price}</span>
              <span className="text-[#57534e]">
                Cầm: ${tile.mortgageValue} · Chuộc: ${getUnmortgageCost(tile)}
              </span>
            </div>
            <div className="border border-[#d6d0c4] rounded-lg divide-y divide-[#e2dccf] bg-[#f4f0e6]">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="flex justify-between px-3 py-1.5 text-[#292524]"
                >
                  <span className="text-[#57534e]">Sở hữu {n} Nhà Ga</span>
                  <span className="font-mono font-bold">
                    $
                    {Math.round(
                      25 * Math.pow(2, n - 1) * state.settings.rentMultiplier
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Utility Details */}
        {tile.type === "UTILITY" && (
          <div className="flex flex-col gap-2 text-xs">
            <div className="flex justify-between font-mono text-[11px] bg-[#f0eadc] border border-[#d6d0c4] rounded-lg px-3 py-2 font-semibold">
              <span>Giá: ${tile.price}</span>
              <span className="text-[#57534e]">
                Cầm: ${tile.mortgageValue} · Chuộc: ${getUnmortgageCost(tile)}
              </span>
            </div>
            <div className="border border-[#d6d0c4] rounded-lg divide-y divide-[#e2dccf] bg-[#f4f0e6] text-[#292524]">
              <div className="flex justify-between px-3 py-1.5">
                <span className="text-[#57534e]">Sở hữu 1 Công ty</span>
                <span className="font-mono font-bold">
                  {4 * state.settings.rentMultiplier} × tổng xúc xắc
                </span>
              </div>
              <div className="flex justify-between px-3 py-1.5">
                <span className="text-[#57534e]">Sở hữu 2 Công ty</span>
                <span className="font-mono font-bold">
                  {10 * state.settings.rentMultiplier} × tổng xúc xắc
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Special Tile Descriptions */}
        {tile.type === "TAX" && (
          <p className="text-xs text-[#44403c] leading-relaxed">
            Người chơi dừng tại ô này phải nộp thuế{" "}
            <span className="font-mono font-bold text-[#b91c1c]">
              ${tile.taxAmount}
            </span>
            {state.settings.freeParkingJackpot
              ? " (được dồn vào Quỹ Đỗ Xe Miễn Phí)."
              : " cho ngân hàng."}
          </p>
        )}
        {tile.type === "GO" && (
          <p className="text-xs text-[#44403c] leading-relaxed">
            Nhận ngay{" "}
            <span className="font-mono font-bold text-[#2b7a4b]">
              +${state.settings.goSalary}
            </span>{" "}
            mỗi lần đi qua Xuất Phát
            {state.settings.doubleGoOnLand
              ? ` (đáp chính xác ô #0 nhận ×2 = +$${state.settings.goSalary * 2}!).`
              : "."}
          </p>
        )}
        {tile.type === "JAIL" && (
          <p className="text-xs text-[#44403c] leading-relaxed flex items-start gap-2">
            <LockSimple
              size={15}
              weight="bold"
              className="text-[#b45309] shrink-0 mt-0.5"
            />
            <span>
              Đi qua chỉ là thăm tù. Nếu bị giam, có thể đổ đôi, đóng $
              {state.settings.jailBail} bảo lãnh hoặc dùng Thẻ Miễn Tù.
            </span>
          </p>
        )}
        {tile.type === "GO_TO_JAIL" && (
          <p className="text-xs text-[#44403c] leading-relaxed">
            Đi thẳng vào Nhà Tù (ô #10), không nhận ${state.settings.goSalary}{" "}
            khi đi qua Xuất Phát.
          </p>
        )}
        {tile.type === "FREE_PARKING" && (
          <div className="flex flex-col gap-2">
            {state.settings.freeParkingJackpot ? (
              <>
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#d49e1c]/15 border border-[#d49e1c]/45 font-mono">
                  <span className="text-xs font-bold text-[#92400e]">
                    Quỹ Jackpot hiện tại
                  </span>
                  <span className="text-base font-extrabold text-[#1c1917]">
                    ${state.freeParkingPool.toLocaleString()}
                  </span>
                </div>
                <p className="text-xs text-[#44403c] leading-relaxed">
                  Toàn bộ tiền thuế và tiền phạt thẻ bài đang tích lũy tại đây.
                  Ai đáp trúng ô này sẽ nhận trọn quỹ!
                </p>
              </>
            ) : (
              <p className="text-xs text-[#44403c] leading-relaxed">
                Khu vực dừng nghỉ an toàn, không phải trả phí hay rút thẻ bài.
              </p>
            )}
          </div>
        )}
        {(tile.type === "CHANCE" || tile.type === "COMMUNITY_CHEST") && (
          <p className="text-xs text-[#44403c] leading-relaxed">
            Rút ngẫu nhiên 1 thẻ{" "}
            <strong>{tile.type === "CHANCE" ? "Cơ Hội" : "Khí Vận"}</strong> và
            áp dụng hiệu ứng ngay lập tức.
          </p>
        )}
      </div>
    </motion.div>
  );
}

export const Board: React.FC<BoardProps> = ({
  state,
  currentPlayer,
  visualPositions,
  is3D,
  selectedTileId,
  onSelectTile,
  centerContent,
}) => {
  const activePlayers = state.players.filter((p) => !p.isBankrupt);
  const selectedTile =
    selectedTileId !== null ? BOARD_TILES[selectedTileId] : null;
  const isMovingPhase = state.phase === "MOVING";

  return (
    <div className="relative w-full max-w-[860px] mx-auto">
      {/* 2.5D CSS Perspective Stage */}
      <div
        className={`w-full transition-all duration-500 ${
          is3D ? "pt-1 pb-6 sm:pt-2 sm:pb-10" : "py-1"
        }`}
        style={{
          perspective: "1400px",
        }}
      >
        {/* Physical 3D Tactile Board Slab */}
        <div
          className="relative w-full aspect-square bg-[#dfd7c5] border-2 border-[#c2b8a3] rounded-2xl p-1.5 sm:p-2.5 transition-all duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{
            transformStyle: "preserve-3d",
            transformOrigin: "center 45%",
            transform: is3D
              ? "rotateX(22deg) scale(0.96)"
              : "rotateX(0deg) scale(1)",
            boxShadow: is3D
              ? "0 11px 0 0 #b3a892, 0 14px 0 0 #7a705f, 0 38px 70px -10px rgba(0,0,0,0.88), 0 18px 30px -8px rgba(0,0,0,0.65)"
              : "0 5px 0 0 #b3a892, 0 20px 45px -12px rgba(0,0,0,0.75)",
          }}
        >
          {/* 11x11 Board Grid (Official Tabletop Ratio: 1.55fr corners, 1fr inner tiles) */}
          <div
            className="grid w-full h-full gap-[1.5px] bg-[#c7bfb0] border border-[#b9b09f] rounded-lg"
            style={{
              gridTemplateColumns:
                "minmax(0, 1.55fr) repeat(9, minmax(0, 1fr)) minmax(0, 1.55fr)",
              gridTemplateRows:
                "minmax(0, 1.55fr) repeat(9, minmax(0, 1fr)) minmax(0, 1.55fr)",
              transformStyle: "preserve-3d",
            }}
          >
            {BOARD_TILES.map((tile) => {
              const { gridColumn, gridRow } = getTileGridPosition(tile.id);
              const property = state.properties[tile.id];
              const owner = property
                ? state.players.find((p) => p.id === property.ownerId)
                : undefined;
              const playersHere = activePlayers.filter(
                (p) => (visualPositions[p.id] ?? p.position) === tile.id
              );
              const isActivePlayerTile =
                currentPlayer !== null &&
                (visualPositions[currentPlayer.id] ??
                  currentPlayer.position) === tile.id;

              return (
                <Tile
                  key={tile.id}
                  tile={tile}
                  property={property}
                  owner={owner}
                  playersHere={playersHere}
                  currentPlayerId={currentPlayer?.id ?? null}
                  settings={state.settings}
                  freeParkingPool={state.freeParkingPool}
                  isMovingPhase={isMovingPhase}
                  is3D={is3D}
                  isSelected={selectedTileId === tile.id}
                  isActivePlayerTile={isActivePlayerTile}
                  gridColumn={gridColumn}
                  gridRow={gridRow}
                  onSelect={(id) =>
                    onSelectTile(selectedTileId === id ? null : id)
                  }
                />
              );
            })}

            {/* Inner 9x9 Parchment Center Tabletop */}
            <div
              className="relative flex flex-col bg-[#ebe4d3] border-2 border-[#cfc6b4] shadow-[inset_0_2px_16px_rgba(28,25,23,0.1)]"
              style={{
                gridColumn: "2 / 11",
                gridRow: "2 / 11",
                transformStyle: "preserve-3d",
              }}
            >
              {/* Classic Decorative Double Frame (warm bronze/gold hairline) */}
              <div className="pointer-events-none absolute inset-2 sm:inset-3 rounded-lg border border-[#b89f6d]/60" />
              <div className="pointer-events-none absolute inset-[12px] sm:inset-[17px] rounded-md border border-[#b89f6d]/35" />

              {/* Decorative subtle tabletop watermark */}
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden opacity-[0.04]">
                <span className="text-4xl sm:text-6xl font-black tracking-[0.22em] text-[#1c1917] -rotate-12 whitespace-nowrap uppercase">
                  Cờ Tỷ Phú
                </span>
              </div>

              <div className="relative z-10 flex-1 flex flex-col min-h-0">
                {centerContent}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Razor-Sharp Unskewed Title Deed Popover */}
      <AnimatePresence>
        {selectedTile && (
          <TileDetailPopover
            tile={selectedTile}
            state={state}
            onClose={() => onSelectTile(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
