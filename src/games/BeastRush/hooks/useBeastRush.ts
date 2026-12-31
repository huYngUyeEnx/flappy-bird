import { useCallback, useEffect, useRef, useState } from "react";
import { BeastSoundEngine } from "../audio/soundEngine";
import {
  BEST_TIME_STORAGE_KEY,
  BIOME_META,
  DEFAULT_SETTINGS,
  MS_TO_KMH,
  RACE_SEED,
  SETTINGS_STORAGE_KEY,
  isPlayableBeastId,
} from "../constants";
import {
  createHudSnapshot,
  createInitialRaceState,
  stepRace,
} from "../engine/raceEngine";
import { BeastRushScene } from "../scene/BeastRushScene";
import type {
  BeastRushSettings,
  GraphicsQuality,
  PlayableBeastId,
  RaceHudSnapshot,
  RaceInput,
  RaceState,
} from "../types";

function loadBestTime(): number | null {
  try {
    const raw = window.localStorage.getItem(BEST_TIME_STORAGE_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 5 && n < 3600 ? n : null;
  } catch {
    return null;
  }
}

function saveBestTime(sec: number): void {
  try {
    window.localStorage.setItem(BEST_TIME_STORAGE_KEY, sec.toFixed(2));
  } catch {
    // ignore storage quota errors
  }
}

function loadSettings(): BeastRushSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return DEFAULT_SETTINGS;
    const rec = parsed as Record<string, unknown>;
    const q = rec.graphicsQuality;
    const graphicsQuality: GraphicsQuality =
      q === "low" || q === "medium" || q === "high"
        ? q
        : DEFAULT_SETTINGS.graphicsQuality;
    const selectedBeastId: PlayableBeastId = isPlayableBeastId(
      rec.selectedBeastId
    )
      ? rec.selectedBeastId
      : DEFAULT_SETTINGS.selectedBeastId;
    return {
      selectedBeastId,
      graphicsQuality,
      muted: typeof rec.muted === "boolean" ? rec.muted : DEFAULT_SETTINGS.muted,
      volume:
        typeof rec.volume === "number" && Number.isFinite(rec.volume)
          ? Math.max(0, Math.min(1, rec.volume))
          : DEFAULT_SETTINGS.volume,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function saveSettings(settings: BeastRushSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function useBeastRush() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<BeastRushScene | null>(null);
  const soundRef = useRef<BeastSoundEngine | null>(null);
  const externalActiveRef = useRef(false);

  const [settings, setSettings] = useState<BeastRushSettings>(() =>
    loadSettings()
  );
  const settingsRef = useRef<BeastRushSettings>(settings);

  const raceStateRef = useRef<RaceState>(
    createInitialRaceState(
      loadBestTime(),
      RACE_SEED,
      false,
      settings.selectedBeastId
    )
  );
  const [hud, setHud] = useState<RaceHudSnapshot>(() =>
    createHudSnapshot(raceStateRef.current, false)
  );
  const [banner, setBanner] = useState<{ text: string; accent: string } | null>(
    null
  );
  const [beastThumbnails, setBeastThumbnails] = useState<
    Partial<Record<PlayableBeastId, string>>
  >({});
  const [loadingBeastSlots, setLoadingBeastSlots] = useState<
    Partial<Record<PlayableBeastId, boolean>>
  >({});
  const bannerTimerRef = useRef<number | null>(null);

  // Edge-triggered & continuous input refs (zero React re-renders per keystroke)
  const keysHeldRef = useRef<Set<string>>(new Set());
  const jumpQueuedRef = useRef(false);
  const skill1QueuedRef = useRef(false);
  const ultQueuedRef = useRef(false);

  const showBanner = useCallback((text: string, accent = "text-amber-200") => {
    setBanner({ text, accent });
    if (bannerTimerRef.current !== null) {
      window.clearTimeout(bannerTimerRef.current);
    }
    bannerTimerRef.current = window.setTimeout(() => {
      setBanner(null);
      bannerTimerRef.current = null;
    }, 2400);
  }, []);

  const updateQuality = useCallback((graphicsQuality: GraphicsQuality) => {
    setSettings((prev) => {
      const next = { ...prev, graphicsQuality };
      settingsRef.current = next;
      saveSettings(next);
      return next;
    });
    sceneRef.current?.setQuality(graphicsQuality, raceStateRef.current);
  }, []);

  const toggleMute = useCallback(() => {
    soundRef.current?.unlock();
    setSettings((prev) => {
      const next = { ...prev, muted: !prev.muted };
      settingsRef.current = next;
      saveSettings(next);
      soundRef.current?.setMuted(next.muted);
      return next;
    });
  }, []);

  const selectBeast = useCallback(
    (selectedBeastId: PlayableBeastId) => {
      soundRef.current?.unlock();
      setSettings((prev) => {
        const next = { ...prev, selectedBeastId };
        settingsRef.current = next;
        saveSettings(next);
        return next;
      });
      const best = loadBestTime();
      const nextState = createInitialRaceState(
        best,
        RACE_SEED,
        false,
        selectedBeastId
      );
      raceStateRef.current = nextState;
      sceneRef.current?.syncRacers(nextState, true);
      setHud(createHudSnapshot(nextState, externalActiveRef.current));

      // Lazy-load FBX models on demand when selected (cached in RAM on subsequent clicks)
      void sceneRef.current
        ?.ensureBeastSlotLoaded(selectedBeastId)
        .then((ok) => {
          if (ok === false) {
            showBanner(
              "Không tải được mô hình 3D — tạm dùng linh thú mặc định",
              "text-amber-200"
            );
          }
        });
    },
    [showBanner]
  );

  const rotateTitleOrbit = useCallback((deltaRad: number) => {
    sceneRef.current?.rotateTitleOrbit(deltaRad);
  }, []);

  const startRace = useCallback(() => {
    soundRef.current?.unlock();
    const best = loadBestTime();
    const nextState = createInitialRaceState(
      best,
      RACE_SEED,
      true,
      settingsRef.current.selectedBeastId
    );
    raceStateRef.current = nextState;
    jumpQueuedRef.current = false;
    skill1QueuedRef.current = false;
    ultQueuedRef.current = false;
    sceneRef.current?.syncRacers(nextState);
    sceneRef.current?.resetCamera();
    setHud(createHudSnapshot(nextState, externalActiveRef.current));
    showBanner("Sẵn sàng xuất phát · 2.600m!", "text-cyan-200");
  }, [showBanner]);

  const returnToTitle = useCallback(() => {
    const best = loadBestTime();
    const nextState = createInitialRaceState(
      best,
      RACE_SEED,
      false,
      settingsRef.current.selectedBeastId
    );
    raceStateRef.current = nextState;
    jumpQueuedRef.current = false;
    skill1QueuedRef.current = false;
    ultQueuedRef.current = false;
    sceneRef.current?.syncRacers(nextState);
    sceneRef.current?.resetCamera();
    setHud(createHudSnapshot(nextState, externalActiveRef.current));
    setBanner(null);
  }, []);

  const triggerSkill1 = useCallback(() => {
    soundRef.current?.unlock();
    if (raceStateRef.current.phase === "RACING") {
      skill1QueuedRef.current = true;
    }
  }, []);

  const triggerUltimate = useCallback(() => {
    soundRef.current?.unlock();
    if (raceStateRef.current.phase === "RACING") {
      ultQueuedRef.current = true;
    }
  }, []);

  // Main WebGL + Simulation + Input Lifecycle (React 19 StrictMode Safe!)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const sound = new BeastSoundEngine(
      settingsRef.current.muted,
      settingsRef.current.volume
    );
    soundRef.current = sound;

    const scene = new BeastRushScene(
      el,
      raceStateRef.current,
      settingsRef.current.graphicsQuality,
      (active, thumbs) => {
        externalActiveRef.current = active;
        setBeastThumbnails((prev) => ({ ...prev, ...thumbs }));
        setHud(createHudSnapshot(raceStateRef.current, active));
      },
      (slot, loading) => {
        setLoadingBeastSlots((prev) => ({ ...prev, [slot]: loading }));
      }
    );
    sceneRef.current = scene;

    const onResize = () => scene.resize();
    window.addEventListener("resize", onResize);

    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;
      if (
        code === "Space" ||
        code === "ArrowLeft" ||
        code === "ArrowRight" ||
        code === "ArrowUp" ||
        code === "ArrowDown"
      ) {
        if (raceStateRef.current.phase !== "TITLE") {
          e.preventDefault();
        }
      }
      keysHeldRef.current.add(code);

      if (e.repeat) return;
      sound.unlock();

      if (raceStateRef.current.phase === "RACING") {
        if (code === "Space") {
          jumpQueuedRef.current = true;
        } else if (code === "KeyE" || code === "KeyJ") {
          skill1QueuedRef.current = true;
        } else if (code === "KeyQ" || code === "KeyK") {
          ultQueuedRef.current = true;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const onBlur = () => {
      keysHeldRef.current.clear();
    };

    const onCanvasMouseDown = (e: MouseEvent) => {
      if (raceStateRef.current.phase !== "RACING") return;
      sound.unlock();
      if (e.button === 0) {
        skill1QueuedRef.current = true;
      } else if (e.button === 2) {
        ultQueuedRef.current = true;
      }
    };

    const onContextMenu = (e: MouseEvent) => {
      if (raceStateRef.current.phase === "RACING") {
        e.preventDefault();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    el.addEventListener("mousedown", onCanvasMouseDown);
    el.addEventListener("contextmenu", onContextMenu);

    let rafId = 0;
    let lastTs = performance.now();
    let hudAccum = 0;
    const HUD_INTERVAL_SEC = 1 / 12; // ~12 Hz HUD throttling!
    const inputScratch: RaceInput = {
      steer: 0,
      jumpPressed: false,
      skill1Pressed: false,
      ultPressed: false,
    };

    const tick = (now: number) => {
      rafId = window.requestAnimationFrame(tick);
      const rawDt = (now - lastTs) / 1000;
      lastTs = now;
      const dt = Math.min(0.05, Math.max(0.0001, rawDt));

      const held = keysHeldRef.current;
      const left = held.has("KeyA") || held.has("ArrowLeft");
      const right = held.has("KeyD") || held.has("ArrowRight");
      inputScratch.steer = left && !right ? -1 : right && !left ? 1 : 0;
      inputScratch.jumpPressed = jumpQueuedRef.current;
      inputScratch.skill1Pressed = skill1QueuedRef.current;
      inputScratch.ultPressed = ultQueuedRef.current;

      jumpQueuedRef.current = false;
      skill1QueuedRef.current = false;
      ultQueuedRef.current = false;

      const prevPhase = raceStateRef.current.phase;
      const prevCountdown = raceStateRef.current.lastCountdownDigit;

      const res = stepRace(raceStateRef.current, inputScratch, dt);
      raceStateRef.current = res.state;

      // Audio reactions + continuous speed-reactive wind synth
      sound.playEvents(res.events);
      const player = res.state.racers[0];
      sound.updateWind(
        player.speed * MS_TO_KMH,
        res.state.phase === "RACING",
        player.ultPhase === "ACTIVE"
      );

      // Process player-facing events (banners + localStorage best time save)
      let forceHudSync =
        res.state.phase !== prevPhase ||
        res.state.lastCountdownDigit !== prevCountdown;

      for (let i = 0; i < res.events.length; i++) {
        const ev = res.events[i];
        if (ev.type === "EVOLVE" && ev.racerIndex === 0) {
          showBanner(
            `TIẾN HÓA · ${res.state.racers[0].titleStage2.toUpperCase()}!`,
            "text-amber-300"
          );
          forceHudSync = true;
        } else if (ev.type === "ULT_BURST" && ev.racerIndex === 0) {
          showBanner("BỘC PHÁ SIÊU TỐC · 385 KM/H!", "text-cyan-300");
          forceHudSync = true;
        } else if (ev.type === "BIOME_CHANGE") {
          const bm = BIOME_META[ev.biome];
          showBanner(`${bm.label} · ${bm.subtitle}`, bm.accentClass);
          forceHudSync = true;
        } else if (ev.type === "CHASM_RECOVER" && ev.racerIndex === 0) {
          showBanner("Đã hồi về bờ nhảy · Bấm Space ở mép bệ phóng!", "text-amber-200");
        } else if (ev.type === "FINISH" && ev.racerIndex === 0) {
          if (res.state.isNewRecord && res.state.bestTimeSeconds !== null) {
            saveBestTime(res.state.bestTimeSeconds);
          }
          forceHudSync = true;
        }
      }

      scene.renderFrame(res.state, res.events, dt);

      hudAccum += dt;
      if (forceHudSync || hudAccum >= HUD_INTERVAL_SEC) {
        hudAccum = 0;
        setHud(createHudSnapshot(res.state, externalActiveRef.current));
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      el.removeEventListener("mousedown", onCanvasMouseDown);
      el.removeEventListener("contextmenu", onContextMenu);
      scene.dispose();
      sound.dispose();
      sceneRef.current = null;
      soundRef.current = null;
    };
  }, [showBanner]);

  return {
    containerRef,
    hud,
    settings,
    banner,
    beastThumbnails,
    loadingBeastSlots,
    startRace,
    returnToTitle,
    selectBeast,
    rotateTitleOrbit,
    updateQuality,
    toggleMute,
    triggerSkill1,
    triggerUltimate,
  };
}
