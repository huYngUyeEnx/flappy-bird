import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  BOARD_SIZE,
  CHANCE_CARDS,
  COMMUNITY_CHEST_CARDS,
  DEFAULT_GAME_SETTINGS,
  MAX_PLAYERS,
  MIN_PLAYERS,
} from "../constants";
import { getBotDecision } from "../engine/botAI";
import { createInitialGameState, gameReducer } from "../engine/gameReducer";
import {
  Card,
  GameAction,
  GameSettings,
  GameState,
  Player,
  PlayerSetupInput,
} from "../types";

export const MONOPOLY_SAVE_KEY = "monopoly_offline_save";

const ROLL_ANIMATION_MS = 620;
const STEP_ANIMATION_MS = 165;
const POST_MOVE_SETTLE_MS = 200;
const BOT_THINK_DELAY_MS = 700;

type InternalAction =
  | GameAction
  | { type: "__RESTORE_SAVE__"; payload: GameState };

function monopolyHookReducer(
  state: GameState,
  action: InternalAction
): GameState {
  if (action.type === "__RESTORE_SAVE__") {
    return action.payload;
  }
  return gameReducer(state, action);
}

function shuffleIndices(length: number): number[] {
  const arr = Array.from({ length }, (_, idx) => idx);
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function buildPositionMap(players: Player[]): Record<string, number> {
  const map: Record<string, number> = {};
  for (const p of players) {
    map[p.id] = p.position;
  }
  return map;
}

function isValidSavedGameState(raw: unknown): raw is GameState {
  if (!raw || typeof raw !== "object") return false;
  const candidate = raw as Partial<GameState>;
  const validResumePhases: ReadonlyArray<GameState["phase"]> = [
    "PRE_ROLL",
    "ACTION_REQUIRED",
    "DEBT_RESOLUTION",
  ];
  if (!candidate.phase || !validResumePhases.includes(candidate.phase)) {
    return false;
  }
  if (
    !Array.isArray(candidate.players) ||
    candidate.players.length < MIN_PLAYERS ||
    candidate.players.length > MAX_PLAYERS
  ) {
    return false;
  }
  if (
    typeof candidate.currentPlayerIndex !== "number" ||
    candidate.currentPlayerIndex < 0 ||
    candidate.currentPlayerIndex >= candidate.players.length
  ) {
    return false;
  }
  if (!candidate.properties || typeof candidate.properties !== "object") {
    return false;
  }
  if (!Array.isArray(candidate.dice) || candidate.dice.length !== 2) {
    return false;
  }
  if (typeof candidate.turnNumber !== "number" || candidate.turnNumber < 1) {
    return false;
  }
  if (
    !Array.isArray(candidate.chanceDeckOrder) ||
    candidate.chanceDeckOrder.length !== CHANCE_CARDS.length ||
    !Array.isArray(candidate.communityDeckOrder) ||
    candidate.communityDeckOrder.length !== COMMUNITY_CHEST_CARDS.length
  ) {
    return false;
  }
  return true;
}

export interface SavedGameSummary {
  turnNumber: number;
  playerNames: string[];
  activePlayerName: string;
}

function readSavedState(): GameState | null {
  try {
    const raw = window.localStorage.getItem(MONOPOLY_SAVE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidSavedGameState(parsed)) {
      window.localStorage.removeItem(MONOPOLY_SAVE_KEY);
      return null;
    }
    const candidate = parsed as Partial<GameState>;
    const mergedSettings: GameSettings = {
      ...DEFAULT_GAME_SETTINGS,
      ...(candidate.settings ?? {}),
    };
    const safePool =
      typeof candidate.freeParkingPool === "number" &&
      Number.isFinite(candidate.freeParkingPool) &&
      candidate.freeParkingPool >= 0
        ? candidate.freeParkingPool
        : 0;
    return {
      ...parsed,
      settings: mergedSettings,
      freeParkingPool: safePool,
    };
  } catch {
    return null;
  }
}

function buildSavedSummary(saved: GameState | null): SavedGameSummary | null {
  if (!saved) return null;
  const active = saved.players[saved.currentPlayerIndex];
  return {
    turnNumber: saved.turnNumber,
    playerNames: saved.players.map((p) => p.name),
    activePlayerName: active?.name ?? saved.players[0].name,
  };
}

function clearSavedState(): void {
  try {
    window.localStorage.removeItem(MONOPOLY_SAVE_KEY);
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export interface UseMonopolyReturn {
  state: GameState;
  currentPlayer: Player | null;
  winner: Player | null;
  visualPositions: Record<string, number>;
  rollCount: number;
  savedGameSummary: SavedGameSummary | null;
  activeCardModal: Card | null;
  dismissCardModal: () => void;
  startGame: (players: PlayerSetupInput[], settings: GameSettings) => void;
  resumeSavedGame: () => void;
  discardSavedGame: () => void;
  resetGame: () => void;
  rollDice: () => void;
  buyProperty: () => void;
  skipBuy: () => void;
  payJailFine: () => void;
  useJailCard: () => void;
  buildHouse: (tileId: number) => void;
  sellHouse: (tileId: number) => void;
  mortgageProperty: (tileId: number) => void;
  unmortgageProperty: (tileId: number) => void;
  endTurn: () => void;
  declareBankruptcy: () => void;
}

export function useMonopoly(): UseMonopolyReturn {
  const [state, dispatch] = useReducer(
    monopolyHookReducer,
    undefined,
    createInitialGameState
  );

  // Visual token positions for step-by-step board movement animation
  const [visualPositions, setVisualPositions] = useState<
    Record<string, number>
  >({});
  const committedPositionsRef = useRef<Record<string, number>>({});

  // Monotonic counter so 3D dice always spin smoothly on every roll
  const [rollCount, setRollCount] = useState<number>(0);

  // Offline saved game summary for Lobby "Tiếp tục ván cũ"
  const [savedGameSummary, setSavedGameSummary] =
    useState<SavedGameSummary | null>(() => buildSavedSummary(readSavedState()));

  // Track dismissed drawn card so human players can inspect and close it cleanly
  const [dismissedCardSignature, setDismissedCardSignature] = useState<
    string | null
  >(null);

  const currentPlayer = state.players[state.currentPlayerIndex] ?? null;
  const winner =
    state.winnerId !== null
      ? (state.players.find((p) => p.id === state.winnerId) ?? null)
      : null;

  const currentCardSignature = state.lastDrawnCard
    ? `${state.turnNumber}-${state.chanceDeckIndex}-${state.communityDeckIndex}-${state.lastDrawnCard.id}`
    : null;

  // Show card modal when a card was drawn on a human turn (bots auto-continue cleanly)
  const activeCardModal: Card | null =
    state.lastDrawnCard !== null &&
    currentCardSignature !== dismissedCardSignature &&
    currentPlayer !== null &&
    !currentPlayer.isBot &&
    state.phase !== "LOBBY" &&
    state.phase !== "GAME_OVER"
      ? state.lastDrawnCard
      : null;

  const dismissCardModal = useCallback(() => {
    if (currentCardSignature) {
      setDismissedCardSignature(currentCardSignature);
    }
  }, [currentCardSignature]);

  // 0. Persist stable active states to localStorage; clear on GAME_OVER
  useEffect(() => {
    if (state.phase === "GAME_OVER") {
      clearSavedState();
      setSavedGameSummary(null);
      return;
    }

    if (
      state.phase === "PRE_ROLL" ||
      state.phase === "ACTION_REQUIRED" ||
      state.phase === "DEBT_RESOLUTION"
    ) {
      try {
        window.localStorage.setItem(MONOPOLY_SAVE_KEY, JSON.stringify(state));
        setSavedGameSummary(buildSavedSummary(state));
      } catch {
        // Ignore storage quota errors
      }
    }
  }, [state]);

  // 1. Sync visual positions whenever we are NOT in the middle of a step-by-step move
  useEffect(() => {
    if (state.phase === "MOVING") return;
    const synced = buildPositionMap(state.players);
    committedPositionsRef.current = synced;
    setVisualPositions(synced);
  }, [state.phase, state.players]);

  // 2. Handle ROLLING phase -> roll dice outside reducer after 3D tumble animation
  useEffect(() => {
    if (state.phase !== "ROLLING") return;

    setRollCount((c) => c + 1);

    const timerId = window.setTimeout(() => {
      const d1 = Math.floor(Math.random() * 6) + 1;
      const d2 = Math.floor(Math.random() * 6) + 1;
      dispatch({ type: "ROLL_DICE", payload: { dice: [d1, d2] } });
    }, ROLL_ANIMATION_MS);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [state.phase]);

  // 3. Handle MOVING phase -> animate character hop one tile at a time, then FINISH_MOVE
  useEffect(() => {
    if (state.phase !== "MOVING") return;

    const mover = state.players[state.currentPlayerIndex];
    if (!mover) {
      dispatch({ type: "FINISH_MOVE" });
      return;
    }

    const startPos = committedPositionsRef.current[mover.id] ?? mover.position;
    const targetPos = mover.position;
    const steps = (targetPos - startPos + BOARD_SIZE) % BOARD_SIZE;

    const timers: number[] = [];

    if (steps === 0) {
      const finishId = window.setTimeout(() => {
        dispatch({ type: "FINISH_MOVE" });
      }, POST_MOVE_SETTLE_MS);
      timers.push(finishId);
    } else {
      for (let step = 1; step <= steps; step++) {
        const nextTile = (startPos + step) % BOARD_SIZE;
        const stepTimer = window.setTimeout(() => {
          setVisualPositions((prev) => ({
            ...prev,
            [mover.id]: nextTile,
          }));
        }, step * STEP_ANIMATION_MS);
        timers.push(stepTimer);
      }

      const finishTimer = window.setTimeout(() => {
        committedPositionsRef.current = {
          ...committedPositionsRef.current,
          [mover.id]: targetPos,
        };
        dispatch({ type: "FINISH_MOVE" });
      }, steps * STEP_ANIMATION_MS + POST_MOVE_SETTLE_MS);
      timers.push(finishTimer);
    }

    return () => {
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, [state.phase, state.currentPlayerIndex, state.players]);

  // 4. Bot AI auto-decision loop with 700ms pacing
  useEffect(() => {
    if (
      state.phase !== "PRE_ROLL" &&
      state.phase !== "ACTION_REQUIRED" &&
      state.phase !== "DEBT_RESOLUTION"
    ) {
      return;
    }

    const decision = getBotDecision(state);
    if (!decision) return;

    const timerId = window.setTimeout(() => {
      dispatch(decision);
    }, BOT_THINK_DELAY_MS);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [state]);

  // Action Dispatchers
  const startGame = useCallback(
    (players: PlayerSetupInput[], settings: GameSettings) => {
      clearSavedState();
      setSavedGameSummary(null);
      setDismissedCardSignature(null);
      setRollCount(0);
      dispatch({
        type: "START_GAME",
        payload: {
          players,
          settings: { ...DEFAULT_GAME_SETTINGS, ...settings },
          chanceDeckOrder: shuffleIndices(CHANCE_CARDS.length),
          communityDeckOrder: shuffleIndices(COMMUNITY_CHEST_CARDS.length),
        },
      });
    },
    []
  );

  const resumeSavedGame = useCallback(() => {
    const saved = readSavedState();
    if (!saved) {
      setSavedGameSummary(null);
      return;
    }
    setDismissedCardSignature(null);
    const synced = buildPositionMap(saved.players);
    committedPositionsRef.current = synced;
    setVisualPositions(synced);
    dispatch({ type: "__RESTORE_SAVE__", payload: saved });
  }, []);

  const discardSavedGame = useCallback(() => {
    clearSavedState();
    setSavedGameSummary(null);
  }, []);

  const resetGame = useCallback(() => {
    setDismissedCardSignature(null);
    dispatch({ type: "RESET_GAME" });
    setSavedGameSummary(buildSavedSummary(readSavedState()));
  }, []);

  const rollDice = useCallback(() => {
    dispatch({ type: "START_ROLL" });
  }, []);

  const buyProperty = useCallback(() => {
    dispatch({ type: "BUY_PROPERTY" });
  }, []);

  const skipBuy = useCallback(() => {
    dispatch({ type: "SKIP_BUY" });
  }, []);

  const payJailFine = useCallback(() => {
    dispatch({ type: "PAY_JAIL_FINE" });
  }, []);

  const useJailCard = useCallback(() => {
    dispatch({ type: "USE_JAIL_CARD" });
  }, []);

  const buildHouse = useCallback((tileId: number) => {
    dispatch({ type: "BUILD_HOUSE", payload: { tileId } });
  }, []);

  const sellHouse = useCallback((tileId: number) => {
    dispatch({ type: "SELL_HOUSE", payload: { tileId } });
  }, []);

  const mortgageProperty = useCallback((tileId: number) => {
    dispatch({ type: "MORTGAGE_PROPERTY", payload: { tileId } });
  }, []);

  const unmortgageProperty = useCallback((tileId: number) => {
    dispatch({ type: "UNMORTGAGE_PROPERTY", payload: { tileId } });
  }, []);

  const endTurn = useCallback(() => {
    dispatch({ type: "END_TURN" });
  }, []);

  const declareBankruptcy = useCallback(() => {
    dispatch({ type: "DECLARE_BANKRUPTCY" });
  }, []);

  return {
    state,
    currentPlayer,
    winner,
    visualPositions,
    rollCount,
    savedGameSummary,
    activeCardModal,
    dismissCardModal,
    startGame,
    resumeSavedGame,
    discardSavedGame,
    resetGame,
    rollDice,
    buyProperty,
    skipBuy,
    payJailFine,
    useJailCard,
    buildHouse,
    sellHouse,
    mortgageProperty,
    unmortgageProperty,
    endTurn,
    declareBankruptcy,
  };
}
