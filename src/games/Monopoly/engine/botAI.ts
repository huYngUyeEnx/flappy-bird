import { BOARD_TILES } from "../constants";
import { GameAction, GameState, Player } from "../types";
import {
  canBuildHouse,
  canMortgageProperty,
  canSellHouse,
  canUnmortgageProperty,
  getTileById,
  getUnmortgageCost,
} from "./gameReducer";

function getBotCashReserve(state: GameState): number {
  return Math.max(200, Math.round(state.settings.startingMoney * 0.2));
}

function getBotUnmortgageReserve(state: GameState): number {
  return Math.round(getBotCashReserve(state) * 1.5);
}

function findBestHouseToBuild(state: GameState, bot: Player): number | null {
  const reserve = getBotCashReserve(state);
  const buildableTileIds: number[] = [];

  for (const tile of BOARD_TILES) {
    if (
      tile.type === "PROPERTY" &&
      tile.houseCost !== undefined &&
      bot.money - tile.houseCost >= reserve &&
      canBuildHouse(state, bot.id, tile.id)
    ) {
      buildableTileIds.push(tile.id);
    }
  }

  if (buildableTileIds.length === 0) return null;

  // Prefer higher-rent / higher-value color groups first for better ROI
  buildableTileIds.sort((a, b) => {
    const tileA = getTileById(a);
    const tileB = getTileById(b);
    return (tileB.price ?? 0) - (tileA.price ?? 0);
  });

  return buildableTileIds[0];
}

function findPropertyToUnmortgage(state: GameState, bot: Player): number | null {
  const unmortgageReserve = getBotUnmortgageReserve(state);
  const candidates: number[] = [];

  for (const [key, prop] of Object.entries(state.properties)) {
    const tileId = Number(key);
    if (prop.ownerId !== bot.id || !prop.isMortgaged) continue;

    const tile = getTileById(tileId);
    const cost = getUnmortgageCost(tile);
    if (
      bot.money - cost >= unmortgageReserve &&
      canUnmortgageProperty(state, bot.id, tileId)
    ) {
      candidates.push(tileId);
    }
  }

  if (candidates.length === 0) return null;

  // Unmortgage highest-value property first
  candidates.sort((a, b) => {
    const tileA = getTileById(a);
    const tileB = getTileById(b);
    return (tileB.price ?? 0) - (tileA.price ?? 0);
  });

  return candidates[0];
}

function findCheapestPropertyToMortgage(
  state: GameState,
  bot: Player
): number | null {
  const mortgageable: number[] = [];

  for (const [key, prop] of Object.entries(state.properties)) {
    const tileId = Number(key);
    if (prop.ownerId !== bot.id) continue;
    if (canMortgageProperty(state, bot.id, tileId)) {
      mortgageable.push(tileId);
    }
  }

  if (mortgageable.length === 0) return null;

  // Sort by cheapest property price ascending
  mortgageable.sort((a, b) => {
    const tileA = getTileById(a);
    const tileB = getTileById(b);
    const priceDiff = (tileA.price ?? 0) - (tileB.price ?? 0);
    return priceDiff !== 0 ? priceDiff : a - b;
  });

  return mortgageable[0];
}

function findCheapestHouseToSell(state: GameState, bot: Player): number | null {
  const sellable: number[] = [];

  for (const [key, prop] of Object.entries(state.properties)) {
    const tileId = Number(key);
    if (prop.ownerId !== bot.id) continue;
    if (canSellHouse(state, bot.id, tileId)) {
      sellable.push(tileId);
    }
  }

  if (sellable.length === 0) return null;

  // Sell from cheapest property group first
  sellable.sort((a, b) => {
    const tileA = getTileById(a);
    const tileB = getTileById(b);
    const costDiff = (tileA.houseCost ?? 0) - (tileB.houseCost ?? 0);
    if (costDiff !== 0) return costDiff;
    const priceDiff = (tileA.price ?? 0) - (tileB.price ?? 0);
    return priceDiff !== 0 ? priceDiff : a - b;
  });

  return sellable[0];
}

/**
 * Pure decision function for Bot players.
 * Returns the next GameAction to dispatch, or null if no Bot decision is needed.
 */
export function getBotDecision(state: GameState): GameAction | null {
  const bot = state.players[state.currentPlayerIndex];
  if (!bot || !bot.isBot || bot.isBankrupt) {
    return null;
  }

  const reserve = getBotCashReserve(state);

  switch (state.phase) {
    case "PRE_ROLL": {
      // 1. Handle Jail decisions first
      if (bot.inJail) {
        if (bot.getOutOfJailCards > 0) {
          return { type: "USE_JAIL_CARD" };
        }
        if (bot.money - state.settings.jailBail >= reserve) {
          return { type: "PAY_JAIL_FINE" };
        }
        return { type: "START_ROLL" };
      }

      // 2. Build houses if bot is eligible and keeps dynamic reserve
      const buildTileId = findBestHouseToBuild(state, bot);
      if (buildTileId !== null) {
        return { type: "BUILD_HOUSE", payload: { tileId: buildTileId } };
      }

      // 3. Unmortgage properties if bot has plenty of surplus cash
      const unmortgageTileId = findPropertyToUnmortgage(state, bot);
      if (unmortgageTileId !== null) {
        return {
          type: "UNMORTGAGE_PROPERTY",
          payload: { tileId: unmortgageTileId },
        };
      }

      // 4. Roll dice
      if (!state.hasRolledThisTurn || state.canRollAgain) {
        return { type: "START_ROLL" };
      }

      return null;
    }

    case "ACTION_REQUIRED": {
      // 1. Buy or skip unowned property (keep dynamic cash reserve after purchase)
      if (state.pendingAction?.type === "BUY_OR_SKIP") {
        if (bot.money - state.pendingAction.price >= reserve) {
          return { type: "BUY_PROPERTY" };
        }
        return { type: "SKIP_BUY" };
      }

      // 2. Build houses before ending turn if eligible
      const buildTileId = findBestHouseToBuild(state, bot);
      if (buildTileId !== null) {
        return { type: "BUILD_HOUSE", payload: { tileId: buildTileId } };
      }

      // 3. Unmortgage if surplus cash allows
      const unmortgageTileId = findPropertyToUnmortgage(state, bot);
      if (unmortgageTileId !== null) {
        return {
          type: "UNMORTGAGE_PROPERTY",
          payload: { tileId: unmortgageTileId },
        };
      }

      // 4. End turn
      return { type: "END_TURN" };
    }

    case "DEBT_RESOLUTION": {
      // 1. Mortgage the cheapest unmortgaged property first
      const mortgageTileId = findCheapestPropertyToMortgage(state, bot);
      if (mortgageTileId !== null) {
        return {
          type: "MORTGAGE_PROPERTY",
          payload: { tileId: mortgageTileId },
        };
      }

      // 2. If all remaining properties have houses, sell the cheapest house
      const sellHouseTileId = findCheapestHouseToSell(state, bot);
      if (sellHouseTileId !== null) {
        return { type: "SELL_HOUSE", payload: { tileId: sellHouseTileId } };
      }

      // 3. No assets left to liquidate -> declare bankruptcy
      return { type: "DECLARE_BANKRUPTCY" };
    }

    case "LOBBY":
    case "ROLLING":
    case "MOVING":
    case "GAME_OVER":
    default:
      return null;
  }
}
