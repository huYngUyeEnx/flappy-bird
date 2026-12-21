import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import Peer, { DataConnection } from "peerjs";
import {
  BOARD_SIZE,
  CHANCE_CARDS,
  COMMUNITY_CHEST_CARDS,
  DEFAULT_GAME_SETTINGS,
} from "../constants";
import { getBotDecision } from "../engine/botAI";
import { createInitialGameState, gameReducer } from "../engine/gameReducer";
import {
  CHARACTER_OPTIONS,
  PLAYER_COLORS,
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

const PEER_PREFIX = "rgp-monopoly-v1-";
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Excludes 0, O, 1, I
const ROOM_CODE_LENGTH = 6;

const ROLL_ANIMATION_MS = 620;
const STEP_ANIMATION_MS = 165;
const POST_MOVE_SETTLE_MS = 200;
const BOT_THINK_DELAY_MS = 700;
const JOIN_TIMEOUT_MS = 12000;

const SLOT_IDS: readonly string[] = ["p1", "p2", "p3", "p4"] as const;
const BOT_NAMES: readonly string[] = [
  "Bot Minh",
  "Bot Lan",
  "Bot Hùng",
  "Bot An",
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

type PeerMessage =
  | {
      type: "JOIN_REQUEST";
      payload: { name: string; avatar: string };
    }
  | {
      type: "JOIN_ACCEPTED";
      payload: {
        assignedPlayerId: string;
        roomCode: string;
        slots: OnlineRoomSlot[];
        settings: GameSettings;
        state: GameState;
        rollCount: number;
      };
    }
  | {
      type: "JOIN_REJECTED";
      payload: { reason: string };
    }
  | {
      type: "SYNC_LOBBY";
      payload: {
        slots: OnlineRoomSlot[];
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
        senderPlayerId: string;
        action: GameAction;
      };
    }
  | {
      type: "LEAVE_ROOM";
      payload: { playerId: string };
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

function isPeerMessage(raw: unknown): raw is PeerMessage {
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

function pickNextSlotIdentity(existing: OnlineRoomSlot[]): {
  id: string;
  color: string;
  slotIndex: number;
} {
  const usedIds = new Set(existing.map((s) => s.id));
  const usedColors = new Set(existing.map((s) => s.color));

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

  return { id, color, slotIndex };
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

  // Refs for PeerJS callbacks (prevents stale closures)
  const peerRef = useRef<Peer | null>(null);
  const clientConnsRef = useRef<Map<string, DataConnection>>(new Map());
  const peerToPlayerIdRef = useRef<Map<string, string>>(new Map());
  const hostConnRef = useRef<DataConnection | null>(null);
  const joinTimeoutRef = useRef<number | null>(null);
  const intentionalLeaveRef = useRef<boolean>(false);

  const stateRef = useRef<GameState>(state);
  const slotsRef = useRef<OnlineRoomSlot[]>(slots);
  const roomSettingsRef = useRef<GameSettings>(roomSettings);
  const roleRef = useRef<OnlineRole>(role);
  const roomCodeRef = useRef<string | null>(roomCode);
  const rollCountRef = useRef<number>(rollCount);
  const localPlayerIdRef = useRef<string | null>(localPlayerId);

  stateRef.current = state;
  slotsRef.current = slots;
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

  const clearJoinTimeout = useCallback(() => {
    if (joinTimeoutRef.current !== null) {
      window.clearTimeout(joinTimeoutRef.current);
      joinTimeoutRef.current = null;
    }
  }, []);

  const broadcastToClients = useCallback((message: PeerMessage) => {
    for (const conn of clientConnsRef.current.values()) {
      if (conn.open) {
        try {
          conn.send(message);
        } catch {
          // Ignore send errors on closing sockets
        }
      }
    }
  }, []);

  const destroyPeerResources = useCallback(() => {
    clearJoinTimeout();

    for (const conn of clientConnsRef.current.values()) {
      try {
        conn.close();
      } catch {
        // Ignore close errors
      }
    }
    clientConnsRef.current.clear();
    peerToPlayerIdRef.current.clear();

    if (hostConnRef.current) {
      try {
        hostConnRef.current.close();
      } catch {
        // Ignore close errors
      }
      hostConnRef.current = null;
    }

    if (peerRef.current) {
      try {
        peerRef.current.destroy();
      } catch {
        // Ignore destroy errors
      }
      peerRef.current = null;
    }
  }, [clearJoinTimeout]);

  // Cleanup all PeerJS connections & timeouts on unmount
  useEffect(() => {
    return () => {
      intentionalLeaveRef.current = true;
      destroyPeerResources();
    };
  }, [destroyPeerResources]);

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

  // 3. MOVING step-by-step animation (BOTH Host & Client animate smoothly, ONLY Host dispatches FINISH_MOVE)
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

  // 5. HOST-ONLY: Broadcast latest GameState or Lobby snapshot whenever authoritative state updates
  useEffect(() => {
    if (role !== "host") return;
    if (status !== "waiting" && status !== "playing") return;

    if (state.phase === "LOBBY") {
      broadcastToClients({
        type: "SYNC_LOBBY",
        payload: {
          slots,
          settings: roomSettings,
        },
      });
    } else {
      broadcastToClients({
        type: "SYNC_STATE",
        payload: {
          state,
          slots,
          rollCount,
        },
      });
    }
  }, [role, status, state, slots, roomSettings, rollCount, broadcastToClients]);

  // Host: handle when a client disconnects cleanly or drops network
  const handleClientDisconnect = useCallback((clientPeerId: string) => {
    const playerId = peerToPlayerIdRef.current.get(clientPeerId);
    clientConnsRef.current.delete(clientPeerId);
    peerToPlayerIdRef.current.delete(clientPeerId);

    if (!playerId) return;

    const currentSlots = slotsRef.current;
    const targetSlot = currentSlots.find((s) => s.id === playerId);
    if (!targetSlot) return;

    if (stateRef.current.phase === "LOBBY") {
      // Remove player from Waiting Room
      setSlots((prev) => prev.filter((s) => s.id !== playerId));
      return;
    }

    // Active match: keep slot, flag as disconnected, log event so Host can convert to Bot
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

  // Host: handle incoming message from a Client connection
  const handleHostIncomingData = useCallback(
    (conn: DataConnection, raw: unknown) => {
      if (!isPeerMessage(raw)) return;

      switch (raw.type) {
        case "JOIN_REQUEST": {
          const currentPhase = stateRef.current.phase;
          const currentSlots = slotsRef.current;

          if (currentPhase !== "LOBBY") {
            conn.send({
              type: "JOIN_REJECTED",
              payload: { reason: "Ván đấu đã bắt đầu, không thể vào thêm." },
            } satisfies PeerMessage);
            return;
          }

          if (currentSlots.length >= 4) {
            conn.send({
              type: "JOIN_REJECTED",
              payload: { reason: "Phòng đã đủ tối đa 4 người chơi." },
            } satisfies PeerMessage);
            return;
          }

          // Guard against duplicate join from same peer
          if (peerToPlayerIdRef.current.has(conn.peer)) {
            return;
          }

          const { id, color, slotIndex } = pickNextSlotIdentity(currentSlots);
          const cleanName =
            raw.payload.name.trim().slice(0, 18) ||
            `Người chơi ${slotIndex + 1}`;

          const newSlot: OnlineRoomSlot = {
            id,
            peerId: conn.peer,
            name: cleanName,
            avatar: raw.payload.avatar,
            color,
            isBot: false,
            isHost: false,
            connected: true,
          };

          const nextSlots = [...currentSlots, newSlot];
          slotsRef.current = nextSlots;
          clientConnsRef.current.set(conn.peer, conn);
          peerToPlayerIdRef.current.set(conn.peer, id);
          setSlots(nextSlots);

          conn.send({
            type: "JOIN_ACCEPTED",
            payload: {
              assignedPlayerId: id,
              roomCode: roomCodeRef.current ?? "",
              slots: nextSlots,
              settings: roomSettingsRef.current,
              state: stateRef.current,
              rollCount: rollCountRef.current,
            },
          } satisfies PeerMessage);
          break;
        }

        case "PLAYER_ACTION": {
          const mappedPlayerId = peerToPlayerIdRef.current.get(conn.peer);
          if (!mappedPlayerId || mappedPlayerId !== raw.payload.senderPlayerId) {
            return;
          }

          const incomingAction = raw.payload.action;
          if (!ALLOWED_CLIENT_ACTION_TYPES.has(incomingAction.type)) {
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

          dispatch(incomingAction);
          break;
        }

        case "LEAVE_ROOM": {
          handleClientDisconnect(conn.peer);
          break;
        }

        default:
          break;
      }
    },
    [handleClientDisconnect]
  );

  // Create Online Room (Host)
  const createRoom = useCallback(
    (profile: OnlineProfileInput) => {
      intentionalLeaveRef.current = false;
      destroyPeerResources();
      dispatch({ type: "RESET_GAME" });
      setDismissedCardSignature(null);
      setRollCount(0);
      setError(null);
      setHostDisconnectedReason(null);
      setRole("host");
      setStatus("connecting");

      const initHostPeer = (attempt: number) => {
        const code = generateRoomCode();
        const fullPeerId = `${PEER_PREFIX}${code}`;

        const hostSlot: OnlineRoomSlot = {
          id: "p1",
          peerId: fullPeerId,
          name: profile.name.trim().slice(0, 18) || "Chủ phòng",
          avatar: profile.avatar,
          color: PLAYER_COLORS[0],
          isBot: false,
          isHost: true,
          connected: true,
        };

        const peer = new Peer(fullPeerId);
        peerRef.current = peer;

        peer.on("open", () => {
          setRoomCode(code);
          setLocalPlayerId("p1");
          setSlots([hostSlot]);
          setRoomSettings({ ...DEFAULT_GAME_SETTINGS });
          setStatus("waiting");
        });

        peer.on("connection", (conn) => {
          conn.on("data", (data) => {
            handleHostIncomingData(conn, data);
          });
          conn.on("close", () => {
            handleClientDisconnect(conn.peer);
          });
          conn.on("error", () => {
            handleClientDisconnect(conn.peer);
          });
        });

        peer.on("error", (err: { type?: string }) => {
          if (intentionalLeaveRef.current) return;
          if (err.type === "unavailable-id" && attempt < 2) {
            try {
              peer.destroy();
            } catch {
              // ignore
            }
            initHostPeer(attempt + 1);
            return;
          }
          setError(
            "Không thể tạo phòng Online lúc này. Kiểm tra kết nối mạng và thử lại."
          );
          setStatus("error");
          setRole(null);
        });
      };

      initHostPeer(0);
    },
    [destroyPeerResources, handleHostIncomingData, handleClientDisconnect]
  );

  // Join Online Room (Client)
  const joinRoom = useCallback(
    (rawCode: string, profile: OnlineProfileInput) => {
      const normalized = normalizeRoomCode(rawCode);
      if (normalized.length !== ROOM_CODE_LENGTH) {
        setError("Mã phòng phải gồm đúng 6 ký tự (ví dụ: K8M2P9).");
        setStatus("error");
        return;
      }

      intentionalLeaveRef.current = false;
      destroyPeerResources();
      dispatch({ type: "RESET_GAME" });
      setDismissedCardSignature(null);
      setRollCount(0);
      setError(null);
      setHostDisconnectedReason(null);
      setRole("client");
      setRoomCode(normalized);
      setStatus("connecting");

      const peer = new Peer();
      peerRef.current = peer;

      joinTimeoutRef.current = window.setTimeout(() => {
        if (intentionalLeaveRef.current) return;
        destroyPeerResources();
        setRole(null);
        setRoomCode(null);
        setStatus("error");
        setError(
          `Không tìm thấy phòng "${normalized}" hoặc kết nối quá hạn. Kiểm tra lại mã phòng.`
        );
      }, JOIN_TIMEOUT_MS);

      peer.on("open", () => {
        const hostPeerId = `${PEER_PREFIX}${normalized}`;
        const conn = peer.connect(hostPeerId, { reliable: true });
        hostConnRef.current = conn;

        conn.on("open", () => {
          conn.send({
            type: "JOIN_REQUEST",
            payload: {
              name: profile.name.trim().slice(0, 18) || "Khách",
              avatar: profile.avatar,
            },
          } satisfies PeerMessage);
        });

        conn.on("data", (raw) => {
          if (!isPeerMessage(raw)) return;

          switch (raw.type) {
            case "JOIN_ACCEPTED": {
              clearJoinTimeout();
              setLocalPlayerId(raw.payload.assignedPlayerId);
              setRoomCode(raw.payload.roomCode || normalized);
              setSlots(raw.payload.slots);
              setRoomSettings(raw.payload.settings);
              setRollCount(raw.payload.rollCount);
              dispatch({
                type: "__APPLY_HOST_STATE__",
                payload: raw.payload.state,
              });
              setStatus(
                raw.payload.state.phase === "LOBBY" ? "waiting" : "playing"
              );
              break;
            }

            case "JOIN_REJECTED": {
              clearJoinTimeout();
              intentionalLeaveRef.current = true;
              destroyPeerResources();
              setRole(null);
              setRoomCode(null);
              setError(raw.payload.reason);
              setStatus("error");
              break;
            }

            case "SYNC_LOBBY": {
              setSlots(raw.payload.slots);
              setRoomSettings(raw.payload.settings);
              break;
            }

            case "SYNC_STATE": {
              setSlots(raw.payload.slots);
              setRollCount(raw.payload.rollCount);
              dispatch({
                type: "__APPLY_HOST_STATE__",
                payload: raw.payload.state,
              });
              setStatus("playing");
              break;
            }

            case "HOST_CLOSED": {
              clearJoinTimeout();
              intentionalLeaveRef.current = true;
              destroyPeerResources();
              setHostDisconnectedReason(
                raw.payload.reason || "Chủ phòng đã đóng phòng."
              );
              setStatus("disconnected");
              break;
            }

            default:
              break;
          }
        });

        conn.on("close", () => {
          clearJoinTimeout();
          if (intentionalLeaveRef.current) return;
          destroyPeerResources();
          setHostDisconnectedReason(
            "Chủ phòng đã thoát phòng hoặc mất kết nối mạng."
          );
          setStatus("disconnected");
        });

        conn.on("error", () => {
          clearJoinTimeout();
          if (intentionalLeaveRef.current) return;
          destroyPeerResources();
          setHostDisconnectedReason("Mất kết nối tới chủ phòng.");
          setStatus("disconnected");
        });
      });

      peer.on("error", (err: { type?: string }) => {
        clearJoinTimeout();
        if (intentionalLeaveRef.current) return;
        destroyPeerResources();
        setRole(null);
        setRoomCode(null);
        setStatus("error");
        setError(
          err.type === "peer-unavailable"
            ? `Không tìm thấy phòng "${normalized}". Hãy kiểm tra lại mã phòng.`
            : "Lỗi kết nối mạng PeerJS. Vui lòng thử lại."
        );
      });
    },
    [clearJoinTimeout, destroyPeerResources]
  );

  // Leave Room / Reset Online Session
  const leaveRoom = useCallback(() => {
    intentionalLeaveRef.current = true;

    if (roleRef.current === "host") {
      broadcastToClients({
        type: "HOST_CLOSED",
        payload: { reason: "Chủ phòng đã rời phòng." },
      });
    } else if (
      roleRef.current === "client" &&
      hostConnRef.current?.open &&
      localPlayerIdRef.current
    ) {
      try {
        hostConnRef.current.send({
          type: "LEAVE_ROOM",
          payload: { playerId: localPlayerIdRef.current },
        } satisfies PeerMessage);
      } catch {
        // ignore
      }
    }

    destroyPeerResources();
    dispatch({ type: "RESET_GAME" });
    setRole(null);
    setStatus("idle");
    setRoomCode(null);
    setLocalPlayerId(null);
    setSlots([]);
    setRoomSettings({ ...DEFAULT_GAME_SETTINGS });
    setError(null);
    setHostDisconnectedReason(null);
    setRollCount(0);
    setDismissedCardSignature(null);
  }, [broadcastToClients, destroyPeerResources]);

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
      if (prev.length >= 4) return prev;
      const { id, color, slotIndex } = pickNextSlotIdentity(prev);
      const usedAvatars = new Set(prev.map((s) => s.avatar));
      const pickedAvatar =
        CHARACTER_OPTIONS.find((c) => !usedAvatars.has(c.id))?.id ??
        CHARACTER_OPTIONS[slotIndex % CHARACTER_OPTIONS.length].id;

      const botSlot: OnlineRoomSlot = {
        id,
        peerId: null,
        name: BOT_NAMES[slotIndex % BOT_NAMES.length],
        avatar: pickedAvatar,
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
    if (currentSlots.length < 2) return;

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

  // Unified Player Action Dispatcher (Host dispatches locally after check; Client sends to Host)
  const sendPlayerAction = useCallback((action: GameAction) => {
    const activeRole = roleRef.current;
    const myId = localPlayerIdRef.current;
    const activeState = stateRef.current;
    const activePlayer = activeState.players[activeState.currentPlayerIndex];

    if (
      !activeRole ||
      !myId ||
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

    if (activeRole === "client" && hostConnRef.current?.open) {
      hostConnRef.current.send({
        type: "PLAYER_ACTION",
        payload: {
          senderPlayerId: myId,
          action,
        },
      } satisfies PeerMessage);
    }
  }, []);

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
