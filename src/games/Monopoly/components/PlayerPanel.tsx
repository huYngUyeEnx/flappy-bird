import React, { useState } from "react";
import {
  Buildings,
  CaretDown,
  House,
  Key,
  LockSimple,
  MapPin,
  Prohibit,
  Robot,
  WifiSlash,
} from "@phosphor-icons/react";
import {
  COLOR_GROUPS,
  MAX_HOUSES_PER_PROPERTY,
  TILE_SHORT_NAMES,
} from "../constants";
import { getTileById } from "../engine/gameReducer";
import { GameState, OnlineRoomSlot, Player } from "../types";
import { CharacterSprite } from "./CharacterSprite";

interface PlayerPanelProps {
  state: GameState;
  currentPlayer: Player | null;
  onSelectTile: (tileId: number) => void;
  onlineSlots?: OnlineRoomSlot[];
  localPlayerId?: string | null;
  isOnlineHost?: boolean;
  onConvertPlayerToBot?: (playerId: string) => void;
}

export const PlayerPanel: React.FC<PlayerPanelProps> = ({
  state,
  currentPlayer,
  onSelectTile,
  onlineSlots,
  localPlayerId,
  isOnlineHost = false,
  onConvertPlayerToBot,
}) => {
  const isCompactMode = state.players.length > 4;
  const [expandedPlayerIds, setExpandedPlayerIds] = useState<
    Record<string, boolean>
  >({});

  const toggleExpandPlayer = (playerId: string) => {
    setExpandedPlayerIds((prev) => ({
      ...prev,
      [playerId]: !prev[playerId],
    }));
  };

  return (
    <div className="flex flex-col gap-2 w-full">
      <div className="flex items-center justify-between px-1">
        <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-400 font-semibold">
          Người chơi
        </span>
        <span className="text-[11px] font-mono text-zinc-500">
          {state.players.filter((p) => !p.isBankrupt).length}/
          {state.players.length} còn lại
        </span>
      </div>

      <div
        className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 ${
          isCompactMode
            ? "gap-2 lg:max-h-[calc(100dvh-230px)] lg:overflow-y-auto lg:pr-1"
            : "gap-2.5"
        }`}
      >
        {state.players.map((player) => {
          const isTurn =
            currentPlayer?.id === player.id && !player.isBankrupt;
          const ownedEntries = Object.entries(state.properties)
            .filter(([, prop]) => prop.ownerId === player.id)
            .map(([key, prop]) => ({
              tileId: Number(key),
              tile: getTileById(Number(key)),
              prop,
            }))
            .sort((a, b) => a.tileId - b.tileId);

          const currentTile = getTileById(player.position);
          const matchingSlot = onlineSlots?.find((s) => s.id === player.id);
          const isDisconnected =
            matchingSlot !== undefined &&
            !matchingSlot.connected &&
            !player.isBot &&
            !player.isBankrupt;
          const isLocalPlayer =
            localPlayerId !== null &&
            localPlayerId !== undefined &&
            player.id === localPlayerId;
          const isExpanded = Boolean(expandedPlayerIds[player.id]);
          const showPropertyChips =
            ownedEntries.length > 0 &&
            !player.isBankrupt &&
            (!isCompactMode || isExpanded);

          return (
            <div
              key={player.id}
              style={
                isTurn
                  ? {
                      borderColor: player.color,
                      boxShadow: `0 0 0 1px ${player.color}66, 0 10px 22px -8px rgba(0,0,0,0.6)`,
                    }
                  : undefined
              }
              className={`rounded-2xl border transition-all backdrop-blur-md ${
                isCompactMode ? "p-2.5" : "p-3"
              } ${
                player.isBankrupt
                  ? "bg-[#14161d]/70 border-white/5 opacity-45"
                  : isTurn
                    ? "bg-[#1e222d]/95"
                    : "bg-[#171a22]/90 border-white/10"
              }`}
            >
              {/* HUD Card Top Row */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {/* Stylized Character Portrait Badge */}
                  <div
                    className={`rounded-xl flex items-center justify-center shrink-0 border border-black/20 overflow-hidden ${
                      isCompactMode ? "w-8 h-9" : "w-10 h-11"
                    }`}
                    style={{
                      backgroundColor: player.isBankrupt
                        ? "#27272a"
                        : "#f4f0e6",
                      boxShadow: player.isBankrupt
                        ? "none"
                        : `inset 0 -3px 0 ${player.color}`,
                    }}
                  >
                    <CharacterSprite
                      avatar={player.avatar}
                      color={player.isBankrupt ? "#52525b" : player.color}
                      mode="portrait"
                      size={isCompactMode ? 22 : 28}
                    />
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span
                        className={`font-bold truncate ${
                          isCompactMode ? "text-xs" : "text-sm"
                        } ${
                          player.isBankrupt
                            ? "text-zinc-500 line-through"
                            : "text-[#faf7ef]"
                        }`}
                      >
                        {player.name}
                      </span>
                      {player.isBot && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-mono text-zinc-300 shrink-0">
                          <Robot size={9} weight="bold" />
                          BOT
                        </span>
                      )}
                      {isLocalPlayer && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[9px] font-mono font-bold shrink-0">
                          Bạn
                        </span>
                      )}
                      {isTurn && (
                        <span
                          className="text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded text-white shrink-0"
                          style={{ backgroundColor: player.color }}
                        >
                          Lượt
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 text-[10.5px] font-mono text-zinc-400 truncate mt-0.5">
                      <MapPin size={10} className="shrink-0 text-zinc-500" />
                      <span className="truncate">
                        {TILE_SHORT_NAMES[currentTile.id] ?? currentTile.name}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Big Tabular Cash Figure */}
                <div className="text-right shrink-0">
                  <div
                    className={`font-mono font-extrabold tabular-nums leading-none ${
                      isCompactMode ? "text-base" : "text-lg"
                    } ${
                      player.isBankrupt
                        ? "text-zinc-600"
                        : player.money < 0
                          ? "text-rose-400"
                          : "text-[#f4f0e6]"
                    }`}
                  >
                    ${player.money.toLocaleString()}
                  </div>

                  {isCompactMode && ownedEntries.length > 0 && !player.isBankrupt ? (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => toggleExpandPlayer(player.id)}
                      className="inline-flex items-center gap-0.5 text-[10px] font-mono text-zinc-400 hover:text-[#f4f0e6] mt-1 transition-colors"
                    >
                      <span>{ownedEntries.length} ô đất</span>
                      <CaretDown
                        size={10}
                        weight="bold"
                        className={`transition-transform duration-150 ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                  ) : (
                    <div className="text-[10px] font-mono text-zinc-500 mt-1">
                      {ownedEntries.length} ô đất
                    </div>
                  )}
                </div>
              </div>

              {/* Status Pills */}
              {(player.inJail ||
                player.getOutOfJailCards > 0 ||
                player.isBankrupt ||
                isDisconnected) && (
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {player.isBankrupt && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-950/70 border border-rose-800/70 text-[10px] font-mono font-semibold text-rose-300">
                      <Prohibit size={11} weight="bold" />
                      Phá sản
                    </span>
                  )}
                  {isDisconnected && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-950/75 border border-rose-700/70 text-[10px] font-mono font-semibold text-rose-200">
                      <WifiSlash size={11} weight="bold" />
                      Mất kết nối
                    </span>
                  )}
                  {isDisconnected && isOnlineHost && onConvertPlayerToBot && (
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onConvertPlayerToBot(player.id)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#d49e1c] hover:bg-[#e0aa28] text-[#1c1917] text-[10px] font-mono font-extrabold transition-colors"
                    >
                      <Robot size={11} weight="bold" />
                      <span>Chuyển sang Bot</span>
                    </button>
                  )}
                  {player.inJail && !player.isBankrupt && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-950/70 border border-amber-700/70 text-[10px] font-mono font-semibold text-amber-300">
                      <LockSimple size={11} weight="bold" />
                      Nhà tù ({player.jailTurns}/3)
                    </span>
                  )}
                  {player.getOutOfJailCards > 0 && !player.isBankrupt && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/5 border border-white/15 text-[10px] font-mono font-semibold text-amber-200">
                      <Key size={11} weight="bold" className="text-[#d49e1c]" />
                      Miễn tù ×{player.getOutOfJailCards}
                    </span>
                  )}
                </div>
              )}

              {/* Property Deed Swatches (Always shown <=4 players; expandable on click when >4 players) */}
              {showPropertyChips && (
                <div className="flex flex-wrap gap-1 mt-2 pt-2 border-t border-white/10">
                  {ownedEntries.map(({ tileId, tile, prop }) => {
                    const hex = tile.colorGroup
                      ? COLOR_GROUPS[tile.colorGroup].hex
                      : tile.type === "RAILROAD"
                        ? "#57534e"
                        : "#78716c";
                    return (
                      <button
                        key={tileId}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onSelectTile(tileId)}
                        title={`${tile.name}${prop.isMortgaged ? " (Đang cầm cố)" : ""}`}
                        className={`px-1.5 py-0.5 rounded-md text-[9.5px] font-mono flex items-center gap-1 border transition-colors ${
                          prop.isMortgaged
                            ? "bg-black/30 border-white/5 text-zinc-500 line-through"
                            : "bg-white/5 border-white/10 text-zinc-200 hover:bg-white/15"
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-sm shrink-0"
                          style={{
                            backgroundColor: hex,
                            opacity: prop.isMortgaged ? 0.35 : 1,
                          }}
                        />
                        <span className="max-w-[74px] truncate">
                          {TILE_SHORT_NAMES[tileId] ?? tile.name}
                        </span>
                        {prop.houses === MAX_HOUSES_PER_PROPERTY ? (
                          <Buildings
                            size={10}
                            weight="fill"
                            className="text-rose-400 shrink-0"
                          />
                        ) : prop.houses > 0 ? (
                          <span className="inline-flex items-center text-emerald-400 shrink-0">
                            <House size={9} weight="fill" />
                            {prop.houses}
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
