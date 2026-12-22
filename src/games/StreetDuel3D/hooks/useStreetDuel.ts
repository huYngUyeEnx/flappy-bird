import { RefObject, useCallback, useEffect, useRef, useState } from "react";
import { SoundEngine } from "../audio/soundEngine";
import { NEUTRAL_INPUT } from "../constants";
import { BotMemory, computeBotInput, createBotMemory } from "../engine/botAI";
import {
  createInitialCombatState,
  createMatchSnapshot,
  stepCombat,
} from "../engine/combatEngine";
import { StreetScene } from "../scene/StreetScene";
import {
  BotDifficulty,
  CombatEvent,
  CombatState,
  FighterSide,
  GameMode,
  HudCallout,
  HudCalloutKind,
  InputState,
  MatchSnapshot,
} from "../types";

const TRACKED_GAME_KEYS = new Set<string>([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyF",
  "KeyG",
  "KeyH",
  "KeyV",
  "KeyR",
  "KeyJ",
  "KeyK",
  "KeyL",
  "KeyO",
  "KeyP",
  "KeyU",
  "KeyI",
  "Space",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "ShiftLeft",
  "ShiftRight",
]);

function detectWebGLSupport(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2") ||
      canvas.getContext("webgl") ||
      canvas.getContext("experimental-webgl");
    return Boolean(gl);
  } catch {
    return false;
  }
}

function readAxis(pos: boolean, neg: boolean): -1 | 0 | 1 {
  if (pos && !neg) return 1;
  if (neg && !pos) return -1;
  return 0;
}

function buildHumanInputs(
  mode: GameMode,
  held: Set<string>,
  triggers: Set<string>
): { p1: InputState; p2: InputState } {
  if (mode === "VS_BOT") {
    const moveScreenX = readAxis(
      held.has("KeyD") || held.has("ArrowRight"),
      held.has("KeyA") || held.has("ArrowLeft")
    );
    const moveDepth = readAxis(
      held.has("KeyW") || held.has("ArrowUp"),
      held.has("KeyS") || held.has("ArrowDown")
    );

    const p1: InputState = {
      moveScreenX,
      moveDepth,
      jump: triggers.has("Space"),
      dash: triggers.has("ShiftLeft") || triggers.has("ShiftRight"),
      lightPunch: triggers.has("KeyJ"),
      heavyKick: triggers.has("KeyK"),
      block: held.has("KeyL"),
      special: triggers.has("KeyU") || triggers.has("KeyI"),
    };

    return { p1, p2: NEUTRAL_INPUT };
  }

  // LOCAL_2P mode
  const p1: InputState = {
    moveScreenX: readAxis(held.has("KeyD"), held.has("KeyA")),
    moveDepth: readAxis(held.has("KeyW"), held.has("KeyS")),
    jump: triggers.has("KeyV"),
    dash: triggers.has("ShiftLeft"),
    lightPunch: triggers.has("KeyF"),
    heavyKick: triggers.has("KeyG"),
    block: held.has("KeyH"),
    special: triggers.has("KeyR"),
  };

  const p2: InputState = {
    moveScreenX: readAxis(held.has("ArrowRight"), held.has("ArrowLeft")),
    moveDepth: readAxis(held.has("ArrowUp"), held.has("ArrowDown")),
    jump: triggers.has("KeyO"),
    dash: triggers.has("ShiftRight"),
    lightPunch: triggers.has("KeyJ"),
    heavyKick: triggers.has("KeyK"),
    block: held.has("KeyL"),
    special: triggers.has("KeyP"),
  };

  return { p1, p2 };
}

export interface UseStreetDuelReturn {
  webglSupported: boolean;
  isInLobby: boolean;
  snapshot: MatchSnapshot;
  showFightBanner: boolean;
  callouts: HudCallout[];
  isMuted: boolean;
  toggleMute: () => void;
  startMatch: (mode: GameMode, difficulty?: BotDifficulty) => void;
  rematch: () => void;
  returnToLobby: () => void;
}

export function useStreetDuel(
  containerRef: RefObject<HTMLDivElement | null>
): UseStreetDuelReturn {
  const [webglSupported, setWebglSupported] = useState<boolean>(() =>
    detectWebGLSupport()
  );
  const [isInLobby, setIsInLobby] = useState<boolean>(true);
  const [showFightBanner, setShowFightBanner] = useState<boolean>(false);
  const [callouts, setCallouts] = useState<HudCallout[]>([]);

  const soundEngineRef = useRef<SoundEngine | null>(null);
  if (soundEngineRef.current === null) {
    soundEngineRef.current = new SoundEngine();
  }
  const [isMuted, setIsMuted] = useState<boolean>(() =>
    soundEngineRef.current ? soundEngineRef.current.isMuted() : false
  );

  const initialStateRef = useRef<CombatState>(
    createInitialCombatState("VS_BOT", "MEDIUM")
  );
  const [snapshot, setSnapshot] = useState<MatchSnapshot>(() =>
    createMatchSnapshot(initialStateRef.current, 0)
  );

  const combatStateRef = useRef<CombatState>(initialStateRef.current);
  const isInLobbyRef = useRef<boolean>(true);
  const sceneRef = useRef<StreetScene | null>(null);
  const botMemoryRef = useRef<BotMemory>(createBotMemory(2026));
  const heldKeysRef = useRef<Set<string>>(new Set());
  const pendingTriggersRef = useRef<Set<string>>(new Set());
  const fightBannerTimeoutRef = useRef<number | null>(null);
  const calloutTimeoutsRef = useRef<Map<number, number>>(new Map());
  const nextCalloutIdRef = useRef<number>(1);

  const clearInputBuffers = useCallback(() => {
    heldKeysRef.current.clear();
    pendingTriggersRef.current.clear();
  }, []);

  const clearAllCallouts = useCallback(() => {
    for (const tid of calloutTimeoutsRef.current.values()) {
      window.clearTimeout(tid);
    }
    calloutTimeoutsRef.current.clear();
    setCallouts([]);
  }, []);

  const pushCallout = useCallback(
    (side: FighterSide, kind: HudCalloutKind, label: string) => {
      const id = nextCalloutIdRef.current++;
      setCallouts((prev) => [
        // Keep at most 1 active callout per side so HUD never stacks noisily
        ...prev.filter((c) => c.side !== side),
        { id, side, kind, label },
      ]);

      const tid = window.setTimeout(() => {
        calloutTimeoutsRef.current.delete(id);
        setCallouts((prev) => prev.filter((c) => c.id !== id));
      }, 1050);

      calloutTimeoutsRef.current.set(id, tid);
    },
    []
  );

  const triggerFightFlash = useCallback(() => {
    if (fightBannerTimeoutRef.current !== null) {
      window.clearTimeout(fightBannerTimeoutRef.current);
    }
    setShowFightBanner(true);
    fightBannerTimeoutRef.current = window.setTimeout(() => {
      setShowFightBanner(false);
      fightBannerTimeoutRef.current = null;
    }, 680);
  }, []);

  const toggleMute = useCallback(() => {
    const engine = soundEngineRef.current;
    if (!engine) return;
    const nextMuted = engine.toggleMute();
    setIsMuted(nextMuted);
  }, []);

  const startMatch = useCallback(
    (mode: GameMode, difficulty: BotDifficulty = "MEDIUM") => {
      soundEngineRef.current?.unlock();
      clearInputBuffers();
      clearAllCallouts();

      const freshState = createInitialCombatState(mode, difficulty);
      combatStateRef.current = freshState;
      botMemoryRef.current = createBotMemory((Date.now() & 0xffff) ^ 0x5a3c);
      isInLobbyRef.current = false;
      setIsInLobby(false);
      setShowFightBanner(false);

      if (sceneRef.current) {
        sceneRef.current.resetCamera();
      }

      setSnapshot(
        createMatchSnapshot(
          freshState,
          sceneRef.current ? sceneRef.current.getCameraYaw() : 0
        )
      );
    },
    [clearInputBuffers, clearAllCallouts]
  );

  const rematch = useCallback(() => {
    startMatch(combatStateRef.current.mode, combatStateRef.current.difficulty);
  }, [startMatch]);

  const returnToLobby = useCallback(() => {
    clearInputBuffers();
    clearAllCallouts();
    if (fightBannerTimeoutRef.current !== null) {
      window.clearTimeout(fightBannerTimeoutRef.current);
      fightBannerTimeoutRef.current = null;
    }
    const previewState = createInitialCombatState(
      "VS_BOT",
      combatStateRef.current.difficulty
    );
    combatStateRef.current = previewState;
    isInLobbyRef.current = true;
    setIsInLobby(true);
    setShowFightBanner(false);
    setSnapshot(
      createMatchSnapshot(
        previewState,
        sceneRef.current ? sceneRef.current.getCameraYaw() : 0
      )
    );
  }, [clearInputBuffers, clearAllCallouts]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webglSupported) {
      return;
    }

    let scene: StreetScene;
    try {
      scene = new StreetScene(container);
    } catch {
      setWebglSupported(false);
      return;
    }
    sceneRef.current = scene;

    // Ensure sound engine exists across React 19 StrictMode remounts
    if (!soundEngineRef.current) {
      soundEngineRef.current = new SoundEngine();
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      soundEngineRef.current?.unlock();
      if (!TRACKED_GAME_KEYS.has(e.code)) return;

      if (!isInLobbyRef.current) {
        e.preventDefault();
      }

      heldKeysRef.current.add(e.code);
      if (!e.repeat) {
        pendingTriggersRef.current.add(e.code);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (!TRACKED_GAME_KEYS.has(e.code)) return;
      heldKeysRef.current.delete(e.code);
    };

    const handleBlur = () => {
      heldKeysRef.current.clear();
      pendingTriggersRef.current.clear();
    };

    const processHudEvents = (events: CombatEvent[]) => {
      for (const ev of events) {
        switch (ev.type) {
          case "ROUND_START":
            triggerFightFlash();
            break;
          case "PARRY":
            pushCallout(ev.defender, "PARRY", "PARRY!");
            break;
          case "COUNTER_HIT":
            pushCallout(ev.attacker, "COUNTER", "COUNTER!");
            break;
          case "GUARD_BREAK":
            pushCallout(ev.defender, "GUARD_BREAK", "GUARD BREAK!");
            break;
          case "SPECIAL_ACTIVATE":
            pushCallout(ev.fighter, "SPECIAL", "SPECIAL!");
            break;
          default:
            break;
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown, { passive: false });
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);

    let rafId = 0;
    let lastTime = performance.now();
    let uiSyncAccum = 0;

    let lastP1Hp = combatStateRef.current.p1.hp;
    let lastP2Hp = combatStateRef.current.p2.hp;
    let lastP1Rage = combatStateRef.current.p1.rage;
    let lastP2Rage = combatStateRef.current.p2.rage;
    let lastPhase = combatStateRef.current.phase;
    let lastRound = combatStateRef.current.roundNumber;
    let lastP1Wins = combatStateRef.current.p1Wins;
    let lastP2Wins = combatStateRef.current.p2Wins;
    let lastP1Combo = combatStateRef.current.p1.comboCount;
    let lastP2Combo = combatStateRef.current.p2.comboCount;
    let lastKoSlowMo = combatStateRef.current.koSlowMoTimer > 0;
    let lastWholeSec = Math.ceil(combatStateRef.current.roundTimer);

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);

      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(0.05, Math.max(0.0001, rawDt));

      if (isInLobbyRef.current) {
        scene.renderFrame(combatStateRef.current, dt, true);
        return;
      }

      const prevState = combatStateRef.current;
      const camYaw = scene.getCameraYaw();

      const { p1: humanP1, p2: humanP2 } = buildHumanInputs(
        prevState.mode,
        heldKeysRef.current,
        pendingTriggersRef.current
      );
      pendingTriggersRef.current.clear();

      const p2Input =
        prevState.mode === "VS_BOT"
          ? computeBotInput(prevState, camYaw, dt, botMemoryRef.current)
          : humanP2;

      const { state: nextState, events } = stepCombat(
        prevState,
        humanP1,
        p2Input,
        dt,
        camYaw
      );

      combatStateRef.current = nextState;

      if (events.length > 0) {
        scene.spawnCombatEvents(events);
        soundEngineRef.current?.playEvents(events);
        processHudEvents(events);
      }

      scene.renderFrame(nextState, dt, false);

      uiSyncAccum += dt;
      const wholeSec = Math.ceil(nextState.roundTimer);
      const koSlowMo = nextState.koSlowMoTimer > 0;
      const hasImmediateChange =
        nextState.p1.hp !== lastP1Hp ||
        nextState.p2.hp !== lastP2Hp ||
        Math.floor(nextState.p1.rage) !== Math.floor(lastP1Rage) ||
        Math.floor(nextState.p2.rage) !== Math.floor(lastP2Rage) ||
        nextState.phase !== lastPhase ||
        nextState.roundNumber !== lastRound ||
        nextState.p1Wins !== lastP1Wins ||
        nextState.p2Wins !== lastP2Wins ||
        nextState.p1.comboCount !== lastP1Combo ||
        nextState.p2.comboCount !== lastP2Combo ||
        koSlowMo !== lastKoSlowMo ||
        wholeSec !== lastWholeSec;

      if (hasImmediateChange || uiSyncAccum >= 0.055) {
        uiSyncAccum = 0;
        lastP1Hp = nextState.p1.hp;
        lastP2Hp = nextState.p2.hp;
        lastP1Rage = nextState.p1.rage;
        lastP2Rage = nextState.p2.rage;
        lastPhase = nextState.phase;
        lastRound = nextState.roundNumber;
        lastP1Wins = nextState.p1Wins;
        lastP2Wins = nextState.p2Wins;
        lastP1Combo = nextState.p1.comboCount;
        lastP2Combo = nextState.p2.comboCount;
        lastKoSlowMo = koSlowMo;
        lastWholeSec = wholeSec;

        setSnapshot(createMatchSnapshot(nextState, scene.getCameraYaw()));
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (fightBannerTimeoutRef.current !== null) {
        window.clearTimeout(fightBannerTimeoutRef.current);
        fightBannerTimeoutRef.current = null;
      }
      for (const tid of calloutTimeoutsRef.current.values()) {
        window.clearTimeout(tid);
      }
      calloutTimeoutsRef.current.clear();
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
      heldKeysRef.current.clear();
      pendingTriggersRef.current.clear();
      scene.dispose();
      sceneRef.current = null;
      soundEngineRef.current?.dispose();
      soundEngineRef.current = null;
    };
  }, [containerRef, webglSupported, triggerFightFlash, pushCallout]);

  return {
    webglSupported,
    isInLobby,
    snapshot,
    showFightBanner,
    callouts,
    isMuted,
    toggleMute,
    startMatch,
    rematch,
    returnToLobby,
  };
}
