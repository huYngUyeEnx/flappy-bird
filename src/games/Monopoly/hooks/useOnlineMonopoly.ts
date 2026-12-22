import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { RealtimeChannel } from "@supabase/supabase-js";
import {
  BOARD_SIZE,
  CHANCE_CARDS,
  COMMUNITY_CHEST_CARDS,
  DEFAULT_GAME_SETTINGS,
  DEFAULT_MAX_PLAYERS,
  MAX_PLAYERS,
  MIN_PLAYERS,
} from "../constants";
import { getBotDecision } from "../engine/botAI";
import { createInitialGameState, gameReducer } from "../engine/gameReducer";
import { getSupabaseClient } from "../engine/supabaseClient";
import {
  CHARACTER_OPTIONS,
  PLAYER_COLORS,
  resolveCharacterId,
} from "../components/CharacterSprite";
import {
  Card,
  GameAction,
  GameSettings,
  GameState,
  OnlineRole,
  OnlineRoomSlot,
  OnlineStatus,
  Player,
  PlayerSetupInput,
} from "../types";

const CHANNEL_PREFIX = "monopoly-room-";
const BROADCAST_EVENT = "monopoly";
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Excludes 0, O, 1, I
const ROOM_CODE_LENGTH = 6;

const ROLL_ANIMATION_MS = 620;
const STEP_ANIMATION_MS = 165;
const POST_MOVE_SETTLE_MS = 200;
const BOT_THINK_DELAY_MS = 700;
const JOIN_RETRY_MS = 1500;
const JOIN_TIMEOUT_MS = 10000;

const SLOT_IDS: readonly string[] = Array.from(
  { length: MAX_PLAYERS },
  (_, idx) => `p${idx + 1}`
);
const BOT_NAMES: readonly string[] = [
  "Bot Minh",
  "Bot Lan",
  "Bot Hùng",
  "Bot An",
  "Bot Vy",
  "Bot Khoa",
  "Bot Nhi",
  "Bot Đạt",
] as const;

const ALLOWED_CLIENT_ACTION_TYPES: ReadonlySet<GameAction["type"]> = new Set([
  "START_ROLL",
  "BUY_PROPERTY",
  "SKIP_BUY",
  "PAY_JAIL_FINE",
  "USE_JAIL_CARD",
  "BUILD_HOUSE",
  "SELL_HOUSE",
  "MORTGAGE_PROPERTY",
  "UNMORTGAGE_PROPERTY",
  "END_TURN",
  "DECLARE_BANKRUPTCY",
]);

type RealtimeMessage =
  | {
      type: "JOIN_REQUEST";
      payload: {
        senderClientId: string;
        name: string;
        avatar: string;
      };
    }
  | {
      type: "JOIN_ACCEPTED";
      targetClientId: string;
      payload: {
        assignedPlayerId: string;
        roomCode: string;
        slots: OnlineRoomSlot[];
        maxPlayers: number;
        settings: GameSettings;
        state: GameState;
        rollCount: number;
      };
    }
  | {
      type: "JOIN_REJECTED";
      targetClientId: string;
      payload: { reason: string };
    }
  | {
      type: "SYNC_LOBBY";
      payload: {
        slots: OnlineRoomSlot[];
        maxPlayers: number;
        settings: GameSettings;
      };
    }
  | {
      type: "SYNC_STATE";
      payload: {
        state: GameState;
        slots: OnlineRoomSlot[];
        rollCount: number;
      };
    }
  | {
      type: "PLAYER_ACTION";
      payload: {
        senderClientId: string;
        senderPlayerId: string;
        action: GameAction;
      };
    }
  | {
      type: "LEAVE_ROOM";
      payload: {
        senderClientId: string;
        playerId: string;
      };
    }
  | {
      type: "HOST_CLOSED";
      payload: { reason: string };
    };

type InternalOnlineAction =
  | GameAction
  | { type: "__APPLY_HOST_STATE__"; payload: GameState };

function onlineReducer(
  state: GameState,
  action: InternalOnlineAction
): GameState {
  if (action.type === "__APPLY_HOST_STATE__") {
    return action.payload;
  }
  return gameReducer(state, action);
}

function isRealtimeMessage(raw: unknown): raw is RealtimeMessage {
  if (!raw || typeof raw !== "object") return false;
  const candidate = raw as { type?: unknown };
  return typeof candidate.type === "string";
}

function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

function generateClientId(prefix: "host" | "client"): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, ROOM_CODE_LENGTH);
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

function pickNextSlotIdentity(
  existing: OnlineRoomSlot[],
  requestedAvatar?: string
): {
  id: string;
  color: string;
  avatar: string;
  slotIndex: number;
} {
  const usedIds = new Set(existing.map((s) => s.id));
  const usedColors = new Set(existing.map((s) => s.color));
  const usedAvatars = new Set(existing.map((s) => resolveCharacterId(s.avatar)));

  let id = `p${existing.length + 1}`;
  let slotIndex = existing.length;
  for (let i = 0; i < SLOT_IDS.length; i++) {
    if (!usedIds.has(SLOT_IDS[i])) {
      id = SLOT_IDS[i];
      slotIndex = i;
      break;
    }
  }

  let color = PLAYER_COLORS[slotIndex % PLAYER_COLORS.length];
  for (const candidate of PLAYER_COLORS) {
    if (!usedColors.has(candidate)) {
      color = candidate;
      break;
    }
  }

  const normalizedRequested = requestedAvatar
    ? resolveCharacterId(requestedAvatar)
    : null;
  let avatar: string;
  if (normalizedRequested && !usedAvatars.has(normalizedRequested)) {
    avatar = normalizedRequested;
  } else {
    avatar =
      CHARACTER_OPTIONS.find((c) => !usedAvatars.has(c.id))?.id ??
      CHARACTER_OPTIONS[slotIndex % CHARACTER_OPTIONS.length].id;
  }

  return { id, color, avatar, slotIndex };
}

export interface OnlineProfileInput {
  name: string;
  avatar: string;
}

export interface UseOnlineMonopolyReturn {
  role: OnlineRole;
  status: OnlineStatus;
  roomCode: string | null;
  localPlayerId: string | null;
  slots: OnlineRoomSlot[];
  maxPlayers: number;
  roomSettings: GameSettings;
  error: string | null;
  hostDisconnectedReason: string | null;
  connectedCount: number;
  state: GameState;
  currentPlayer: Player | null;
  winner: Player | null;
  visualPositions: Record<string, number>;
  rollCount: number;
  activeCardModal: Card | null;
  canControlCurrentTurn: boolean;
  dismissCardModal: () => void;
  createRoom: (profile: OnlineProfileInput) => void;
  joinRoom: (rawCode: string, profile: OnlineProfileInput) => void;
  leaveRoom: () => void;
  clearError: () => void;
  addBot: () => void;
  removeBot: (slotId: string) => void;
  updateMaxPlayers: (nextMax: number) => void;
  updateRoomSettings: (next: GameSettings) => void;
  startOnlineGame: () => void;
  convertPlayerToBot: (playerId: string) => void;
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

export function useOnlineMonopoly(): UseOnlineMonopolyReturn {
  const [state, dispatch] = useReducer(
    onlineReducer,
    undefined,
    createInitialGameState
  );

  const [role, setRole] = useState<OnlineRole>(null);
  const [status, setStatus] = useState<OnlineStatus>("idle");
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [localPlayerId, setLocalPlayerId] = useState<string | null>(null);
  const [slots, setSlots] = useState<OnlineRoomSlot[]>([]);
  const [maxPlayers, setMaxPlayers] = useState<number>(DEFAULT_MAX_PLAYERS);
  const [roomSettings, setRoomSettings] = useState<GameSettings>(() => ({
    ...DEFAULT_GAME_SETTINGS,
  }));
  const [error, setError] = useState<string | null>(null);
  const [hostDisconnectedReason, setHostDisconnectedReason] = useState<
    string | null
  >(null);

  const [visualPositions, setVisualPositions] = useState<
    Record<string, number>
  >({});
  const committedPositionsRef = useRef<Record<string, number>>({});
  const [rollCount, setRollCount] = useState<number>(0);

  const [dismissedCardSignature, setDismissedCardSignature] = useState<
    string | null
  >(null);

  // Realtime channel & session refs (avoid stale closures in callbacks)
  const channelRef = useRef<RealtimeChannel | null>(null);
  const myClientIdRef = useRef<string | null>(null);
  const clientIdToPlayerIdRef = useRef<Map<string, string>>(new Map());
  const joinTimeoutRef = useRef<number | null>(null);
  const joinRetryRef = useRef<number | null>(null);
  const joinedAcceptedRef = useRef<boolean>(false);
  const intentionalLeaveRef = useRef<boolean>(false);

  const stateRef = useRef<GameState>(state);
  const slotsRef = useRef<OnlineRoomSlot[]>(slots);
  const maxPlayersRef = useRef<number>(maxPlayers);
  const roomSettingsRef = useRef<GameSettings>(roomSettings);
  const roleRef = useRef<OnlineRole>(role);
  const roomCodeRef = useRef<string | null>(roomCode);
  const rollCountRef = useRef<number>(rollCount);
  const localPlayerIdRef = useRef<string | null>(localPlayerId);

  stateRef.current = state;
  slotsRef.current = slots;
  maxPlayersRef.current = maxPlayers;
  roomSettingsRef.current = roomSettings;
  roleRef.current = role;
  roomCodeRef.current = roomCode;
  rollCountRef.current = rollCount;
  localPlayerIdRef.current = localPlayerId;

  const currentPlayer = state.players[state.currentPlayerIndex] ?? null;
  const winner =
    state.winnerId !== null
      ? (state.players.find((p) => p.id === state.winnerId) ?? null)
      : null;

  const canControlCurrentTurn =
    role !== null &&
    status === "playing" &&
    localPlayerId !== null &&
    currentPlayer !== null &&
    !currentPlayer.isBot &&
    !currentPlayer.isBankrupt &&
    currentPlayer.id === localPlayerId;

  const connectedCount = slots.filter((s) => s.connected || s.isBot).length;

  const currentCardSignature = state.lastDrawnCard
    ? `${state.turnNumber}-${state.chanceDeckIndex}-${state.communityDeckIndex}-${state.lastDrawnCard.id}`
    : null;

  // Show blocking card modal only to the active human player on their own device
  const activeCardModal: Card | null =
    state.lastDrawnCard !== null &&
    currentCardSignature !== dismissedCardSignature &&
    canControlCurrentTurn &&
    state.phase !== "LOBBY" &&
    state.phase !== "GAME_OVER"
      ? state.lastDrawnCard
      : null;

  const dismissCardModal = useCallback(() => {
    if (currentCardSignature) {
      setDismissedCardSignature(currentCardSignature);
    }
  }, [currentCardSignature]);

  const clearJoinTimers = useCallback(() => {
    if (joinTimeoutRef.current !== null) {
      window.clearTimeout(joinTimeoutRef.current);
      joinTimeoutRef.current = null;
    }
    if (joinRetryRef.current !== null) {
      window.clearTimeout(joinRetryRef.current);
      joinRetryRef.current = null;
    }
  }, []);

  const sendBroadcast = useCallback((message: RealtimeMessage) => {
    const channel = channelRef.current;
    if (!channel) return;
    void channel.send({
      type: "broadcast",
      event: BROADCAST_EVENT,
      payload: message,
    });
  }, []);

  const destroyChannelResources = useCallback(() => {
    clearJoinTimers();
    clientIdToPlayerIdRef.current.clear();
    joinedAcceptedRef.current = false;

    const channel = channelRef.current;
    channelRef.current = null;
    if (channel) {
      const supabase = getSupabaseClient();
      if (supabase) {
        void supabase.removeChannel(channel);
      } else {
        void channel.unsubscribe();
      }
    }
  }, [clearJoinTimers]);

  // Cleanup Supabase Realtime channel & timers on unmount
  useEffect(() => {
    return () => {
      intentionalLeaveRef.current = true;
      destroyChannelResources();
    };
  }, [destroyChannelResources]);

  // 1. Sync visual positions whenever NOT in MOVING phase
  useEffect(() => {
    if (state.phase === "MOVING") return;
    const synced = buildPositionMap(state.players);
    committedPositionsRef.current = synced;
    setVisualPositions(synced);
  }, [state.phase, state.players]);

  // 2. HOST-ONLY: ROLLING -> ROLL_DICE timer (620ms)
  useEffect(() => {
    if (role !== "host" || state.phase !== "ROLLING") return;

    setRollCount((c) => c + 1);

    const timerId = window.setTimeout(() => {
      const d1 = Math.floor(Math.random() * 6) + 1;
      const d2 = Math.floor(Math.random() * 6) + 1;
      dispatch({ type: "ROLL_DICE", payload: { dice: [d1, d2] } });
    }, ROLL_ANIMATION_MS);

    return () => {
      window.clearTimeout(timerId);
    };
  }, [role, state.phase]);

  // 3. MOVING step-by-step animation (Host & Client animate visually, ONLY Host dispatches FINISH_MOVE)
  useEffect(() => {
    if (role === null || state.phase !== "MOVING") return;

    const mover = state.players[state.currentPlayerIndex];
    if (!mover) {
      if (role === "host") {
        dispatch({ type: "FINISH_MOVE" });
      }
      return;
    }

    const startPos = committedPositionsRef.current[mover.id] ?? mover.position;
    const targetPos = mover.position;
    const steps = (targetPos - startPos + BOARD_SIZE) % BOARD_SIZE;

    const timers: number[] = [];

    if (steps === 0) {
      if (role === "host") {
        const finishId = window.setTimeout(() => {
          dispatch({ type: "FINISH_MOVE" });
        }, POST_MOVE_SETTLE_MS);
        timers.push(finishId);
      }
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
        if (role === "host") {
          dispatch({ type: "FINISH_MOVE" });
        }
      }, steps * STEP_ANIMATION_MS + POST_MOVE_SETTLE_MS);
      timers.push(finishTimer);
    }

    return () => {
      for (const id of timers) {
        window.clearTimeout(id);
      }
    };
  }, [role, state.phase, state.currentPlayerIndex, state.players]);

  // 4. HOST-ONLY: Bot AI loop (700ms)
  useEffect(() => {
    if (role !== "host") return;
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
  }, [role, state]);

  // 5. HOST-ONLY: Broadcast authoritative Lobby or GameState whenever state changes
  useEffect(() => {
    if (role !== "host") return;
    if (status !== "waiting" && status !== "playing") return;

    if (state.phase === "LOBBY") {
      sendBroadcast({
        type: "SYNC_LOBBY",
        payload: {
          slots,
          maxPlayers,
          settings: roomSettings,
        },
      });
    } else {
      sendBroadcast({
        type: "SYNC_STATE",
        payload: {
          state,
          slots,
          rollCount,
        },
      });
    }
  }, [
    role,
    status,
    state,
    slots,
    maxPlayers,
    roomSettings,
    rollCount,
    sendBroadcast,
  ]);

  // Host: handle when a client disconnects or leaves the room
  const handleClientDisconnect = useCallback((clientId: string) => {
    const playerId = clientIdToPlayerIdRef.current.get(clientId);
    clientIdToPlayerIdRef.current.delete(clientId);
    if (!playerId) return;

    const currentSlots = slotsRef.current;
    const targetSlot = currentSlots.find((s) => s.id === playerId);
    if (!targetSlot) return;

    if (stateRef.current.phase === "LOBBY") {
      setSlots((prev) => prev.filter((s) => s.id !== playerId));
      return;
    }

    if (targetSlot.connected) {
      setSlots((prev) =>
        prev.map((s) => (s.id === playerId ? { ...s, connected: false } : s))
      );
      dispatch({
        type: "ADD_SYSTEM_LOG",
        payload: {
          message: `${targetSlot.name} đã mất kết nối. Chủ phòng có thể chuyển người này sang Bot AI.`,
          playerId,
          logType: "INFO",
        },
      });
    }
  }, []);

  // Host: handle incoming broadcast messages from Clients
  const handleHostBroadcast = useCallback(
    (raw: unknown) => {
      if (!isRealtimeMessage(raw)) return;

      switch (raw.type) {
        case "JOIN_REQUEST": {
          const { senderClientId, name, avatar } = raw.payload;
          const currentPhase = stateRef.current.phase;
          const currentSlots = slotsRef.current;

          // Idempotent reply if same client retries JOIN_REQUEST
          const existingPlayerId =
            clientIdToPlayerIdRef.current.get(senderClientId);
          if (existingPlayerId) {
            sendBroadcast({
              type: "JOIN_ACCEPTED",
              targetClientId: senderClientId,
              payload: {
                assignedPlayerId: existingPlayerId,
                roomCode: roomCodeRef.current ?? "",
                slots: currentSlots,
                maxPlayers: maxPlayersRef.current,
                settings: roomSettingsRef.current,
                state: stateRef.current,
                rollCount: rollCountRef.current,
              },
            });
            return;
          }

          if (currentPhase !== "LOBBY") {
            sendBroadcast({
              type: "JOIN_REJECTED",
              targetClientId: senderClientId,
              payload: { reason: "Ván đấu đã bắt đầu, không thể vào thêm." },
            });
            return;
          }

          const currentMax = maxPlayersRef.current;
          if (currentSlots.length >= currentMax) {
            sendBroadcast({
              type: "JOIN_REJECTED",
              targetClientId: senderClientId,
              payload: {
                reason: `Phòng đã đầy (${currentSlots.length}/${currentMax} người).`,
              },
            });
            return;
          }

          const { id, color, avatar: assignedAvatar, slotIndex } =
            pickNextSlotIdentity(currentSlots, avatar);
          const cleanName =
            name.trim().slice(0, 18) || `Người chơi ${slotIndex + 1}`;

          const newSlot: OnlineRoomSlot = {
            id,
            peerId: senderClientId,
            name: cleanName,
            avatar: assignedAvatar,
            color,
            isBot: false,
            isHost: false,
            connected: true,
          };

          const nextSlots = [...currentSlots, newSlot];
          slotsRef.current = nextSlots;
          clientIdToPlayerIdRef.current.set(senderClientId, id);
          setSlots(nextSlots);

          sendBroadcast({
            type: "JOIN_ACCEPTED",
            targetClientId: senderClientId,
            payload: {
              assignedPlayerId: id,
              roomCode: roomCodeRef.current ?? "",
              slots: nextSlots,
              maxPlayers: currentMax,
              settings: roomSettingsRef.current,
              state: stateRef.current,
              rollCount: rollCountRef.current,
            },
          });
          break;
        }

        case "PLAYER_ACTION": {
          const { senderClientId, senderPlayerId, action } = raw.payload;
          const mappedPlayerId =
            clientIdToPlayerIdRef.current.get(senderClientId);
          if (!mappedPlayerId || mappedPlayerId !== senderPlayerId) {
            return;
          }

          if (!ALLOWED_CLIENT_ACTION_TYPES.has(action.type)) {
            return;
          }

          const activeState = stateRef.current;
          const activePlayer =
            activeState.players[activeState.currentPlayerIndex];
          if (
            !activePlayer ||
            activePlayer.isBot ||
            activePlayer.isBankrupt ||
            activePlayer.id !== mappedPlayerId
          ) {
            return;
          }

          dispatch(action);
          break;
        }

        case "LEAVE_ROOM": {
          handleClientDisconnect(raw.payload.senderClientId);
          break;
        }

        default:
          break;
      }
    },
    [handleClientDisconnect, sendBroadcast]
  );

  // Create Online Room (Host over Supabase Realtime WSS)
  const createRoom = useCallback(
    (profile: OnlineProfileInput) => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setError(
          "Thiếu cấu hình Supabase (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)."
        );
        setStatus("error");
        return;
      }

      intentionalLeaveRef.current = false;
      destroyChannelResources();
      dispatch({ type: "RESET_GAME" });
      setDismissedCardSignature(null);
      setRollCount(0);
      setError(null);
      setHostDisconnectedReason(null);
      setRole("host");
      setStatus("connecting");

      const code = generateRoomCode();
      const myClientId = generateClientId("host");
      myClientIdRef.current = myClientId;

      const hostSlot: OnlineRoomSlot = {
        id: "p1",
        peerId: myClientId,
        name: profile.name.trim().slice(0, 18) || "Chủ phòng",
        avatar: profile.avatar,
        color: PLAYER_COLORS[0],
        isBot: false,
        isHost: true,
        connected: true,
      };

      const channel = supabase.channel(`${CHANNEL_PREFIX}${code}`, {
        config: {
          broadcast: { self: false, ack: false },
          presence: { key: myClientId },
        },
      });
      channelRef.current = channel;

      channel
        .on("broadcast", { event: BROADCAST_EVENT }, ({ payload }) => {
          handleHostBroadcast(payload);
        })
        .on("presence", { event: "leave" }, ({ key }) => {
          if (key && key !== myClientId) {
            handleClientDisconnect(key);
          }
        })
        .subscribe((subStatus) => {
          if (intentionalLeaveRef.current) return;

          if (subStatus === "SUBSCRIBED") {
            void channel.track({
              role: "host",
              clientId: myClientId,
              playerId: "p1",
            });
            setRoomCode(code);
            setLocalPlayerId("p1");
            setSlots([hostSlot]);
            setMaxPlayers(DEFAULT_MAX_PLAYERS);
            setRoomSettings({ ...DEFAULT_GAME_SETTINGS });
            setStatus("waiting");
          } else if (subStatus === "CHANNEL_ERROR" || subStatus === "TIMED_OUT") {
            destroyChannelResources();
            setRole(null);
            setStatus("error");
            setError(
              "Không thể kết nối máy chủ Supabase Realtime. Vui lòng kiểm tra mạng và thử lại."
            );
          }
        });
    },
    [destroyChannelResources, handleHostBroadcast, handleClientDisconnect]
  );

  // Join Online Room (Client over Supabase Realtime WSS)
  const joinRoom = useCallback(
    (rawCode: string, profile: OnlineProfileInput) => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setError(
          "Thiếu cấu hình Supabase (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)."
        );
        setStatus("error");
        return;
      }

      const normalized = normalizeRoomCode(rawCode);
      if (normalized.length !== ROOM_CODE_LENGTH) {
        setError("Mã phòng phải gồm đúng 6 ký tự (ví dụ: K8M2P9).");
        setStatus("error");
        return;
      }

      intentionalLeaveRef.current = false;
      destroyChannelResources();
      dispatch({ type: "RESET_GAME" });
      setDismissedCardSignature(null);
      setRollCount(0);
      setError(null);
      setHostDisconnectedReason(null);
      setRole("client");
      setRoomCode(normalized);
      setStatus("connecting");

      const myClientId = generateClientId("client");
      myClientIdRef.current = myClientId;
      joinedAcceptedRef.current = false;

      const cleanName = profile.name.trim().slice(0, 18) || "Khách";

      joinTimeoutRef.current = window.setTimeout(() => {
        if (intentionalLeaveRef.current || joinedAcceptedRef.current) return;
        destroyChannelResources();
        setRole(null);
        setRoomCode(null);
        setStatus("error");
        setError(
          `Không tìm thấy phòng "${normalized}" hoặc chủ phòng chưa mở phòng. Hãy kiểm tra lại mã.`
        );
      }, JOIN_TIMEOUT_MS);

      const channel = supabase.channel(`${CHANNEL_PREFIX}${normalized}`, {
        config: {
          broadcast: { self: false, ack: false },
          presence: { key: myClientId },
        },
      });
      channelRef.current = channel;

      const sendJoinRequest = () => {
        if (joinedAcceptedRef.current || intentionalLeaveRef.current) return;
        void channel.send({
          type: "broadcast",
          event: BROADCAST_EVENT,
          payload: {
            type: "JOIN_REQUEST",
            payload: {
              senderClientId: myClientId,
              name: cleanName,
              avatar: profile.avatar,
            },
          } satisfies RealtimeMessage,
        });
      };

      channel
        .on("broadcast", { event: BROADCAST_EVENT }, ({ payload }) => {
          if (!isRealtimeMessage(payload)) return;

          switch (payload.type) {
            case "JOIN_ACCEPTED": {
              if (payload.targetClientId !== myClientId) return;
              joinedAcceptedRef.current = true;
              clearJoinTimers();
              setLocalPlayerId(payload.payload.assignedPlayerId);
              setRoomCode(payload.payload.roomCode || normalized);
              setSlots(payload.payload.slots);
              setMaxPlayers(
                Math.min(
                  MAX_PLAYERS,
                  Math.max(
                    MIN_PLAYERS,
                    payload.payload.maxPlayers ?? DEFAULT_MAX_PLAYERS
                  )
                )
              );
              setRoomSettings(payload.payload.settings);
              setRollCount(payload.payload.rollCount);
              dispatch({
                type: "__APPLY_HOST_STATE__",
                payload: payload.payload.state,
              });
              setStatus(
                payload.payload.state.phase === "LOBBY" ? "waiting" : "playing"
              );
              break;
            }

            case "JOIN_REJECTED": {
              if (payload.targetClientId !== myClientId) return;
              clearJoinTimers();
              intentionalLeaveRef.current = true;
              destroyChannelResources();
              setRole(null);
              setRoomCode(null);
              setError(payload.payload.reason);
              setStatus("error");
              break;
            }

            case "SYNC_LOBBY": {
              if (!joinedAcceptedRef.current) return;
              setSlots(payload.payload.slots);
              setMaxPlayers(
                Math.min(
                  MAX_PLAYERS,
                  Math.max(
                    MIN_PLAYERS,
                    payload.payload.maxPlayers ?? DEFAULT_MAX_PLAYERS
                  )
                )
              );
              setRoomSettings(payload.payload.settings);
              break;
            }

            case "SYNC_STATE": {
              if (!joinedAcceptedRef.current) return;
              setSlots(payload.payload.slots);
              setRollCount(payload.payload.rollCount);
              dispatch({
                type: "__APPLY_HOST_STATE__",
                payload: payload.payload.state,
              });
              setStatus("playing");
              break;
            }

            case "HOST_CLOSED": {
              clearJoinTimers();
              intentionalLeaveRef.current = true;
              destroyChannelResources();
              setHostDisconnectedReason(
                payload.payload.reason || "Chủ phòng đã đóng phòng."
              );
              setStatus("disconnected");
              break;
            }

            default:
              break;
          }
        })
        .on("presence", { event: "leave" }, ({ leftPresences }) => {
          if (intentionalLeaveRef.current || !joinedAcceptedRef.current) return;
          const hostLeft = Array.isArray(leftPresences)
            ? leftPresences.some((entry) => {
                const rec = entry as { role?: unknown };
                return rec.role === "host";
              })
            : false;
          if (hostLeft) {
            clearJoinTimers();
            intentionalLeaveRef.current = true;
            destroyChannelResources();
            setHostDisconnectedReason(
              "Chủ phòng đã thoát phòng hoặc mất kết nối mạng."
            );
            setStatus("disconnected");
          }
        })
        .subscribe((subStatus) => {
          if (intentionalLeaveRef.current) return;

          if (subStatus === "SUBSCRIBED") {
            void channel.track({
              role: "client",
              clientId: myClientId,
            });
            sendJoinRequest();
            joinRetryRef.current = window.setTimeout(
              sendJoinRequest,
              JOIN_RETRY_MS
            );
          } else if (subStatus === "CHANNEL_ERROR" || subStatus === "TIMED_OUT") {
            clearJoinTimers();
            destroyChannelResources();
            setRole(null);
            setRoomCode(null);
            setStatus("error");
            setError(
              "Lỗi kết nối máy chủ Supabase Realtime. Vui lòng kiểm tra mạng và thử lại."
            );
          }
        });
    },
    [clearJoinTimers, destroyChannelResources]
  );

  // Leave Room / Reset Online Session
  const leaveRoom = useCallback(() => {
    intentionalLeaveRef.current = true;

    if (roleRef.current === "host") {
      sendBroadcast({
        type: "HOST_CLOSED",
        payload: { reason: "Chủ phòng đã rời phòng." },
      });
    } else if (
      roleRef.current === "client" &&
      myClientIdRef.current &&
      localPlayerIdRef.current
    ) {
      sendBroadcast({
        type: "LEAVE_ROOM",
        payload: {
          senderClientId: myClientIdRef.current,
          playerId: localPlayerIdRef.current,
        },
      });
    }

    destroyChannelResources();
    dispatch({ type: "RESET_GAME" });
    setRole(null);
    setStatus("idle");
    setRoomCode(null);
    setLocalPlayerId(null);
    setSlots([]);
    setMaxPlayers(DEFAULT_MAX_PLAYERS);
    setRoomSettings({ ...DEFAULT_GAME_SETTINGS });
    setError(null);
    setHostDisconnectedReason(null);
    setRollCount(0);
    setDismissedCardSignature(null);
  }, [destroyChannelResources, sendBroadcast]);

  const clearError = useCallback(() => {
    setError(null);
    if (status === "error") {
      setStatus("idle");
    }
  }, [status]);

  // Host Lobby Actions
  const addBot = useCallback(() => {
    if (roleRef.current !== "host" || stateRef.current.phase !== "LOBBY") {
      return;
    }
    setSlots((prev) => {
      if (prev.length >= maxPlayersRef.current) return prev;
      const { id, color, avatar, slotIndex } = pickNextSlotIdentity(prev);
      const usedNames = new Set(prev.map((s) => s.name));
      const botName =
        BOT_NAMES.find((n) => !usedNames.has(n)) ??
        BOT_NAMES[slotIndex % BOT_NAMES.length];

      const botSlot: OnlineRoomSlot = {
        id,
        peerId: null,
        name: botName,
        avatar,
        color,
        isBot: true,
        isHost: false,
        connected: true,
      };
      return [...prev, botSlot];
    });
  }, []);

  const removeBot = useCallback((slotId: string) => {
    if (roleRef.current !== "host" || stateRef.current.phase !== "LOBBY") {
      return;
    }
    setSlots((prev) =>
      prev.filter((s) => !(s.id === slotId && s.isBot && !s.isHost))
    );
  }, []);

  const updateMaxPlayers = useCallback((nextMax: number) => {
    if (roleRef.current !== "host" || stateRef.current.phase !== "LOBBY") {
      return;
    }
    const minAllowed = Math.max(MIN_PLAYERS, slotsRef.current.length);
    const clamped = Math.min(MAX_PLAYERS, Math.max(minAllowed, nextMax));
    setMaxPlayers(clamped);
  }, []);

  const updateRoomSettings = useCallback((next: GameSettings) => {
    if (roleRef.current !== "host" || stateRef.current.phase !== "LOBBY") {
      return;
    }
    setRoomSettings({ ...DEFAULT_GAME_SETTINGS, ...next });
  }, []);

  const startOnlineGame = useCallback(() => {
    if (roleRef.current !== "host" || stateRef.current.phase !== "LOBBY") {
      return;
    }
    const currentSlots = slotsRef.current;
    if (currentSlots.length < MIN_PLAYERS) return;

    const players: PlayerSetupInput[] = currentSlots.map((slot) => ({
      id: slot.id,
      name: slot.name,
      avatar: slot.avatar,
      color: slot.color,
      isBot: slot.isBot,
    }));

    setDismissedCardSignature(null);
    setRollCount(0);
    setStatus("playing");

    dispatch({
      type: "START_GAME",
      payload: {
        players,
        settings: { ...DEFAULT_GAME_SETTINGS, ...roomSettingsRef.current },
        chanceDeckOrder: shuffleIndices(CHANCE_CARDS.length),
        communityDeckOrder: shuffleIndices(COMMUNITY_CHEST_CARDS.length),
      },
    });
  }, []);

  // Host converts a disconnected Client slot into Bot AI mid-game
  const convertPlayerToBot = useCallback((playerId: string) => {
    if (roleRef.current !== "host") return;
    setSlots((prev) =>
      prev.map((s) =>
        s.id === playerId ? { ...s, isBot: true, connected: true } : s
      )
    );
    dispatch({
      type: "CONVERT_PLAYER_TO_BOT",
      payload: { playerId },
    });
  }, []);

  // Unified Player Action Dispatcher (Host runs locally; Client broadcasts to Host)
  const sendPlayerAction = useCallback(
    (action: GameAction) => {
      const activeRole = roleRef.current;
      const myId = localPlayerIdRef.current;
      const myClientId = myClientIdRef.current;
      const activeState = stateRef.current;
      const activePlayer = activeState.players[activeState.currentPlayerIndex];

      if (
        !activeRole ||
        !myId ||
        !myClientId ||
        !activePlayer ||
        activePlayer.isBot ||
        activePlayer.isBankrupt ||
        activePlayer.id !== myId
      ) {
        return;
      }

      if (activeRole === "host") {
        dispatch(action);
        return;
      }

      if (activeRole === "client") {
        sendBroadcast({
          type: "PLAYER_ACTION",
          payload: {
            senderClientId: myClientId,
            senderPlayerId: myId,
            action,
          },
        });
      }
    },
    [sendBroadcast]
  );

  const rollDice = useCallback(
    () => sendPlayerAction({ type: "START_ROLL" }),
    [sendPlayerAction]
  );
  const buyProperty = useCallback(
    () => sendPlayerAction({ type: "BUY_PROPERTY" }),
    [sendPlayerAction]
  );
  const skipBuy = useCallback(
    () => sendPlayerAction({ type: "SKIP_BUY" }),
    [sendPlayerAction]
  );
  const payJailFine = useCallback(
    () => sendPlayerAction({ type: "PAY_JAIL_FINE" }),
    [sendPlayerAction]
  );
  const useJailCard = useCallback(
    () => sendPlayerAction({ type: "USE_JAIL_CARD" }),
    [sendPlayerAction]
  );
  const buildHouse = useCallback(
    (tileId: number) =>
      sendPlayerAction({ type: "BUILD_HOUSE", payload: { tileId } }),
    [sendPlayerAction]
  );
  const sellHouse = useCallback(
    (tileId: number) =>
      sendPlayerAction({ type: "SELL_HOUSE", payload: { tileId } }),
    [sendPlayerAction]
  );
  const mortgageProperty = useCallback(
    (tileId: number) =>
      sendPlayerAction({ type: "MORTGAGE_PROPERTY", payload: { tileId } }),
    [sendPlayerAction]
  );
  const unmortgageProperty = useCallback(
    (tileId: number) =>
      sendPlayerAction({ type: "UNMORTGAGE_PROPERTY", payload: { tileId } }),
    [sendPlayerAction]
  );
  const endTurn = useCallback(
    () => sendPlayerAction({ type: "END_TURN" }),
    [sendPlayerAction]
  );
  const declareBankruptcy = useCallback(
    () => sendPlayerAction({ type: "DECLARE_BANKRUPTCY" }),
    [sendPlayerAction]
  );

  return {
    role,
    status,
    roomCode,
    localPlayerId,
    slots,
    maxPlayers,
    roomSettings,
    error,
    hostDisconnectedReason,
    connectedCount,
    state,
    currentPlayer,
    winner,
    visualPositions,
    rollCount,
    activeCardModal,
    canControlCurrentTurn,
    dismissCardModal,
    createRoom,
    joinRoom,
    leaveRoom,
    clearError,
    addBot,
    removeBot,
    updateMaxPlayers,
    updateRoomSettings,
    startOnlineGame,
    convertPlayerToBot,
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
