import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChessSoundEngine } from "../audio/chessSound";
import { BOT_DIFFICULTIES, TIME_CONTROLS } from "../constants";
import { ChessEngine } from "../engine/chessEngine";
import type {
  BotWorkerRequest,
  BotWorkerResponse,
  ChessColor,
  ChessSnapshot,
  ChessSquare,
  GameConfig,
  GameOverSummary,
  GameStatus,
  LastMoveInfo,
  OfflineChessSave,
  PendingPromotion,
  PromotionPiece,
} from "../types";

export const OFFLINE_SAVE_KEY = "chess_offline_save_v1";

const DEFAULT_CONFIG: GameConfig = {
  mode: "VS_BOT",
  playerColorPref: "w",
  difficulty: "MEDIUM",
  timeControl: "RAPID_10_0",
  autoFlipLocal2P: false,
};

function isValidTimeControlId(id: unknown): id is GameConfig["timeControl"] {
  return (
    id === "UNLIMITED" ||
    id === "BULLET_1_0" ||
    id === "BLITZ_3_2" ||
    id === "RAPID_10_0"
  );
}

function isValidDifficulty(d: unknown): d is GameConfig["difficulty"] {
  return d === "EASY" || d === "MEDIUM" || d === "HARD" || d === "VERY_HARD";
}

function readOfflineSave(): OfflineChessSave | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(OFFLINE_SAVE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Partial<OfflineChessSave>;

    if (obj.version !== 1) return null;
    if (!obj.config || typeof obj.config !== "object") return null;
    if (obj.config.mode !== "VS_BOT" && obj.config.mode !== "LOCAL_2P") {
      return null;
    }
    if (!isValidDifficulty(obj.config.difficulty)) return null;
    if (!isValidTimeControlId(obj.config.timeControl)) return null;
    if (obj.playerColor !== "w" && obj.playerColor !== "b") return null;
    if (typeof obj.fen !== "string" || typeof obj.pgn !== "string") return null;
    if (!obj.clocksMs || typeof obj.clocksMs !== "object") return null;

    return {
      version: 1,
      savedAt: typeof obj.savedAt === "number" ? obj.savedAt : Date.now(),
      config: {
        mode: obj.config.mode,
        playerColorPref:
          obj.config.playerColorPref === "w" ||
          obj.config.playerColorPref === "b" ||
          obj.config.playerColorPref === "random"
            ? obj.config.playerColorPref
            : "w",
        difficulty: obj.config.difficulty,
        timeControl: obj.config.timeControl,
        autoFlipLocal2P: Boolean(obj.config.autoFlipLocal2P),
      },
      playerColor: obj.playerColor,
      flipped: Boolean(obj.flipped),
      pgn: obj.pgn,
      fen: obj.fen,
      moveCount: typeof obj.moveCount === "number" ? obj.moveCount : 0,
      turn: obj.turn === "b" ? "b" : "w",
      clocksMs: {
        w: typeof obj.clocksMs.w === "number" ? obj.clocksMs.w : null,
        b: typeof obj.clocksMs.b === "number" ? obj.clocksMs.b : null,
      },
    };
  } catch {
    return null;
  }
}

function writeOfflineSave(save: OfflineChessSave): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(OFFLINE_SAVE_KEY, JSON.stringify(save));
  } catch {
    // Ignore quota/private-mode storage errors
  }
}

function clearOfflineSave(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(OFFLINE_SAVE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function deriveGameOverFromSnapshot(
  snap: ChessSnapshot
): GameOverSummary | null {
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

export interface UseChessReturn {
  status: GameStatus;
  config: GameConfig;
  playerColor: ChessColor;
  liveSnapshot: ChessSnapshot;
  displayedSnapshot: ChessSnapshot;
  flipped: boolean;
  selectedSquare: ChessSquare | null;
  pendingPromotion: PendingPromotion | null;
  isBotThinking: boolean;
  canInteractBoard: boolean;
  canUndo: boolean;
  isReviewingHistory: boolean;
  viewedPly: number;
  totalPlies: number;
  clocksMs: { w: number | null; b: number | null };
  gameOver: GameOverSummary | null;
  isMuted: boolean;
  savedGame: OfflineChessSave | null;
  startGame: (nextConfig: GameConfig) => void;
  resumeSavedGame: () => void;
  discardSavedGame: () => void;
  rematch: () => void;
  openLobby: () => void;
  selectSquare: (square: ChessSquare | null) => void;
  attemptMove: (from: ChessSquare, to: ChessSquare) => boolean;
  confirmPromotion: (piece: PromotionPiece) => void;
  cancelPromotion: () => void;
  undoMove: () => void;
  toggleFlip: () => void;
  resign: () => void;
  toggleMute: () => void;
  jumpToPly: (ply: number) => void;
  jumpToStart: () => void;
  stepReviewBack: () => void;
  stepReviewForward: () => void;
  jumpToLive: () => void;
  getPgn: () => string;
}

export function useChess(): UseChessReturn {
  const engineRef = useRef<ChessEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new ChessEngine();
  }

  const soundRef = useRef<ChessSoundEngine | null>(null);
  if (!soundRef.current) {
    soundRef.current = new ChessSoundEngine();
  }

  const [savedGame, setSavedGame] = useState<OfflineChessSave | null>(() =>
    readOfflineSave()
  );
  const [status, setStatus] = useState<GameStatus>("LOBBY");
  const [config, setConfig] = useState<GameConfig>(
    () => readOfflineSave()?.config ?? DEFAULT_CONFIG
  );
  const [playerColor, setPlayerColor] = useState<ChessColor>("w");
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
  const [isBotThinking, setIsBotThinking] = useState<boolean>(false);
  const [clocksMs, setClocksMs] = useState<{
    w: number | null;
    b: number | null;
  }>({
    w: TIME_CONTROLS[DEFAULT_CONFIG.timeControl].initialMs,
    b: TIME_CONTROLS[DEFAULT_CONFIG.timeControl].initialMs,
  });
  const [gameOver, setGameOver] = useState<GameOverSummary | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(() =>
    soundRef.current ? soundRef.current.isMuted() : false
  );

  // Refs for StrictMode-safe timers, worker lifecycle, and non-stale callbacks
  const workerRef = useRef<Worker | null>(null);
  const botRequestIdRef = useRef<number>(0);
  const botDelayTimerRef = useRef<number | null>(null);
  const lastClockTickRef = useRef<number>(0);
  const lastSaveTickRef = useRef<number>(0);
  const lastLowTimeSecRef = useRef<{ w: number; b: number }>({ w: -1, b: -1 });

  const statusRef = useRef<GameStatus>(status);
  const configRef = useRef<GameConfig>(config);
  const playerColorRef = useRef<ChessColor>(playerColor);
  const flippedRef = useRef<boolean>(flipped);
  const liveSnapshotRef = useRef<ChessSnapshot>(liveSnapshot);
  const clocksMsRef = useRef<{ w: number | null; b: number | null }>(clocksMs);
  const reviewPlyRef = useRef<number | null>(reviewPly);

  statusRef.current = status;
  configRef.current = config;
  playerColorRef.current = playerColor;
  flippedRef.current = flipped;
  liveSnapshotRef.current = liveSnapshot;
  clocksMsRef.current = clocksMs;
  reviewPlyRef.current = reviewPly;

  const persistCurrentOfflineGame = useCallback(
    (override?: {
      config?: GameConfig;
      playerColor?: ChessColor;
      flipped?: boolean;
      snapshot?: ChessSnapshot;
      clocksMs?: { w: number | null; b: number | null };
    }) => {
      const engine = engineRef.current;
      if (!engine) return;
      const snap = override?.snapshot ?? liveSnapshotRef.current;
      if (snap.isGameOver) {
        clearOfflineSave();
        setSavedGame(null);
        return;
      }
      const nextSave: OfflineChessSave = {
        version: 1,
        savedAt: Date.now(),
        config: override?.config ?? configRef.current,
        playerColor: override?.playerColor ?? playerColorRef.current,
        flipped: override?.flipped ?? flippedRef.current,
        pgn: engine.getPgn(),
        fen: snap.fen,
        moveCount: snap.moveHistorySan.length,
        turn: snap.turn,
        clocksMs: override?.clocksMs ?? clocksMsRef.current,
      };
      writeOfflineSave(nextSave);
      setSavedGame(nextSave);
    },
    []
  );

  const terminateBotWorker = useCallback(() => {
    botRequestIdRef.current += 1;
    if (botDelayTimerRef.current !== null) {
      window.clearTimeout(botDelayTimerRef.current);
      botDelayTimerRef.current = null;
    }
    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    setIsBotThinking(false);
  }, []);

  const playMoveAudio = useCallback(
    (moveInfo: LastMoveInfo, nextSnap: ChessSnapshot) => {
      const sound = soundRef.current;
      if (!sound) return;
      if (nextSnap.isGameOver) {
        sound.gameEnd();
      } else if (nextSnap.isCheck) {
        sound.check();
      } else if (moveInfo.isPromotion) {
        sound.promote();
      } else if (moveInfo.isCastle) {
        sound.castle();
      } else if (moveInfo.isCapture) {
        sound.capture();
      } else {
        sound.move();
      }
    },
    []
  );

  const applyCommittedMove = useCallback(
    (
      from: ChessSquare,
      to: ChessSquare,
      promotion?: PromotionPiece
    ): boolean => {
      const engine = engineRef.current;
      if (!engine || statusRef.current !== "PLAYING") return false;

      const moverColor = liveSnapshotRef.current.turn;
      const result = engine.makeMove(from, to, promotion);
      if (!result.ok || !result.move) {
        return false;
      }

      const nextSnap = result.snapshot;
      liveSnapshotRef.current = nextSnap;
      setLiveSnapshot(nextSnap);
      setSelectedSquare(null);
      setPendingPromotion(null);

      // Apply clock increment to the side that just moved
      const tc = TIME_CONTROLS[configRef.current.timeControl];
      let nextClocks = clocksMsRef.current;
      if (tc.initialMs !== null && tc.incrementMs > 0 && !nextSnap.isGameOver) {
        const currentVal = clocksMsRef.current[moverColor];
        if (currentVal !== null) {
          nextClocks = {
            ...clocksMsRef.current,
            [moverColor]: currentVal + tc.incrementMs,
          };
          clocksMsRef.current = nextClocks;
          setClocksMs(nextClocks);
        }
      }
      lastClockTickRef.current = performance.now();

      playMoveAudio(result.move, nextSnap);

      const over = deriveGameOverFromSnapshot(nextSnap);
      if (over) {
        terminateBotWorker();
        clearOfflineSave();
        setSavedGame(null);
        setStatus("GAME_OVER");
        setGameOver(over);
        setReviewPly(null);
      } else {
        let nextFlipped = flippedRef.current;
        if (
          configRef.current.mode === "LOCAL_2P" &&
          configRef.current.autoFlipLocal2P
        ) {
          nextFlipped = nextSnap.turn === "b";
          flippedRef.current = nextFlipped;
          setFlipped(nextFlipped);
        }
        persistCurrentOfflineGame({
          snapshot: nextSnap,
          clocksMs: nextClocks,
          flipped: nextFlipped,
        });
      }

      return true;
    },
    [playMoveAudio, terminateBotWorker, persistCurrentOfflineGame]
  );

  // Trigger Bot Web Worker whenever it's Bot's turn during PLAYING
  useEffect(() => {
    if (status !== "PLAYING") return;
    if (config.mode !== "VS_BOT") return;
    if (liveSnapshot.isGameOver) return;

    const botColor: ChessColor = playerColor === "w" ? "b" : "w";
    if (liveSnapshot.turn !== botColor) return;

    terminateBotWorker();

    const requestId = ++botRequestIdRef.current;
    const difficulty = config.difficulty;
    const spec = BOT_DIFFICULTIES[difficulty];
    const startedAt = performance.now();
    setIsBotThinking(true);

    const worker = new Worker(
      new URL("../engine/botWorker.ts", import.meta.url),
      { type: "module" }
    );
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<BotWorkerResponse>) => {
      const data = event.data;
      if (data.requestId !== botRequestIdRef.current) return;

      const elapsed = performance.now() - startedAt;
      const waitMs = Math.max(0, spec.minThinkMs - elapsed);

      botDelayTimerRef.current = window.setTimeout(() => {
        botDelayTimerRef.current = null;
        if (data.requestId !== botRequestIdRef.current) return;
        if (statusRef.current !== "PLAYING") return;

        if (workerRef.current === worker) {
          worker.terminate();
          workerRef.current = null;
        }
        setIsBotThinking(false);

        if (data.move) {
          applyCommittedMove(
            data.move.from,
            data.move.to,
            data.move.promotion
          );
        }
      }, waitMs);
    };

    worker.onerror = () => {
      if (workerRef.current === worker) {
        worker.terminate();
        workerRef.current = null;
      }
      setIsBotThinking(false);
    };

    const req: BotWorkerRequest = {
      requestId,
      fen: liveSnapshot.fen,
      difficulty,
      seed: ((Date.now() & 0xffff) ^ (requestId * 7919)) >>> 0,
    };
    worker.postMessage(req);

    return () => {
      if (botDelayTimerRef.current !== null) {
        window.clearTimeout(botDelayTimerRef.current);
        botDelayTimerRef.current = null;
      }
      worker.terminate();
      if (workerRef.current === worker) {
        workerRef.current = null;
      }
    };
  }, [
    status,
    config.mode,
    config.difficulty,
    playerColor,
    liveSnapshot.fen,
    liveSnapshot.turn,
    liveSnapshot.isGameOver,
    terminateBotWorker,
    applyCommittedMove,
  ]);

  // High-precision Countdown Clocks + Low-Time (< 10s) Tick Sound + Throttled Save
  useEffect(() => {
    if (status !== "PLAYING") return;
    const tc = TIME_CONTROLS[config.timeControl];
    if (tc.initialMs === null) return;

    lastClockTickRef.current = performance.now();
    lastSaveTickRef.current = performance.now();

    const intervalId = window.setInterval(() => {
      if (statusRef.current !== "PLAYING") return;
      const now = performance.now();
      const dt = Math.min(250, Math.max(0, now - lastClockTickRef.current));
      lastClockTickRef.current = now;

      const activeTurn = liveSnapshotRef.current.turn;
      const cur = clocksMsRef.current[activeTurn];
      if (cur === null) return;

      const nextVal = Math.max(0, cur - dt);
      const nextClocks = {
        ...clocksMsRef.current,
        [activeTurn]: nextVal,
      };
      clocksMsRef.current = nextClocks;
      setClocksMs(nextClocks);

      // Subtle low-time clock tick when remaining time is strictly under 10s
      if (nextVal > 0 && nextVal < 10_000) {
        const wholeSec = Math.ceil(nextVal / 1000);
        if (wholeSec !== lastLowTimeSecRef.current[activeTurn]) {
          lastLowTimeSecRef.current[activeTurn] = wholeSec;
          soundRef.current?.lowTime(wholeSec % 2 === 0);
        }
      } else {
        lastLowTimeSecRef.current[activeTurn] = -1;
      }

      if (nextVal <= 0) {
        terminateBotWorker();
        clearOfflineSave();
        setSavedGame(null);
        setPendingPromotion(null);
        setSelectedSquare(null);
        setReviewPly(null);
        setStatus("GAME_OVER");
        setGameOver({
          winner: activeTurn === "w" ? "b" : "w",
          reason: "timeout",
        });
        soundRef.current?.gameEnd();
        return;
      }

      // Throttled save of ticking clock every 2s
      if (now - lastSaveTickRef.current >= 2000) {
        lastSaveTickRef.current = now;
        persistCurrentOfflineGame({ clocksMs: nextClocks });
      }
    }, 100);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [status, config.timeControl, terminateBotWorker, persistCurrentOfflineGame]);

  // Save active offline game on tab close / reload & dispose resources on unmount
  useEffect(() => {
    if (!soundRef.current) {
      soundRef.current = new ChessSoundEngine();
    }

    const handleBeforeUnload = () => {
      if (statusRef.current === "PLAYING" && !liveSnapshotRef.current.isGameOver) {
        persistCurrentOfflineGame();
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      terminateBotWorker();
      soundRef.current?.dispose();
      soundRef.current = null;
    };
  }, [terminateBotWorker, persistCurrentOfflineGame]);

  // Keyboard shortcuts: Esc cancels modal/selection, F flips board, Left/Right reviews moves
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape") {
        setPendingPromotion(null);
        setSelectedSquare(null);
        return;
      }
      if (statusRef.current === "LOBBY") return;

      if (
        e.code === "KeyF" &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        setFlipped((f) => {
          const next = !f;
          flippedRef.current = next;
          return next;
        });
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
  }, []);

  const totalPlies = liveSnapshot.moveHistorySan.length;
  const isReviewingHistory = reviewPly !== null && reviewPly < totalPlies;
  const viewedPly = isReviewingHistory ? reviewPly : totalPlies;

  const displayedSnapshot = useMemo(() => {
    if (!isReviewingHistory || reviewPly === null || !engineRef.current) {
      return liveSnapshot;
    }
    return engineRef.current.getSnapshotAtPly(reviewPly);
  }, [isReviewingHistory, reviewPly, liveSnapshot]);

  const startGame = useCallback(
    (nextConfig: GameConfig) => {
      soundRef.current?.unlock();
      terminateBotWorker();
      clearOfflineSave();
      setSavedGame(null);

      const resolvedColor: ChessColor =
        nextConfig.mode === "VS_BOT"
          ? nextConfig.playerColorPref === "random"
            ? Math.random() < 0.5
              ? "w"
              : "b"
            : nextConfig.playerColorPref
          : "w";

      const freshSnap = engineRef.current!.reset();
      const tc = TIME_CONTROLS[nextConfig.timeControl];
      const initialClocks = { w: tc.initialMs, b: tc.initialMs };
      const nextFlipped =
        nextConfig.mode === "VS_BOT" ? resolvedColor === "b" : false;

      configRef.current = nextConfig;
      playerColorRef.current = resolvedColor;
      flippedRef.current = nextFlipped;
      liveSnapshotRef.current = freshSnap;
      clocksMsRef.current = initialClocks;
      lastLowTimeSecRef.current = { w: -1, b: -1 };

      setConfig(nextConfig);
      setPlayerColor(resolvedColor);
      setLiveSnapshot(freshSnap);
      setReviewPly(null);
      setFlipped(nextFlipped);
      setSelectedSquare(null);
      setPendingPromotion(null);
      setGameOver(null);
      setClocksMs(initialClocks);
      lastClockTickRef.current = performance.now();
      setStatus("PLAYING");

      persistCurrentOfflineGame({
        config: nextConfig,
        playerColor: resolvedColor,
        flipped: nextFlipped,
        snapshot: freshSnap,
        clocksMs: initialClocks,
      });
    },
    [terminateBotWorker, persistCurrentOfflineGame]
  );

  const resumeSavedGame = useCallback(() => {
    const save = readOfflineSave();
    if (!save || !engineRef.current) {
      setSavedGame(null);
      return;
    }

    soundRef.current?.unlock();
    terminateBotWorker();

    // Prefer restoring full PGN so Move Review & Undo history stay intact
    let restoredSnap: ChessSnapshot | null = null;
    if (save.pgn.trim().length > 0) {
      const pgnRes = engineRef.current.loadPgn(save.pgn);
      if (pgnRes.ok) {
        restoredSnap = pgnRes.snapshot;
      }
    }
    if (!restoredSnap) {
      const fenRes = engineRef.current.loadFen(save.fen);
      if (fenRes.ok) {
        restoredSnap = fenRes.snapshot;
      }
    }

    if (!restoredSnap || restoredSnap.isGameOver) {
      clearOfflineSave();
      setSavedGame(null);
      return;
    }

    configRef.current = save.config;
    playerColorRef.current = save.playerColor;
    flippedRef.current = save.flipped;
    liveSnapshotRef.current = restoredSnap;
    clocksMsRef.current = save.clocksMs;
    lastLowTimeSecRef.current = { w: -1, b: -1 };

    setConfig(save.config);
    setPlayerColor(save.playerColor);
    setFlipped(save.flipped);
    setLiveSnapshot(restoredSnap);
    setReviewPly(null);
    setSelectedSquare(null);
    setPendingPromotion(null);
    setGameOver(null);
    setClocksMs(save.clocksMs);
    lastClockTickRef.current = performance.now();
    setStatus("PLAYING");
  }, [terminateBotWorker]);

  const discardSavedGame = useCallback(() => {
    clearOfflineSave();
    setSavedGame(null);
  }, []);

  const rematch = useCallback(() => {
    startGame(configRef.current);
  }, [startGame]);

  const openLobby = useCallback(() => {
    if (statusRef.current === "PLAYING" && !liveSnapshotRef.current.isGameOver) {
      persistCurrentOfflineGame();
    }
    terminateBotWorker();
    setPendingPromotion(null);
    setSelectedSquare(null);
    setReviewPly(null);
    setStatus("LOBBY");
  }, [terminateBotWorker, persistCurrentOfflineGame]);

  const isHumanTurn =
    status === "PLAYING" &&
    !liveSnapshot.isGameOver &&
    (config.mode === "LOCAL_2P" || liveSnapshot.turn === playerColor);

  const canInteractBoard =
    isHumanTurn &&
    !isBotThinking &&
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

      return applyCommittedMove(from, to);
    },
    [canInteractBoard, applyCommittedMove]
  );

  const confirmPromotion = useCallback(
    (piece: PromotionPiece) => {
      if (!pendingPromotion) return;
      applyCommittedMove(pendingPromotion.from, pendingPromotion.to, piece);
    },
    [pendingPromotion, applyCommittedMove]
  );

  const cancelPromotion = useCallback(() => {
    setPendingPromotion(null);
    setSelectedSquare(null);
  }, []);

  const canUndo =
    status === "PLAYING" &&
    (config.mode === "LOCAL_2P"
      ? totalPlies >= 1
      : isBotThinking
        ? playerColor === "w"
          ? totalPlies >= 1
          : totalPlies >= 2
        : playerColor === "w"
          ? totalPlies >= 2
          : totalPlies >= 3);

  const undoMove = useCallback(() => {
    if (!engineRef.current || statusRef.current !== "PLAYING") return;
    soundRef.current?.unlock();
    setPendingPromotion(null);
    setSelectedSquare(null);
    setReviewPly(null);

    if (configRef.current.mode === "LOCAL_2P") {
      const res = engineRef.current.undoMove();
      if (res.undone) {
        liveSnapshotRef.current = res.snapshot;
        setLiveSnapshot(res.snapshot);
        let nextFlipped = flippedRef.current;
        if (configRef.current.autoFlipLocal2P) {
          nextFlipped = res.snapshot.turn === "b";
          flippedRef.current = nextFlipped;
          setFlipped(nextFlipped);
        }
        persistCurrentOfflineGame({
          snapshot: res.snapshot,
          flipped: nextFlipped,
        });
      }
      return;
    }

    // VS_BOT: step back cleanly to Human's turn (1 ply if Bot thinking, 2 plies if Human's turn)
    const wasBotTurn = liveSnapshotRef.current.turn !== playerColorRef.current;
    terminateBotWorker();

    if (wasBotTurn) {
      const minForBotTurn = playerColorRef.current === "w" ? 1 : 2;
      if (engineRef.current.getMoveCount() < minForBotTurn) return;
      const res = engineRef.current.undoMove();
      if (res.undone) {
        liveSnapshotRef.current = res.snapshot;
        setLiveSnapshot(res.snapshot);
        persistCurrentOfflineGame({ snapshot: res.snapshot });
      }
      return;
    }

    const moveCount = engineRef.current.getMoveCount();
    const minNeeded = playerColorRef.current === "w" ? 2 : 3;
    if (moveCount < minNeeded) return;

    engineRef.current.undoMove();
    const res = engineRef.current.undoMove();
    liveSnapshotRef.current = res.snapshot;
    setLiveSnapshot(res.snapshot);
    persistCurrentOfflineGame({ snapshot: res.snapshot });
  }, [terminateBotWorker, persistCurrentOfflineGame]);

  const toggleFlip = useCallback(() => {
    setFlipped((f) => {
      const next = !f;
      flippedRef.current = next;
      if (statusRef.current === "PLAYING") {
        persistCurrentOfflineGame({ flipped: next });
      }
      return next;
    });
  }, [persistCurrentOfflineGame]);

  const resign = useCallback(() => {
    if (statusRef.current !== "PLAYING") return;
    soundRef.current?.unlock();
    terminateBotWorker();
    clearOfflineSave();
    setSavedGame(null);
    setPendingPromotion(null);
    setSelectedSquare(null);
    setReviewPly(null);

    const loser: ChessColor =
      configRef.current.mode === "VS_BOT"
        ? playerColorRef.current
        : liveSnapshotRef.current.turn;
    const winner: ChessColor = loser === "w" ? "b" : "w";

    setStatus("GAME_OVER");
    setGameOver({ winner, reason: "resign" });
    soundRef.current?.gameEnd();
  }, [terminateBotWorker]);

  const toggleMute = useCallback(() => {
    if (!soundRef.current) return;
    setIsMuted(soundRef.current.toggleMute());
  }, []);

  // Move Review Controls (always available, even while Bot is thinking or after Game Over!)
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

  const getPgn = useCallback(() => {
    return engineRef.current ? engineRef.current.getPgn() : "";
  }, []);

  return {
    status,
    config,
    playerColor,
    liveSnapshot,
    displayedSnapshot,
    flipped,
    selectedSquare,
    pendingPromotion,
    isBotThinking,
    canInteractBoard,
    canUndo,
    isReviewingHistory,
    viewedPly,
    totalPlies,
    clocksMs,
    gameOver,
    isMuted,
    savedGame,
    startGame,
    resumeSavedGame,
    discardSavedGame,
    rematch,
    openLobby,
    selectSquare,
    attemptMove,
    confirmPromotion,
    cancelPromotion,
    undoMove,
    toggleFlip,
    resign,
    toggleMute,
    jumpToPly,
    jumpToStart,
    stepReviewBack,
    stepReviewForward,
    jumpToLive,
    getPgn,
  };
}
