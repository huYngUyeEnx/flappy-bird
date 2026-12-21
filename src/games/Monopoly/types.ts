export type TileType =
  | "PROPERTY"
  | "RAILROAD"
  | "UTILITY"
  | "CHANCE"
  | "COMMUNITY_CHEST"
  | "TAX"
  | "GO"
  | "JAIL"
  | "FREE_PARKING"
  | "GO_TO_JAIL";

export type ColorGroup =
  | "BROWN"
  | "LIGHT_BLUE"
  | "PINK"
  | "ORANGE"
  | "RED"
  | "YELLOW"
  | "GREEN"
  | "DARK_BLUE";

export interface ColorGroupMeta {
  id: ColorGroup;
  label: string;
  hex: string;
  bgClass: string;
  borderClass: string;
  textClass: string;
}

export interface Tile {
  id: number;
  name: string;
  type: TileType;
  colorGroup?: ColorGroup;
  price?: number;
  /** Rent tiers: [base, 1 house, 2 houses, 3 houses, 4 houses, hotel] */
  rent?: readonly [number, number, number, number, number, number];
  houseCost?: number;
  mortgageValue?: number;
  taxAmount?: number;
}

export interface PropertyState {
  ownerId: string;
  /** 0-4 = houses, 5 = hotel */
  houses: number;
  isMortgaged: boolean;
}

export type CardDeckType = "CHANCE" | "COMMUNITY_CHEST";

export type CardEffect =
  | { type: "ADD_MONEY"; amount: number }
  | { type: "PAY_MONEY"; amount: number }
  | { type: "MOVE_TO"; targetTileId: number; collectGoIfPassed: boolean }
  | { type: "MOVE_BACK"; spaces: number }
  | { type: "MOVE_TO_NEAREST"; tileType: "RAILROAD" | "UTILITY" }
  | { type: "GO_TO_JAIL" }
  | { type: "GET_OUT_OF_JAIL_FREE" }
  | { type: "PAY_EACH_PLAYER"; amount: number }
  | { type: "COLLECT_FROM_EACH_PLAYER"; amount: number }
  | { type: "REPAIRS"; perHouse: number; perHotel: number };

export interface Card {
  id: string;
  deck: CardDeckType;
  title: string;
  description: string;
  effect: CardEffect;
}

export interface Player {
  id: string;
  name: string;
  avatar: string;
  color: string;
  money: number;
  position: number;
  isBot: boolean;
  inJail: boolean;
  jailTurns: number;
  getOutOfJailCards: number;
  isBankrupt: boolean;
}

export interface PlayerSetupInput {
  id: string;
  name: string;
  avatar: string;
  color: string;
  isBot: boolean;
}

export type GamePhase =
  | "LOBBY"
  | "PRE_ROLL"
  | "ROLLING"
  | "MOVING"
  | "ACTION_REQUIRED"
  | "DEBT_RESOLUTION"
  | "GAME_OVER";

export type PendingAction = {
  type: "BUY_OR_SKIP";
  tileId: number;
  price: number;
};

export type GameLogType =
  | "INFO"
  | "ROLL"
  | "PURCHASE"
  | "RENT"
  | "CARD"
  | "JAIL"
  | "BUILD"
  | "MORTGAGE"
  | "BANKRUPT";

export interface GameLogEntry {
  id: number;
  turn: number;
  playerId: string | null;
  message: string;
  type: GameLogType;
}

export interface GameSettings {
  startingMoney: number;
  goSalary: number;
  doubleGoOnLand: boolean;
  rentMultiplier: number;
  jailBail: number;
  freeParkingJackpot: boolean;
  buildWithoutMonopoly: boolean;
}

export type GamePresetId = "classic" | "blitz" | "tycoon";

export interface GamePreset {
  id: GamePresetId;
  name: string;
  tagline: string;
  summary: string;
  settings: GameSettings;
}

export interface GameState {
  phase: GamePhase;
  settings: GameSettings;
  freeParkingPool: number;
  players: Player[];
  currentPlayerIndex: number;
  properties: Record<number, PropertyState>;
  dice: readonly [number, number];
  doublesCount: number;
  hasRolledThisTurn: boolean;
  canRollAgain: boolean;
  turnNumber: number;
  winnerId: string | null;
  pendingAction: PendingAction | null;
  lastDrawnCard: Card | null;
  chanceDeckOrder: number[];
  chanceDeckIndex: number;
  communityDeckOrder: number[];
  communityDeckIndex: number;
  debtCreditorId: string | null;
  logs: GameLogEntry[];
  nextLogId: number;
}

export type OnlineRole = "host" | "client" | null;

export type OnlineStatus =
  | "idle"
  | "connecting"
  | "waiting"
  | "playing"
  | "disconnected"
  | "error";

export interface OnlineRoomSlot {
  id: string;
  peerId: string | null;
  name: string;
  avatar: string;
  color: string;
  isBot: boolean;
  isHost: boolean;
  connected: boolean;
}

export type GameAction =
  | {
      type: "START_GAME";
      payload: {
        players: PlayerSetupInput[];
        settings: GameSettings;
        chanceDeckOrder?: number[];
        communityDeckOrder?: number[];
      };
    }
  | { type: "RESET_GAME" }
  | { type: "START_ROLL" }
  | {
      type: "ROLL_DICE";
      payload: {
        dice: readonly [number, number];
      };
    }
  | { type: "FINISH_MOVE" }
  | { type: "BUY_PROPERTY" }
  | { type: "SKIP_BUY" }
  | { type: "PAY_JAIL_FINE" }
  | { type: "USE_JAIL_CARD" }
  | {
      type: "BUILD_HOUSE";
      payload: {
        tileId: number;
      };
    }
  | {
      type: "SELL_HOUSE";
      payload: {
        tileId: number;
      };
    }
  | {
      type: "MORTGAGE_PROPERTY";
      payload: {
        tileId: number;
      };
    }
  | {
      type: "UNMORTGAGE_PROPERTY";
      payload: {
        tileId: number;
      };
    }
  | { type: "END_TURN" }
  | { type: "DECLARE_BANKRUPTCY" }
  | {
      type: "CONVERT_PLAYER_TO_BOT";
      payload: {
        playerId: string;
      };
    }
  | {
      type: "ADD_SYSTEM_LOG";
      payload: {
        message: string;
        playerId?: string | null;
        logType?: GameLogType;
      };
    };
