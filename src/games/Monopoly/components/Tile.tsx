import React from "react";
import {
  ArrowRight,
  Car,
  Drop,
  Gavel,
  Gift,
  Lightning,
  LockSimple,
  Question,
  Receipt,
  Train,
} from "@phosphor-icons/react";
import {
  COLOR_GROUPS,
  MAX_HOUSES_PER_PROPERTY,
  TILE_SHORT_NAMES,
} from "../constants";
import {
  GameSettings,
  Player,
  PropertyState,
  Tile as TileData,
} from "../types";
import { CharacterSprite } from "./CharacterSprite";

interface TileProps {
  tile: TileData;
  property?: PropertyState;
  owner?: Player;
  playersHere: Player[];
  currentPlayerId: string | null;
  settings: GameSettings;
  freeParkingPool: number;
  isMovingPhase: boolean;
  is3D: boolean;
  isSelected: boolean;
  isActivePlayerTile: boolean;
  gridColumn: number;
  gridRow: number;
  onSelect: (tileId: number) => void;
}

type BoardSide = "CORNER" | "BOTTOM" | "LEFT" | "TOP" | "RIGHT";
export type TileOrientation = "corner" | "horizontal" | "vertical";

export interface PawnLayout {
  leftPct: number;
  topPct: number;
  sizePx: number;
  zIndex: number;
  zOffsetPx: number;
}

function getBoardSide(tileId: number): BoardSide {
  if (tileId === 0 || tileId === 10 || tileId === 20 || tileId === 30) {
    return "CORNER";
  }
  if (tileId >= 1 && tileId <= 9) return "BOTTOM";
  if (tileId >= 11 && tileId <= 19) return "LEFT";
  if (tileId >= 21 && tileId <= 29) return "TOP";
  return "RIGHT";
}

function getTileOrientation(side: BoardSide): TileOrientation {
  if (side === "CORNER") return "corner";
  if (side === "TOP" || side === "BOTTOM") return "horizontal";
  return "vertical";
}

function distributeAcross(count: number, minPct: number, maxPct: number): number[] {
  if (count <= 1) return [(minPct + maxPct) / 2];
  const step = (maxPct - minPct) / (count - 1);
  return Array.from({ length: count }, (_, i) => minPct + i * step);
}

/**
 * Pure pawn layout calculator returning percentage coordinates inside the tile,
 * dynamic sprite size, and depth layering (zIndex + 2.5D translateZ offset).
 */
export function getPawnLayout(
  slotIndex: number,
  totalPlayers: number,
  tileOrientation: TileOrientation,
  side: BoardSide = "CORNER",
  isActivePlayer = false
): PawnLayout {
  const safeTotal = Math.max(1, totalPlayers);
  const idx = Math.max(0, Math.min(slotIndex, safeTotal - 1));
  const activeBonusZ = isActivePlayer ? 40 : 0;
  const activeBonusZ3D = isActivePlayer ? 2.5 : 0;

  // =========================================================================
  // 1. CORNER TILES (GO, JAIL, FREE PARKING, GO TO JAIL)
  // =========================================================================
  if (tileOrientation === "corner") {
    if (safeTotal === 1) {
      return {
        leftPct: 50,
        topPct: 56,
        sizePx: 32,
        zIndex: 15 + activeBonusZ,
        zOffsetPx: 2 + activeBonusZ3D,
      };
    }

    if (safeTotal === 2) {
      const xs = [30, 70];
      return {
        leftPct: xs[idx],
        topPct: idx === 0 ? 54 : 58,
        sizePx: 27,
        zIndex: 15 + idx + activeBonusZ,
        zOffsetPx: 2 + idx * 2 + activeBonusZ3D,
      };
    }

    if (safeTotal <= 4) {
      const topCount = 2;
      const isBottomRow = idx >= topCount;
      const row = isBottomRow ? 1 : 0;
      const col = isBottomRow ? idx - topCount : idx;
      const rowCount = isBottomRow ? safeTotal - topCount : topCount;
      const xs = distributeAcross(rowCount, 26, 74);
      const topPct = row === 0 ? 28 : 74;

      return {
        leftPct: xs[col],
        topPct,
        sizePx: 24,
        zIndex: 10 + row * 10 + col + activeBonusZ,
        zOffsetPx: 1 + row * 4 + activeBonusZ3D,
      };
    }

    // 5..8 players on Corner: 2 rows x up to 4 columns flanking the center title band
    const topRowCount = Math.ceil(safeTotal / 2); // 5->3, 6->3, 7->4, 8->4
    const bottomRowCount = safeTotal - topRowCount;
    const isBottomRow = idx >= topRowCount;
    const row = isBottomRow ? 1 : 0;
    const col = isBottomRow ? idx - topRowCount : idx;
    const colsInThisRow = isBottomRow ? bottomRowCount : topRowCount;

    const xMin = colsInThisRow >= 4 ? 16 : 22;
    const xMax = colsInThisRow >= 4 ? 84 : 78;
    const xs = distributeAcross(colsInThisRow, xMin, xMax);
    const topPct = row === 0 ? 25 : 77;
    const sizePx = safeTotal <= 6 ? 21 : 19;

    return {
      leftPct: xs[col],
      topPct,
      sizePx,
      zIndex: 10 + row * 10 + col + activeBonusZ,
      zOffsetPx: 1 + row * 4.5 + activeBonusZ3D,
    };
  }

  // =========================================================================
  // 2. HORIZONTAL EDGE TILES (TOP row 21..29 & BOTTOM row 1..9)
  // Color band sits at top for BOTTOM row, at bottom for TOP row
  // =========================================================================
  if (tileOrientation === "horizontal") {
    const yMin = side === "TOP" ? 19 : 34;
    const yMax = side === "TOP" ? 66 : 82;
    const yMid = (yMin + yMax) / 2;

    if (safeTotal === 1) {
      return {
        leftPct: 50,
        topPct: yMid,
        sizePx: 28,
        zIndex: 15 + activeBonusZ,
        zOffsetPx: 2 + activeBonusZ3D,
      };
    }

    if (safeTotal === 2) {
      const coords = [
        { left: 30, top: yMid - 4 },
        { left: 70, top: yMid + 5 },
      ];
      return {
        leftPct: coords[idx].left,
        topPct: coords[idx].top,
        sizePx: 24,
        zIndex: 15 + idx + activeBonusZ,
        zOffsetPx: 2 + idx * 2 + activeBonusZ3D,
      };
    }

    if (safeTotal <= 4) {
      const topRowCount = 2;
      const isBottomRow = idx >= topRowCount;
      const row = isBottomRow ? 1 : 0;
      const col = isBottomRow ? idx - topRowCount : idx;
      const colsInThisRow = isBottomRow ? safeTotal - topRowCount : topRowCount;
      const xs = distributeAcross(colsInThisRow, 28, 72);
      const topPct = row === 0 ? yMin + 6 : yMax - 4;

      return {
        leftPct: xs[col],
        topPct,
        sizePx: 21,
        zIndex: 10 + row * 10 + col + activeBonusZ,
        zOffsetPx: 1 + row * 4 + activeBonusZ3D,
      };
    }

    // 5..8 players on TOP/BOTTOM tiles: 2 rows x up to 4 cols inside body below/above color band
    const topRowCount = Math.ceil(safeTotal / 2);
    const bottomRowCount = safeTotal - topRowCount;
    const isBottomRow = idx >= topRowCount;
    const row = isBottomRow ? 1 : 0;
    const col = isBottomRow ? idx - topRowCount : idx;
    const colsInThisRow = isBottomRow ? bottomRowCount : topRowCount;

    const xMin = colsInThisRow >= 4 ? 15 : 20;
    const xMax = colsInThisRow >= 4 ? 85 : 80;
    const xs = distributeAcross(colsInThisRow, xMin, xMax);
    const topPct = row === 0 ? yMin + 4 : yMax - 2;
    const sizePx = safeTotal <= 6 ? 18 : 16;

    return {
      leftPct: xs[col],
      topPct,
      sizePx,
      zIndex: 10 + row * 10 + col + activeBonusZ,
      zOffsetPx: 1 + row * 4.5 + activeBonusZ3D,
    };
  }

  // =========================================================================
  // 3. VERTICAL EDGE TILES (LEFT col 11..19 & RIGHT col 31..39)
  // Color band sits at right for LEFT col, at left for RIGHT col
  // =========================================================================
  const xMinSafe = side === "RIGHT" ? 30 : 16;
  const xMaxSafe = side === "RIGHT" ? 84 : 70;
  const xMidSafe = (xMinSafe + xMaxSafe) / 2;

  if (safeTotal === 1) {
    return {
      leftPct: xMidSafe,
      topPct: 54,
      sizePx: 28,
      zIndex: 15 + activeBonusZ,
      zOffsetPx: 2 + activeBonusZ3D,
    };
  }

  if (safeTotal === 2) {
    const xs = distributeAcross(2, xMinSafe + 6, xMaxSafe - 6);
    return {
      leftPct: xs[idx],
      topPct: idx === 0 ? 50 : 58,
      sizePx: 24,
      zIndex: 15 + idx + activeBonusZ,
      zOffsetPx: 2 + idx * 2 + activeBonusZ3D,
    };
  }

  if (safeTotal <= 4) {
    const topRowCount = 2;
    const isBottomRow = idx >= topRowCount;
    const row = isBottomRow ? 1 : 0;
    const col = isBottomRow ? idx - topRowCount : idx;
    const colsInThisRow = isBottomRow ? safeTotal - topRowCount : topRowCount;
    const xs = distributeAcross(colsInThisRow, xMinSafe + 6, xMaxSafe - 6);
    const topPct = row === 0 ? 30 : 72;

    return {
      leftPct: xs[col],
      topPct,
      sizePx: 21,
      zIndex: 10 + row * 10 + col + activeBonusZ,
      zOffsetPx: 1 + row * 4 + activeBonusZ3D,
    };
  }

  // 5..8 players on LEFT/RIGHT tiles: up to 4 rows x 2 columns avoiding inner color strip
  const rowCount = Math.ceil(safeTotal / 2); // 5-6 -> 3 rows, 7-8 -> 4 rows
  const row = Math.floor(idx / 2);
  const col = idx % 2;
  const colsInThisRow =
    row === rowCount - 1 && safeTotal % 2 === 1 ? 1 : 2;
  const xs = distributeAcross(colsInThisRow, xMinSafe + 6, xMaxSafe - 6);
  const ys = distributeAcross(rowCount, 18, 84);
  const sizePx = safeTotal <= 6 ? 18 : 16;

  return {
    leftPct: xs[col],
    topPct: ys[row] ?? 50,
    sizePx,
    zIndex: 10 + row * 10 + col + activeBonusZ,
    zOffsetPx: 1 + row * 3 + activeBonusZ3D,
  };
}

function renderTileGlyph(tile: TileData, isCorner: boolean) {
  const cornerSize = 18;
  const edgeSize = 15;
  switch (tile.type) {
    case "GO":
      return (
        <ArrowRight
          size={isCorner ? cornerSize : edgeSize}
          weight="bold"
          className="text-[#2b7a4b]"
        />
      );
    case "JAIL":
      return (
        <LockSimple
          size={isCorner ? cornerSize : edgeSize}
          weight="bold"
          className="text-[#b45309]"
        />
      );
    case "FREE_PARKING":
      return (
        <Car
          size={isCorner ? cornerSize : edgeSize}
          weight="bold"
          className="text-[#c43536]"
        />
      );
    case "GO_TO_JAIL":
      return (
        <Gavel
          size={isCorner ? cornerSize : edgeSize}
          weight="bold"
          className="text-[#991b1b]"
        />
      );
    case "RAILROAD":
      return <Train size={edgeSize} weight="fill" className="text-[#292524]" />;
    case "UTILITY":
      return tile.id === 12 ? (
        <Lightning size={edgeSize} weight="fill" className="text-[#b45309]" />
      ) : (
        <Drop size={edgeSize} weight="fill" className="text-[#0369a1]" />
      );
    case "CHANCE":
      return <Question size={16} weight="bold" className="text-[#c2410c]" />;
    case "COMMUNITY_CHEST":
      return <Gift size={15} weight="fill" className="text-[#1d4ed8]" />;
    case "TAX":
      return <Receipt size={edgeSize} weight="bold" className="text-[#991b1b]" />;
    default:
      return null;
  }
}

function getCornerSubtext(
  tile: TileData,
  settings: GameSettings,
  freeParkingPool: number
): { text: string; className: string; isJackpotPill?: boolean } | null {
  switch (tile.type) {
    case "GO":
      return {
        text: settings.doubleGoOnLand
          ? `+$${settings.goSalary} (×2)`
          : `+$${settings.goSalary}`,
        className: "text-[#2b7a4b]",
      };
    case "JAIL":
      return { text: "THĂM / GIAM", className: "text-[#92400e]" };
    case "FREE_PARKING":
      if (settings.freeParkingJackpot) {
        return freeParkingPool > 0
          ? {
              text: `$${freeParkingPool.toLocaleString()}`,
              className:
                "px-1.5 py-0.5 rounded bg-[#d49e1c] text-[#1c1917] shadow-sm",
              isJackpotPill: true,
            }
          : { text: "QUỸ $0", className: "text-[#92400e]" };
      }
      return { text: "MIỄN PHÍ", className: "text-[#57534e]" };
    case "GO_TO_JAIL":
      return { text: "ĐẾN Ô #10", className: "text-[#991b1b]" };
    default:
      return null;
  }
}

/** Mini 3D-styled CSS houses (green) or hotel (red) placed along the property color band */
function BuildingsCluster({
  houses,
  vertical,
  is3D,
}: {
  houses: number;
  vertical: boolean;
  is3D: boolean;
}) {
  if (houses <= 0) return null;

  const isHotel = houses >= MAX_HOUSES_PER_PROPERTY;

  return (
    <div
      className={`flex items-center justify-center gap-[2px] pointer-events-none ${
        vertical ? "flex-col" : "flex-row"
      }`}
      style={{
        transformStyle: "preserve-3d",
        transform: is3D ? "translateZ(3px) rotateX(-16deg)" : "none",
      }}
    >
      {isHotel ? (
        <div
          title="Khách sạn"
          className={`rounded-[2px] bg-gradient-to-b from-[#ef4444] to-[#b91c1c] border border-[#7f1d1d] shadow-[0_2px_0_#7f1d1d,0_3px_4px_rgba(0,0,0,0.45)] flex items-center justify-around ${
            vertical
              ? "w-2.5 h-5 sm:w-3 sm:h-6 flex-col py-0.5"
              : "w-5 h-2.5 sm:w-6 sm:h-3 flex-row px-0.5"
          }`}
        >
          <span className="w-[2.5px] h-[2.5px] rounded-[0.5px] bg-[#fde68a]" />
          <span className="w-[2.5px] h-[2.5px] rounded-[0.5px] bg-[#fde68a]" />
          <span className="w-[2.5px] h-[2.5px] rounded-[0.5px] bg-[#fde68a]" />
        </div>
      ) : (
        Array.from({ length: houses }).map((_, idx) => (
          <div
            key={idx}
            title={`${houses} nhà`}
            className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-[1.5px] bg-gradient-to-b from-[#4ade80] via-[#16a34a] to-[#15803d] border border-[#14532d] shadow-[0_1.5px_0_#14532d,0_2px_3px_rgba(0,0,0,0.4)]"
          />
        ))
      )}
    </div>
  );
}

export const Tile: React.FC<TileProps> = ({
  tile,
  property,
  owner,
  playersHere,
  currentPlayerId,
  settings,
  freeParkingPool,
  isMovingPhase,
  is3D,
  isSelected,
  isActivePlayerTile,
  gridColumn,
  gridRow,
  onSelect,
}) => {
  const side = getBoardSide(tile.id);
  const orientation = getTileOrientation(side);
  const isCorner = side === "CORNER";
  const isHorizontalSide = side === "LEFT" || side === "RIGHT";
  const isCrowdedCorner = isCorner && playersHere.length >= 3;
  const colorMeta = tile.colorGroup ? COLOR_GROUPS[tile.colorGroup] : null;
  const isMortgaged = property?.isMortgaged ?? false;
  const houses = property?.houses ?? 0;
  const displayName = TILE_SHORT_NAMES[tile.id] ?? tile.name;
  const cornerSubtext = isCorner
    ? getCornerSubtext(tile, settings, freeParkingPool)
    : null;

  // Higher rows sit closer to the viewer in 2.5D perspective
  const depthZIndex = isSelected
    ? 40
    : playersHere.length > 0
      ? 15 + gridRow
      : 1;

  const bandStyle: React.CSSProperties | undefined = colorMeta
    ? {
        backgroundColor: isMortgaged ? "#a8a29e" : colorMeta.hex,
        backgroundImage: isMortgaged
          ? "repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(28,25,23,0.16) 3px, rgba(28,25,23,0.16) 6px)"
          : "linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(0,0,0,0.09) 100%)",
      }
    : undefined;

  const ownerStripStyle: React.CSSProperties | undefined = owner
    ? {
        backgroundColor: owner.color,
        opacity: isMortgaged ? 0.35 : 0.95,
      }
    : undefined;

  // Position mini-3D buildings right over the color band facing center
  const buildingAnchorClass =
    side === "BOTTOM"
      ? "top-[1px] sm:top-[2px] inset-x-0 flex justify-center"
      : side === "TOP"
        ? "bottom-[1px] sm:bottom-[2px] inset-x-0 flex justify-center"
        : side === "LEFT"
          ? "right-[1px] sm:right-[2px] inset-y-0 flex items-center"
          : "left-[1px] sm:left-[2px] inset-y-0 flex items-center";

  // Flex layout orientation so color band faces inward on all 4 sides
  const innerDirectionClass =
    side === "TOP"
      ? "flex-col-reverse"
      : side === "LEFT"
        ? "flex-row-reverse"
        : side === "RIGHT"
          ? "flex-row"
          : "flex-col";

  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => onSelect(tile.id)}
      style={{
        gridColumn,
        gridRow,
        zIndex: depthZIndex,
        transformStyle: "preserve-3d",
      }}
      title={`${tile.name}${tile.price ? ` ($${tile.price})` : ""}`}
      className={`relative select-none transition-colors focus:outline-none ${
        isCorner ? "bg-[#ebe2cd]" : "bg-[#f4f0e6]"
      } ${
        isSelected
          ? "ring-2 ring-inset ring-[#1c1917] bg-[#fbf8f1]"
          : isActivePlayerTile
            ? "ring-2 ring-inset ring-[#d49e1c]/85 bg-[#faf6ea]"
            : "hover:bg-[#fbf8f1]"
      }`}
    >
      {/* Clipped Paper Face of the Tile */}
      <div
        className={`absolute inset-0 flex justify-between overflow-hidden ${innerDirectionClass}`}
        style={{ transformStyle: "preserve-3d" }}
      >
        {/* Property Color Band facing board interior */}
        {colorMeta ? (
          <div
            className={
              isHorizontalSide
                ? "w-3 sm:w-4 h-full shrink-0 border-black/20 " +
                  (side === "LEFT" ? "border-l" : "border-r")
                : "h-3 sm:h-4 w-full shrink-0 border-black/20 " +
                  (side === "BOTTOM" ? "border-b" : "border-t")
            }
            style={bandStyle}
          />
        ) : (
          <div className={isHorizontalSide ? "w-1 shrink-0" : "h-1 shrink-0"} />
        )}

        {/* Tile Text, Glyph & Price */}
        <div
          className={`flex-1 flex flex-col items-center justify-center min-w-0 min-h-0 ${
            isCorner
              ? "px-1 py-1 sm:px-1.5"
              : isHorizontalSide
                ? "gap-0.5 px-1 py-0.5 sm:px-1.5"
                : "justify-between px-0.5 py-1 sm:px-1 sm:py-1.5"
          }`}
        >
          {/* On crowded corners (e.g. GO with 5-8 players), render a crisp readable center badge between the 2 pawn rows */}
          {isCrowdedCorner ? (
            <div className="flex flex-col items-center justify-center px-1.5 py-0.5 rounded-md bg-[#f4f0e6]/90 border border-[#cfc6b4]/90 shadow-sm max-w-full">
              <span className="text-[7.5px] sm:text-[9.5px] lg:text-[10.5px] font-extrabold uppercase tracking-tight text-[#1c1917] leading-tight truncate max-w-full">
                {displayName}
              </span>
              {cornerSubtext && (
                <span
                  className={`text-[7px] sm:text-[8.5px] lg:text-[9.5px] font-mono font-extrabold leading-tight ${cornerSubtext.className}`}
                >
                  {cornerSubtext.text}
                </span>
              )}
            </div>
          ) : (
            <>
              {renderTileGlyph(tile, isCorner)}

              <span
                className={`text-center leading-[1.12] tracking-tight w-full ${
                  isMortgaged
                    ? "text-[#78716c] line-through font-medium"
                    : "text-[#1c1917]"
                } ${
                  isCorner
                    ? "text-[9px] sm:text-[11px] lg:text-[12px] font-extrabold uppercase tracking-wide mt-0.5"
                    : isHorizontalSide
                      ? "text-[8.5px] sm:text-[10.5px] lg:text-[11.5px] font-bold truncate"
                      : "text-[8px] sm:text-[10px] lg:text-[11px] font-bold line-clamp-2"
                }`}
              >
                {displayName}
              </span>

              {/* Price / Tax / Corner Subtext */}
              {tile.price !== undefined ? (
                <span className="text-[8.5px] sm:text-[10.5px] lg:text-[11px] font-mono font-extrabold tabular-nums text-[#292524] leading-none">
                  ${tile.price}
                </span>
              ) : tile.taxAmount !== undefined ? (
                <span className="text-[8.5px] sm:text-[10.5px] lg:text-[11px] font-mono font-extrabold tabular-nums text-[#b91c1c] leading-none">
                  -${tile.taxAmount}
                </span>
              ) : cornerSubtext ? (
                <span
                  className={`text-[7.5px] sm:text-[9px] lg:text-[10px] font-mono font-extrabold tracking-tight leading-none mt-0.5 ${cornerSubtext.className}`}
                >
                  {cornerSubtext.text}
                </span>
              ) : null}
            </>
          )}
        </div>

        {/* Owner Signature Strip along outer edge */}
        {owner ? (
          <div
            className={
              isHorizontalSide
                ? "w-1.5 h-full shrink-0"
                : "h-1.5 w-full shrink-0"
            }
            style={ownerStripStyle}
          />
        ) : (
          <div
            className={
              isHorizontalSide
                ? "w-[2px] h-full shrink-0"
                : "h-[2px] w-full shrink-0"
            }
          />
        )}
      </div>

      {/* Mini-3D Houses / Hotel perched on the color band */}
      {houses > 0 && (
        <div
          className={`absolute pointer-events-none z-10 ${buildingAnchorClass}`}
          style={{ transformStyle: "preserve-3d" }}
        >
          <BuildingsCluster
            houses={houses}
            vertical={isHorizontalSide}
            is3D={is3D}
          />
        </div>
      )}

      {/* Mortgaged Stamp */}
      {isMortgaged && (
        <span
          className={`absolute z-10 text-[6.5px] sm:text-[7.5px] font-mono font-bold uppercase px-1 bg-[#1c1917] text-[#fbbf24] rounded-[2px] leading-tight ${
            side === "TOP"
              ? "top-1 right-0.5"
              : side === "LEFT"
                ? "top-0.5 left-1"
                : side === "RIGHT"
                  ? "top-0.5 right-1"
                  : "top-3.5 right-0.5"
          }`}
        >
          Cầm
        </span>
      )}

      {/* Standing 2.5D Stylized Character Figurines — Strictly Separated 2-Layer DOM */}
      {playersHere.length > 0 && (
        <div
          className="absolute inset-0 pointer-events-none z-20"
          style={{ transformStyle: "preserve-3d" }}
        >
          {playersHere.map((player, idx) => {
            const isCurrent = player.id === currentPlayerId;
            const layout = getPawnLayout(
              idx,
              playersHere.length,
              orientation,
              side,
              isCurrent
            );

            return (
              /* LAYER 1: Plain Positioning Wrapper (NO motion, NO rotateX/scaleX) */
              <div
                key={player.id}
                className="absolute pointer-events-none"
                style={{
                  left: `${layout.leftPct}%`,
                  top: `${layout.topPct}%`,
                  zIndex: layout.zIndex,
                  transformStyle: "preserve-3d",
                  transform: is3D
                    ? `translate(-50%, -50%) translateZ(${layout.zOffsetPx}px)`
                    : "translate(-50%, -50%)",
                }}
              >
                {/* LAYER 2: CharacterSprite (owns rotateX(-22deg), scaleX facing, hop & idle bobbing) */}
                <CharacterSprite
                  avatar={player.avatar}
                  color={player.color}
                  name={player.name}
                  mode="board"
                  size={layout.sizePx}
                  position={tile.id}
                  is3D={is3D}
                  isActiveTurn={isCurrent}
                  isMoving={isCurrent && isMovingPhase}
                />
              </div>
            );
          })}
        </div>
      )}
    </button>
  );
};
