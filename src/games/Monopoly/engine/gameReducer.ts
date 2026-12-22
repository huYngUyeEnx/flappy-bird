import {
  BOARD_SIZE,
  BOARD_TILES,
  CHANCE_CARDS,
  COLOR_GROUP_TILES,
  COMMUNITY_CHEST_CARDS,
  DEFAULT_GAME_SETTINGS,
  JAIL_TILE_ID,
  MAX_DOUBLES_BEFORE_JAIL,
  MAX_HOUSES_PER_PROPERTY,
  MAX_JAIL_TURNS,
  MAX_LOGS,
  MAX_PLAYERS,
  MIN_PLAYERS,
  RAILROAD_TILE_IDS,
  UNMORTGAGE_RATE,
  UTILITY_TILE_IDS,
} from "../constants";
import {
  Card,
  ColorGroup,
  GameAction,
  GameLogEntry,
  GameLogType,
  GameSettings,
  GameState,
  Player,
  PropertyState,
  Tile,
} from "../types";

// ============================================================================
// Pure Helper Functions (also exported for UI & Bot AI)
// ============================================================================

export function createInitialGameState(
  settings: GameSettings = DEFAULT_GAME_SETTINGS
): GameState {
  return {
    phase: "LOBBY",
    settings: { ...settings },
    freeParkingPool: 0,
    players: [],
    currentPlayerIndex: 0,
    properties: {},
    dice: [1, 1],
    doublesCount: 0,
    hasRolledThisTurn: false,
    canRollAgain: false,
    turnNumber: 1,
    winnerId: null,
    pendingAction: null,
    lastDrawnCard: null,
    chanceDeckOrder: CHANCE_CARDS.map((_, idx) => idx),
    chanceDeckIndex: 0,
    communityDeckOrder: COMMUNITY_CHEST_CARDS.map((_, idx) => idx),
    communityDeckIndex: 0,
    debtCreditorId: null,
    logs: [],
    nextLogId: 1,
  };
}

export function getTileById(tileId: number): Tile {
  const normalized = ((tileId % BOARD_SIZE) + BOARD_SIZE) % BOARD_SIZE;
  return BOARD_TILES[normalized];
}

export function getUnmortgageCost(tile: Tile): number {
  return Math.ceil((tile.price ?? 0) * UNMORTGAGE_RATE);
}

export function hasCompleteColorGroup(
  properties: Record<number, PropertyState>,
  playerId: string,
  colorGroup: ColorGroup
): boolean {
  const groupTileIds = COLOR_GROUP_TILES[colorGroup];
  return groupTileIds.every((id) => properties[id]?.ownerId === playerId);
}

export function calculateRent(
  state: GameState,
  tileId: number,
  diceTotal: number
): number {
  const tile = getTileById(tileId);
  const prop = state.properties[tileId];
  if (!prop || prop.isMortgaged) return 0;

  const owner = state.players.find((p) => p.id === prop.ownerId);
  if (!owner || owner.isBankrupt) return 0;

  let baseRent = 0;

  if (tile.type === "PROPERTY" && tile.rent && tile.colorGroup) {
    if (prop.houses === 0) {
      const hasMonopoly = hasCompleteColorGroup(
        state.properties,
        prop.ownerId,
        tile.colorGroup
      );
      baseRent = hasMonopoly ? tile.rent[0] * 2 : tile.rent[0];
    } else {
      const tier = Math.min(prop.houses, MAX_HOUSES_PER_PROPERTY);
      baseRent = tile.rent[tier];
    }
  } else if (tile.type === "RAILROAD") {
    const ownedRailroads = RAILROAD_TILE_IDS.filter(
      (id) => state.properties[id]?.ownerId === prop.ownerId
    ).length;
    baseRent = ownedRailroads > 0 ? 25 * Math.pow(2, ownedRailroads - 1) : 0;
  } else if (tile.type === "UTILITY") {
    const ownedUtilities = UTILITY_TILE_IDS.filter(
      (id) => state.properties[id]?.ownerId === prop.ownerId
    ).length;
    baseRent =
      ownedUtilities > 0 ? (ownedUtilities >= 2 ? 10 : 4) * diceTotal : 0;
  }

  return Math.round(baseRent * state.settings.rentMultiplier);
}

export function canBuildHouse(
  state: GameState,
  playerId: string,
  tileId: number
): boolean {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.isBankrupt) return false;

  const tile = getTileById(tileId);
  if (tile.type !== "PROPERTY" || !tile.colorGroup || !tile.houseCost) {
    return false;
  }

  const prop = state.properties[tileId];
  if (!prop || prop.ownerId !== playerId || prop.isMortgaged) return false;
  if (prop.houses >= MAX_HOUSES_PER_PROPERTY) return false;
  if (player.money < tile.houseCost) return false;

  const groupTileIds = COLOR_GROUP_TILES[tile.colorGroup];

  if (!state.settings.buildWithoutMonopoly) {
    if (!hasCompleteColorGroup(state.properties, playerId, tile.colorGroup)) {
      return false;
    }

    // No property in the color group may be mortgaged when building
    for (const id of groupTileIds) {
      if (state.properties[id]?.isMortgaged) return false;
    }

    // Even-building rule across the complete color group
    const minHouses = Math.min(
      ...groupTileIds.map((id) => state.properties[id]?.houses ?? 0)
    );
    return prop.houses === minHouses;
  }

  // Build without monopoly mode: enforce even building across player's unmortgaged tiles in this group
  const ownedUnmortgagedIds = groupTileIds.filter((id) => {
    const p = state.properties[id];
    return p?.ownerId === playerId && !p.isMortgaged;
  });
  if (ownedUnmortgagedIds.length === 0) return false;

  const minOwnedHouses = Math.min(
    ...ownedUnmortgagedIds.map((id) => state.properties[id]?.houses ?? 0)
  );
  return prop.houses === minOwnedHouses;
}

export function canSellHouse(
  state: GameState,
  playerId: string,
  tileId: number
): boolean {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.isBankrupt) return false;

  const tile = getTileById(tileId);
  if (tile.type !== "PROPERTY" || !tile.colorGroup || !tile.houseCost) {
    return false;
  }

  const prop = state.properties[tileId];
  if (!prop || prop.ownerId !== playerId || prop.houses <= 0) return false;

  // Even-selling rule across properties owned by this player in the color group
  const groupTileIds = COLOR_GROUP_TILES[tile.colorGroup].filter(
    (id) => state.properties[id]?.ownerId === playerId
  );
  const maxHouses = Math.max(
    ...groupTileIds.map((id) => state.properties[id]?.houses ?? 0)
  );
  return prop.houses === maxHouses;
}

export function canMortgageProperty(
  state: GameState,
  playerId: string,
  tileId: number
): boolean {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.isBankrupt) return false;

  const tile = getTileById(tileId);
  const prop = state.properties[tileId];
  if (!prop || prop.ownerId !== playerId || prop.isMortgaged) return false;

  if (tile.type === "PROPERTY" && tile.colorGroup) {
    const groupTileIds = COLOR_GROUP_TILES[tile.colorGroup];
    const anyHousesInOwnedGroup = groupTileIds.some((id) => {
      const p = state.properties[id];
      return p?.ownerId === playerId && p.houses > 0;
    });
    if (anyHousesInOwnedGroup) return false;
  }

  return true;
}

export function canUnmortgageProperty(
  state: GameState,
  playerId: string,
  tileId: number
): boolean {
  const player = state.players.find((p) => p.id === playerId);
  if (!player || player.isBankrupt) return false;

  const tile = getTileById(tileId);
  const prop = state.properties[tileId];
  if (!prop || prop.ownerId !== playerId || !prop.isMortgaged) return false;

  return player.money >= getUnmortgageCost(tile);
}

// ============================================================================
// Internal Immutable State Helpers
// ============================================================================

function appendLog(
  state: GameState,
  playerId: string | null,
  message: string,
  type: GameLogType
): GameState {
  const entry: GameLogEntry = {
    id: state.nextLogId,
    turn: state.turnNumber,
    playerId,
    message,
    type,
  };
  const nextLogs = [...state.logs, entry];
  return {
    ...state,
    logs: nextLogs.length > MAX_LOGS ? nextLogs.slice(-MAX_LOGS) : nextLogs,
    nextLogId: state.nextLogId + 1,
  };
}

function updatePlayer(
  state: GameState,
  playerId: string,
  updater: (player: Player) => Player
): GameState {
  return {
    ...state,
    players: state.players.map((p) => (p.id === playerId ? updater(p) : p)),
  };
}

function getCurrentPlayer(state: GameState): Player | undefined {
  return state.players[state.currentPlayerIndex];
}

function getPostResolutionPhase(
  state: GameState,
  player: Player
): GameState["phase"] {
  if (player.money < 0) {
    return "DEBT_RESOLUTION";
  }
  if (state.canRollAgain && !player.inJail) {
    return "PRE_ROLL";
  }
  return "ACTION_REQUIRED";
}

function getNextActivePlayerIndex(
  players: Player[],
  currentIndex: number
): number {
  const count = players.length;
  for (let offset = 1; offset <= count; offset++) {
    const candidateIndex = (currentIndex + offset) % count;
    if (!players[candidateIndex].isBankrupt) {
      return candidateIndex;
    }
  }
  return currentIndex;
}

function sendPlayerToJail(
  state: GameState,
  playerId: string,
  reason: string
): GameState {
  let nextState = updatePlayer(state, playerId, (p) => ({
    ...p,
    position: JAIL_TILE_ID,
    inJail: true,
    jailTurns: 0,
  }));

  nextState = {
    ...nextState,
    doublesCount: 0,
    canRollAgain: false,
    pendingAction: null,
  };

  nextState = appendLog(nextState, playerId, reason, "JAIL");
  const updatedPlayer = nextState.players.find((p) => p.id === playerId);
  return {
    ...nextState,
    phase:
      updatedPlayer && updatedPlayer.money < 0
        ? "DEBT_RESOLUTION"
        : "ACTION_REQUIRED",
  };
}

function applyCardEffect(
  state: GameState,
  playerId: string,
  card: Card,
  depth: number
): GameState {
  let nextState: GameState = {
    ...state,
    lastDrawnCard: card,
  };

  const currentPlayer = nextState.players.find((p) => p.id === playerId);
  if (!currentPlayer) return nextState;

  nextState = appendLog(
    nextState,
    playerId,
    `${currentPlayer.name} rút thẻ ${
      card.deck === "CHANCE" ? "Cơ Hội" : "Khí Vận"
    }: "${card.title}" — ${card.description}`,
    "CARD"
  );

  const effect = card.effect;

  switch (effect.type) {
    case "ADD_MONEY": {
      nextState = updatePlayer(nextState, playerId, (p) => ({
        ...p,
        money: p.money + effect.amount,
      }));
      const updated = nextState.players.find((p) => p.id === playerId)!;
      return {
        ...nextState,
        phase: getPostResolutionPhase(nextState, updated),
      };
    }

    case "PAY_MONEY": {
      nextState = updatePlayer(nextState, playerId, (p) => ({
        ...p,
        money: p.money - effect.amount,
      }));
      if (nextState.settings.freeParkingJackpot && effect.amount > 0) {
        nextState = {
          ...nextState,
          freeParkingPool: nextState.freeParkingPool + effect.amount,
        };
      }
      const updated = nextState.players.find((p) => p.id === playerId)!;
      return {
        ...nextState,
        debtCreditorId: updated.money < 0 ? null : nextState.debtCreditorId,
        phase: getPostResolutionPhase(nextState, updated),
      };
    }

    case "GET_OUT_OF_JAIL_FREE": {
      nextState = updatePlayer(nextState, playerId, (p) => ({
        ...p,
        getOutOfJailCards: p.getOutOfJailCards + 1,
      }));
      const updated = nextState.players.find((p) => p.id === playerId)!;
      return {
        ...nextState,
        phase: getPostResolutionPhase(nextState, updated),
      };
    }

    case "GO_TO_JAIL": {
      return sendPlayerToJail(
        nextState,
        playerId,
        `${currentPlayer.name} bị đưa thẳng vào Nhà Tù từ thẻ bài.`
      );
    }

    case "MOVE_TO": {
      const landedExactlyOnGo = effect.targetTileId === 0;
      const passedGo =
        effect.collectGoIfPassed &&
        (landedExactlyOnGo || effect.targetTileId < currentPlayer.position);
      const goReward =
        landedExactlyOnGo && nextState.settings.doubleGoOnLand
          ? nextState.settings.goSalary * 2
          : nextState.settings.goSalary;

      nextState = updatePlayer(nextState, playerId, (p) => ({
        ...p,
        position: effect.targetTileId,
        money: passedGo ? p.money + goReward : p.money,
      }));

      if (passedGo) {
        nextState = appendLog(
          nextState,
          playerId,
          landedExactlyOnGo && nextState.settings.doubleGoOnLand
            ? `${currentPlayer.name} đáp trúng Xuất Phát và nhận ×2 ($${goReward})!`
            : `${currentPlayer.name} đi qua Xuất Phát và nhận $${goReward}.`,
          "INFO"
        );
      }

      return resolveLandingTile(nextState, depth + 1);
    }

    case "MOVE_BACK": {
      const newPosition =
        (currentPlayer.position - effect.spaces + BOARD_SIZE) % BOARD_SIZE;
      nextState = updatePlayer(nextState, playerId, (p) => ({
        ...p,
        position: newPosition,
      }));
      return resolveLandingTile(nextState, depth + 1);
    }

    case "MOVE_TO_NEAREST": {
      const candidates =
        effect.tileType === "RAILROAD" ? RAILROAD_TILE_IDS : UTILITY_TILE_IDS;
      const ahead = candidates.find((id) => id > currentPlayer.position);
      const targetTileId = ahead !== undefined ? ahead : candidates[0];
      const passedGo = targetTileId < currentPlayer.position;
      const goReward = nextState.settings.goSalary;

      nextState = updatePlayer(nextState, playerId, (p) => ({
        ...p,
        position: targetTileId,
        money: passedGo ? p.money + goReward : p.money,
      }));

      if (passedGo) {
        nextState = appendLog(
          nextState,
          playerId,
          `${currentPlayer.name} đi qua Xuất Phát và nhận $${goReward}.`,
          "INFO"
        );
      }

      return resolveLandingTile(nextState, depth + 1);
    }

    case "PAY_EACH_PLAYER": {
      const others = nextState.players.filter(
        (p) => p.id !== playerId && !p.isBankrupt
      );
      const totalPaid = others.length * effect.amount;
      nextState = {
        ...nextState,
        players: nextState.players.map((p) => {
          if (p.isBankrupt) return p;
          if (p.id === playerId) {
            return { ...p, money: p.money - totalPaid };
          }
          return { ...p, money: p.money + effect.amount };
        }),
      };
      const updated = nextState.players.find((p) => p.id === playerId)!;
      return {
        ...nextState,
        debtCreditorId: updated.money < 0 ? null : nextState.debtCreditorId,
        phase: getPostResolutionPhase(nextState, updated),
      };
    }

    case "COLLECT_FROM_EACH_PLAYER": {
      let totalCollected = 0;
      const updatedPlayers = nextState.players.map((p) => {
        if (p.isBankrupt || p.id === playerId) return p;
        const paid = Math.min(Math.max(p.money, 0), effect.amount);
        totalCollected += paid;
        return { ...p, money: p.money - paid };
      });
      nextState = {
        ...nextState,
        players: updatedPlayers.map((p) =>
          p.id === playerId ? { ...p, money: p.money + totalCollected } : p
        ),
      };
      const updated = nextState.players.find((p) => p.id === playerId)!;
      return {
        ...nextState,
        phase: getPostResolutionPhase(nextState, updated),
      };
    }

    case "REPAIRS": {
      let housesCount = 0;
      let hotelsCount = 0;
      for (const prop of Object.values(nextState.properties)) {
        if (prop.ownerId === playerId) {
          if (prop.houses === MAX_HOUSES_PER_PROPERTY) {
            hotelsCount += 1;
          } else if (prop.houses > 0) {
            housesCount += prop.houses;
          }
        }
      }
      const totalRepairCost =
        housesCount * effect.perHouse + hotelsCount * effect.perHotel;
      nextState = updatePlayer(nextState, playerId, (p) => ({
        ...p,
        money: p.money - totalRepairCost,
      }));
      if (totalRepairCost > 0) {
        if (nextState.settings.freeParkingJackpot) {
          nextState = {
            ...nextState,
            freeParkingPool: nextState.freeParkingPool + totalRepairCost,
          };
        }
        nextState = appendLog(
          nextState,
          playerId,
          `${currentPlayer.name} trả $${totalRepairCost} phí bảo trì (${housesCount} nhà, ${hotelsCount} khách sạn).`,
          "CARD"
        );
      }
      const updated = nextState.players.find((p) => p.id === playerId)!;
      return {
        ...nextState,
        debtCreditorId: updated.money < 0 ? null : nextState.debtCreditorId,
        phase: getPostResolutionPhase(nextState, updated),
      };
    }
  }
}

function resolveLandingTile(state: GameState, depth = 0): GameState {
  const player = getCurrentPlayer(state);
  if (!player || player.isBankrupt) return state;

  // Guard against accidental infinite card recursion
  if (depth > 3) {
    return {
      ...state,
      phase: getPostResolutionPhase(state, player),
    };
  }

  const tile = getTileById(player.position);

  switch (tile.type) {
    case "GO":
    case "JAIL": {
      return {
        ...state,
        pendingAction: null,
        phase: getPostResolutionPhase(state, player),
      };
    }

    case "FREE_PARKING": {
      if (state.settings.freeParkingJackpot && state.freeParkingPool > 0) {
        const jackpot = state.freeParkingPool;
        let nextState = updatePlayer(state, player.id, (p) => ({
          ...p,
          money: p.money + jackpot,
        }));
        nextState = {
          ...nextState,
          freeParkingPool: 0,
          pendingAction: null,
        };
        nextState = appendLog(
          nextState,
          player.id,
          `${player.name} đáp trúng Đỗ Xe Miễn Phí và nhận trọn quỹ Jackpot $${jackpot.toLocaleString()}!`,
          "CARD"
        );
        const updated = nextState.players[nextState.currentPlayerIndex];
        return {
          ...nextState,
          phase: getPostResolutionPhase(nextState, updated),
        };
      }
      return {
        ...state,
        pendingAction: null,
        phase: getPostResolutionPhase(state, player),
      };
    }

    case "GO_TO_JAIL": {
      return sendPlayerToJail(
        state,
        player.id,
        `${player.name} dừng tại ô Vào Tù và bị đưa vào Nhà Tù.`
      );
    }

    case "TAX": {
      const taxAmount = tile.taxAmount ?? 0;
      let nextState = updatePlayer(state, player.id, (p) => ({
        ...p,
        money: p.money - taxAmount,
      }));
      if (nextState.settings.freeParkingJackpot && taxAmount > 0) {
        nextState = {
          ...nextState,
          freeParkingPool: nextState.freeParkingPool + taxAmount,
        };
      }
      nextState = appendLog(
        nextState,
        player.id,
        `${player.name} nộp $${taxAmount} tại ô ${tile.name}${
          nextState.settings.freeParkingJackpot ? " (dồn vào quỹ Đỗ Xe)" : ""
        }.`,
        "RENT"
      );
      const updated = nextState.players[nextState.currentPlayerIndex];
      return {
        ...nextState,
        pendingAction: null,
        debtCreditorId: updated.money < 0 ? null : nextState.debtCreditorId,
        phase: getPostResolutionPhase(nextState, updated),
      };
    }

    case "CHANCE": {
      const order = state.chanceDeckOrder;
      const cardIdx = order[state.chanceDeckIndex % order.length];
      const card = CHANCE_CARDS[cardIdx];
      const nextState: GameState = {
        ...state,
        chanceDeckIndex: (state.chanceDeckIndex + 1) % order.length,
        pendingAction: null,
      };
      return applyCardEffect(nextState, player.id, card, depth);
    }

    case "COMMUNITY_CHEST": {
      const order = state.communityDeckOrder;
      const cardIdx = order[state.communityDeckIndex % order.length];
      const card = COMMUNITY_CHEST_CARDS[cardIdx];
      const nextState: GameState = {
        ...state,
        communityDeckIndex: (state.communityDeckIndex + 1) % order.length,
        pendingAction: null,
      };
      return applyCardEffect(nextState, player.id, card, depth);
    }

    case "PROPERTY":
    case "RAILROAD":
    case "UTILITY": {
      const prop = state.properties[tile.id];

      // Unowned property -> offer to buy if player has enough money
      if (!prop) {
        const price = tile.price ?? 0;
        if (player.money >= price && player.money >= 0) {
          return {
            ...state,
            phase: "ACTION_REQUIRED",
            pendingAction: {
              type: "BUY_OR_SKIP",
              tileId: tile.id,
              price,
            },
          };
        }
        return {
          ...state,
          pendingAction: null,
          phase: getPostResolutionPhase(state, player),
        };
      }

      // Owned by current player or mortgaged -> no rent
      if (prop.ownerId === player.id || prop.isMortgaged) {
        return {
          ...state,
          pendingAction: null,
          phase: getPostResolutionPhase(state, player),
        };
      }

      // Owned by another player -> calculate and pay rent
      const diceTotal = state.dice[0] + state.dice[1];
      const rent = calculateRent(state, tile.id, diceTotal);
      if (rent <= 0) {
        return {
          ...state,
          pendingAction: null,
          phase: getPostResolutionPhase(state, player),
        };
      }

      const owner = state.players.find((p) => p.id === prop.ownerId);
      let nextState: GameState = {
        ...state,
        players: state.players.map((p) => {
          if (p.id === player.id) return { ...p, money: p.money - rent };
          if (p.id === prop.ownerId) return { ...p, money: p.money + rent };
          return p;
        }),
      };

      nextState = appendLog(
        nextState,
        player.id,
        `${player.name} trả $${rent} tiền thuê ${tile.name} cho ${
          owner?.name ?? "chủ sở hữu"
        }.`,
        "RENT"
      );

      const updated = nextState.players[nextState.currentPlayerIndex];
      return {
        ...nextState,
        pendingAction: null,
        debtCreditorId:
          updated.money < 0 ? prop.ownerId : nextState.debtCreditorId,
        phase: getPostResolutionPhase(nextState, updated),
      };
    }
  }
}

// ============================================================================
// Pure Main Reducer
// ============================================================================

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "RESET_GAME": {
      return createInitialGameState();
    }

    case "START_GAME": {
      const {
        players: setupPlayers,
        settings: rawSettings,
        chanceDeckOrder,
        communityDeckOrder,
      } = action.payload;
      if (
        setupPlayers.length < MIN_PLAYERS ||
        setupPlayers.length > MAX_PLAYERS
      ) {
        return state;
      }

      const activeSettings: GameSettings = {
        ...DEFAULT_GAME_SETTINGS,
        ...rawSettings,
      };

      const initializedPlayers: Player[] = setupPlayers.map((input) => ({
        id: input.id,
        name: input.name,
        avatar: input.avatar,
        color: input.color,
        money: activeSettings.startingMoney,
        position: 0,
        isBot: input.isBot,
        inJail: false,
        jailTurns: 0,
        getOutOfJailCards: 0,
        isBankrupt: false,
      }));

      const initial: GameState = {
        ...createInitialGameState(activeSettings),
        phase: "PRE_ROLL",
        settings: activeSettings,
        freeParkingPool: 0,
        players: initializedPlayers,
        currentPlayerIndex: 0,
        chanceDeckOrder:
          chanceDeckOrder && chanceDeckOrder.length === CHANCE_CARDS.length
            ? [...chanceDeckOrder]
            : CHANCE_CARDS.map((_, idx) => idx),
        communityDeckOrder:
          communityDeckOrder &&
          communityDeckOrder.length === COMMUNITY_CHEST_CARDS.length
            ? [...communityDeckOrder]
            : COMMUNITY_CHEST_CARDS.map((_, idx) => idx),
      };

      return appendLog(
        initial,
        initializedPlayers[0].id,
        `Trận đấu bắt đầu với ${initializedPlayers.length} người chơi ($${activeSettings.startingMoney.toLocaleString()}). Lượt của ${initializedPlayers[0].name}.`,
        "INFO"
      );
    }

    case "START_ROLL": {
      if (state.phase !== "PRE_ROLL") return state;
      const player = getCurrentPlayer(state);
      if (!player || player.isBankrupt) return state;
      if (state.hasRolledThisTurn && !state.canRollAgain) return state;

      return {
        ...state,
        phase: "ROLLING",
        lastDrawnCard: null,
      };
    }

    case "ROLL_DICE": {
      if (state.phase !== "PRE_ROLL" && state.phase !== "ROLLING") {
        return state;
      }
      const player = getCurrentPlayer(state);
      if (!player || player.isBankrupt) return state;
      if (state.hasRolledThisTurn && !state.canRollAgain) return state;

      const [d1, d2] = action.payload.dice;
      if (d1 < 1 || d1 > 6 || d2 < 1 || d2 > 6) return state;

      const isDoubles = d1 === d2;
      const diceTotal = d1 + d2;

      let nextState: GameState = {
        ...state,
        dice: [d1, d2],
        hasRolledThisTurn: true,
        pendingAction: null,
        lastDrawnCard: null,
      };

      nextState = appendLog(
        nextState,
        player.id,
        `${player.name} tung được ${d1} + ${d2} = ${diceTotal}${
          isDoubles ? " (Đổ đôi!)" : ""
        }.`,
        "ROLL"
      );

      // --- Player is currently in Jail ---
      if (player.inJail) {
        if (isDoubles) {
          const newPos = (JAIL_TILE_ID + diceTotal) % BOARD_SIZE;
          nextState = updatePlayer(nextState, player.id, (p) => ({
            ...p,
            inJail: false,
            jailTurns: 0,
            position: newPos,
          }));
          nextState = appendLog(
            nextState,
            player.id,
            `${player.name} đổ đôi để ra tù và di chuyển tới ${getTileById(newPos).name}.`,
            "JAIL"
          );
          return {
            ...nextState,
            doublesCount: 0,
            canRollAgain: false,
            phase: "MOVING",
          };
        }

        const nextJailTurns = player.jailTurns + 1;
        if (nextJailTurns < MAX_JAIL_TURNS) {
          nextState = updatePlayer(nextState, player.id, (p) => ({
            ...p,
            jailTurns: nextJailTurns,
          }));
          nextState = appendLog(
            nextState,
            player.id,
            `${player.name} không đổ đôi (${nextJailTurns}/${MAX_JAIL_TURNS} lượt trong tù).`,
            "JAIL"
          );
          return {
            ...nextState,
            doublesCount: 0,
            canRollAgain: false,
            phase: "ACTION_REQUIRED",
          };
        }

        // 3rd failed roll -> mandatory bail fine & move
        const jailBail = nextState.settings.jailBail;
        const newPos = (JAIL_TILE_ID + diceTotal) % BOARD_SIZE;
        nextState = updatePlayer(nextState, player.id, (p) => ({
          ...p,
          money: p.money - jailBail,
          inJail: false,
          jailTurns: 0,
          position: newPos,
        }));
        nextState = appendLog(
          nextState,
          player.id,
          `${player.name} hết 3 lượt tù, đóng phạt $${jailBail} và di chuyển tới ${getTileById(newPos).name}.`,
          "JAIL"
        );
        const updated = nextState.players[nextState.currentPlayerIndex];
        return {
          ...nextState,
          doublesCount: 0,
          canRollAgain: false,
          debtCreditorId: updated.money < 0 ? null : nextState.debtCreditorId,
          phase: "MOVING",
        };
      }

      // --- Player is NOT in Jail ---
      const nextDoublesCount = isDoubles ? state.doublesCount + 1 : 0;

      if (nextDoublesCount >= MAX_DOUBLES_BEFORE_JAIL) {
        return sendPlayerToJail(
          nextState,
          player.id,
          `${player.name} đổ đôi 3 lần liên tiếp và bị đưa vào Nhà Tù!`
        );
      }

      const rawPosition = player.position + diceTotal;
      const passedGo = rawPosition >= BOARD_SIZE;
      const newPos = rawPosition % BOARD_SIZE;
      const landedExactlyOnGo = newPos === 0;
      const goReward =
        landedExactlyOnGo && nextState.settings.doubleGoOnLand
          ? nextState.settings.goSalary * 2
          : nextState.settings.goSalary;

      nextState = updatePlayer(nextState, player.id, (p) => ({
        ...p,
        position: newPos,
        money: passedGo ? p.money + goReward : p.money,
      }));

      if (passedGo) {
        nextState = appendLog(
          nextState,
          player.id,
          landedExactlyOnGo && nextState.settings.doubleGoOnLand
            ? `${player.name} đáp trúng Xuất Phát và nhận ×2 ($${goReward})!`
            : `${player.name} đi qua Xuất Phát và nhận $${goReward}.`,
          "INFO"
        );
      }

      return {
        ...nextState,
        doublesCount: nextDoublesCount,
        canRollAgain: isDoubles,
        phase: "MOVING",
      };
    }

    case "FINISH_MOVE": {
      if (state.phase !== "MOVING") return state;
      return resolveLandingTile(state, 0);
    }

    case "BUY_PROPERTY": {
      if (
        state.phase !== "ACTION_REQUIRED" ||
        state.pendingAction?.type !== "BUY_OR_SKIP"
      ) {
        return state;
      }
      const player = getCurrentPlayer(state);
      if (!player || player.isBankrupt) return state;

      const { tileId, price } = state.pendingAction;
      if (state.properties[tileId] || player.money < price) return state;

      const tile = getTileById(tileId);
      let nextState = updatePlayer(state, player.id, (p) => ({
        ...p,
        money: p.money - price,
      }));

      nextState = {
        ...nextState,
        properties: {
          ...nextState.properties,
          [tileId]: {
            ownerId: player.id,
            houses: 0,
            isMortgaged: false,
          },
        },
        pendingAction: null,
      };

      nextState = appendLog(
        nextState,
        player.id,
        `${player.name} đã mua ${tile.name} với giá $${price}.`,
        "PURCHASE"
      );

      const updated = nextState.players[nextState.currentPlayerIndex];
      return {
        ...nextState,
        phase: getPostResolutionPhase(nextState, updated),
      };
    }

    case "SKIP_BUY": {
      if (
        state.phase !== "ACTION_REQUIRED" ||
        state.pendingAction?.type !== "BUY_OR_SKIP"
      ) {
        return state;
      }
      const player = getCurrentPlayer(state);
      if (!player) return state;

      const tile = getTileById(state.pendingAction.tileId);
      let nextState: GameState = {
        ...state,
        pendingAction: null,
      };
      nextState = appendLog(
        nextState,
        player.id,
        `${player.name} bỏ qua không mua ${tile.name}.`,
        "INFO"
      );
      return {
        ...nextState,
        phase: getPostResolutionPhase(nextState, player),
      };
    }

    case "PAY_JAIL_FINE": {
      if (state.phase !== "PRE_ROLL") return state;
      const player = getCurrentPlayer(state);
      const jailBail = state.settings.jailBail;
      if (!player || !player.inJail || player.money < jailBail) return state;

      let nextState = updatePlayer(state, player.id, (p) => ({
        ...p,
        money: p.money - jailBail,
        inJail: false,
        jailTurns: 0,
      }));
      nextState = appendLog(
        nextState,
        player.id,
        `${player.name} trả $${jailBail} tiền bảo lãnh để ra tù.`,
        "JAIL"
      );
      return nextState;
    }

    case "USE_JAIL_CARD": {
      if (state.phase !== "PRE_ROLL") return state;
      const player = getCurrentPlayer(state);
      if (!player || !player.inJail || player.getOutOfJailCards <= 0) {
        return state;
      }

      let nextState = updatePlayer(state, player.id, (p) => ({
        ...p,
        getOutOfJailCards: p.getOutOfJailCards - 1,
        inJail: false,
        jailTurns: 0,
      }));
      nextState = appendLog(
        nextState,
        player.id,
        `${player.name} sử dụng Thẻ Miễn Tù để ra tù.`,
        "JAIL"
      );
      return nextState;
    }

    case "BUILD_HOUSE": {
      if (state.phase !== "PRE_ROLL" && state.phase !== "ACTION_REQUIRED") {
        return state;
      }
      const player = getCurrentPlayer(state);
      if (!player) return state;

      const { tileId } = action.payload;
      if (!canBuildHouse(state, player.id, tileId)) return state;

      const tile = getTileById(tileId);
      const houseCost = tile.houseCost ?? 0;
      const currentProp = state.properties[tileId];
      const nextHouses = currentProp.houses + 1;

      let nextState = updatePlayer(state, player.id, (p) => ({
        ...p,
        money: p.money - houseCost,
      }));

      nextState = {
        ...nextState,
        properties: {
          ...nextState.properties,
          [tileId]: {
            ...currentProp,
            houses: nextHouses,
          },
        },
      };

      const label =
        nextHouses === MAX_HOUSES_PER_PROPERTY
          ? "Khách sạn"
          : `nhà thứ ${nextHouses}`;
      return appendLog(
        nextState,
        player.id,
        `${player.name} xây ${label} tại ${tile.name} (-$${houseCost}).`,
        "BUILD"
      );
    }

    case "SELL_HOUSE": {
      if (
        state.phase !== "PRE_ROLL" &&
        state.phase !== "ACTION_REQUIRED" &&
        state.phase !== "DEBT_RESOLUTION"
      ) {
        return state;
      }
      const player = getCurrentPlayer(state);
      if (!player) return state;

      const { tileId } = action.payload;
      if (!canSellHouse(state, player.id, tileId)) return state;

      const tile = getTileById(tileId);
      const refund = Math.floor((tile.houseCost ?? 0) / 2);
      const currentProp = state.properties[tileId];

      let nextState = updatePlayer(state, player.id, (p) => ({
        ...p,
        money: p.money + refund,
      }));

      nextState = {
        ...nextState,
        properties: {
          ...nextState.properties,
          [tileId]: {
            ...currentProp,
            houses: currentProp.houses - 1,
          },
        },
      };

      nextState = appendLog(
        nextState,
        player.id,
        `${player.name} bán 1 nhà tại ${tile.name} (+$${refund}).`,
        "BUILD"
      );

      const updated = nextState.players[nextState.currentPlayerIndex];
      if (state.phase === "DEBT_RESOLUTION" && updated.money >= 0) {
        return {
          ...nextState,
          debtCreditorId: null,
          phase: getPostResolutionPhase(nextState, updated),
        };
      }
      return nextState;
    }

    case "MORTGAGE_PROPERTY": {
      if (
        state.phase !== "PRE_ROLL" &&
        state.phase !== "ACTION_REQUIRED" &&
        state.phase !== "DEBT_RESOLUTION"
      ) {
        return state;
      }
      const player = getCurrentPlayer(state);
      if (!player) return state;

      const { tileId } = action.payload;
      if (!canMortgageProperty(state, player.id, tileId)) return state;

      const tile = getTileById(tileId);
      const mortgageValue = tile.mortgageValue ?? Math.floor((tile.price ?? 0) / 2);
      const currentProp = state.properties[tileId];

      let nextState = updatePlayer(state, player.id, (p) => ({
        ...p,
        money: p.money + mortgageValue,
      }));

      nextState = {
        ...nextState,
        properties: {
          ...nextState.properties,
          [tileId]: {
            ...currentProp,
            isMortgaged: true,
          },
        },
      };

      nextState = appendLog(
        nextState,
        player.id,
        `${player.name} cầm cố ${tile.name} (+$${mortgageValue}).`,
        "MORTGAGE"
      );

      const updated = nextState.players[nextState.currentPlayerIndex];
      if (state.phase === "DEBT_RESOLUTION" && updated.money >= 0) {
        return {
          ...nextState,
          debtCreditorId: null,
          phase: getPostResolutionPhase(nextState, updated),
        };
      }
      return nextState;
    }

    case "UNMORTGAGE_PROPERTY": {
      if (state.phase !== "PRE_ROLL" && state.phase !== "ACTION_REQUIRED") {
        return state;
      }
      const player = getCurrentPlayer(state);
      if (!player) return state;

      const { tileId } = action.payload;
      if (!canUnmortgageProperty(state, player.id, tileId)) return state;

      const tile = getTileById(tileId);
      const cost = getUnmortgageCost(tile);
      const currentProp = state.properties[tileId];

      let nextState = updatePlayer(state, player.id, (p) => ({
        ...p,
        money: p.money - cost,
      }));

      nextState = {
        ...nextState,
        properties: {
          ...nextState.properties,
          [tileId]: {
            ...currentProp,
            isMortgaged: false,
          },
        },
      };

      return appendLog(
        nextState,
        player.id,
        `${player.name} chuộc lại ${tile.name} (-$${cost}).`,
        "MORTGAGE"
      );
    }

    case "END_TURN": {
      if (state.phase !== "ACTION_REQUIRED") return state;
      if (state.pendingAction !== null) return state;

      const player = getCurrentPlayer(state);
      if (!player || player.money < 0) return state;

      const nextIndex = getNextActivePlayerIndex(
        state.players,
        state.currentPlayerIndex
      );
      const nextPlayer = state.players[nextIndex];

      const nextState: GameState = {
        ...state,
        phase: "PRE_ROLL",
        currentPlayerIndex: nextIndex,
        doublesCount: 0,
        hasRolledThisTurn: false,
        canRollAgain: false,
        pendingAction: null,
        lastDrawnCard: null,
        debtCreditorId: null,
        turnNumber: state.turnNumber + 1,
      };

      return appendLog(
        nextState,
        nextPlayer.id,
        `Bắt đầu lượt của ${nextPlayer.name}.`,
        "INFO"
      );
    }

    case "DECLARE_BANKRUPTCY": {
      if (state.phase !== "DEBT_RESOLUTION") return state;
      const player = getCurrentPlayer(state);
      if (!player || player.isBankrupt) return state;

      const creditor = state.debtCreditorId
        ? state.players.find(
            (p) => p.id === state.debtCreditorId && !p.isBankrupt
          )
        : undefined;

      // Transfer properties to creditor or return to bank
      const nextProperties: Record<number, PropertyState> = {};
      for (const [key, prop] of Object.entries(state.properties)) {
        const tileId = Number(key);
        if (prop.ownerId === player.id) {
          if (creditor) {
            nextProperties[tileId] = {
              ownerId: creditor.id,
              houses: 0,
              isMortgaged: prop.isMortgaged,
            };
          }
          // If creditor is bank (null), omit property so it becomes unowned again
        } else {
          nextProperties[tileId] = prop;
        }
      }

      const transferredJailCards = player.getOutOfJailCards;
      let nextState: GameState = {
        ...state,
        properties: nextProperties,
        players: state.players.map((p) => {
          if (p.id === player.id) {
            return {
              ...p,
              money: 0,
              isBankrupt: true,
              inJail: false,
              jailTurns: 0,
              getOutOfJailCards: 0,
            };
          }
          if (creditor && p.id === creditor.id) {
            return {
              ...p,
              getOutOfJailCards: p.getOutOfJailCards + transferredJailCards,
            };
          }
          return p;
        }),
        pendingAction: null,
        debtCreditorId: null,
        doublesCount: 0,
        canRollAgain: false,
        hasRolledThisTurn: false,
      };

      nextState = appendLog(
        nextState,
        player.id,
        `${player.name} đã tuyên bố phá sản!${
          creditor
            ? ` Toàn bộ tài sản được chuyển cho ${creditor.name}.`
            : " Toàn bộ tài sản được trả về Ngân hàng."
        }`,
        "BANKRUPT"
      );

      const remainingPlayers = nextState.players.filter((p) => !p.isBankrupt);
      if (remainingPlayers.length <= 1) {
        const winner = remainingPlayers[0] ?? null;
        const finalState: GameState = {
          ...nextState,
          phase: "GAME_OVER",
          winnerId: winner?.id ?? null,
        };
        return winner
          ? appendLog(
              finalState,
              winner.id,
              `${winner.name} là người chiến thắng cuối cùng!`,
              "INFO"
            )
          : finalState;
      }

      const nextIndex = getNextActivePlayerIndex(
        nextState.players,
        state.currentPlayerIndex
      );
      const nextPlayer = nextState.players[nextIndex];
      return appendLog(
        {
          ...nextState,
          phase: "PRE_ROLL",
          currentPlayerIndex: nextIndex,
          turnNumber: nextState.turnNumber + 1,
        },
        nextPlayer.id,
        `Bắt đầu lượt của ${nextPlayer.name}.`,
        "INFO"
      );
    }

    case "CONVERT_PLAYER_TO_BOT": {
      const target = state.players.find(
        (p) => p.id === action.payload.playerId
      );
      if (!target || target.isBot || target.isBankrupt) return state;

      const nextState = updatePlayer(state, target.id, (p) => ({
        ...p,
        isBot: true,
      }));
      return appendLog(
        nextState,
        target.id,
        `Chủ phòng đã chuyển ${target.name} sang chế độ Bot AI để tiếp tục ván đấu.`,
        "INFO"
      );
    }

    case "ADD_SYSTEM_LOG": {
      return appendLog(
        state,
        action.payload.playerId ?? null,
        action.payload.message,
        action.payload.logType ?? "INFO"
      );
    }

    default: {
      return state;
    }
  }
}
