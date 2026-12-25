import {
  AXE_HIT_TIME,
  AXE_SWING_DURATION,
  BERRY_HEAL_AMOUNT,
  CAMPFIRE_WARMTH_RADIUS,
  DAY_CYCLE_SECONDS,
  DAY_DURATION_SECONDS,
  HYPOTHERMIA_HP_DRAIN,
  MAX_HP,
  MAX_STAMINA,
  MAX_WARMTH,
  RECIPES,
  STAMINA_SWING_COST,
  START_DAY_TIME_SECONDS,
  TPS_DESIRED_DIST,
  WARMTH_CAMPFIRE_REGEN,
  WARMTH_DAY_REGEN,
  WARMTH_NIGHT_BASE_DRAIN,
  WARMTH_NIGHT_ESCALATION,
  WARMTH_TORCH_REGEN,
  WORLD_SEED,
} from "../constants";
import type {
  CameraMode,
  CraftRecipeId,
  HudSnapshot,
  SimulationResult,
  SurvivalEvent,
  SurvivalInput,
  WorldState,
} from "../types";
import { computeCameraPose } from "./cameraMath";
import { updateMonsters } from "./monsterAI";
import { stepFallingTreesAndDrops, stepPlayerMovement } from "./physics";
import {
  canAffordRecipe,
  cancelPlacementMode,
  computeBlueprintPreview,
  placeActiveBlueprint,
} from "./placement";
import {
  resolveAxeStrike,
  resolveCrosshairPrompt,
  resolveInteractAction,
} from "./targeting";
import { generateWorldNodes, getGroundHeight } from "./worldGen";

export { canAffordRecipe, cancelPlacementMode } from "./placement";

// ============================================================================
// Initial State & Lightweight HUD Snapshot
// ============================================================================

export function createInitialWorldState(
  bestNights = 0,
  seed = WORLD_SEED,
  startPlaying = false
): WorldState {
  const { trees, rocks, berryBushes } = generateWorldNodes(seed);
  const spawnY = getGroundHeight(0, 0);

  return {
    worldSeed: seed,
    phase: startPlaying ? "PLAYING" : "TITLE",
    dayTime: START_DAY_TIME_SECONDS,
    dayNumber: 1,
    nightsSurvived: 0,
    bestNights,
    isNight: false,
    gameOverCause: null,
    player: {
      x: 0,
      y: spawnY,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0, // Looks straight north (-Z) toward the misty Hanoi skyline!
      pitch: -0.05,
      grounded: true,
      hp: MAX_HP,
      maxHp: MAX_HP,
      stamina: MAX_STAMINA,
      maxStamina: MAX_STAMINA,
      warmth: MAX_WARMTH,
      maxWarmth: MAX_WARMTH,
      wood: 0,
      stone: 0,
      berries: 0,
      hasTorch: false,
      torchLit: false,
      swingTimer: 0,
      swingDuration: AXE_SWING_DURATION,
      swingHitApplied: false,
      interactCooldown: 0,
      stepAccum: 0,
      hurtFlashTimer: 0,
      isMoving: false,
      isSprinting: false,
      nearCampfire: false,
    },
    trees,
    fallingTrees: [],
    rocks,
    berryBushes,
    drops: [],
    structures: [],
    monsters: [],
    placementMode: null,
    blueprintYaw: 0,
    blueprintPreview: null,
    crosshairPrompt: null,
    monsterSpawnTimer: 4.5,
    rngState: (seed ^ 0x9e3779b9) >>> 0,
    nextEntitySeq: 1,
  };
}

export function createHudSnapshot(state: WorldState): HudSnapshot {
  const secondsToPhaseFlip = state.isNight
    ? Math.max(0, DAY_CYCLE_SECONDS - state.dayTime)
    : Math.max(0, DAY_DURATION_SECONDS - state.dayTime);

  return {
    phase: state.phase,
    dayTime: state.dayTime,
    dayNumber: state.dayNumber,
    nightsSurvived: state.nightsSurvived,
    bestNights: state.bestNights,
    isNight: state.isNight,
    secondsToPhaseFlip,
    gameOverCause: state.gameOverCause,
    hp: state.player.hp,
    maxHp: state.player.maxHp,
    stamina: state.player.stamina,
    maxStamina: state.player.maxStamina,
    warmth: state.player.warmth,
    maxWarmth: state.player.maxWarmth,
    wood: state.player.wood,
    stone: state.player.stone,
    berries: state.player.berries,
    hasTorch: state.player.hasTorch,
    torchLit: state.player.torchLit,
    nearCampfire: state.player.nearCampfire,
    hurtFlash: state.player.hurtFlashTimer > 0,
    placementMode: state.placementMode,
    blueprintValid: state.blueprintPreview?.valid ?? false,
    blueprintReason: state.blueprintPreview?.reason ?? null,
    crosshairPrompt: state.crosshairPrompt,
    activeMonstersCount: state.monsters.length,
    activeCampfiresCount: state.structures.filter(
      (s) => s.kind === "CAMPFIRE" && s.fuel > 0
    ).length,
    playerX: state.player.x,
    playerZ: state.player.z,
    playerYaw: state.player.yaw,
  };
}

// ============================================================================
// Crafting, Placement Mode & Instant Aiming Refresh Commands
// ============================================================================

/**
 * Recomputes camera pose, blueprint preview & crosshair prompt immediately
 * (used when switching FPS <-> TPS via `V` or Settings so aiming never drifts).
 */
export function refreshAimingState(
  state: WorldState,
  cameraMode: CameraMode,
  tpsCamDist = TPS_DESIRED_DIST
): void {
  if (state.phase !== "PLAYING") return;
  const pose = computeCameraPose(state, cameraMode, tpsCamDist);
  state.blueprintPreview = computeBlueprintPreview(
    state,
    pose,
    cameraMode,
    tpsCamDist
  );
  state.crosshairPrompt = resolveCrosshairPrompt(state, pose);
}

export function triggerCraftOrBlueprint(
  state: WorldState,
  recipeId: CraftRecipeId,
  cameraMode: CameraMode = "FPS",
  tpsCamDist = TPS_DESIRED_DIST
): SimulationResult {
  const events: SurvivalEvent[] = [];
  if (state.phase !== "PLAYING") return { state, events };

  const recipe = RECIPES[recipeId];
  if (!canAffordRecipe(state.player, recipeId)) {
    return { state, events };
  }

  if (recipeId === "TORCH") {
    state.player.wood -= recipe.woodCost;
    state.player.hasTorch = true;
    state.player.torchLit = true;
    cancelPlacementMode(state);
    events.push({ type: "TOGGLE_TORCH", lit: true });
    return { state, events };
  }

  // Enter blueprint placement mode aligned nicely perpendicular to player look
  state.placementMode = recipeId;
  state.blueprintYaw = Math.atan2(
    Math.sin(state.player.yaw),
    -Math.cos(state.player.yaw)
  );
  refreshAimingState(state, cameraMode, tpsCamDist);
  return { state, events };
}

// ============================================================================
// Day / Night Cycle & Campfire Warmth Sub-Steps
// ============================================================================

function stepDayNightCycle(
  state: WorldState,
  dt: number,
  events: SurvivalEvent[]
): void {
  const prevDayTime = state.dayTime;
  state.dayTime += dt;
  const wasNight = state.isNight;

  if (state.dayTime >= DAY_CYCLE_SECONDS) {
    state.dayTime -= DAY_CYCLE_SECONDS;
    state.dayNumber += 1;
    state.nightsSurvived += 1;
    const isNewRecord = state.nightsSurvived > state.bestNights;
    if (isNewRecord) {
      state.bestNights = state.nightsSurvived;
    }
    state.isNight = false;
    events.push({
      type: "DAWN_SURVIVED",
      nightsSurvived: state.nightsSurvived,
      isNewRecord,
    });
    if (isNewRecord) {
      events.push({
        type: "NEW_RECORD",
        bestNights: state.bestNights,
      });
    }
  } else {
    state.isNight = state.dayTime >= DAY_DURATION_SECONDS;
    if (!wasNight && state.isNight && prevDayTime < DAY_DURATION_SECONDS) {
      state.monsterSpawnTimer = 2.0; // First stalker appears quickly after darkness falls
      events.push({ type: "NIGHT_START", nightNumber: state.dayNumber });
    }
  }
}

function stepWarmthAndCampfires(
  state: WorldState,
  dt: number,
  events: SurvivalEvent[]
): void {
  const p = state.player;
  let nearLitCampfire = false;

  for (let i = 0; i < state.structures.length; i++) {
    const s = state.structures[i];
    if (s.kind === "CAMPFIRE" && s.fuel > 0) {
      s.fuel = Math.max(0, s.fuel - dt);
      if (
        s.fuel > 0 &&
        Math.hypot(p.x - s.x, p.z - s.z) <= CAMPFIRE_WARMTH_RADIUS
      ) {
        nearLitCampfire = true;
      }
    }
  }
  p.nearCampfire = nearLitCampfire;

  if (nearLitCampfire) {
    p.warmth = Math.min(p.maxWarmth, p.warmth + WARMTH_CAMPFIRE_REGEN * dt);
  } else if (state.isNight) {
    const nightDrain =
      WARMTH_NIGHT_BASE_DRAIN + (state.dayNumber - 1) * WARMTH_NIGHT_ESCALATION;
    const netRate =
      p.hasTorch && p.torchLit
        ? WARMTH_TORCH_REGEN - nightDrain * 0.55
        : -nightDrain;
    p.warmth = Math.max(0, Math.min(p.maxWarmth, p.warmth + netRate * dt));
  } else {
    const dayWarmth =
      WARMTH_DAY_REGEN + (p.hasTorch && p.torchLit ? WARMTH_TORCH_REGEN : 0);
    p.warmth = Math.min(p.maxWarmth, p.warmth + dayWarmth * dt);
  }

  if (p.warmth <= 0) {
    p.hp = Math.max(0, p.hp - HYPOTHERMIA_HP_DRAIN * dt);
    if (p.hurtFlashTimer <= 0) {
      p.hurtFlashTimer = 0.35;
      events.push({
        type: "PLAYER_HURT",
        damage: HYPOTHERMIA_HP_DRAIN * dt,
        cause: "COLD",
      });
    }
  }
}

// ============================================================================
// Main Pure Simulation Step (0 React / 0 Three.js / dt <= 0.05s)
// ============================================================================

export function stepSurvival(
  state: WorldState,
  input: SurvivalInput,
  rawDt: number
): SimulationResult {
  const dt = Math.max(0.0001, Math.min(0.05, rawDt));
  const events: SurvivalEvent[] = [];

  if (state.phase !== "PLAYING") {
    return { state, events };
  }

  const p = state.player;
  p.hurtFlashTimer = Math.max(0, p.hurtFlashTimer - dt);
  p.interactCooldown = Math.max(0, p.interactCooldown - dt);

  // 1. Day / Night Cycle Progression & Survival Record
  stepDayNightCycle(state, dt, events);

  // 2. Player Movement, Stamina & Vertical Grounding
  stepPlayerMovement(state, input, dt, events);

  // 3. Structures Burn Fuel & Warmth System
  stepWarmthAndCampfires(state, dt, events);

  // 4. Quick-Action Keys: Torch (F), Eat Berry (Q), Blueprint Rotate/Cancel
  if (input.toggleTorch && p.hasTorch) {
    p.torchLit = !p.torchLit;
    events.push({ type: "TOGGLE_TORCH", lit: p.torchLit });
  }

  if (input.eatBerry && p.berries > 0 && p.hp < p.maxHp) {
    p.berries -= 1;
    const prevHp = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + BERRY_HEAL_AMOUNT);
    events.push({ type: "EAT_BERRY", healed: Math.round(p.hp - prevHp) });
  }

  if (state.placementMode) {
    if (input.cancelBlueprint) {
      cancelPlacementMode(state);
    } else if (input.rotateBlueprintRad !== 0) {
      state.blueprintYaw += input.rotateBlueprintRad;
    }
  }

  const activePose = computeCameraPose(state, input.cameraMode, input.tpsCamDist);

  // Update live blueprint preview & crosshair prompt for this frame's action checks
  state.blueprintPreview = computeBlueprintPreview(
    state,
    activePose,
    input.cameraMode,
    input.tpsCamDist
  );
  state.crosshairPrompt = resolveCrosshairPrompt(state, activePose);

  // 5. Primary Action (Place Blueprint OR Swing Stone-Wood Axe)
  if (input.primaryAction) {
    if (state.placementMode && state.blueprintPreview) {
      placeActiveBlueprint(state, events);
    } else if (p.swingTimer <= 0 && p.stamina >= STAMINA_SWING_COST * 0.5) {
      p.swingTimer = p.swingDuration;
      p.swingHitApplied = false;
      p.stamina = Math.max(0, p.stamina - STAMINA_SWING_COST);
      events.push({ type: "PLAYER_SWING" });
    }
  }

  if (p.swingTimer > 0) {
    const elapsedSwing = p.swingDuration - p.swingTimer;
    if (!p.swingHitApplied && elapsedSwing >= AXE_HIT_TIME) {
      p.swingHitApplied = true;
      resolveAxeStrike(state, activePose, events);
    }
    p.swingTimer = Math.max(0, p.swingTimer - dt);
  }

  // 6. Interact Action (`E`: Refuel Campfire, Collect Rock, Harvest Berries, Pick Up Drop)
  if (input.interact) {
    resolveInteractAction(state, events);
  }

  // 7-8. Falling Trees -> Wood Drops, Berry Bush Regrowth & Auto-Magnet Pickup
  stepFallingTreesAndDrops(state, dt, events);

  // 9. Update Night Forest Stalker AI
  updateMonsters(state, dt, events);

  // 9b. Re-sync blueprint & crosshair prompt after interact/pickup/build/combat so HUD never shows a stale item
  const postPose = computeCameraPose(state, input.cameraMode, input.tpsCamDist);
  state.blueprintPreview = computeBlueprintPreview(
    state,
    postPose,
    input.cameraMode,
    input.tpsCamDist
  );
  state.crosshairPrompt = resolveCrosshairPrompt(state, postPose);

  // 10. Check Game Over
  if (p.hp <= 0) {
    const cause: "MONSTER" | "COLD" = p.warmth <= 0 ? "COLD" : "MONSTER";
    state.phase = "GAME_OVER";
    state.gameOverCause = cause;
    cancelPlacementMode(state);
    events.push({
      type: "GAME_OVER",
      nightsSurvived: state.nightsSurvived,
      cause,
    });
  }

  return { state, events };
}
