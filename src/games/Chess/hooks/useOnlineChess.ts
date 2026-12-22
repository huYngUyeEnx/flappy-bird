import { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getSupabaseClient } from "../../Monopoly/engine/supabaseClient";
import { ChessSoundEngine } from "../audio/chessSound";
import { TIME_CONTROLS } from "../constants";
import { ChessEngine } from "../engine/chessEngine";
import type {
  ChessColor,
  ChessSnapshot,
  ChessSquare,
  GameOverSummary,
  LastMoveInfo,
  OnlineChessMessage,
  OnlinePhase,
  OnlinePlayerSlot,
  OnlineRole,
  OnlineRoomConfig,
  PendingDrawOffer,
  PendingPromotion,
  PromotionPiece,
} from "../types";

const CHANNEL_PREFIX = "chess-room-";
const BROADCAST_EVENT = "chess";
const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Excludes 0, O, 1, I
const ROOM_CODE_LENGTH = 6;
const SESSION_CLIENT_ID_KEY = "chess_online_client_id_v1";

const JOIN_RETRY_MS = 1400;
const JOIN_TIMEOUT_MS = 9500;
const CLOCK_HEARTBEAT_MS = 5000;
const GRACE_WINDOW_SECONDS = 30;
const DRAW_OFFER_COOLDOWN_SECONDS = 15;
const MOVE_PENDING_TIMEOUT_MS = 2200;

const DEFAULT_ONLINE_CONFIG: OnlineRoomConfig = {
  hostColorPref: "w",
  timeControl: "RAPID_10_0",
};

function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const idx = Math.floor(Math.random() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

function getOrCreateSessionClientId(): string {
  if (typeof window === "undefined") {
    return `c-${Math.random().toString(36).slice(2, 12)}`;
  }
  try {
    const existing = window.sessionStorage.getItem(SESSION_CLIENT_ID_KEY);
    if (existing && existing.length >= 6) return existing;
    const generated =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `c-${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`
        : `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    window.sessionStorage.setItem(SESSION_CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

function isOnlineChessMessage(raw: unknown): raw is OnlineChessMessage {
  if (!raw || typeof raw !== "object") return false;
  const candidate = raw as { type?: unknown };
  return typeof candidate.type === "string";
}

function deriveGameOver(snap: ChessSnapshot): GameOverSummary | null {
  if (!snap.isGameOver) return null;
  if (snap.isCheckmate) {
    return {
      winner: snap.turn === "w" ? "b" : "w",
      reason: "checkmate",
    };
  }
  return {
    winner: "draw",
    reason: snap.drawReason ?? "draw",
  };
}

export interface UseOnlineChessReturn {
  supabaseConfigured: boolean;
  myClientId: string;
  role: OnlineRole | null;
  phase: OnlinePhase;
  roomCode: string | null;
  roomConfig: OnlineRoomConfig;
  hostSlot: OnlinePlayerSlot | null;
  guestSlot: OnlinePlayerSlot | null;
  mySlot: OnlinePlayerSlot | null;
  opponentSlot: OnlinePlayerSlot | null;
  myColor: ChessColor | null;
  errorMessage: string | null;
  statusNotice: string | null;
  liveSnapshot: ChessSnapshot;
  displayedSnapshot: ChessSnapshot;
  flipped: boolean;
  selectedSquare: ChessSquare | null;
  pendingPromotion: PendingPromotion | null;
  canInteractBoard: boolean;
  isMovePending: boolean;
  isReviewingHistory: boolean;
  viewedPly: number;
  totalPlies: number;
  clocksMs: { w: number | null; b: number | null };
  gameOver: GameOverSummary | null;
  incomingDrawOffer: PendingDrawOffer | null;
  outgoingDrawPending: boolean;
  drawCooldownSec: number;
  rematchVotes: string[];
  hasVotedRematch: boolean;
  opponentVotedRematch: boolean;
  disconnectGraceSec: number | null;
  opponentLeftExplicitly: boolean;
  canClaimAbandon: boolean;
  isMuted: boolean;
  createRoom: (playerName: string, initialConfig: OnlineRoomConfig) => void;
  joinRoom: (roomCodeInput: string, playerName: string) => void;
  updateRoomConfig: (nextConfig: OnlineRoomConfig) => void;
  startMatch: () => void;
  leaveRoom: () => void;
  selectSquare: (square: ChessSquare | null) => void;
  attemptMove: (from: ChessSquare, to: ChessSquare) => boolean;
  confirmPromotion: (piece: PromotionPiece) => void;
  cancelPromotion: () => void;
  toggleFlip: () => void;
  offerDraw: () => void;
  respondDrawOffer: (accepted: boolean) => void;
  resignMatch: () => void;
  requestRematch: () => void;
  claimAbandonWin: () => void;
  toggleMute: () => void;
  jumpToPly: (ply: number) => void;
  jumpToStart: () => void;
  stepReviewBack: () => void;
  stepReviewForward: () => void;
  jumpToLive: () => void;
  clearError: () => void;
  getPgn: () => string;
}

/**
 * Online 1v1 Chess via Supabase Realtime (Host-Authority + Double chess.js validation).
 * Strictly isolated from Offline localStorage (`chess_offline_save_v1` is never touched).
 */
export function useOnlineChess(): UseOnlineChessReturn {
  const supabaseConfigured = useMemo(() => getSupabaseClient() !== null, []);
  const myClientId = useMemo(() => getOrCreateSessionClientId(), []);

  const engineRef = useRef<ChessEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new ChessEngine();
  }

  const soundRef = useRef<ChessSoundEngine | null>(null);
  if (!soundRef.current) {
    soundRef.current = new ChessSoundEngine();
  }

  const [role, setRole] = useState<OnlineRole | null>(null);
  const [phase, setPhase] = useState<OnlinePhase>("IDLE");
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [roomConfig, setRoomConfig] = useState<OnlineRoomConfig>(
    DEFAULT_ONLINE_CONFIG
  );
  const [hostSlot, setHostSlot] = useState<OnlinePlayerSlot | null>(null);
  const [guestSlot, setGuestSlot] = useState<OnlinePlayerSlot | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [liveSnapshot, setLiveSnapshot] = useState<ChessSnapshot>(() =>
    engineRef.current!.getSnapshot()
  );
  const [reviewPly, setReviewPly] = useState<number | null>(null);
  const [flipped, setFlipped] = useState<boolean>(false);
  const [selectedSquare, setSelectedSquare] = useState<ChessSquare | null>(
    null
  );
  const [pendingPromotion, setPendingPromotion] =
    useState<PendingPromotion | null>(null);
  const [isMovePending, setIsMovePending] = useState<boolean>(false);
  const [clocksMs, setClocksMs] = useState<{
    w: number | null;
    b: number | null;
  }>({ w: null, b: null });
  const [gameOver, setGameOver] = useState<GameOverSummary | null>(null);
  const [incomingDrawOffer, setIncomingDrawOffer] =
    useState<PendingDrawOffer | null>(null);
  const [outgoingDrawPending, setOutgoingDrawPending] =
    useState<boolean>(false);
  const [drawCooldownSec, setDrawCooldownSec] = useState<number>(0);
  const [rematchVotes, setRematchVotes] = useState<string[]>([]);
  const [disconnectGraceSec, setDisconnectGraceSec] = useState<number | null>(
    null
  );
  const [opponentLeftExplicitly, setOpponentLeftExplicitly] =
    useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(() =>
    soundRef.current ? soundRef.current.isMuted() : false
  );

  // Refs for timers, channels, clock anchors, and non-stale handlers
  const channelRef = useRef<RealtimeChannel | null>(null);
  const joinRetryTimerRef = useRef<number | null>(null);
  const joinTimeoutTimerRef = useRef<number | null>(null);
  const movePendingTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const graceIntervalRef = useRef<number | null>(null);
  const joinedAcceptedRef = useRef<boolean>(false);

  // Authoritative / locally-anchored clocks for zero-spam smooth local countdown
  const anchorClocksRef = useRef<{ w: number | null; b: number | null }>({
    w: null,
    b: null,
  });
  const anchorPerfRef = useRef<number>(performance.now());
  const lastLowTimeSecRef = useRef<{ w: number; b: number }>({ w: -1, b: -1 });

  const roleRef = useRef<OnlineRole | null>(role);
  const phaseRef = useRef<OnlinePhase>(phase);
  const roomCodeRef = useRef<string | null>(roomCode);
  const roomConfigRef = useRef<OnlineRoomConfig>(roomConfig);
  const hostSlotRef = useRef<OnlinePlayerSlot | null>(hostSlot);
  const guestSlotRef = useRef<OnlinePlayerSlot | null>(guestSlot);
  const liveSnapshotRef = useRef<ChessSnapshot>(liveSnapshot);
  const gameOverRef = useRef<GameOverSummary | null>(gameOver);
  const rematchVotesRef = useRef<string[]>(rematchVotes);
  const reviewPlyRef = useRef<number | null>(reviewPly);
  const disconnectGraceSecRef = useRef<number | null>(disconnectGraceSec);
  const opponentLeftExplicitlyRef = useRef<boolean>(opponentLeftExplicitly);

  roleRef.current = role;
  phaseRef.current = phase;
  roomCodeRef.current = roomCode;
  roomConfigRef.current = roomConfig;
  hostSlotRef.current = hostSlot;
  guestSlotRef.current = guestSlot;
  liveSnapshotRef.current = liveSnapshot;
  gameOverRef.current = gameOver;
  rematchVotesRef.current = rematchVotes;
  reviewPlyRef.current = reviewPly;
  disconnectGraceSecRef.current = disconnectGraceSec;
  opponentLeftExplicitlyRef.current = opponentLeftExplicitly;

  const mySlot =
    role === "host" ? hostSlot : role === "guest" ? guestSlot : null;
  const opponentSlot =
    role === "host" ? guestSlot : role === "guest" ? hostSlot : null;
  const myColor = mySlot?.color ?? null;

  const flashNotice = useCallback((msg: string, durationMs = 3200) => {
    setStatusNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setStatusNotice(null);
      noticeTimerRef.current = null;
    }, durationMs);
  }, []);

  const clearJoinTimers = useCallback(() => {
    if (joinRetryTimerRef.current !== null) {
      window.clearInterval(joinRetryTimerRef.current);
      joinRetryTimerRef.current = null;
    }
    if (joinTimeoutTimerRef.current !== null) {
      window.clearTimeout(joinTimeoutTimerRef.current);
      joinTimeoutTimerRef.current = null;
    }
  }, []);

  const clearMovePendingTimer = useCallback(() => {
    if (movePendingTimerRef.current !== null) {
      window.clearTimeout(movePendingTimerRef.current);
      movePendingTimerRef.current = null;
    }
    setIsMovePending(false);
  }, []);

  const stopGraceTimer = useCallback(() => {
    if (graceIntervalRef.current !== null) {
      window.clearInterval(graceIntervalRef.current);
      graceIntervalRef.current = null;
    }
    disconnectGraceSecRef.current = null;
    setDisconnectGraceSec(null);
  }, []);

  const startGraceTimer = useCallback(() => {
    if (graceIntervalRef.current !== null) return;
    disconnectGraceSecRef.current = GRACE_WINDOW_SECONDS;
    setDisconnectGraceSec(GRACE_WINDOW_SECONDS);

    graceIntervalRef.current = window.setInterval(() => {
      const cur = disconnectGraceSecRef.current;
      if (cur === null || cur <= 1) {
        if (graceIntervalRef.current !== null) {
          window.clearInterval(graceIntervalRef.current);
          graceIntervalRef.current = null;
        }
        disconnectGraceSecRef.current = 0;
        setDisconnectGraceSec(0);
        return;
      }
      const next = cur - 1;
      disconnectGraceSecRef.current = next;
      setDisconnectGraceSec(next);
    }, 1000);
  }, []);

  const sendBroadcast = useCallback((message: OnlineChessMessage) => {
    const channel = channelRef.current;
    if (!channel) return;
    void channel.send({
      type: "broadcast",
      event: BROADCAST_EVENT,
      payload: message,
    });
  }, []);

  const computeLiveClocksNow = useCallback((): {
    w: number | null;
    b: number | null;
  } => {
    const base = anchorClocksRef.current;
    if (base.w === null || base.b === null) {
      return { w: null, b: null };
    }
    if (phaseRef.current !== "PLAYING" || liveSnapshotRef.current.isGameOver) {
      return { w: base.w, b: base.b };
    }
    const elapsed = Math.max(0, performance.now() - anchorPerfRef.current);
    const activeTurn = liveSnapshotRef.current.turn;
    return {
      w: activeTurn === "w" ? Math.max(0, base.w - elapsed) : base.w,
      b: activeTurn === "b" ? Math.max(0, base.b - elapsed) : base.b,
    };
  }, []);

  const reanchorClocks = useCallback(
    (whiteMs: number | null, blackMs: number | null) => {
      anchorClocksRef.current = { w: whiteMs, b: blackMs };
      anchorPerfRef.current = performance.now();
      setClocksMs({ w: whiteMs, b: blackMs });
    },
    []
  );

  const playMoveSound = useCallback(
    (moveInfo: LastMoveInfo | null, nextSnap: ChessSnapshot, ended: boolean) => {
      const sound = soundRef.current;
      if (!sound) return;
      if (ended || nextSnap.isGameOver) {
        sound.gameEnd();
      } else if (nextSnap.isCheck) {
        sound.check();
      } else if (moveInfo?.isPromotion) {
        sound.promote();
      } else if (moveInfo?.isCastle) {
        sound.castle();
      } else if (moveInfo?.isCapture) {
        sound.capture();
      } else {
        sound.move();
      }
    },
    []
  );

  const destroyChannel = useCallback(() => {
    clearJoinTimers();
    clearMovePendingTimer();
    stopGraceTimer();
    joinedAcceptedRef.current = false;

    const ch = channelRef.current;
    channelRef.current = null;
    if (ch) {
      const supabase = getSupabaseClient();
      if (supabase) {
        void supabase.removeChannel(ch);
      } else {
        void ch.unsubscribe();
      }
    }
  }, [clearJoinTimers, clearMovePendingTimer, stopGraceTimer]);

  // Host helper: broadcast authoritative SYNC_STATE
  const hostBroadcastFullState = useCallback(
    (override?: {
      phase?: "WAITING" | "PLAYING" | "GAME_OVER";
      hostSlot?: OnlinePlayerSlot;
      guestSlot?: OnlinePlayerSlot | null;
      roomConfig?: OnlineRoomConfig;
      snapshot?: ChessSnapshot;
      whiteMs?: number | null;
      blackMs?: number | null;
      gameOver?: GameOverSummary | null;
      rematchVotes?: string[];
    }) => {
      if (roleRef.current !== "host" || !engineRef.current) return;
      const hSlot = override?.hostSlot ?? hostSlotRef.current;
      if (!hSlot) return;

      const curClocks = computeLiveClocksNow();
      const whiteMs =
        override?.whiteMs !== undefined ? override.whiteMs : curClocks.w;
      const blackMs =
        override?.blackMs !== undefined ? override.blackMs : curClocks.b;
      const snap = override?.snapshot ?? liveSnapshotRef.current;
      const targetPhase =
        override?.phase ??
        (phaseRef.current === "WAITING" ||
        phaseRef.current === "PLAYING" ||
        phaseRef.current === "GAME_OVER"
          ? phaseRef.current
          : "WAITING");

      reanchorClocks(whiteMs, blackMs);

      sendBroadcast({
        type: "SYNC_STATE",
        payload: {
          phase: targetPhase,
          hostSlot: hSlot,
          guestSlot:
            override?.guestSlot !== undefined
              ? override.guestSlot
              : guestSlotRef.current,
          roomConfig: override?.roomConfig ?? roomConfigRef.current,
          fen: snap.fen,
          pgn: engineRef.current.getPgn(),
          ply: snap.moveHistorySan.length,
          whiteMs,
          blackMs,
          clockAnchorMs: Date.now(),
          gameOver:
            override?.gameOver !== undefined
              ? override.gameOver
              : gameOverRef.current,
          rematchVotes: override?.rematchVotes ?? rematchVotesRef.current,
        },
      });
    },
    [computeLiveClocksNow, reanchorClocks, sendBroadcast]
  );

  // Host helper: start or restart an online match (used for initial start & mutual rematch!)
  const hostBeginMatch = useCallback(
    (swapColorsFromPrevious: boolean) => {
      if (roleRef.current !== "host" || !engineRef.current) return;
      const hSlot = hostSlotRef.current;
      const gSlot = guestSlotRef.current;
      if (!hSlot || !gSlot) return;

      let hostColor: ChessColor;
      if (swapColorsFromPrevious && hSlot.color) {
        hostColor = hSlot.color === "w" ? "b" : "w";
      } else if (roomConfigRef.current.hostColorPref === "random") {
        hostColor = Math.random() < 0.5 ? "w" : "b";
      } else {
        hostColor = roomConfigRef.current.hostColorPref;
      }
      const guestColor: ChessColor = hostColor === "w" ? "b" : "w";

      const nextHost: OnlinePlayerSlot = { ...hSlot, color: hostColor };
      const nextGuest: OnlinePlayerSlot = { ...gSlot, color: guestColor };
      const freshSnap = engineRef.current.reset();
      const tc = TIME_CONTROLS[roomConfigRef.current.timeControl];

      hostSlotRef.current = nextHost;
      guestSlotRef.current = nextGuest;
      liveSnapshotRef.current = freshSnap;
      gameOverRef.current = null;
      rematchVotesRef.current = [];
      phaseRef.current = "PLAYING";
      lastLowTimeSecRef.current = { w: -1, b: -1 };

      setHostSlot(nextHost);
      setGuestSlot(nextGuest);
      setLiveSnapshot(freshSnap);
      setFlipped(hostColor === "b");
      setReviewPly(null);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setIncomingDrawOffer(null);
      setOutgoingDrawPending(false);
      setDrawCooldownSec(0);
      setGameOver(null);
      setRematchVotes([]);
      setOpponentLeftExplicitly(false);
      stopGraceTimer();
      setPhase("PLAYING");
      reanchorClocks(tc.initialMs, tc.initialMs);

      hostBroadcastFullState({
        phase: "PLAYING",
        hostSlot: nextHost,
        guestSlot: nextGuest,
        snapshot: freshSnap,
        whiteMs: tc.initialMs,
        blackMs: tc.initialMs,
        gameOver: null,
        rematchVotes: [],
      });
    },
    [stopGraceTimer, reanchorClocks, hostBroadcastFullState]
  );

  // Host authoritative move validation & broadcast
  const hostProcessMove = useCallback(
    (
      senderClientId: string,
      from: ChessSquare,
      to: ChessSquare,
      promotion: PromotionPiece | undefined,
      expectedPly: number
    ): boolean => {
      if (
        roleRef.current !== "host" ||
        phaseRef.current !== "PLAYING" ||
        !engineRef.current
      ) {
        return false;
      }

      const curSnap = liveSnapshotRef.current;
      const currentPly = curSnap.moveHistorySan.length;

      // Reject stale / out-of-order / duplicate plies
      if (expectedPly !== currentPly) {
        return false;
      }

      // Verify sender owns the active turn
      const hSlot = hostSlotRef.current;
      const gSlot = guestSlotRef.current;
      const moverSlot =
        hSlot?.clientId === senderClientId
          ? hSlot
          : gSlot?.clientId === senderClientId
            ? gSlot
            : null;
      if (!moverSlot || moverSlot.color !== curSnap.turn) {
        return false;
      }

      // Check clock before committing move
      const clocksNow = computeLiveClocksNow();
      const moverColor = curSnap.turn;
      if (clocksNow[moverColor] !== null && clocksNow[moverColor]! <= 0) {
        const timeoutOver: GameOverSummary = {
          winner: moverColor === "w" ? "b" : "w",
          reason: "timeout",
        };
        gameOverRef.current = timeoutOver;
        phaseRef.current = "GAME_OVER";
        setGameOver(timeoutOver);
        setPhase("GAME_OVER");
        reanchorClocks(clocksNow.w, clocksNow.b);
        soundRef.current?.gameEnd();
        hostBroadcastFullState({
          phase: "GAME_OVER",
          whiteMs: clocksNow.w,
          blackMs: clocksNow.b,
          gameOver: timeoutOver,
        });
        return false;
      }

      // Validate move strictly with chess.js
      const res = engineRef.current.makeMove(from, to, promotion);
      if (!res.ok || !res.move) {
        return false;
      }

      const nextSnap = res.snapshot;
      const tc = TIME_CONTROLS[roomConfigRef.current.timeControl];
      let whiteMs = clocksNow.w;
      let blackMs = clocksNow.b;
      if (tc.initialMs !== null && tc.incrementMs > 0 && !nextSnap.isGameOver) {
        if (moverColor === "w" && whiteMs !== null) whiteMs += tc.incrementMs;
        if (moverColor === "b" && blackMs !== null) blackMs += tc.incrementMs;
      }

      const over = deriveGameOver(nextSnap);
      liveSnapshotRef.current = nextSnap;
      setLiveSnapshot(nextSnap);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setIncomingDrawOffer(null);
      setOutgoingDrawPending(false);
      reanchorClocks(whiteMs, blackMs);

      if (over) {
        gameOverRef.current = over;
        phaseRef.current = "GAME_OVER";
        setGameOver(over);
        setPhase("GAME_OVER");
      }

      playMoveSound(res.move, nextSnap, over !== null);

      sendBroadcast({
        type: "SYNC_MOVE",
        payload: {
          fen: nextSnap.fen,
          pgn: engineRef.current.getPgn(),
          lastMove: res.move,
          san: res.move.san,
          ply: nextSnap.moveHistorySan.length,
          whiteMs,
          blackMs,
          clockAnchorMs: Date.now(),
          gameOver: over,
        },
      });

      return true;
    },
    [
      computeLiveClocksNow,
      reanchorClocks,
      hostBroadcastFullState,
      playMoveSound,
      sendBroadcast,
    ]
  );

  // Presence synchronization handler (detects opponent disconnect / reconnect)
  const syncPresenceState = useCallback(
    (channel: RealtimeChannel) => {
      const presenceMap = channel.presenceState();
      const onlineIds = new Set<string>(Object.keys(presenceMap));

      if (roleRef.current === "host") {
        const gSlot = guestSlotRef.current;
        if (!gSlot) return;
        const guestOnline = onlineIds.has(gSlot.clientId);

        if (phaseRef.current === "WAITING") {
          if (!guestOnline) {
            guestSlotRef.current = null;
            setGuestSlot(null);
            flashNotice(`${gSlot.name} đã rời phòng chờ.`);
          }
          return;
        }

        if (phaseRef.current === "PLAYING") {
          if (guestOnline && !gSlot.connected) {
            const reconnected = { ...gSlot, connected: true };
            guestSlotRef.current = reconnected;
            setGuestSlot(reconnected);
            setOpponentLeftExplicitly(false);
            stopGraceTimer();
            flashNotice(`${gSlot.name} đã kết nối lại.`);
          } else if (!guestOnline && gSlot.connected) {
            const disconnected = { ...gSlot, connected: false };
            guestSlotRef.current = disconnected;
            setGuestSlot(disconnected);
            startGraceTimer();
          }
        }
      } else if (roleRef.current === "guest") {
        const hSlot = hostSlotRef.current;
        if (!hSlot) return;
        const hostOnline = onlineIds.has(hSlot.clientId);

        if (phaseRef.current === "WAITING" && !hostOnline) {
          destroyChannel();
          setRole(null);
          setPhase("IDLE");
          setRoomCode(null);
          setHostSlot(null);
          setGuestSlot(null);
          setErrorMessage("Chủ phòng đã rời phòng.");
          return;
        }

        if (phaseRef.current === "PLAYING") {
          if (hostOnline && !hSlot.connected) {
            const reconnected = { ...hSlot, connected: true };
            hostSlotRef.current = reconnected;
            setHostSlot(reconnected);
            setOpponentLeftExplicitly(false);
            stopGraceTimer();
            flashNotice(`${hSlot.name} đã kết nối lại.`);
          } else if (!hostOnline && hSlot.connected) {
            const disconnected = { ...hSlot, connected: false };
            hostSlotRef.current = disconnected;
            setHostSlot(disconnected);
            startGraceTimer();
          }
        }
      }
    },
    [destroyChannel, flashNotice, startGraceTimer, stopGraceTimer]
  );

  // Incoming broadcast dispatcher for Host
  const handleHostMessage = useCallback(
    (msg: OnlineChessMessage) => {
      switch (msg.type) {
        case "JOIN_REQUEST": {
          const { senderClientId, name } = msg.payload;
          const hSlot = hostSlotRef.current;
          const gSlot = guestSlotRef.current;
          if (!hSlot || !engineRef.current) return;

          const cleanName = name.trim().slice(0, 18) || "Kỳ thủ 2";

          // Idempotent accept or reconnection by the SAME guest clientId
          if (gSlot && gSlot.clientId === senderClientId) {
            const restoredGuest: OnlinePlayerSlot = {
              ...gSlot,
              name: cleanName || gSlot.name,
              connected: true,
            };
            guestSlotRef.current = restoredGuest;
            setGuestSlot(restoredGuest);
            setOpponentLeftExplicitly(false);
            stopGraceTimer();

            const clocksNow = computeLiveClocksNow();
            const curSnap = liveSnapshotRef.current;
            const curPhase =
              phaseRef.current === "PLAYING" || phaseRef.current === "GAME_OVER"
                ? phaseRef.current
                : "WAITING";

            sendBroadcast({
              type: "JOIN_ACCEPTED",
              targetClientId: senderClientId,
              payload: {
                roomCode: roomCodeRef.current ?? "",
                hostSlot: hSlot,
                guestSlot: restoredGuest,
                roomConfig: roomConfigRef.current,
                phase: curPhase,
                pgn: engineRef.current.getPgn(),
                fen: curSnap.fen,
                ply: curSnap.moveHistorySan.length,
                whiteMs: clocksNow.w,
                blackMs: clocksNow.b,
                clockAnchorMs: Date.now(),
                gameOver: gameOverRef.current,
                rematchVotes: rematchVotesRef.current,
              },
            });
            return;
          }

          if (phaseRef.current !== "WAITING") {
            sendBroadcast({
              type: "JOIN_REJECTED",
              targetClientId: senderClientId,
              payload: { reason: "Ván đấu đã bắt đầu, không thể vào thêm." },
            });
            return;
          }

          if (gSlot !== null) {
            sendBroadcast({
              type: "JOIN_REJECTED",
              targetClientId: senderClientId,
              payload: { reason: "Phòng đã đủ 2 người chơi (2/2)." },
            });
            return;
          }

          const newGuest: OnlinePlayerSlot = {
            clientId: senderClientId,
            name: cleanName,
            color: null,
            connected: true,
          };
          guestSlotRef.current = newGuest;
          setGuestSlot(newGuest);
          flashNotice(`${cleanName} đã vào phòng.`);

          const tc = TIME_CONTROLS[roomConfigRef.current.timeControl];
          sendBroadcast({
            type: "JOIN_ACCEPTED",
            targetClientId: senderClientId,
            payload: {
              roomCode: roomCodeRef.current ?? "",
              hostSlot: hSlot,
              guestSlot: newGuest,
              roomConfig: roomConfigRef.current,
              phase: "WAITING",
              pgn: "",
              fen: liveSnapshotRef.current.fen,
              ply: 0,
              whiteMs: tc.initialMs,
              blackMs: tc.initialMs,
              clockAnchorMs: Date.now(),
              gameOver: null,
              rematchVotes: [],
            },
          });
          break;
        }

        case "MOVE_REQUEST": {
          const { senderClientId, from, to, promotion, expectedPly } =
            msg.payload;
          hostProcessMove(senderClientId, from, to, promotion, expectedPly);
          break;
        }

        case "REQUEST_SYNC": {
          hostBroadcastFullState();
          break;
        }

        case "DRAW_OFFER": {
          if (phaseRef.current !== "PLAYING") return;
          const gSlot = guestSlotRef.current;
          if (!gSlot || gSlot.clientId !== msg.payload.senderClientId) return;
          setIncomingDrawOffer({
            offerId: msg.payload.offerId,
            fromClientId: gSlot.clientId,
            fromName: gSlot.name,
          });
          break;
        }

        case "DRAW_RESPONSE": {
          if (phaseRef.current !== "PLAYING") return;
          setOutgoingDrawPending(false);
          if (msg.payload.accepted) {
            const drawOver: GameOverSummary = {
              winner: "draw",
              reason: "agreement",
            };
            gameOverRef.current = drawOver;
            phaseRef.current = "GAME_OVER";
            setGameOver(drawOver);
            setPhase("GAME_OVER");
            soundRef.current?.gameEnd();
            hostBroadcastFullState({
              phase: "GAME_OVER",
              gameOver: drawOver,
            });
          } else {
            flashNotice("Đối thủ đã từ chối đề nghị hòa cờ.");
          }
          break;
        }

        case "RESIGN_MATCH": {
          if (phaseRef.current !== "PLAYING") return;
          const gSlot = guestSlotRef.current;
          const hSlot = hostSlotRef.current;
          if (!gSlot || !hSlot || !hSlot.color) return;
          if (msg.payload.senderClientId !== gSlot.clientId) return;

          const resignOver: GameOverSummary = {
            winner: hSlot.color,
            reason: "resign",
          };
          gameOverRef.current = resignOver;
          phaseRef.current = "GAME_OVER";
          setGameOver(resignOver);
          setPhase("GAME_OVER");
          setIncomingDrawOffer(null);
          setOutgoingDrawPending(false);
          soundRef.current?.gameEnd();
          hostBroadcastFullState({
            phase: "GAME_OVER",
            gameOver: resignOver,
          });
          break;
        }

        case "REMATCH_REQUEST": {
          if (phaseRef.current !== "GAME_OVER") return;
          const gSlot = guestSlotRef.current;
          if (!gSlot || msg.payload.senderClientId !== gSlot.clientId) return;

          const nextVotes = rematchVotesRef.current.includes(gSlot.clientId)
            ? rematchVotesRef.current
            : [...rematchVotesRef.current, gSlot.clientId];
          rematchVotesRef.current = nextVotes;
          setRematchVotes(nextVotes);

          if (
            hostSlotRef.current &&
            nextVotes.includes(hostSlotRef.current.clientId) &&
            nextVotes.includes(gSlot.clientId)
          ) {
            hostBeginMatch(true);
          } else {
            hostBroadcastFullState({ rematchVotes: nextVotes });
          }
          break;
        }

        case "LEAVE_ROOM": {
          const gSlot = guestSlotRef.current;
          if (!gSlot || msg.payload.senderClientId !== gSlot.clientId) return;

          if (phaseRef.current === "WAITING") {
            guestSlotRef.current = null;
            setGuestSlot(null);
            flashNotice(`${gSlot.name} đã rời phòng.`);
          } else if (phaseRef.current === "PLAYING") {
            const disconnected = { ...gSlot, connected: false };
            guestSlotRef.current = disconnected;
            setGuestSlot(disconnected);
            setOpponentLeftExplicitly(true);
            stopGraceTimer();
            disconnectGraceSecRef.current = 0;
            setDisconnectGraceSec(0);
          } else if (phaseRef.current === "GAME_OVER") {
            const disconnected = { ...gSlot, connected: false };
            guestSlotRef.current = disconnected;
            setGuestSlot(disconnected);
            flashNotice(`${gSlot.name} đã rời phòng.`);
          }
          break;
        }

        default:
          break;
      }
    },
    [
      computeLiveClocksNow,
      flashNotice,
      hostBeginMatch,
      hostBroadcastFullState,
      hostProcessMove,
      sendBroadcast,
      stopGraceTimer,
    ]
  );

  // Incoming broadcast dispatcher for Guest
  const handleGuestMessage = useCallback(
    (msg: OnlineChessMessage) => {
      switch (msg.type) {
        case "JOIN_ACCEPTED": {
          if (msg.targetClientId !== myClientId) return;
          clearJoinTimers();
          joinedAcceptedRef.current = true;

          const p = msg.payload;
          if (engineRef.current) {
            if (p.pgn.trim().length > 0) {
              const r = engineRef.current.loadPgn(p.pgn);
              if (!r.ok) engineRef.current.loadFen(p.fen);
            } else {
              engineRef.current.loadFen(p.fen);
            }
          }
          const snap = engineRef.current!.getSnapshot();

          hostSlotRef.current = p.hostSlot;
          guestSlotRef.current = p.guestSlot;
          roomConfigRef.current = p.roomConfig;
          liveSnapshotRef.current = snap;
          gameOverRef.current = p.gameOver;
          rematchVotesRef.current = p.rematchVotes;
          phaseRef.current = p.phase;

          setHostSlot(p.hostSlot);
          setGuestSlot(p.guestSlot);
          setRoomConfig(p.roomConfig);
          setLiveSnapshot(snap);
          setGameOver(p.gameOver);
          setRematchVotes(p.rematchVotes);
          setPhase(p.phase);
          setReviewPly(null);
          setSelectedSquare(null);
          setPendingPromotion(null);
          setOpponentLeftExplicitly(false);
          stopGraceTimer();
          reanchorClocks(p.whiteMs, p.blackMs);

          if (p.guestSlot.color) {
            setFlipped(p.guestSlot.color === "b");
          }
          break;
        }

        case "JOIN_REJECTED": {
          if (msg.targetClientId !== myClientId) return;
          destroyChannel();
          setRole(null);
          setPhase("IDLE");
          setRoomCode(null);
          setHostSlot(null);
          setGuestSlot(null);
          setErrorMessage(msg.payload.reason);
          break;
        }

        case "SYNC_LOBBY": {
          if (phaseRef.current !== "WAITING") return;
          hostSlotRef.current = msg.payload.hostSlot;
          guestSlotRef.current = msg.payload.guestSlot;
          roomConfigRef.current = msg.payload.roomConfig;
          setHostSlot(msg.payload.hostSlot);
          setGuestSlot(msg.payload.guestSlot);
          setRoomConfig(msg.payload.roomConfig);
          break;
        }

        case "SYNC_MOVE": {
          if (!engineRef.current) return;
          clearMovePendingTimer();

          const localPly = liveSnapshotRef.current.moveHistorySan.length;
          // Drop duplicate or out-of-order packets
          if (msg.payload.ply <= localPly) {
            return;
          }
          // Missing plies -> ask Host for full authoritative SYNC_STATE
          if (msg.payload.ply > localPly + 1) {
            sendBroadcast({
              type: "REQUEST_SYNC",
              payload: {
                senderClientId: myClientId,
                currentPly: localPly,
              },
            });
            return;
          }

          // Double-validate locally with chess.js
          const lm = msg.payload.lastMove;
          const res = engineRef.current.makeMove(lm.from, lm.to, undefined);
          let nextSnap: ChessSnapshot;
          if (res.ok && res.snapshot.fen === msg.payload.fen) {
            nextSnap = res.snapshot;
          } else {
            // Promotion or minor discrepancy -> load exact authoritative PGN/FEN
            const pgnRes = engineRef.current.loadPgn(msg.payload.pgn);
            nextSnap = pgnRes.ok
              ? pgnRes.snapshot
              : engineRef.current.loadFen(msg.payload.fen).snapshot;
          }

          liveSnapshotRef.current = nextSnap;
          setLiveSnapshot(nextSnap);
          setSelectedSquare(null);
          setPendingPromotion(null);
          setIncomingDrawOffer(null);
          setOutgoingDrawPending(false);
          reanchorClocks(msg.payload.whiteMs, msg.payload.blackMs);

          if (msg.payload.gameOver) {
            gameOverRef.current = msg.payload.gameOver;
            phaseRef.current = "GAME_OVER";
            setGameOver(msg.payload.gameOver);
            setPhase("GAME_OVER");
          }

          playMoveSound(lm, nextSnap, msg.payload.gameOver !== null);
          break;
        }

        case "SYNC_STATE": {
          if (!engineRef.current) return;
          clearMovePendingTimer();
          const p = msg.payload;
          const localPly = liveSnapshotRef.current.moveHistorySan.length;

          const isFreshMatchStart =
            p.phase === "PLAYING" &&
            p.ply === 0 &&
            (phaseRef.current === "WAITING" || phaseRef.current === "GAME_OVER");

          // Ignore stale state packets during active play
          if (
            !isFreshMatchStart &&
            phaseRef.current === "PLAYING" &&
            p.phase === "PLAYING" &&
            p.ply < localPly
          ) {
            return;
          }

          // Re-sync local chess engine if ply or FEN differs
          if (
            isFreshMatchStart ||
            p.ply !== localPly ||
            liveSnapshotRef.current.fen !== p.fen
          ) {
            if (p.ply === 0) {
              engineRef.current.reset();
            } else if (p.pgn.trim().length > 0) {
              const r = engineRef.current.loadPgn(p.pgn);
              if (!r.ok) engineRef.current.loadFen(p.fen);
            } else {
              engineRef.current.loadFen(p.fen);
            }
          }

          const nextSnap = engineRef.current.getSnapshot();
          const prevPhase = phaseRef.current;

          hostSlotRef.current = p.hostSlot;
          guestSlotRef.current = p.guestSlot;
          roomConfigRef.current = p.roomConfig;
          liveSnapshotRef.current = nextSnap;
          gameOverRef.current = p.gameOver;
          rematchVotesRef.current = p.rematchVotes;
          phaseRef.current = p.phase;

          setHostSlot(p.hostSlot);
          setGuestSlot(p.guestSlot);
          setRoomConfig(p.roomConfig);
          setLiveSnapshot(nextSnap);
          setGameOver(p.gameOver);
          setRematchVotes(p.rematchVotes);
          setPhase(p.phase);
          reanchorClocks(p.whiteMs, p.blackMs);

          if (isFreshMatchStart) {
            setReviewPly(null);
            setSelectedSquare(null);
            setPendingPromotion(null);
            setIncomingDrawOffer(null);
            setOutgoingDrawPending(false);
            setDrawCooldownSec(0);
            setOpponentLeftExplicitly(false);
            stopGraceTimer();
            lastLowTimeSecRef.current = { w: -1, b: -1 };
            if (p.guestSlot?.color) {
              setFlipped(p.guestSlot.color === "b");
            }
          } else if (prevPhase !== "GAME_OVER" && p.phase === "GAME_OVER") {
            setIncomingDrawOffer(null);
            setOutgoingDrawPending(false);
            soundRef.current?.gameEnd();
          }
          break;
        }

        case "DRAW_OFFER": {
          if (phaseRef.current !== "PLAYING") return;
          const hSlot = hostSlotRef.current;
          if (!hSlot || hSlot.clientId !== msg.payload.senderClientId) return;
          setIncomingDrawOffer({
            offerId: msg.payload.offerId,
            fromClientId: hSlot.clientId,
            fromName: hSlot.name,
          });
          break;
        }

        case "DRAW_RESPONSE": {
          if (phaseRef.current !== "PLAYING") return;
          setOutgoingDrawPending(false);
          if (!msg.payload.accepted) {
            flashNotice("Đối thủ đã từ chối đề nghị hòa cờ.");
          }
          break;
        }

        case "LEAVE_ROOM": {
          const hSlot = hostSlotRef.current;
          if (!hSlot || msg.payload.senderClientId !== hSlot.clientId) return;

          if (phaseRef.current === "WAITING") {
            destroyChannel();
            setRole(null);
            setPhase("IDLE");
            setRoomCode(null);
            setHostSlot(null);
            setGuestSlot(null);
            setErrorMessage("Chủ phòng đã giải tán phòng chờ.");
          } else if (phaseRef.current === "PLAYING") {
            const disconnected = { ...hSlot, connected: false };
            hostSlotRef.current = disconnected;
            setHostSlot(disconnected);
            setOpponentLeftExplicitly(true);
            stopGraceTimer();
            disconnectGraceSecRef.current = 0;
            setDisconnectGraceSec(0);
          } else {
            const disconnected = { ...hSlot, connected: false };
            hostSlotRef.current = disconnected;
            setHostSlot(disconnected);
            flashNotice(`${hSlot.name} đã rời phòng.`);
          }
          break;
        }

        default:
          break;
      }
    },
    [
      myClientId,
      clearJoinTimers,
      clearMovePendingTimer,
      destroyChannel,
      flashNotice,
      playMoveSound,
      reanchorClocks,
      sendBroadcast,
      stopGraceTimer,
    ]
  );

  // Keep latest message handler refs so Supabase channel listener never goes stale
  const hostHandlerRef = useRef(handleHostMessage);
  const guestHandlerRef = useRef(handleGuestMessage);
  const presenceHandlerRef = useRef(syncPresenceState);
  hostHandlerRef.current = handleHostMessage;
  guestHandlerRef.current = handleGuestMessage;
  presenceHandlerRef.current = syncPresenceState;

  // Local smooth 100ms clock tick + Host timeout enforcement + Low-time tick (<10s)
  useEffect(() => {
    if (phase !== "PLAYING") return;
    const tc = TIME_CONTROLS[roomConfig.timeControl];
    if (tc.initialMs === null) return;

    const intervalId = window.setInterval(() => {
      if (phaseRef.current !== "PLAYING") return;
      const live = computeLiveClocksNow();
      setClocksMs(live);

      const activeTurn = liveSnapshotRef.current.turn;
      const activeMs = live[activeTurn];
      if (activeMs !== null && activeMs > 0 && activeMs < 10_000) {
        const wholeSec = Math.ceil(activeMs / 1000);
        if (wholeSec !== lastLowTimeSecRef.current[activeTurn]) {
          lastLowTimeSecRef.current[activeTurn] = wholeSec;
          soundRef.current?.lowTime(wholeSec % 2 === 0);
        }
      } else {
        lastLowTimeSecRef.current[activeTurn] = -1;
      }

      // Host authoritatively enforces flag fall (timeout)
      if (roleRef.current === "host" && activeMs !== null && activeMs <= 0) {
        const timeoutOver: GameOverSummary = {
          winner: activeTurn === "w" ? "b" : "w",
          reason: "timeout",
        };
        gameOverRef.current = timeoutOver;
        phaseRef.current = "GAME_OVER";
        setGameOver(timeoutOver);
        setPhase("GAME_OVER");
        reanchorClocks(live.w, live.b);
        soundRef.current?.gameEnd();
        hostBroadcastFullState({
          phase: "GAME_OVER",
          whiteMs: live.w,
          blackMs: live.b,
          gameOver: timeoutOver,
        });
      }
    }, 100);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [
    phase,
    roomConfig.timeControl,
    computeLiveClocksNow,
    reanchorClocks,
    hostBroadcastFullState,
  ]);

  // Host periodic 5-second clock heartbeat (keeps clocks tightly synced without per-second spam)
  useEffect(() => {
    if (role !== "host" || phase !== "PLAYING") return;
    const tc = TIME_CONTROLS[roomConfig.timeControl];
    if (tc.initialMs === null) return;

    const hbId = window.setInterval(() => {
      if (roleRef.current !== "host" || phaseRef.current !== "PLAYING") return;
      hostBroadcastFullState();
    }, CLOCK_HEARTBEAT_MS);

    return () => {
      window.clearInterval(hbId);
    };
  }, [role, phase, roomConfig.timeControl, hostBroadcastFullState]);

  // Draw offer cooldown ticker
  useEffect(() => {
    if (drawCooldownSec <= 0) return;
    const tid = window.setTimeout(() => {
      setDrawCooldownSec((c) => Math.max(0, c - 1));
    }, 1000);
    return () => window.clearTimeout(tid);
  }, [drawCooldownSec]);

  // Keyboard navigation for Move Review & Flip while in Online match
  useEffect(() => {
    if (phase !== "PLAYING" && phase !== "GAME_OVER") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        setPendingPromotion(null);
        setSelectedSquare(null);
        return;
      }
      if (
        e.code === "KeyF" &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        setFlipped((f) => !f);
        return;
      }
      if (e.code === "ArrowLeft") {
        e.preventDefault();
        const total = liveSnapshotRef.current.moveHistorySan.length;
        if (total === 0) return;
        const cur = reviewPlyRef.current ?? total;
        setReviewPly(Math.max(0, cur - 1));
        setSelectedSquare(null);
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        const total = liveSnapshotRef.current.moveHistorySan.length;
        if (reviewPlyRef.current === null) return;
        const next = reviewPlyRef.current + 1;
        setReviewPly(next >= total ? null : next);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [phase]);

  // StrictMode-safe cleanup on unmount
  useEffect(() => {
    if (!soundRef.current) {
      soundRef.current = new ChessSoundEngine();
    }
    return () => {
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
      destroyChannel();
      soundRef.current?.dispose();
      soundRef.current = null;
    };
  }, [destroyChannel]);

  // ==========================================================================
  // Public Room & Match Actions
  // ==========================================================================

  const createRoom = useCallback(
    (playerName: string, initialConfig: OnlineRoomConfig) => {
      soundRef.current?.unlock();
      const supabase = getSupabaseClient();
      if (!supabase) {
        setErrorMessage(
          "Thiếu cấu hình Supabase (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)."
        );
        return;
      }

      destroyChannel();
      setErrorMessage(null);
      setStatusNotice(null);

      const code = generateRoomCode();
      const cleanName = playerName.trim().slice(0, 18) || "Chủ phòng";
      const freshSnap = engineRef.current!.reset();
      const newHost: OnlinePlayerSlot = {
        clientId: myClientId,
        name: cleanName,
        color: null,
        connected: true,
      };

      roleRef.current = "host";
      phaseRef.current = "CONNECTING";
      roomCodeRef.current = code;
      roomConfigRef.current = initialConfig;
      hostSlotRef.current = newHost;
      guestSlotRef.current = null;
      liveSnapshotRef.current = freshSnap;
      gameOverRef.current = null;
      rematchVotesRef.current = [];

      setRole("host");
      setPhase("CONNECTING");
      setRoomCode(code);
      setRoomConfig(initialConfig);
      setHostSlot(newHost);
      setGuestSlot(null);
      setLiveSnapshot(freshSnap);
      setReviewPly(null);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setGameOver(null);
      setRematchVotes([]);
      setIncomingDrawOffer(null);
      setOutgoingDrawPending(false);
      setDrawCooldownSec(0);
      setOpponentLeftExplicitly(false);
      reanchorClocks(
        TIME_CONTROLS[initialConfig.timeControl].initialMs,
        TIME_CONTROLS[initialConfig.timeControl].initialMs
      );

      const channel = supabase.channel(`${CHANNEL_PREFIX}${code}`, {
        config: {
          broadcast: { self: false },
          presence: { key: myClientId },
        },
      });
      channelRef.current = channel;

      channel
        .on("broadcast", { event: BROADCAST_EVENT }, ({ payload }) => {
          if (isOnlineChessMessage(payload)) {
            hostHandlerRef.current(payload);
          }
        })
        .on("presence", { event: "sync" }, () => {
          presenceHandlerRef.current(channel);
        })
        .on("presence", { event: "leave" }, () => {
          presenceHandlerRef.current(channel);
        })
        .subscribe((status) => {
          if (channelRef.current !== channel) return;
          if (status === "SUBSCRIBED") {
            phaseRef.current = "WAITING";
            setPhase("WAITING");
            void channel.track({
              clientId: myClientId,
              role: "host",
              name: cleanName,
            });
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            destroyChannel();
            setRole(null);
            setPhase("IDLE");
            setRoomCode(null);
            setHostSlot(null);
            setErrorMessage(
              "Không thể kết nối máy chủ Supabase Realtime. Vui lòng thử lại."
            );
          }
        });
    },
    [destroyChannel, myClientId, reanchorClocks]
  );

  const joinRoom = useCallback(
    (roomCodeInput: string, playerName: string) => {
      soundRef.current?.unlock();
      const supabase = getSupabaseClient();
      if (!supabase) {
        setErrorMessage(
          "Thiếu cấu hình Supabase (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY)."
        );
        return;
      }

      const code = roomCodeInput.trim().toUpperCase();
      if (code.length !== ROOM_CODE_LENGTH) {
        setErrorMessage("Mã phòng cần đủ 6 ký tự.");
        return;
      }

      destroyChannel();
      setErrorMessage(null);
      setStatusNotice(null);

      const cleanName = playerName.trim().slice(0, 18) || "Kỳ thủ";
      const freshSnap = engineRef.current!.reset();

      roleRef.current = "guest";
      phaseRef.current = "CONNECTING";
      roomCodeRef.current = code;
      hostSlotRef.current = null;
      guestSlotRef.current = null;
      liveSnapshotRef.current = freshSnap;
      gameOverRef.current = null;
      rematchVotesRef.current = [];
      joinedAcceptedRef.current = false;

      setRole("guest");
      setPhase("CONNECTING");
      setRoomCode(code);
      setHostSlot(null);
      setGuestSlot(null);
      setLiveSnapshot(freshSnap);
      setReviewPly(null);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setGameOver(null);
      setRematchVotes([]);
      setIncomingDrawOffer(null);
      setOutgoingDrawPending(false);
      setDrawCooldownSec(0);
      setOpponentLeftExplicitly(false);

      const channel = supabase.channel(`${CHANNEL_PREFIX}${code}`, {
        config: {
          broadcast: { self: false },
          presence: { key: myClientId },
        },
      });
      channelRef.current = channel;

      const sendJoinPing = () => {
        if (channelRef.current !== channel || joinedAcceptedRef.current) return;
        void channel.send({
          type: "broadcast",
          event: BROADCAST_EVENT,
          payload: {
            type: "JOIN_REQUEST",
            payload: {
              senderClientId: myClientId,
              name: cleanName,
            },
          } satisfies OnlineChessMessage,
        });
      };

      channel
        .on("broadcast", { event: BROADCAST_EVENT }, ({ payload }) => {
          if (isOnlineChessMessage(payload)) {
            guestHandlerRef.current(payload);
          }
        })
        .on("presence", { event: "sync" }, () => {
          presenceHandlerRef.current(channel);
        })
        .on("presence", { event: "leave" }, () => {
          presenceHandlerRef.current(channel);
        })
        .subscribe((status) => {
          if (channelRef.current !== channel) return;
          if (status === "SUBSCRIBED") {
            void channel.track({
              clientId: myClientId,
              role: "guest",
              name: cleanName,
            });
            sendJoinPing();
            joinRetryTimerRef.current = window.setInterval(
              sendJoinPing,
              JOIN_RETRY_MS
            );
            joinTimeoutTimerRef.current = window.setTimeout(() => {
              if (!joinedAcceptedRef.current && channelRef.current === channel) {
                destroyChannel();
                setRole(null);
                setPhase("IDLE");
                setRoomCode(null);
                setErrorMessage(
                  `Không tìm thấy chủ phòng cho mã "${code}". Kiểm tra lại mã phòng hoặc thử lại.`
                );
              }
            }, JOIN_TIMEOUT_MS);
          } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            destroyChannel();
            setRole(null);
            setPhase("IDLE");
            setRoomCode(null);
            setErrorMessage(
              "Không thể kết nối tới Supabase Realtime. Vui lòng thử lại."
            );
          }
        });
    },
    [destroyChannel, myClientId]
  );

  const updateRoomConfig = useCallback(
    (nextConfig: OnlineRoomConfig) => {
      if (roleRef.current !== "host" || phaseRef.current !== "WAITING") return;
      roomConfigRef.current = nextConfig;
      setRoomConfig(nextConfig);
      const hSlot = hostSlotRef.current;
      if (hSlot) {
        sendBroadcast({
          type: "SYNC_LOBBY",
          payload: {
            hostSlot: hSlot,
            guestSlot: guestSlotRef.current,
            roomConfig: nextConfig,
          },
        });
      }
    },
    [sendBroadcast]
  );

  const startMatch = useCallback(() => {
    if (roleRef.current !== "host" || phaseRef.current !== "WAITING") return;
    if (!hostSlotRef.current || !guestSlotRef.current) return;
    soundRef.current?.unlock();
    hostBeginMatch(false);
  }, [hostBeginMatch]);

  const leaveRoom = useCallback(() => {
    if (channelRef.current) {
      sendBroadcast({
        type: "LEAVE_ROOM",
        payload: { senderClientId: myClientId },
      });
    }
    destroyChannel();
    roleRef.current = null;
    phaseRef.current = "IDLE";
    roomCodeRef.current = null;
    hostSlotRef.current = null;
    guestSlotRef.current = null;
    gameOverRef.current = null;
    rematchVotesRef.current = [];

    setRole(null);
    setPhase("IDLE");
    setRoomCode(null);
    setHostSlot(null);
    setGuestSlot(null);
    setReviewPly(null);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setGameOver(null);
    setRematchVotes([]);
    setIncomingDrawOffer(null);
    setOutgoingDrawPending(false);
    setDrawCooldownSec(0);
    setOpponentLeftExplicitly(false);
    setStatusNotice(null);
  }, [destroyChannel, myClientId, sendBroadcast]);

  const totalPlies = liveSnapshot.moveHistorySan.length;
  const isReviewingHistory = reviewPly !== null && reviewPly < totalPlies;
  const viewedPly = isReviewingHistory ? reviewPly : totalPlies;

  const displayedSnapshot = useMemo(() => {
    if (!isReviewingHistory || reviewPly === null || !engineRef.current) {
      return liveSnapshot;
    }
    return engineRef.current.getSnapshotAtPly(reviewPly);
  }, [isReviewingHistory, reviewPly, liveSnapshot]);

  const canInteractBoard =
    phase === "PLAYING" &&
    !liveSnapshot.isGameOver &&
    myColor !== null &&
    liveSnapshot.turn === myColor &&
    !isMovePending &&
    !isReviewingHistory &&
    pendingPromotion === null;

  const selectSquare = useCallback(
    (square: ChessSquare | null) => {
      soundRef.current?.unlock();
      if (!canInteractBoard) return;
      setSelectedSquare(square);
    },
    [canInteractBoard]
  );

  const submitMoveToAuthority = useCallback(
    (from: ChessSquare, to: ChessSquare, promotion?: PromotionPiece): boolean => {
      const expectedPly = liveSnapshotRef.current.moveHistorySan.length;
      if (roleRef.current === "host") {
        return hostProcessMove(myClientId, from, to, promotion, expectedPly);
      }

      // Guest sends authoritative MOVE_REQUEST to Host & waits briefly for SYNC_MOVE
      setIsMovePending(true);
      setSelectedSquare(null);
      setPendingPromotion(null);

      sendBroadcast({
        type: "MOVE_REQUEST",
        payload: {
          senderClientId: myClientId,
          from,
          to,
          promotion,
          expectedPly,
          clientTs: Date.now(),
        },
      });

      if (movePendingTimerRef.current !== null) {
        window.clearTimeout(movePendingTimerRef.current);
      }
      movePendingTimerRef.current = window.setTimeout(() => {
        movePendingTimerRef.current = null;
        setIsMovePending(false);
        if (phaseRef.current === "PLAYING") {
          sendBroadcast({
            type: "REQUEST_SYNC",
            payload: {
              senderClientId: myClientId,
              currentPly: liveSnapshotRef.current.moveHistorySan.length,
            },
          });
        }
      }, MOVE_PENDING_TIMEOUT_MS);

      return true;
    },
    [hostProcessMove, myClientId, sendBroadcast]
  );

  const attemptMove = useCallback(
    (from: ChessSquare, to: ChessSquare): boolean => {
      soundRef.current?.unlock();
      if (!canInteractBoard || !engineRef.current) return false;

      const legalTargets =
        liveSnapshotRef.current.legalTargetsBySquare[from] ?? [];
      const matched = legalTargets.find((t) => t.to === to);
      if (!matched) return false;

      if (matched.isPromotion || engineRef.current.isPromotionMove(from, to)) {
        setPendingPromotion({
          from,
          to,
          color: liveSnapshotRef.current.turn,
        });
        return true;
      }

      return submitMoveToAuthority(from, to);
    },
    [canInteractBoard, submitMoveToAuthority]
  );

  const confirmPromotion = useCallback(
    (piece: PromotionPiece) => {
      if (!pendingPromotion) return;
      submitMoveToAuthority(pendingPromotion.from, pendingPromotion.to, piece);
    },
    [pendingPromotion, submitMoveToAuthority]
  );

  const cancelPromotion = useCallback(() => {
    setPendingPromotion(null);
    setSelectedSquare(null);
  }, []);

  const toggleFlip = useCallback(() => {
    setFlipped((f) => !f);
  }, []);

  const offerDraw = useCallback(() => {
    if (
      phaseRef.current !== "PLAYING" ||
      drawCooldownSec > 0 ||
      outgoingDrawPending
    ) {
      return;
    }
    soundRef.current?.unlock();
    const offerId = `${myClientId}-${Date.now()}`;
    setOutgoingDrawPending(true);
    setDrawCooldownSec(DRAW_OFFER_COOLDOWN_SECONDS);
    flashNotice("Đã gửi đề nghị hòa cờ tới đối thủ.");

    sendBroadcast({
      type: "DRAW_OFFER",
      payload: {
        senderClientId: myClientId,
        offerId,
      },
    });
  }, [drawCooldownSec, outgoingDrawPending, myClientId, flashNotice, sendBroadcast]);

  const respondDrawOffer = useCallback(
    (accepted: boolean) => {
      if (!incomingDrawOffer || phaseRef.current !== "PLAYING") return;
      soundRef.current?.unlock();
      const offerId = incomingDrawOffer.offerId;
      setIncomingDrawOffer(null);

      if (accepted && roleRef.current === "host") {
        const drawOver: GameOverSummary = {
          winner: "draw",
          reason: "agreement",
        };
        gameOverRef.current = drawOver;
        phaseRef.current = "GAME_OVER";
        setGameOver(drawOver);
        setPhase("GAME_OVER");
        soundRef.current?.gameEnd();
        hostBroadcastFullState({
          phase: "GAME_OVER",
          gameOver: drawOver,
        });
        return;
      }

      sendBroadcast({
        type: "DRAW_RESPONSE",
        payload: {
          senderClientId: myClientId,
          offerId,
          accepted,
        },
      });
    },
    [incomingDrawOffer, myClientId, hostBroadcastFullState, sendBroadcast]
  );

  const resignMatch = useCallback(() => {
    if (phaseRef.current !== "PLAYING") return;
    soundRef.current?.unlock();
    setPendingPromotion(null);
    setSelectedSquare(null);
    setIncomingDrawOffer(null);
    setOutgoingDrawPending(false);

    if (roleRef.current === "host") {
      const gSlot = guestSlotRef.current;
      const winnerColor: ChessColor = gSlot?.color ?? "b";
      const resignOver: GameOverSummary = {
        winner: winnerColor,
        reason: "resign",
      };
      gameOverRef.current = resignOver;
      phaseRef.current = "GAME_OVER";
      setGameOver(resignOver);
      setPhase("GAME_OVER");
      soundRef.current?.gameEnd();
      hostBroadcastFullState({
        phase: "GAME_OVER",
        gameOver: resignOver,
      });
      return;
    }

    sendBroadcast({
      type: "RESIGN_MATCH",
      payload: { senderClientId: myClientId },
    });
  }, [myClientId, hostBroadcastFullState, sendBroadcast]);

  const requestRematch = useCallback(() => {
    if (phaseRef.current !== "GAME_OVER") return;
    soundRef.current?.unlock();

    if (roleRef.current === "host") {
      const nextVotes = rematchVotesRef.current.includes(myClientId)
        ? rematchVotesRef.current
        : [...rematchVotesRef.current, myClientId];
      rematchVotesRef.current = nextVotes;
      setRematchVotes(nextVotes);

      if (
        guestSlotRef.current &&
        nextVotes.includes(myClientId) &&
        nextVotes.includes(guestSlotRef.current.clientId)
      ) {
        hostBeginMatch(true);
      } else {
        hostBroadcastFullState({ rematchVotes: nextVotes });
      }
      return;
    }

    if (!rematchVotesRef.current.includes(myClientId)) {
      const nextVotes = [...rematchVotesRef.current, myClientId];
      rematchVotesRef.current = nextVotes;
      setRematchVotes(nextVotes);
    }

    sendBroadcast({
      type: "REMATCH_REQUEST",
      payload: { senderClientId: myClientId },
    });
  }, [myClientId, hostBeginMatch, hostBroadcastFullState, sendBroadcast]);

  const canClaimAbandon =
    phase === "PLAYING" &&
    (opponentLeftExplicitly ||
      (disconnectGraceSec !== null && disconnectGraceSec <= 0));

  const claimAbandonWin = useCallback(() => {
    if (!canClaimAbandon || !myColor) return;
    soundRef.current?.unlock();
    stopGraceTimer();

    const abandonOver: GameOverSummary = {
      winner: myColor,
      reason: "abandon",
    };
    gameOverRef.current = abandonOver;
    phaseRef.current = "GAME_OVER";
    setGameOver(abandonOver);
    setPhase("GAME_OVER");
    soundRef.current?.gameEnd();

    if (roleRef.current === "host") {
      hostBroadcastFullState({
        phase: "GAME_OVER",
        gameOver: abandonOver,
      });
    } else {
      sendBroadcast({
        type: "CLAIM_ABANDON",
        payload: { senderClientId: myClientId },
      });
    }
  }, [
    canClaimAbandon,
    myColor,
    myClientId,
    stopGraceTimer,
    hostBroadcastFullState,
    sendBroadcast,
  ]);

  const toggleMute = useCallback(() => {
    if (!soundRef.current) return;
    setIsMuted(soundRef.current.toggleMute());
  }, []);

  const jumpToPly = useCallback((ply: number) => {
    const total = liveSnapshotRef.current.moveHistorySan.length;
    const clamped = Math.max(0, Math.min(total, ply));
    setSelectedSquare(null);
    setReviewPly(clamped >= total ? null : clamped);
  }, []);

  const jumpToStart = useCallback(() => {
    if (liveSnapshotRef.current.moveHistorySan.length === 0) return;
    setSelectedSquare(null);
    setReviewPly(0);
  }, []);

  const stepReviewBack = useCallback(() => {
    const total = liveSnapshotRef.current.moveHistorySan.length;
    if (total === 0) return;
    const cur = reviewPlyRef.current ?? total;
    setSelectedSquare(null);
    setReviewPly(Math.max(0, cur - 1));
  }, []);

  const stepReviewForward = useCallback(() => {
    const total = liveSnapshotRef.current.moveHistorySan.length;
    if (reviewPlyRef.current === null) return;
    const next = reviewPlyRef.current + 1;
    setReviewPly(next >= total ? null : next);
  }, []);

  const jumpToLive = useCallback(() => {
    setReviewPly(null);
  }, []);

  const clearError = useCallback(() => {
    setErrorMessage(null);
  }, []);

  const getPgn = useCallback(() => {
    return engineRef.current ? engineRef.current.getPgn() : "";
  }, []);

  const hasVotedRematch = rematchVotes.includes(myClientId);
  const opponentVotedRematch =
    opponentSlot !== null && rematchVotes.includes(opponentSlot.clientId);

  return {
    supabaseConfigured,
    myClientId,
    role,
    phase,
    roomCode,
    roomConfig,
    hostSlot,
    guestSlot,
    mySlot,
    opponentSlot,
    myColor,
    errorMessage,
    statusNotice,
    liveSnapshot,
    displayedSnapshot,
    flipped,
    selectedSquare,
    pendingPromotion,
    canInteractBoard,
    isMovePending,
    isReviewingHistory,
    viewedPly,
    totalPlies,
    clocksMs,
    gameOver,
    incomingDrawOffer,
    outgoingDrawPending,
    drawCooldownSec,
    rematchVotes,
    hasVotedRematch,
    opponentVotedRematch,
    disconnectGraceSec,
    opponentLeftExplicitly,
    canClaimAbandon,
    isMuted,
    createRoom,
    joinRoom,
    updateRoomConfig,
    startMatch,
    leaveRoom,
    selectSquare,
    attemptMove,
    confirmPromotion,
    cancelPromotion,
    toggleFlip,
    offerDraw,
    respondDrawOffer,
    resignMatch,
    requestRematch,
    claimAbandonWin,
    toggleMute,
    jumpToPly,
    jumpToStart,
    stepReviewBack,
    stepReviewForward,
    jumpToLive,
    clearError,
    getPgn,
  };
}
