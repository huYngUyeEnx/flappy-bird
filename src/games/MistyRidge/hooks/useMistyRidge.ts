import { RefObject, useCallback, useEffect, useRef, useState } from "react";
import { MistySoundEngine } from "../audio/soundEngine";
import {
  BEST_NIGHTS_STORAGE_KEY,
  DEFAULT_SETTINGS,
  ENABLE_EXTERNAL_ASSETS,
  NEUTRAL_INPUT,
  PLACEMENT_ROTATE_STEP_RAD,
  SETTINGS_STORAGE_KEY,
  TPS_DESIRED_DIST,
  WORLD_SEED,
} from "../constants";
import {
  computeTpsSafeDistance,
  smoothTpsCameraDistance,
} from "../engine/cameraMath";
import {
  cancelPlacementMode,
  createHudSnapshot,
  createInitialWorldState,
  refreshAimingState,
  stepSurvival,
  triggerCraftOrBlueprint,
} from "../engine/survivalEngine";
import {
  EXTERNAL_ASSET_SPECS,
  loadMistyRidgeAssets,
} from "../scene/assetLoader";
import { MistyRidgeScene } from "../scene/MistyRidgeScene";
import type {
  AssetLoadStatus,
  CraftRecipeId,
  GraphicsQuality,
  HudSnapshot,
  SurvivalInput,
  SurvivalSettings,
  WorldState,
} from "../types";

const PREVENT_DEFAULT_KEYS = new Set<string>(["Space", "Tab"]);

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

function readBestNights(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.localStorage.getItem(BEST_NIGHTS_STORAGE_KEY);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveBestNights(nights: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BEST_NIGHTS_STORAGE_KEY, String(nights));
  } catch {
    // Ignore storage quota errors
  }
}

function readSettings(): SurvivalSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return DEFAULT_SETTINGS;
    const obj = parsed as Partial<SurvivalSettings>;
    const quality: GraphicsQuality =
      obj.graphicsQuality === "low" ||
      obj.graphicsQuality === "medium" ||
      obj.graphicsQuality === "high"
        ? obj.graphicsQuality
        : DEFAULT_SETTINGS.graphicsQuality;
    return {
      cameraMode: obj.cameraMode === "TPS" ? "TPS" : "FPS",
      mouseSensitivity:
        typeof obj.mouseSensitivity === "number" &&
        obj.mouseSensitivity >= 0.0006 &&
        obj.mouseSensitivity <= 0.008
          ? obj.mouseSensitivity
          : DEFAULT_SETTINGS.mouseSensitivity,
      muted: Boolean(obj.muted),
      volume:
        typeof obj.volume === "number" && obj.volume >= 0 && obj.volume <= 1
          ? obj.volume
          : DEFAULT_SETTINGS.volume,
      graphicsQuality: quality,
      cameraShake:
        typeof obj.cameraShake === "boolean"
          ? obj.cameraShake
          : DEFAULT_SETTINGS.cameraShake,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveSettings(settings: SurvivalSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export interface UseMistyRidgeReturn {
  webglSupported: boolean;
  assetStatus: AssetLoadStatus;
  snapshot: HudSnapshot;
  settings: SurvivalSettings;
  isPointerLocked: boolean;
  craftMenuOpen: boolean;
  settingsOpen: boolean;
  toastBanner: string | null;
  startGame: () => void;
  restartGame: () => void;
  resumePointerLock: () => void;
  openCraftMenu: () => void;
  closeCraftMenu: () => void;
  openSettings: () => void;
  closeSettings: () => void;
  updateSettings: (patch: Partial<SurvivalSettings>) => void;
  toggleCameraMode: () => void;
  craftRecipe: (recipeId: CraftRecipeId) => void;
  cancelBlueprint: () => void;
}

export function useMistyRidge(
  containerRef: RefObject<HTMLDivElement | null>
): UseMistyRidgeReturn {
  const [webglSupported, setWebglSupported] = useState<boolean>(() =>
    detectWebGLSupport()
  );
  const [settings, setSettings] = useState<SurvivalSettings>(() =>
    readSettings()
  );
  const [isPointerLocked, setIsPointerLocked] = useState<boolean>(false);
  const [craftMenuOpen, setCraftMenuOpen] = useState<boolean>(false);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [toastBanner, setToastBanner] = useState<string | null>(null);
  const [assetStatus, setAssetStatus] = useState<AssetLoadStatus>({
    loaded: ENABLE_EXTERNAL_ASSETS ? 0 : EXTERNAL_ASSET_SPECS.length,
    total: EXTERNAL_ASSET_SPECS.length,
    ready: !ENABLE_EXTERNAL_ASSETS,
    usedExternalCount: 0,
    hasHdri: false,
  });

  const worldRef = useRef<WorldState>(
    createInitialWorldState(readBestNights(), WORLD_SEED, false)
  );
  const [snapshot, setSnapshot] = useState<HudSnapshot>(() =>
    createHudSnapshot(worldRef.current)
  );

  const sceneRef = useRef<MistyRidgeScene | null>(null);
  const soundRef = useRef<MistySoundEngine | null>(null);
  if (!soundRef.current) {
    soundRef.current = new MistySoundEngine(settings.muted, settings.volume);
  }

  const settingsRef = useRef<SurvivalSettings>(settings);
  const tpsCamDistRef = useRef<number>(TPS_DESIRED_DIST);
  const pointerLockedRef = useRef<boolean>(false);
  const craftOpenRef = useRef<boolean>(false);
  const settingsOpenRef = useRef<boolean>(false);

  settingsRef.current = settings;
  craftOpenRef.current = craftMenuOpen;
  settingsOpenRef.current = settingsOpen;

  const heldKeysRef = useRef<Set<string>>(new Set());
  const pendingTriggersRef = useRef<Set<string>>(new Set());
  const pendingPrimaryRef = useRef<boolean>(false);
  const pendingCancelRef = useRef<boolean>(false);
  const pendingRotateRadRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);

  const clearInputs = useCallback(() => {
    heldKeysRef.current.clear();
    pendingTriggersRef.current.clear();
    pendingPrimaryRef.current = false;
    pendingCancelRef.current = false;
    pendingRotateRadRef.current = 0;
  }, []);

  const showToast = useCallback((text: string, durationMs = 3000) => {
    setToastBanner(text);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastBanner(null);
      toastTimerRef.current = null;
    }, durationMs);
  }, []);

  const requestLockSafe = useCallback(() => {
    const el = sceneRef.current?.getDomElement();
    if (!el || typeof el.requestPointerLock !== "function") return;
    try {
      const maybePromise = el.requestPointerLock() as unknown as Promise<void> | undefined;
      if (maybePromise && typeof maybePromise.catch === "function") {
        void maybePromise.catch(() => {
          // Browser declined automatic lock — resume overlay remains visible so user clicks once
        });
      }
    } catch {
      // Ignore pointer lock rejection
    }
  }, []);

  const exitLockSafe = useCallback(() => {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock();
      } catch {
        // Ignore
      }
    }
  }, []);

  const updateSettings = useCallback((patch: Partial<SurvivalSettings>) => {
    const prev = settingsRef.current;
    const next: SurvivalSettings = { ...prev, ...patch };
    settingsRef.current = next;
    saveSettings(next);
    soundRef.current?.configure(next.muted, next.volume);
    if (patch.graphicsQuality && patch.graphicsQuality !== prev.graphicsQuality) {
      sceneRef.current?.applyGraphicsQuality(next.graphicsQuality);
    }
    if (typeof patch.cameraShake === "boolean" && patch.cameraShake !== prev.cameraShake) {
      sceneRef.current?.setCameraShakeEnabled(next.cameraShake);
    }
    setSettings(next);

    if (
      patch.cameraMode &&
      patch.cameraMode !== prev.cameraMode &&
      worldRef.current.phase === "PLAYING"
    ) {
      if (next.cameraMode === "TPS") {
        tpsCamDistRef.current = computeTpsSafeDistance(worldRef.current);
      }
      refreshAimingState(
        worldRef.current,
        next.cameraMode,
        tpsCamDistRef.current
      );
      setSnapshot(createHudSnapshot(worldRef.current));
    }
  }, []);

  const toggleCameraMode = useCallback(() => {
    const nextMode = settingsRef.current.cameraMode === "FPS" ? "TPS" : "FPS";
    updateSettings({ cameraMode: nextMode });
    showToast(
      nextMode === "FPS"
        ? "Góc nhìn thứ nhất (FPS)"
        : "Góc nhìn thứ ba (TPS)",
      1600
    );
  }, [updateSettings, showToast]);

  const openCraftMenu = useCallback(() => {
    if (worldRef.current.phase !== "PLAYING") return;
    clearInputs();
    setSettingsOpen(false);
    setCraftMenuOpen(true);
    exitLockSafe();
  }, [clearInputs, exitLockSafe]);

  const closeCraftMenu = useCallback(() => {
    setCraftMenuOpen(false);
    if (worldRef.current.phase === "PLAYING") {
      requestLockSafe();
    }
  }, [requestLockSafe]);

  const openSettings = useCallback(() => {
    clearInputs();
    setCraftMenuOpen(false);
    setSettingsOpen(true);
    exitLockSafe();
  }, [clearInputs, exitLockSafe]);

  const closeSettings = useCallback(() => {
    setSettingsOpen(false);
    if (worldRef.current.phase === "PLAYING") {
      requestLockSafe();
    }
  }, [requestLockSafe]);

  const startGame = useCallback(() => {
    soundRef.current?.unlock();
    clearInputs();
    const fresh = createInitialWorldState(readBestNights(), WORLD_SEED, true);
    worldRef.current = fresh;
    tpsCamDistRef.current = TPS_DESIRED_DIST;
    sceneRef.current?.rebuildWorldNodes(fresh);
    setCraftMenuOpen(false);
    setSettingsOpen(false);
    setSnapshot(createHudSnapshot(fresh));
    showToast("Hoàng hôn buông xuống — Gom gỗ & đá dựng Lửa trại trước khi trời tối!", 4200);
    requestLockSafe();
  }, [clearInputs, requestLockSafe, showToast]);

  const restartGame = useCallback(() => {
    startGame();
  }, [startGame]);

  const resumePointerLock = useCallback(() => {
    soundRef.current?.unlock();
    setCraftMenuOpen(false);
    setSettingsOpen(false);
    requestLockSafe();
  }, [requestLockSafe]);

  const craftRecipe = useCallback(
    (recipeId: CraftRecipeId) => {
      soundRef.current?.unlock();
      const res = triggerCraftOrBlueprint(
        worldRef.current,
        recipeId,
        settingsRef.current.cameraMode,
        tpsCamDistRef.current
      );
      if (res.events.length > 0) {
        soundRef.current?.playEvents(res.events);
      }
      setSnapshot(createHudSnapshot(worldRef.current));
      setCraftMenuOpen(false);
      if (recipeId === "TORCH") {
        showToast("Đã chế tạo Đuốc cầm tay — Bấm F để bật/tắt", 2400);
      } else {
        showToast("Chế độ đặt Blueprint — Chuột trái đặt · R xoay · Chuột phải hủy", 2800);
      }
      requestLockSafe();
    },
    [requestLockSafe, showToast]
  );

  const cancelBlueprint = useCallback(() => {
    cancelPlacementMode(worldRef.current);
    setSnapshot(createHudSnapshot(worldRef.current));
  }, []);

  // Main Three.js + Input + Simulation Lifecycle (React 19 StrictMode Safe)
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !webglSupported) return;

    let scene: MistyRidgeScene;
    try {
      scene = new MistyRidgeScene(
        container,
        worldRef.current,
        settingsRef.current.graphicsQuality,
        settingsRef.current.cameraShake
      );
    } catch {
      setWebglSupported(false);
      return;
    }
    sceneRef.current = scene;

    // Non-blocking Stage 2 `.glb` / `.hdr` discovery with instant procedural fallback
    const assetAbort = new AbortController();
    void loadMistyRidgeAssets(
      scene.getRenderer(),
      (status) => {
        if (!assetAbort.signal.aborted) {
          setAssetStatus(status);
        }
      },
      assetAbort.signal
    ).then((pack) => {
      if (assetAbort.signal.aborted) {
        pack.dispose();
        return;
      }
      scene.applyLoadedAssets(pack, worldRef.current);
    });

    if (!soundRef.current) {
      soundRef.current = new MistySoundEngine(
        settingsRef.current.muted,
        settingsRef.current.volume
      );
    }

    const handlePointerLockChange = () => {
      const locked = document.pointerLockElement === scene.getDomElement();
      pointerLockedRef.current = locked;
      setIsPointerLocked(locked);
      if (!locked) {
        clearInputs();
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!pointerLockedRef.current) return;
      if (worldRef.current.phase !== "PLAYING") return;

      const sens = settingsRef.current.mouseSensitivity;
      const dx = Math.max(-180, Math.min(180, e.movementX));
      const dy = Math.max(-180, Math.min(180, e.movementY));
      worldRef.current.player.yaw += dx * sens;
      worldRef.current.player.pitch = Math.max(
        -1.22,
        Math.min(1.18, worldRef.current.player.pitch - dy * sens)
      );
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (!pointerLockedRef.current) return;
      if (worldRef.current.phase !== "PLAYING") return;
      soundRef.current?.unlock();
      if (e.button === 0) {
        pendingPrimaryRef.current = true;
      } else if (e.button === 2) {
        pendingCancelRef.current = true;
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (pointerLockedRef.current || worldRef.current.placementMode) {
        e.preventDefault();
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (!pointerLockedRef.current || !worldRef.current.placementMode) return;
      e.preventDefault();
      const dir = e.deltaY >= 0 ? 1 : -1;
      pendingRotateRadRef.current += dir * PLACEMENT_ROTATE_STEP_RAD;
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      soundRef.current?.unlock();
      if (PREVENT_DEFAULT_KEYS.has(e.code) && worldRef.current.phase === "PLAYING") {
        e.preventDefault();
      }

      // B or Tab toggles Craft / Build Menu (NEVER Esc!)
      if (
        (e.code === "KeyB" || e.code === "Tab") &&
        !e.repeat &&
        worldRef.current.phase === "PLAYING"
      ) {
        e.preventDefault();
        if (craftOpenRef.current) {
          closeCraftMenu();
        } else {
          openCraftMenu();
        }
        return;
      }

      // V toggles FPS / TPS camera mode quickly
      if (
        e.code === "KeyV" &&
        !e.repeat &&
        worldRef.current.phase === "PLAYING" &&
        !craftOpenRef.current &&
        !settingsOpenRef.current
      ) {
        toggleCameraMode();
        return;
      }

      // R rotates Blueprint smoothly
      if (
        e.code === "KeyR" &&
        !e.repeat &&
        pointerLockedRef.current &&
        worldRef.current.placementMode
      ) {
        pendingRotateRadRef.current += PLACEMENT_ROTATE_STEP_RAD;
        return;
      }

      if (!pointerLockedRef.current) return;
      heldKeysRef.current.add(e.code);
      if (!e.repeat) {
        pendingTriggersRef.current.add(e.code);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      heldKeysRef.current.delete(e.code);
    };

    const handleBlur = () => {
      clearInputs();
    };

    document.addEventListener("pointerlockchange", handlePointerLockChange);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("keydown", handleKeyDown, { passive: false });
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);

    let rafId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;

    let lastHp = Math.ceil(worldRef.current.player.hp);
    let lastWood = worldRef.current.player.wood;
    let lastStone = worldRef.current.player.stone;
    let lastBerries = worldRef.current.player.berries;
    let lastPhase = worldRef.current.phase;
    let lastNight = worldRef.current.isNight;
    let lastPromptLabel = worldRef.current.crosshairPrompt?.label ?? "";
    let lastPlacement = worldRef.current.placementMode;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(0.05, Math.max(0.0001, rawDt));

      const world = worldRef.current;
      const simulationActive =
        world.phase === "PLAYING" &&
        pointerLockedRef.current &&
        !craftOpenRef.current &&
        !settingsOpenRef.current;

      if (simulationActive) {
        const targetTpsDist = computeTpsSafeDistance(world);
        tpsCamDistRef.current = smoothTpsCameraDistance(
          tpsCamDistRef.current,
          targetTpsDist,
          dt
        );

        const held = heldKeysRef.current;
        const trig = pendingTriggersRef.current;

        const moveForward: -1 | 0 | 1 =
          held.has("KeyW") && !held.has("KeyS")
            ? 1
            : held.has("KeyS") && !held.has("KeyW")
              ? -1
              : 0;
        const moveRight: -1 | 0 | 1 =
          held.has("KeyD") && !held.has("KeyA")
            ? 1
            : held.has("KeyA") && !held.has("KeyD")
              ? -1
              : 0;

        const input: SurvivalInput = {
          ...NEUTRAL_INPUT,
          moveForward,
          moveRight,
          sprint: held.has("ShiftLeft") || held.has("ShiftRight"),
          jump: trig.has("Space"),
          primaryAction: pendingPrimaryRef.current,
          cancelBlueprint: pendingCancelRef.current,
          interact: trig.has("KeyE"),
          eatBerry: trig.has("KeyQ"),
          toggleTorch: trig.has("KeyF"),
          rotateBlueprintRad: pendingRotateRadRef.current,
          cameraMode: settingsRef.current.cameraMode,
          tpsCamDist: tpsCamDistRef.current,
        };

        trig.clear();
        pendingPrimaryRef.current = false;
        pendingCancelRef.current = false;
        pendingRotateRadRef.current = 0;

        const { events } = stepSurvival(world, input, dt);

        if (events.length > 0) {
          scene.spawnEvents(events);
          soundRef.current?.playEvents(events);

          for (const ev of events) {
            if (ev.type === "NIGHT_START") {
              showToast(
                `Đêm ${ev.nightNumber} buông xuống — Giữ lửa và đề phòng sinh vật rừng!`,
                3800
              );
            } else if (ev.type === "DAWN_SURVIVED") {
              showToast(
                ev.isNewRecord
                  ? `Bình minh! Sống sót ${ev.nightsSurvived} đêm (Kỷ lục mới!)`
                  : `Bình minh! Đã sống sót qua Đêm ${ev.nightsSurvived}`,
                4200
              );
            } else if (ev.type === "NEW_RECORD") {
              saveBestNights(ev.bestNights);
            } else if (ev.type === "GAME_OVER") {
              exitLockSafe();
            }
          }
        }

        // Ambient campfire crackle proximity check
        let nearestFireDist: number | null = null;
        for (const s of world.structures) {
          if (s.kind === "CAMPFIRE" && s.fuel > 0) {
            const d = Math.hypot(world.player.x - s.x, world.player.z - s.z);
            if (nearestFireDist === null || d < nearestFireDist) {
              nearestFireDist = d;
            }
          }
        }
        soundRef.current?.tickFireCrackle(dt, nearestFireDist);
      }

      scene.renderFrame(
        world,
        settingsRef.current.cameraMode,
        tpsCamDistRef.current,
        dt
      );

      hudSyncAccum += dt;
      const curHp = Math.ceil(world.player.hp);
      const curPromptLabel = world.crosshairPrompt?.label ?? "";
      const immediate =
        curHp !== lastHp ||
        world.player.wood !== lastWood ||
        world.player.stone !== lastStone ||
        world.player.berries !== lastBerries ||
        world.phase !== lastPhase ||
        world.isNight !== lastNight ||
        curPromptLabel !== lastPromptLabel ||
        world.placementMode !== lastPlacement;

      if (immediate || hudSyncAccum >= 0.065) {
        hudSyncAccum = 0;
        lastHp = curHp;
        lastWood = world.player.wood;
        lastStone = world.player.stone;
        lastBerries = world.player.berries;
        lastPhase = world.phase;
        lastNight = world.isNight;
        lastPromptLabel = curPromptLabel;
        lastPlacement = world.placementMode;
        setSnapshot(createHudSnapshot(world));
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      assetAbort.abort();
      window.cancelAnimationFrame(rafId);
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      document.removeEventListener("pointerlockchange", handlePointerLockChange);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("contextmenu", handleContextMenu);
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
      exitLockSafe();
      clearInputs();
      scene.dispose();
      sceneRef.current = null;
      soundRef.current?.dispose();
      soundRef.current = null;
    };
  }, [
    containerRef,
    webglSupported,
    clearInputs,
    closeCraftMenu,
    exitLockSafe,
    openCraftMenu,
    showToast,
    toggleCameraMode,
  ]);

  return {
    webglSupported,
    assetStatus,
    snapshot,
    settings,
    isPointerLocked,
    craftMenuOpen,
    settingsOpen,
    toastBanner,
    startGame,
    restartGame,
    resumePointerLock,
    openCraftMenu,
    closeCraftMenu,
    openSettings,
    closeSettings,
    updateSettings,
    toggleCameraMode,
    craftRecipe,
    cancelBlueprint,
  };
}
