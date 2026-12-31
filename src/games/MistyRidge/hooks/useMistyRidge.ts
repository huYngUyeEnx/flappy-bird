import { RefObject, useCallback, useEffect, useRef, useState } from "react";
import { MistySoundEngine } from "../audio/soundEngine";
import {
  BEST_NIGHTS_STORAGE_KEY,
  CAVE_FADE_HALF_MS,
  DEFAULT_SETTINGS,
  ENABLE_EXTERNAL_ASSETS,
  NEUTRAL_INPUT,
  PLACEMENT_ROTATE_STEP_RAD,
  RECIPES,
  SAVE_STORAGE_KEY,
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
  continueEndlessMode,
  createHudSnapshot,
  createInitialWorldState,
  deserializeWorldState,
  extractSaveSummary,
  refreshAimingState,
  serializeWorldState,
  stepSurvival,
  switchZone,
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
  HotbarSlot,
  HudSnapshot,
  PerfMetrics,
  SaveSummaryInfo,
  SurvivalInput,
  SurvivalSettings,
  WorldState,
} from "../types";

const PREVENT_DEFAULT_KEYS = new Set<string>(["Space", "Tab"]);
const DIGIT_TO_SLOT: Readonly<Record<string, HotbarSlot>> = {
  Digit1: 1,
  Digit2: 2,
  Digit3: 3,
  Digit4: 4,
  Digit5: 5,
  Digit6: 6,
};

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
      autoQualityFallback:
        typeof obj.autoQualityFallback === "boolean"
          ? obj.autoQualityFallback
          : DEFAULT_SETTINGS.autoQualityFallback,
      showPerfOverlay:
        typeof obj.showPerfOverlay === "boolean"
          ? obj.showPerfOverlay
          : DEFAULT_SETTINGS.showPerfOverlay,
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

function readSavedWorldJson(): unknown {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as unknown;
  } catch {
    return null;
  }
}

function readSaveSummary(): SaveSummaryInfo | null {
  return extractSaveSummary(readSavedWorldJson());
}

function writeWorldSaveToStorage(state: WorldState): SaveSummaryInfo | null {
  if (typeof window === "undefined") return null;
  try {
    const payload = serializeWorldState(state, Date.now());
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(payload));
    return extractSaveSummary(payload);
  } catch {
    return null;
  }
}

export interface UseMistyRidgeReturn {
  webglSupported: boolean;
  assetStatus: AssetLoadStatus;
  snapshot: HudSnapshot;
  perfMetrics: PerfMetrics;
  settings: SurvivalSettings;
  saveSummary: SaveSummaryInfo | null;
  isPointerLocked: boolean;
  craftMenuOpen: boolean;
  settingsOpen: boolean;
  toastBanner: string | null;
  zoneFading: boolean;
  startGame: () => void;
  continueSavedGame: () => void;
  saveGameNow: () => void;
  restartGame: () => void;
  continueEndless: () => void;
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

function isWorldStateSchemaValid(w: WorldState | null | undefined): boolean {
  return Boolean(
    w &&
      (w.activeZone === "SURFACE" || w.activeZone === "CAVE") &&
      Array.isArray(w.trees) &&
      Array.isArray(w.fibers) &&
      Array.isArray(w.ironVeins) &&
      Array.isArray(w.coalVeins) &&
      Array.isArray(w.caveIronVeins) &&
      Array.isArray(w.caveCoalVeins) &&
      Array.isArray(w.cavePillars) &&
      Array.isArray(w.frostCrystals) &&
      w.beacon &&
      typeof w.beacon.depositedCores === "number" &&
      w.bossesDefeated &&
      w.player &&
      Array.isArray(w.player.foodBuffs) &&
      typeof w.player.restedTimer === "number" &&
      typeof w.player.hasForestFang === "boolean" &&
      typeof w.player.activeSlot === "number" &&
      typeof w.player.chargeTime === "number" &&
      typeof w.player.swingBufferTimer === "number" &&
      typeof w.player.frostCrystal === "number" &&
      typeof w.player.coal === "number" &&
      typeof w.player.ancientCore === "number"
  );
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
  const [zoneFading, setZoneFading] = useState<boolean>(false);
  const [saveSummary, setSaveSummary] = useState<SaveSummaryInfo | null>(() =>
    readSaveSummary()
  );
  const [perfMetrics, setPerfMetrics] = useState<PerfMetrics>({
    fps: 60,
    drawCalls: 0,
    triangles: 0,
    quality: settings.graphicsQuality,
  });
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
  if (!isWorldStateSchemaValid(worldRef.current)) {
    worldRef.current = createInitialWorldState(
      readBestNights(),
      WORLD_SEED,
      false
    );
  }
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
  const lmbHeldRef = useRef<boolean>(false);
  const rmbHeldRef = useRef<boolean>(false);
  const pendingPrimaryActionRef = useRef<boolean>(false);
  const pendingPrimaryReleaseRef = useRef<boolean>(false);
  const pendingCancelRef = useRef<boolean>(false);
  const pendingSlotRef = useRef<HotbarSlot | null>(null);
  const pendingRotateRadRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);
  const zoneTransitioningRef = useRef<boolean>(false);
  const zoneFadeTimerARef = useRef<number | null>(null);
  const zoneFadeTimerBRef = useRef<number | null>(null);

  const clearInputs = useCallback(() => {
    heldKeysRef.current.clear();
    pendingTriggersRef.current.clear();
    lmbHeldRef.current = false;
    rmbHeldRef.current = false;
    pendingPrimaryActionRef.current = false;
    pendingPrimaryReleaseRef.current = false;
    pendingCancelRef.current = false;
    pendingSlotRef.current = null;
    pendingRotateRadRef.current = 0;
  }, []);

  const showToast = useCallback((text: string, durationMs = 2800) => {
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
      const maybePromise = el.requestPointerLock() as unknown as
        | Promise<void>
        | undefined;
      if (maybePromise && typeof maybePromise.catch === "function") {
        void maybePromise.catch(() => {});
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
    if (
      typeof patch.cameraShake === "boolean" &&
      patch.cameraShake !== prev.cameraShake
    ) {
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
      1500
    );
  }, [updateSettings, showToast]);

  const openCraftMenu = useCallback(() => {
    if (worldRef.current.phase !== "PLAYING") return;
    clearInputs();
    setSettingsOpen(false);
    setCraftMenuOpen(true);
    setSnapshot(createHudSnapshot(worldRef.current));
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
    zoneTransitioningRef.current = false;
    setZoneFading(false);
    const fresh = createInitialWorldState(readBestNights(), WORLD_SEED, true);
    worldRef.current = fresh;
    tpsCamDistRef.current = TPS_DESIRED_DIST;
    sceneRef.current?.rebuildWorldNodes(fresh);
    setCraftMenuOpen(false);
    setSettingsOpen(false);
    setSnapshot(createHudSnapshot(fresh));
    showToast(
      "Hoàng hôn buông xuống — Dựng Lửa trại + Lều lấy buff Rested · Chuột phải để Parry!",
      4200
    );
    requestLockSafe();
  }, [clearInputs, requestLockSafe, showToast]);

  const continueSavedGame = useCallback(() => {
    soundRef.current?.unlock();
    clearInputs();
    zoneTransitioningRef.current = false;
    setZoneFading(false);
    const restored = deserializeWorldState(
      readSavedWorldJson(),
      readBestNights()
    );
    if (!restored) {
      showToast("Không đọc được bản lưu — Bắt đầu ván mới!", 2600);
      startGame();
      return;
    }
    worldRef.current = restored;
    tpsCamDistRef.current = computeTpsSafeDistance(restored);
    sceneRef.current?.rebuildWorldNodes(restored);
    sceneRef.current?.onZoneSwitched(
      restored,
      settingsRef.current.cameraMode,
      tpsCamDistRef.current
    );
    refreshAimingState(
      restored,
      settingsRef.current.cameraMode,
      tpsCamDistRef.current
    );
    setCraftMenuOpen(false);
    setSettingsOpen(false);
    setSnapshot(createHudSnapshot(restored));
    showToast(
      `Đã tiếp tục ván chơi — Ngày ${restored.dayNumber} (${restored.activeZone === "CAVE" ? "Hang Sâu" : "Rừng Thông"})`,
      3200
    );
    requestLockSafe();
  }, [clearInputs, requestLockSafe, showToast, startGame]);

  const saveGameNow = useCallback(() => {
    if (worldRef.current.phase !== "PLAYING") return;
    const summary = writeWorldSaveToStorage(worldRef.current);
    if (summary) {
      setSaveSummary(summary);
      showToast(`Đã lưu nhanh ván chơi (Ngày ${summary.dayNumber})!`, 2400);
    }
  }, [showToast]);

  const restartGame = useCallback(() => {
    startGame();
  }, [startGame]);

  const continueEndless = useCallback(() => {
    soundRef.current?.unlock();
    clearInputs();
    continueEndlessMode(worldRef.current);
    setCraftMenuOpen(false);
    setSettingsOpen(false);
    setSnapshot(createHudSnapshot(worldRef.current));
    showToast("Chế độ Endless — Cột Tín Hiệu đã rực sáng trên Đỉnh Tuyết!", 3600);
    requestLockSafe();
  }, [clearInputs, requestLockSafe, showToast]);

  const resumePointerLock = useCallback(() => {
    soundRef.current?.unlock();
    setCraftMenuOpen(false);
    setSettingsOpen(false);
    requestLockSafe();
  }, [requestLockSafe]);

  const craftRecipe = useCallback(
    (recipeId: CraftRecipeId) => {
      soundRef.current?.unlock();
      const recipe = RECIPES[recipeId];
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

      if (recipe.isPlacement) {
        setCraftMenuOpen(false);
        showToast(
          `Đặt ${recipe.name} — Chuột trái đặt · R xoay · Chuột phải hủy`,
          2800
        );
        requestLockSafe();
      } else {
        showToast(`Đã chế tạo: ${recipe.name}`, 2000);
      }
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

    if (!isWorldStateSchemaValid(worldRef.current)) {
      worldRef.current = createInitialWorldState(
        readBestNights(),
        WORLD_SEED,
        false
      );
      setSnapshot(createHudSnapshot(worldRef.current));
    }

    let scene: MistyRidgeScene;
    try {
      scene = new MistyRidgeScene(
        container,
        worldRef.current,
        settingsRef.current.graphicsQuality,
        settingsRef.current.cameraShake
      );
    } catch (err) {
      console.error("[MistyRidge] WebGL scene init failed:", err);
      setWebglSupported(false);
      return;
    }
    sceneRef.current = scene;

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

    const isCanvasLocked = () =>
      pointerLockedRef.current ||
      document.pointerLockElement === scene.getDomElement();

    const handleMouseMove = (e: MouseEvent) => {
      if (!isCanvasLocked()) return;
      if (worldRef.current.phase !== "PLAYING") return;

      // Sync mouse button bitmask so neither LMB nor RMB can ever get stuck
      if ((e.buttons & 2) === 0 && rmbHeldRef.current) {
        rmbHeldRef.current = false;
      }
      if ((e.buttons & 1) === 0 && lmbHeldRef.current) {
        lmbHeldRef.current = false;
        pendingPrimaryReleaseRef.current = true;
      }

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
      if (worldRef.current.phase !== "PLAYING") return;
      if (!isCanvasLocked()) {
        // Clicking directly on canvas while no modal is open re-engages Pointer Lock
        if (
          e.target === scene.getDomElement() &&
          !craftOpenRef.current &&
          !settingsOpenRef.current
        ) {
          requestLockSafe();
        }
        return;
      }
      soundRef.current?.unlock();
      if ((e.buttons & 2) === 0) rmbHeldRef.current = false;

      if (e.button === 0) {
        lmbHeldRef.current = true;
        pendingPrimaryActionRef.current = true;
      } else if (e.button === 2) {
        if (worldRef.current.placementMode !== null) {
          pendingCancelRef.current = true;
        } else {
          rmbHeldRef.current = true;
        }
      }
    };

    const handleMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        if (lmbHeldRef.current && isCanvasLocked()) {
          pendingPrimaryReleaseRef.current = true;
        }
        lmbHeldRef.current = false;
      } else if (e.button === 2) {
        rmbHeldRef.current = false;
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (
        pointerLockedRef.current ||
        worldRef.current.placementMode !== null ||
        worldRef.current.phase === "PLAYING"
      ) {
        e.preventDefault();
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (!pointerLockedRef.current) return;
      e.preventDefault();
      const dir = e.deltaY >= 0 ? 1 : -1;
      if (worldRef.current.placementMode !== null) {
        pendingRotateRadRef.current += dir * PLACEMENT_ROTATE_STEP_RAD;
      } else {
        const cur = pendingSlotRef.current ?? worldRef.current.player.activeSlot;
        const nextSlot = (((cur - 1 + dir + 6) % 6) + 1) as HotbarSlot;
        pendingSlotRef.current = nextSlot;
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      soundRef.current?.unlock();
      if (
        PREVENT_DEFAULT_KEYS.has(e.code) &&
        worldRef.current.phase === "PLAYING"
      ) {
        e.preventDefault();
      }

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

      const slotPick = DIGIT_TO_SLOT[e.code];
      if (slotPick && !e.repeat) {
        pendingSlotRef.current = slotPick;
        return;
      }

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
    window.addEventListener("mouseup", handleMouseUp);
    window.addEventListener("contextmenu", handleContextMenu);
    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("keydown", handleKeyDown, { passive: false });
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);

    let rafId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;

    // Rolling FPS & Auto-Quality Fallback trackers (0 GC allocations)
    let fpsFrameCount = 0;
    let fpsSampleAccum = 0;
    let rollingFps = 60;
    let lowFpsDuration = 0;

    // Cached HUD diff keys for smart 10-12Hz throttling
    let lastHp = Math.ceil(worldRef.current.player.hp);
    let lastWood = worldRef.current.player.wood;
    let lastStone = worldRef.current.player.stone;
    let lastFiber = worldRef.current.player.fiber;
    let lastOre = worldRef.current.player.ironOre;
    let lastIngot = worldRef.current.player.ironIngot;
    let lastCoal = worldRef.current.player.coal;
    let lastHide = worldRef.current.player.hide;
    let lastCrystal = worldRef.current.player.frostCrystal;
    let lastCore = worldRef.current.player.ancientCore;
    let lastMeat = worldRef.current.player.rawMeat + worldRef.current.player.cookedMeat;
    let lastBerries =
      worldRef.current.player.berries +
      worldRef.current.player.roastedBerries +
      worldRef.current.player.bandages;
    let lastSlot = worldRef.current.player.activeSlot;
    let lastBlocking = worldRef.current.player.isBlocking;
    let lastParryBonus = worldRef.current.player.parryBonusTimer > 0;
    let lastFrostbite = worldRef.current.player.isFrostbitten;
    let lastBeaconStatus = worldRef.current.beacon.status;
    let lastBeaconSec = Math.ceil(worldRef.current.beacon.defenseTimer);
    let lastZone = worldRef.current.activeZone;
    let lastRestedActive = worldRef.current.player.restedTimer > 0;
    let lastFoodCount = worldRef.current.player.foodBuffs.length;
    let lastFang = worldRef.current.player.hasForestFang;
    let lastStructCount = worldRef.current.structures.length;
    let lastChargeStep = 0;
    let lastPhase = worldRef.current.phase;
    let lastNight = worldRef.current.isNight;
    let lastPromptLabel = worldRef.current.crosshairPrompt?.label ?? "";
    let lastPlacement = worldRef.current.placementMode;

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);

      // Pause heavy simulation & WebGL rendering completely while tab is hidden
      if (document.hidden) {
        lastTime = now;
        return;
      }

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
          primaryAction: pendingPrimaryActionRef.current,
          primaryHeld: lmbHeldRef.current,
          primaryReleased: pendingPrimaryReleaseRef.current,
          secondaryHeld: rmbHeldRef.current,
          cancelBlueprint: pendingCancelRef.current,
          interact: trig.has("KeyE"),
          eatBerry: trig.has("KeyQ"),
          toggleTorch: trig.has("KeyF"),
          selectSlot: pendingSlotRef.current,
          rotateBlueprintRad: pendingRotateRadRef.current,
          cameraMode: settingsRef.current.cameraMode,
          tpsCamDist: tpsCamDistRef.current,
        };

        trig.clear();
        pendingPrimaryActionRef.current = false;
        pendingPrimaryReleaseRef.current = false;
        pendingCancelRef.current = false;
        pendingSlotRef.current = null;
        pendingRotateRadRef.current = 0;

        const { events } = stepSurvival(world, input, dt);

        if (events.length > 0) {
          scene.spawnEvents(events);
          soundRef.current?.playEvents(events);

          for (const ev of events) {
            if (ev.type === "PARRY") {
              showToast("PARRY CHUẨN! Quái choáng 1.6s · Đòn kế tiếp x1.8!", 1900);
            } else if (ev.type === "EAT_BERRY") {
              const wStr = ev.warmthGain > 0 ? ` · +${ev.warmthGain} Nhiệt` : "";
              showToast(`${ev.itemLabel}: +${ev.healed} Máu${wStr}`, 1600);
            } else if (ev.type === "SLEEP_TO_DAWN") {
              const sum = writeWorldSaveToStorage(world);
              if (sum) setSaveSummary(sum);
              showToast(
                ev.isNewRecord
                  ? `Nghỉ qua đêm an toàn & Đã tự lưu! Sống sót ${ev.nightsSurvived} đêm (Kỷ lục mới!)`
                  : `Nghỉ qua đêm & Đã tự lưu — Bình minh Ngày ${ev.nightsSurvived + 1}!`,
                3800
              );
            } else if (ev.type === "RESTED_GAINED") {
              showToast(
                "Nhận buff Ấm cúng (Rested 4 phút): +35% hồi Thể lực · -20% tụt nhiệt!",
                3200
              );
            } else if (ev.type === "REPAIR") {
              showToast("Đã sửa chữa công trình (+50% độ bền)!", 1500);
            } else if (ev.type === "BOSS_SPAWN") {
              showToast(
                `BOSS XUẤT HIỆN: ${ev.name}! Canh Parry đòn nặng & né vòng quét đỏ!`,
                4600
              );
            } else if (ev.type === "BOSS_PHASE_2") {
              showToast(
                `${ev.name} vào GIAI ĐOẠN 2 (CUỒNG NỘ)! Đòn nhanh & rộng hơn!`,
                3800
              );
            } else if (ev.type === "ALPHA_BOSS_DEAD") {
              const sum = writeWorldSaveToStorage(world);
              if (sum) setSaveSummary(sum);
              showToast(
                "ĐÃ HẠ LÃNH CHÚA SƯƠNG MÙ! Nhặt Nanh Rừng (-15% hao Thể lực vĩnh viễn)!",
                4800
              );
            } else if (ev.type === "NIGHT_START") {
              showToast(
                `Đêm ${ev.nightNumber} buông xuống — Giữ lửa & canh chuột phải Parry!`,
                3800
              );
            } else if (ev.type === "DAWN_SURVIVED") {
              const sum = writeWorldSaveToStorage(world);
              if (sum) setSaveSummary(sum);
              showToast(
                ev.isNewRecord
                  ? `Bình minh & Tự lưu! Sống sót ${ev.nightsSurvived} đêm (Kỷ lục mới!)`
                  : `Bình minh & Tự lưu! Đã sống sót qua Đêm ${ev.nightsSurvived}`,
                4200
              );
            } else if (ev.type === "NEW_RECORD") {
              saveBestNights(ev.bestNights);
            } else if (ev.type === "ARMOR_BREAK") {
              showToast(
                "PHÁ GIÁP! Khổng Lồ Đá vỡ giáp đá 5s — Đánh mạnh ngay!",
                2600
              );
            } else if (ev.type === "CAVE_BRUTE_DEAD") {
              const sum = writeWorldSaveToStorage(world);
              if (sum) setSaveSummary(sum);
              showToast(
                "ĐÃ HẠ KHỔNG LỒ ĐÁ! Nhặt Lõi Cổ Đại rơi ra để lên Đỉnh Tuyết!",
                4500
              );
            } else if (ev.type === "ZONE_TRANSITION_REQUEST") {
              if (!zoneTransitioningRef.current) {
                zoneTransitioningRef.current = true;
                clearInputs();
                setZoneFading(true);
                const nextZone = ev.targetZone;
                zoneFadeTimerARef.current = window.setTimeout(() => {
                  switchZone(worldRef.current, nextZone);
                  tpsCamDistRef.current = computeTpsSafeDistance(worldRef.current);
                  sceneRef.current?.onZoneSwitched(
                    worldRef.current,
                    settingsRef.current.cameraMode,
                    tpsCamDistRef.current
                  );
                  refreshAimingState(
                    worldRef.current,
                    settingsRef.current.cameraMode,
                    tpsCamDistRef.current
                  );
                  setSnapshot(createHudSnapshot(worldRef.current));
                  zoneFadeTimerBRef.current = window.setTimeout(() => {
                    setZoneFading(false);
                    zoneTransitioningRef.current = false;
                    if (nextZone === "CAVE") {
                      showToast(
                        worldRef.current.player.hasTorch
                          ? "Hang Sâu Hầm Mỏ — Bấm [F] bật Đuốc/Lồng đèn · Hạ Khổng Lồ Đá lấy Lõi Cổ Đại!"
                          : "Hang Sâu rất tối! Lần theo tinh thể xanh hoặc quay ra chế Đuốc/Lồng đèn",
                        4400
                      );
                    } else {
                      showToast("Đã trở ra sườn núi Sương Rừng", 2000);
                    }
                  }, 40);
                }, CAVE_FADE_HALF_MS);
              }
            } else if (ev.type === "BEACON_DEPOSIT") {
              showToast(
                `Đã nạp Cột Tín Hiệu (Sắt ${ev.depositedIngots}/3 · Băng ${ev.depositedCrystals}/3 · Lõi ${ev.depositedCores}/1)`,
                2800
              );
            } else if (ev.type === "BEACON_IGNITE") {
              showToast(
                "CỘT TÍN HIỆU KHỞI ĐỘNG! Thủ đỉnh núi 45 giây chống Sói Băng!",
                4600
              );
            } else if (ev.type === "VICTORY") {
              exitLockSafe();
              showToast(
                "CHIẾN THẮNG! Tia sáng Cột Tín Hiệu đã xuyên thấu màn sương về Hà Nội!",
                4800
              );
            } else if (ev.type === "GAME_OVER") {
              exitLockSafe();
            }
          }
        }

        // Ambient audio: Cave water drips & subterranean wind inside Cave vs Campfire crackle outside
        if (world.activeZone === "CAVE") {
          soundRef.current?.tickCaveAmbience(dt);
        } else {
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
      }

      scene.renderFrame(
        world,
        settingsRef.current.cameraMode,
        tpsCamDistRef.current,
        dt
      );

      // Rolling FPS meter + Auto-Quality Fallback (< 38 FPS sustained 4s)
      fpsFrameCount += 1;
      fpsSampleAccum += rawDt;
      if (fpsSampleAccum >= 0.5) {
        const instantFps = fpsFrameCount / Math.max(0.05, fpsSampleAccum);
        rollingFps = rollingFps * 0.55 + instantFps * 0.45;

        if (settingsRef.current.showPerfOverlay) {
          const rm = scene.getRenderMetrics();
          setPerfMetrics({
            fps: Math.round(rollingFps),
            drawCalls: rm.drawCalls,
            triangles: rm.triangles,
            quality: settingsRef.current.graphicsQuality,
          });
        }

        if (
          simulationActive &&
          settingsRef.current.autoQualityFallback &&
          settingsRef.current.graphicsQuality !== "low"
        ) {
          if (rollingFps < 38) {
            lowFpsDuration += fpsSampleAccum;
            if (lowFpsDuration >= 4.0) {
              lowFpsDuration = 0;
              const nextQ: GraphicsQuality =
                settingsRef.current.graphicsQuality === "high" ? "medium" : "low";
              updateSettings({ graphicsQuality: nextQ });
              showToast(
                `Tự động hạ đồ họa xuống "${nextQ === "medium" ? "Vừa" : "Thấp"}" để giữ mượt`,
                3200
              );
            }
          } else {
            lowFpsDuration = 0;
          }
        } else {
          lowFpsDuration = 0;
        }

        fpsFrameCount = 0;
        fpsSampleAccum = 0;
      }

      // Throttled HUD sync (~10.5 Hz) with immediate refresh on meaningful state changes
      hudSyncAccum += dt;
      const p = world.player;
      const curHp = Math.ceil(p.hp);
      const curMeat = p.rawMeat + p.cookedMeat;
      const curBerries = p.berries + p.roastedBerries + p.bandages;
      const curParryBonus = p.parryBonusTimer > 0;
      const curChargeStep = Math.round(p.chargeTime * 12);
      const curPromptLabel = world.crosshairPrompt?.label ?? "";
      const curBeaconSec = Math.ceil(world.beacon.defenseTimer);

      const immediate =
        curHp !== lastHp ||
        p.wood !== lastWood ||
        p.stone !== lastStone ||
        p.fiber !== lastFiber ||
        p.ironOre !== lastOre ||
        p.ironIngot !== lastIngot ||
        p.coal !== lastCoal ||
        p.hide !== lastHide ||
        p.frostCrystal !== lastCrystal ||
        p.ancientCore !== lastCore ||
        curMeat !== lastMeat ||
        curBerries !== lastBerries ||
        p.activeSlot !== lastSlot ||
        p.isBlocking !== lastBlocking ||
        curParryBonus !== lastParryBonus ||
        p.isFrostbitten !== lastFrostbite ||
        world.beacon.status !== lastBeaconStatus ||
        curBeaconSec !== lastBeaconSec ||
        world.activeZone !== lastZone ||
        (p.restedTimer > 0) !== lastRestedActive ||
        p.foodBuffs.length !== lastFoodCount ||
        p.hasForestFang !== lastFang ||
        world.structures.length !== lastStructCount ||
        curChargeStep !== lastChargeStep ||
        world.phase !== lastPhase ||
        world.isNight !== lastNight ||
        curPromptLabel !== lastPromptLabel ||
        world.placementMode !== lastPlacement;

      if (immediate || hudSyncAccum >= 0.095) {
        hudSyncAccum = 0;
        lastHp = curHp;
        lastWood = p.wood;
        lastStone = p.stone;
        lastFiber = p.fiber;
        lastOre = p.ironOre;
        lastIngot = p.ironIngot;
        lastCoal = p.coal;
        lastHide = p.hide;
        lastCrystal = p.frostCrystal;
        lastCore = p.ancientCore;
        lastMeat = curMeat;
        lastBerries = curBerries;
        lastSlot = p.activeSlot;
        lastBlocking = p.isBlocking;
        lastParryBonus = curParryBonus;
        lastFrostbite = p.isFrostbitten;
        lastBeaconStatus = world.beacon.status;
        lastBeaconSec = curBeaconSec;
        lastZone = world.activeZone;
        lastRestedActive = p.restedTimer > 0;
        lastFoodCount = p.foodBuffs.length;
        lastFang = p.hasForestFang;
        lastStructCount = world.structures.length;
        lastChargeStep = curChargeStep;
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
      if (zoneFadeTimerARef.current !== null) {
        window.clearTimeout(zoneFadeTimerARef.current);
        zoneFadeTimerARef.current = null;
      }
      if (zoneFadeTimerBRef.current !== null) {
        window.clearTimeout(zoneFadeTimerBRef.current);
        zoneFadeTimerBRef.current = null;
      }
      zoneTransitioningRef.current = false;
      document.removeEventListener("pointerlockchange", handlePointerLockChange);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("mouseup", handleMouseUp);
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
    requestLockSafe,
    showToast,
    toggleCameraMode,
    updateSettings,
  ]);

  return {
    webglSupported,
    assetStatus,
    snapshot,
    perfMetrics,
    settings,
    saveSummary,
    isPointerLocked,
    craftMenuOpen,
    settingsOpen,
    toastBanner,
    zoneFading,
    startGame,
    continueSavedGame,
    saveGameNow,
    restartGame,
    continueEndless,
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
