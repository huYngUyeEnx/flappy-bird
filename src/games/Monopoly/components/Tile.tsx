import React from "react";
import { motion } from "motion/react";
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

function getBoardSide(tileId: number): BoardSide {
  if (tileId === 0 || tileId === 10 || tileId === 20 || tileId === 30) {
    return "CORNER";
  }
  if (tileId >= 1 && tileId <= 9) return "BOTTOM";
  if (tileId >= 11 && tileId <= 19) return "LEFT";
  if (tileId >= 21 && tileId <= 29) return "TOP";
  return "RIGHT";
}

/** Returns non-overlapping (x%, y%) offsets when 1..4 players share a tile */
function getTokenOffset(
  index: number,
  total: number,
  isHorizontalSide: boolean
): { x: string; y: string } {
  if (total <= 1) return { x: "0%", y: "0%" };
  if (total === 2) {
    return isHorizontalSide
      ? index === 0
        ? { x: "-24%", y: "2%" }
        : { x: "24%", y: "-4%" }
      : index === 0
        ? { x: "-24%", y: "6%" }
        : { x: "24%", y: "-6%" };
  }
  if (total === 3) {
    const map = [
      { x: "-26%", y: "10%" },
      { x: "26%", y: "10%" },
      { x: "0%", y: "-16%" },
    ];
    return map[index] ?? { x: "0%", y: "0%" };
  }
  const map = [
    { x: "-24%", y: "-14%" },
    { x: "24%", y: "-14%" },
    { x: "-24%", y: "14%" },
    { x: "24%", y: "14%" },
  ];
  return map[index % 4];
}

function renderTileGlyph(tile: TileData, isCorner: boolean) {
  const cornerSize = 20;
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
  const isCorner = side === "CORNER";
  const isHorizontalSide = side === "LEFT" || side === "RIGHT";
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

  // Responsive figurine scale tuned to 1.55fr corners & wider side tiles
  const spriteSize = isCorner
    ? playersHere.length > 2
      ? 26
      : 34
    : playersHere.length > 2
      ? 24
      : 31;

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
              ? "gap-1 px-1 py-1.5 sm:px-2 sm:py-2"
              : isHorizontalSide
                ? "gap-0.5 px-1 py-0.5 sm:px-1.5"
                : "justify-between px-0.5 py-1 sm:px-1 sm:py-1.5"
          }`}
        >
          {renderTileGlyph(tile, isCorner)}

          <span
            className={`text-center leading-[1.12] tracking-tight w-full ${
              isMortgaged
                ? "text-[#78716c] line-through font-medium"
                : "text-[#1c1917]"
            } ${
              isCorner
                ? "text-[9px] sm:text-[11px] lg:text-[12px] font-extrabold uppercase tracking-wide"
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
              className={`text-[7.5px] sm:text-[9px] lg:text-[10px] font-mono font-extrabold tracking-tight leading-none ${cornerSubtext.className}`}
            >
              {cornerSubtext.text}
            </span>
          ) : null}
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

      {/* Standing 2.5D Stylized Character Figurines */}
      {playersHere.length > 0 && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none z-20"
          style={{ transformStyle: "preserve-3d" }}
        >
          {playersHere.map((player, idx) => {
            const offset = getTokenOffset(
              idx,
              playersHere.length,
              isHorizontalSide
            );
            const isCurrent = player.id === currentPlayerId;
            return (
              <motion.div
                key={player.id}
                layoutId={`monopoly-character-${player.id}`}
                transition={{
                  type: "spring",
                  stiffness: 420,
                  damping: 32,
                }}
                className="absolute"
                style={{
                  transform: `translate(${offset.x}, ${offset.y})`,
                  transformStyle: "preserve-3d",
                  zIndex: isCurrent ? 30 : 20 + idx,
                }}
              >
                <CharacterSprite
                  avatar={player.avatar}
                  color={player.color}
                  name={player.name}
                  mode="board"
                  size={spriteSize}
                  position={tile.id}
                  is3D={is3D}
                  isActiveTurn={isCurrent}
                  isMoving={isCurrent && isMovingPhase}
                />
              </motion.div>
            );
          })}
        </div>
      )}
    </button>
  );
};
