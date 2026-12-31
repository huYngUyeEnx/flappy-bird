import {
  ALTAR_X,
  ALTAR_Z,
  AXE_HIT_TIME,
  AXE_SWING_DURATION,
  BANDAGE_HEAL_AMOUNT,
  BEACON_DEFENSE_DURATION,
  BEACON_REQUIRED_CORES,
  BEACON_REQUIRED_CRYSTALS,
  BEACON_REQUIRED_INGOTS,
  BERRY_HEAL_AMOUNT,
  BOSS_HUD_RANGE,
  CAMPFIRE_WARMTH_RADIUS,
  CAVE_ENTRANCE_X,
  CAVE_ENTRANCE_Z,
  CAVE_SPAWN_X,
  CAVE_SPAWN_Z,
  COAL_VEIN_MAX_HP,
  COOKED_MEAT_HEAL_AMOUNT,
  COOKED_MEAT_WARMTH_GAIN,
  DAY_CYCLE_SECONDS,
  DAY_DURATION_SECONDS,
  FOOD_BUFF_SPECS,
  FURNACE_WARMTH_RADIUS,
  FUR_COAT_WARMTH_REDUCTION,
  HEAVY_CHARGE_THRESHOLD,
  HYPOTHERMIA_HP_DRAIN,
  IRON_VEIN_MAX_HP,
  MAX_FOOD_BUFF_SLOTS,
  MAX_HP,
  MAX_STAMINA,
  MAX_STRUCTURES,
  MAX_WARMTH,
  RECIPES,
  RESTED_BUILDUP_SECONDS,
  RESTED_COMFORT_RADIUS,
  RESTED_DURATION_SECONDS,
  RESTED_WARMTH_REDUCTION,
  ROASTED_BERRY_HEAL_AMOUNT,
  ROASTED_BERRY_WARMTH_GAIN,
  SHELTER_WARMTH_RADIUS,
  SHELTER_WARMTH_REDUCTION,
  SNOW_LINE_Y,
  START_DAY_TIME_SECONDS,
  SUMMIT_X,
  SUMMIT_Z,
  TPS_DESIRED_DIST,
  WARMTH_CAMPFIRE_REGEN,
  WARMTH_DAY_REGEN,
  WARMTH_FROSTBITE_MULT,
  WARMTH_LANTERN_REGEN,
  WARMTH_NIGHT_BASE_DRAIN,
  WARMTH_NIGHT_ESCALATION,
  WARMTH_TORCH_REGEN,
  WORLD_SEED,
} from "../constants";
import type {
  BossHudInfo,
  CameraMode,
  CraftRecipeId,
  FoodBuffKind,
  HudSnapshot,
  PlacementKind,
  PlayerState,
  SimulationResult,
  SurvivalEvent,
  SurvivalInput,
  WorldState,
  ZoneId,
} from "../types";
import { computeCameraPose } from "./cameraMath";
import { generateCaveNodes, getCaveFloorHeight } from "./caveGen";
import {
  resolvePlayerMeleeStrike,
  updateCombatTimersAndStance,
} from "./combat";
import {
  executeCraftCommand,
  getNearbyStations,
  hasEnoughResources,
} from "./crafting";
import { spawnCaveBrute, updateMonsters } from "./monsterAI";
import { stepFallingTreesAndDrops, stepPlayerMovement } from "./physics";
import {
  cancelPlacementMode,
  computeBlueprintPreview,
  placeActiveBlueprint,
} from "./placement";
import {
  deserializeWorldState as deserializeRawWorldState,
  extractSaveSummary,
  serializeWorldState,
} from "./saveSystem";
import { resolveCrosshairPrompt, resolveInteractAction } from "./targeting";
import { generateWorldNodes, getGroundHeight } from "./worldGen";

export { canAffordRecipe, cancelPlacementMode } from "./placement";
export { checkRecipeAvailability, getNearbyStations } from "./crafting";
export { extractSaveSummary, serializeWorldState };
export type { SerializedWorldSaveV1 } from "./saveSystem";

export function deserializeWorldState(
  raw: unknown,
  fallbackBestNights = 0
): WorldState | null {
  return deserializeRawWorldState(
    raw,
    fallbackBestNights,
    createInitialWorldState
  );
}

// ============================================================================
// Initial State & Lightweight HUD Snapshot
// ============================================================================

export function createInitialWorldState(
  bestNights = 0,
  seed = WORLD_SEED,
  startPlaying = false
): WorldState {
  const {
    trees,
    rocks,
    berryBushes,
    fibers,
    ironVeins,
    coalVeins,
    frostCrystals,
  } = generateWorldNodes(seed);
  const { caveIronVeins, caveCoalVeins, cavePillars } = generateCaveNodes(seed);
  const spawnY = getGroundHeight(0, 0);
  const summitY = getGroundHeight(SUMMIT_X, SUMMIT_Z);
  const caveExitSurfaceZ = CAVE_ENTRANCE_Z + 4.2;

  const state: WorldState = {
    worldSeed: seed,
    phase: startPlaying ? "PLAYING" : "TITLE",
    activeZone: "SURFACE",
    savedSurfacePose: {
      x: CAVE_ENTRANCE_X,
      y: getGroundHeight(CAVE_ENTRANCE_X, caveExitSurfaceZ),
      z: caveExitSurfaceZ,
      yaw: Math.PI,
      pitch: -0.04,
    },
    dayTime: START_DAY_TIME_SECONDS,
    dayNumber: 1,
    nightsSurvived: 0,
    bestNights,
    monstersSlain: 0,
    endlessMode: false,
    isNight: false,
    gameOverCause: null,
    hitstopTimer: 0,
    player: {
      x: 0,
      y: spawnY,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0,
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
      fiber: 0,
      ironOre: 0,
      ironIngot: 0,
      coal: 0,
      hide: 0,
      rawMeat: 0,
      cookedMeat: 0,
      roastedBerries: 0,
      bandages: 0,
      frostCrystal: 0,
      ancientCore: 0,
      hasForestFang: false,
      foodBuffs: [],
      restedTimer: 0,
      restedBuildUp: 0,
      axeTier: "stone",
      pickaxeTier: "none",
      spearTier: "none",
      shieldTier: "none",
      lightGear: "none",
      hasFurCoat: false,
      hasTorch: false,
      torchLit: false,
      activeSlot: 1,
      quickBuildKind: "FENCE",
      swingTimer: 0,
      swingDuration: AXE_SWING_DURATION,
      swingHitApplied: false,
      swingIsHeavy: false,
      swingWeapon: "AXE",
      swingBufferTimer: 0,
      swingBufferHeavy: false,
      chargeTime: 0,
      isBlocking: false,
      blockHeldTime: 0,
      parryBonusTimer: 0,
      parryFlashTimer: 0,
      interactCooldown: 0,
      stepAccum: 0,
      hurtFlashTimer: 0,
      isMoving: false,
      isSprinting: false,
      nearCampfire: false,
      nearShelter: false,
      nearFurnaceHeat: false,
      inSnowZone: false,
      isFrostbitten: false,
    },
    beacon: {
      x: SUMMIT_X,
      y: summitY,
      z: SUMMIT_Z,
      status: "UNLIT",
      depositedIngots: 0,
      depositedCrystals: 0,
      depositedCores: 0,
      defenseTimer: BEACON_DEFENSE_DURATION,
      defenseDuration: BEACON_DEFENSE_DURATION,
      waveSpawnTimer: 1.5,
    },
    trees,
    fallingTrees: [],
    rocks,
    berryBushes,
    fibers,
    ironVeins,
    coalVeins,
    frostCrystals,
    caveIronVeins,
    caveCoalVeins,
    cavePillars,
    bossesDefeated: {
      alphaStalker: false,
      caveBrute: false,
    },
    caveBruteRespawnDay: null,
    drops: [],
    structures: [],
    monsters: [],
    placementMode: null,
    blueprintYaw: 0,
    blueprintPreview: null,
    crosshairPrompt: null,
    monsterSpawnTimer: 4.5,
    snowMonsterSpawnTimer: 4.0,
    rngState: (seed ^ 0x9e3779b9) >>> 0,
    nextEntitySeq: 1,
  };

  // Populate the Cave Brute guarding the Ancient Core in Chamber 2!
  spawnCaveBrute(state);
  return state;
}

/**
 * Pure Zone Swap (`SURFACE` <-> `CAVE`):
 * Saves exact surface pose outside cave mouth when entering; restores it cleanly on exit!
 */
export function switchZone(state: WorldState, targetZone: ZoneId): void {
  if (state.activeZone === targetZone) return;

  const p = state.player;
  cancelPlacementMode(state);
  p.vx = 0;
  p.vy = 0;
  p.vz = 0;
  p.grounded = true;
  p.chargeTime = 0;
  p.swingTimer = 0;
  p.swingBufferTimer = 0;
  p.isBlocking = false;
  p.interactCooldown = 0.5;
  state.crosshairPrompt = null;

  if (targetZone === "CAVE") {
    const outZ = CAVE_ENTRANCE_Z + 4.2;
    state.savedSurfacePose = {
      x: CAVE_ENTRANCE_X,
      y: getGroundHeight(CAVE_ENTRANCE_X, outZ),
      z: outZ,
      yaw: Math.PI,
      pitch: -0.04,
    };
    state.activeZone = "CAVE";
    p.x = CAVE_SPAWN_X;
    p.z = CAVE_SPAWN_Z;
    p.y = getCaveFloorHeight(p.x, p.z);
    p.yaw = 0; // Face deep into the glowing moss corridor (-Z)
    p.pitch = -0.04;
    p.inSnowZone = false;
    p.isFrostbitten = false;

    if (
      state.caveBruteRespawnDay !== null &&
      state.dayNumber >= state.caveBruteRespawnDay
    ) {
      state.caveBruteRespawnDay = null;
      spawnCaveBrute(state);
    }
  } else {
    state.activeZone = "SURFACE";
    p.x = state.savedSurfacePose.x;
    p.z = state.savedSurfacePose.z;
    p.y = getGroundHeight(p.x, p.z);
    p.yaw = state.savedSurfacePose.yaw;
    p.pitch = state.savedSurfacePose.pitch;
  }
}

export function continueEndlessMode(state: WorldState): void {
  if (state.phase === "VICTORY") {
    state.endlessMode = true;
    state.phase = "PLAYING";
  }
}

export function createHudSnapshot(state: WorldState): HudSnapshot {
  const secondsToPhaseFlip = state.isNight
    ? Math.max(0, DAY_CYCLE_SECONDS - state.dayTime)
    : Math.max(0, DAY_DURATION_SECONDS - state.dayTime);
  const p = state.player;
  const b = state.beacon;
  const nearbyStations = getNearbyStations(state);

  let brute: { hp: number; maxHp: number; broken: boolean } | null = null;
  let activeBossHud: BossHudInfo | null = null;
  let closestBossDist = BOSS_HUD_RANGE;

  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    if (m.kind === "CAVE_BRUTE") {
      brute = { hp: m.hp, maxHp: m.maxHp, broken: m.armorBrokenTimer > 0 };
    }
    if (m.isBoss && m.zone === state.activeZone) {
      const dist = Math.hypot(m.x - p.x, m.z - p.z);
      if (dist <= closestBossDist) {
        closestBossDist = dist;
        activeBossHud = {
          id: m.id,
          kind: m.kind,
          name:
            m.kind === "CAVE_BRUTE" ? "Khổng Lồ Đá" : "Lãnh Chúa Sương Mù",
          hp: m.hp,
          maxHp: m.maxHp,
          phase: m.bossPhase,
          armored: m.armored,
          armorBroken: m.armorBrokenTimer > 0,
          windingUp: m.attackPhase === "WINDUP",
          attackPattern: m.attackPattern,
          distance: Math.round(dist),
        };
      }
    }
  }

  return {
    phase: state.phase,
    activeZone: state.activeZone,
    dayTime: state.dayTime,
    dayNumber: state.dayNumber,
    nightsSurvived: state.nightsSurvived,
    bestNights: state.bestNights,
    monstersSlain: state.monstersSlain,
    endlessMode: state.endlessMode,
    isNight: state.isNight,
    secondsToPhaseFlip,
    gameOverCause: state.gameOverCause,
    hp: p.hp,
    maxHp: p.maxHp,
    stamina: p.stamina,
    maxStamina: p.maxStamina,
    warmth: p.warmth,
    maxWarmth: p.maxWarmth,
    wood: p.wood,
    stone: p.stone,
    berries: p.berries,
    fiber: p.fiber,
    ironOre: p.ironOre,
    ironIngot: p.ironIngot,
    coal: p.coal,
    hide: p.hide,
    rawMeat: p.rawMeat,
    cookedMeat: p.cookedMeat,
    roastedBerries: p.roastedBerries,
    bandages: p.bandages,
    frostCrystal: p.frostCrystal,
    ancientCore: p.ancientCore,
    hasForestFang: p.hasForestFang,
    foodBuffs: p.foodBuffs.map((fb) => ({ ...fb })),
    restedTimer: p.restedTimer,
    restedBuildUp: p.restedBuildUp,
    structureCount: state.structures.length,
    maxStructures: MAX_STRUCTURES,
    axeTier: p.axeTier,
    pickaxeTier: p.pickaxeTier,
    spearTier: p.spearTier,
    shieldTier: p.shieldTier,
    lightGear: p.lightGear,
    hasFurCoat: p.hasFurCoat,
    hasTorch: p.hasTorch,
    torchLit: p.torchLit,
    activeSlot: p.activeSlot,
    quickBuildKind: p.quickBuildKind,
    isBlocking: p.isBlocking,
    chargeRatio: Math.min(1, p.chargeTime / HEAVY_CHARGE_THRESHOLD),
    parryBonusActive: p.parryBonusTimer > 0,
    parryFlash: p.parryFlashTimer > 0,
    nearCampfire: p.nearCampfire,
    nearShelter: p.nearShelter,
    nearFurnaceHeat: p.nearFurnaceHeat,
    inSnowZone: p.inSnowZone,
    isFrostbitten: p.isFrostbitten,
    beaconStatus: b.status,
    beaconDefenseTimer: b.defenseTimer,
    beaconDepositedIngots: b.depositedIngots,
    beaconDepositedCrystals: b.depositedCrystals,
    beaconDepositedCores: b.depositedCores,
    beaconRequiredIngots: BEACON_REQUIRED_INGOTS,
    beaconRequiredCrystals: BEACON_REQUIRED_CRYSTALS,
    beaconRequiredCores: BEACON_REQUIRED_CORES,
    beaconDistance:
      state.activeZone === "SURFACE"
        ? Math.round(Math.hypot(p.x - b.x, p.z - b.z))
        : Math.round(
            Math.hypot(
              state.savedSurfacePose.x - b.x,
              state.savedSurfacePose.z - b.z
            )
          ),
    caveDistance:
      state.activeZone === "SURFACE"
        ? Math.round(Math.hypot(p.x - CAVE_ENTRANCE_X, p.z - CAVE_ENTRANCE_Z))
        : 0,
    altarDistance:
      state.activeZone === "SURFACE"
        ? Math.round(Math.hypot(p.x - ALTAR_X, p.z - ALTAR_Z))
        : Math.round(
            Math.hypot(
              state.savedSurfacePose.x - ALTAR_X,
              state.savedSurfacePose.z - ALTAR_Z
            )
          ),
    alphaBossDefeated: state.bossesDefeated.alphaStalker,
    activeBossHud,
    caveBruteAlive: brute !== null,
    caveBruteHp: brute?.hp ?? 0,
    caveBruteMaxHp: brute?.maxHp ?? 0,
    caveBruteArmorBroken: brute?.broken ?? false,
    nearbyStations,
    hurtFlash: p.hurtFlashTimer > 0,
    placementMode: state.placementMode,
    blueprintValid: state.blueprintPreview?.valid ?? false,
    blueprintReason: state.blueprintPreview?.reason ?? null,
    crosshairPrompt: state.crosshairPrompt,
    activeMonstersCount: state.monsters.filter(
      (m) => m.zone === state.activeZone
    ).length,
    activeCampfiresCount: state.structures.filter(
      (s) => s.kind === "CAMPFIRE" && s.fuel > 0
    ).length,
    playerX: p.x,
    playerZ: p.z,
    playerYaw: p.yaw,
  };
}

// ============================================================================
// Crafting, Placement Mode & Instant Aiming Refresh Commands
// ============================================================================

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
  const res = executeCraftCommand(state, recipeId, cameraMode, tpsCamDist);
  if (res.enteredPlacement) {
    refreshAimingState(state, cameraMode, tpsCamDist);
  }
  return { state, events: res.events };
}

function recalcPlayerFoodStatCaps(p: PlayerState): void {
  let bonusHp = 0;
  let bonusStam = 0;
  for (let i = 0; i < p.foodBuffs.length; i++) {
    bonusHp += p.foodBuffs[i].bonusMaxHp;
    bonusStam += p.foodBuffs[i].bonusMaxStamina;
  }
  p.maxHp = MAX_HP + bonusHp;
  p.maxStamina = MAX_STAMINA + bonusStam;
  if (p.hp > p.maxHp) p.hp = p.maxHp;
  if (p.stamina > p.maxStamina) p.stamina = p.maxStamina;
}

function applyFoodBuff(p: PlayerState, kind: FoodBuffKind): void {
  const spec = FOOD_BUFF_SPECS[kind];
  const existingIdx = p.foodBuffs.findIndex((fb) => fb.kind === kind);
  if (existingIdx !== -1) {
    p.foodBuffs[existingIdx] = {
      kind: spec.kind,
      label: spec.label,
      remaining: spec.duration,
      duration: spec.duration,
      bonusMaxHp: spec.bonusMaxHp,
      bonusMaxStamina: spec.bonusMaxStamina,
      hpRegenPerSec: spec.hpRegenPerSec,
    };
  } else {
    if (p.foodBuffs.length >= MAX_FOOD_BUFF_SLOTS) {
      // Replace slot with smallest remaining duration
      let minIdx = 0;
      for (let i = 1; i < p.foodBuffs.length; i++) {
        if (p.foodBuffs[i].remaining < p.foodBuffs[minIdx].remaining) {
          minIdx = i;
        }
      }
      p.foodBuffs.splice(minIdx, 1);
    }
    p.foodBuffs.push({
      kind: spec.kind,
      label: spec.label,
      remaining: spec.duration,
      duration: spec.duration,
      bonusMaxHp: spec.bonusMaxHp,
      bonusMaxStamina: spec.bonusMaxStamina,
      hpRegenPerSec: spec.hpRegenPerSec,
    });
  }
  recalcPlayerFoodStatCaps(p);
}

function canBenefitFromFoodBuff(p: PlayerState, kind: FoodBuffKind): boolean {
  const existing = p.foodBuffs.find((fb) => fb.kind === kind);
  if (!existing) return true;
  return existing.remaining < existing.duration * 0.75;
}

function consumeBestHealingItem(
  state: WorldState,
  events: SurvivalEvent[]
): boolean {
  const p = state.player;
  const needsHp = p.hp < p.maxHp - 0.5;
  const needsWarmth = p.warmth < p.maxWarmth - 5;

  // Valheim Lite: Prioritize cooked foods when player needs HP/Warmth OR an active Food Buff slot!
  if (
    p.cookedMeat > 0 &&
    (needsHp || needsWarmth || canBenefitFromFoodBuff(p, "COOKED_MEAT"))
  ) {
    p.cookedMeat -= 1;
    applyFoodBuff(p, "COOKED_MEAT");
    const prevHp = p.hp;
    const prevW = p.warmth;
    p.hp = Math.min(p.maxHp, p.hp + COOKED_MEAT_HEAL_AMOUNT);
    p.warmth = Math.min(p.maxWarmth, p.warmth + COOKED_MEAT_WARMTH_GAIN);
    events.push({
      type: "EAT_BERRY",
      healed: Math.round(p.hp - prevHp),
      warmthGain: Math.round(p.warmth - prevW),
      itemLabel: "Thịt chín (+45 MaxHP · 240s)",
    });
    return true;
  }
  if (
    p.roastedBerries > 0 &&
    (needsHp || needsWarmth || canBenefitFromFoodBuff(p, "ROASTED_BERRY"))
  ) {
    p.roastedBerries -= 1;
    applyFoodBuff(p, "ROASTED_BERRY");
    const prevHp = p.hp;
    const prevW = p.warmth;
    p.hp = Math.min(p.maxHp, p.hp + ROASTED_BERRY_HEAL_AMOUNT);
    p.warmth = Math.min(p.maxWarmth, p.warmth + ROASTED_BERRY_WARMTH_GAIN);
    events.push({
      type: "EAT_BERRY",
      healed: Math.round(p.hp - prevHp),
      warmthGain: Math.round(p.warmth - prevW),
      itemLabel: "Quả nướng (+28 MaxHP · 210s)",
    });
    return true;
  }
  if (p.bandages > 0 && needsHp) {
    p.bandages -= 1;
    const prevHp = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + BANDAGE_HEAL_AMOUNT);
    events.push({
      type: "EAT_BERRY",
      healed: Math.round(p.hp - prevHp),
      warmthGain: 0,
      itemLabel: "Băng gạc",
    });
    return true;
  }
  if (p.berries > 0 && (needsHp || canBenefitFromFoodBuff(p, "BERRY"))) {
    p.berries -= 1;
    applyFoodBuff(p, "BERRY");
    const prevHp = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + BERRY_HEAL_AMOUNT);
    events.push({
      type: "EAT_BERRY",
      healed: Math.round(p.hp - prevHp),
      warmthGain: 0,
      itemLabel: "Quả mọng (+15 MaxHP · 180s)",
    });
    return true;
  }
  return false;
}

function stepFoodAndRestedBuffs(
  state: WorldState,
  dt: number,
  events: SurvivalEvent[]
): void {
  const p = state.player;

  // 1. Tick active Food Buffs + gentle Valheim passive HP regeneration
  let totalHpRegen = 0;
  let expiredAny = false;
  for (let i = p.foodBuffs.length - 1; i >= 0; i--) {
    const fb = p.foodBuffs[i];
    fb.remaining -= dt;
    if (fb.remaining <= 0) {
      p.foodBuffs.splice(i, 1);
      expiredAny = true;
    } else {
      totalHpRegen += fb.hpRegenPerSec;
    }
  }
  if (expiredAny) {
    recalcPlayerFoodStatCaps(p);
  } else {
    recalcPlayerFoodStatCaps(p);
  }
  if (totalHpRegen > 0 && p.warmth > 0 && p.hp > 0 && p.hp < p.maxHp) {
    p.hp = Math.min(p.maxHp, p.hp + totalHpRegen * dt);
  }

  // 2. Rested Comfort Buff: stand within 5m of lit Campfire + (Shelter OR Workbench) for 5s -> 240s Rested!
  p.restedTimer = Math.max(0, p.restedTimer - dt);
  if (state.activeZone === "SURFACE") {
    let fireWithin5 = false;
    let comfortStationWithin5 = false;
    for (let i = 0; i < state.structures.length; i++) {
      const s = state.structures[i];
      const d = Math.hypot(p.x - s.x, p.z - s.z);
      if (d > RESTED_COMFORT_RADIUS) continue;
      if (s.kind === "CAMPFIRE" && s.fuel > 0) {
        fireWithin5 = true;
      } else if (s.kind === "SHELTER" || s.kind === "WORKBENCH") {
        comfortStationWithin5 = true;
      }
    }

    if (fireWithin5 && comfortStationWithin5) {
      if (p.restedTimer < RESTED_DURATION_SECONDS - 15) {
        p.restedBuildUp = Math.min(
          RESTED_BUILDUP_SECONDS,
          p.restedBuildUp + dt
        );
        if (p.restedBuildUp >= RESTED_BUILDUP_SECONDS) {
          p.restedBuildUp = 0;
          const wasLow = p.restedTimer < RESTED_DURATION_SECONDS * 0.75;
          p.restedTimer = RESTED_DURATION_SECONDS;
          if (wasLow) {
            events.push({
              type: "RESTED_GAINED",
              duration: RESTED_DURATION_SECONDS,
            });
          }
        }
      } else {
        p.restedBuildUp = 0;
      }
    } else {
      p.restedBuildUp = Math.max(0, p.restedBuildUp - dt * 2.0);
    }
  } else {
    p.restedBuildUp = 0;
  }
}

function activateQuickBuildSlot(
  state: WorldState,
  cameraMode: CameraMode,
  tpsCamDist: number
): boolean {
  const p = state.player;
  const order: readonly PlacementKind[] = [
    p.quickBuildKind,
    "FENCE",
    "SPIKE_TRAP",
    "STONE_WALL",
    "CAMPFIRE",
  ];
  for (let i = 0; i < order.length; i++) {
    const k = order[i];
    if (hasEnoughResources(p, RECIPES[k].costs)) {
      state.placementMode = k;
      state.blueprintYaw = Math.atan2(Math.sin(p.yaw), -Math.cos(p.yaw));
      refreshAimingState(state, cameraMode, tpsCamDist);
      return true;
    }
  }
  return false;
}

// ============================================================================
// Day / Night Cycle & Campfire / Shelter / Fur Coat Warmth Sub-Steps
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
    // Daily ore/coal vein slow replenishment across surface & cave on each new dawn!
    for (let i = 0; i < state.ironVeins.length; i++) {
      if (state.ironVeins[i].depleted) {
        state.ironVeins[i].regrowTimer = Math.min(state.ironVeins[i].regrowTimer, 15);
      }
    }
    for (let i = 0; i < state.coalVeins.length; i++) {
      if (state.coalVeins[i].depleted) {
        state.coalVeins[i].regrowTimer = Math.min(state.coalVeins[i].regrowTimer, 15);
      }
    }
    if (state.activeZone === "SURFACE") {
      for (let i = 0; i < state.caveIronVeins.length; i++) {
        if (state.caveIronVeins[i].depleted) {
          state.caveIronVeins[i].depleted = false;
          state.caveIronVeins[i].hp = IRON_VEIN_MAX_HP;
          state.caveIronVeins[i].regrowTimer = 0;
        }
      }
      for (let i = 0; i < state.caveCoalVeins.length; i++) {
        if (state.caveCoalVeins[i].depleted) {
          state.caveCoalVeins[i].depleted = false;
          state.caveCoalVeins[i].hp = COAL_VEIN_MAX_HP;
          state.caveCoalVeins[i].regrowTimer = 0;
        }
      }
    }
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
      state.monsterSpawnTimer = 2.0;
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
  const inCave = state.activeZone === "CAVE";
  let nearLitCampfire = false;
  let nearShelter = false;
  let nearFurnaceHeat = false;

  for (let i = 0; i < state.structures.length; i++) {
    const s = state.structures[i];
    if (s.kind === "CAMPFIRE" && s.fuel > 0) {
      s.fuel = Math.max(0, s.fuel - dt);
      if (
        !inCave &&
        s.fuel > 0 &&
        Math.hypot(p.x - s.x, p.z - s.z) <= CAMPFIRE_WARMTH_RADIUS
      ) {
        nearLitCampfire = true;
      }
    } else if (
      !inCave &&
      s.kind === "FURNACE" &&
      Math.hypot(p.x - s.x, p.z - s.z) <= FURNACE_WARMTH_RADIUS
    ) {
      nearFurnaceHeat = true;
    } else if (
      !inCave &&
      s.kind === "SHELTER" &&
      Math.hypot(p.x - s.x, p.z - s.z) <= SHELTER_WARMTH_RADIUS
    ) {
      nearShelter = true;
    }
  }
  const inSnowZone = !inCave && p.y >= SNOW_LINE_Y;
  const nearHeatSource = nearLitCampfire || nearFurnaceHeat;

  p.nearCampfire = nearLitCampfire;
  p.nearShelter = nearShelter;
  p.nearFurnaceHeat = nearFurnaceHeat;
  p.inSnowZone = inSnowZone;
  p.isFrostbitten = inSnowZone && !nearHeatSource && !p.hasFurCoat;

  const handLightWarmth =
    p.hasTorch && p.torchLit
      ? p.lightGear === "lantern"
        ? WARMTH_LANTERN_REGEN
        : WARMTH_TORCH_REGEN
      : 0;
  const restedWarmthMult =
    p.restedTimer > 0 ? 1 - RESTED_WARMTH_REDUCTION : 1.0;

  if (inCave) {
    // Cool damp subterranean air: gentle chill easily offset by Torch/Lantern or Fur Coat
    let caveChill = 1.15 * restedWarmthMult;
    if (p.hasFurCoat) caveChill *= 1 - FUR_COAT_WARMTH_REDUCTION;
    const netRate = handLightWarmth > 0 ? handLightWarmth * 0.85 - caveChill * 0.35 : -caveChill;
    p.warmth = Math.max(0, Math.min(p.maxWarmth, p.warmth + netRate * dt));
  } else if (nearLitCampfire) {
    p.warmth = Math.min(p.maxWarmth, p.warmth + WARMTH_CAMPFIRE_REGEN * dt);
  } else if (nearFurnaceHeat) {
    p.warmth = Math.min(p.maxWarmth, p.warmth + 12.5 * dt);
  } else if (inSnowZone) {
    // Alpine Frostbite: ~2.2x warmth drain (both day & night!) unless Fur Coat or Campfire/Furnace!
    let baseCold =
      (WARMTH_NIGHT_BASE_DRAIN +
        (state.isNight ? (state.dayNumber - 1) * WARMTH_NIGHT_ESCALATION : 0)) *
      restedWarmthMult;
    if (p.hasFurCoat) {
      // Fur Coat shields from the 2.2x Frostbite penalty and keeps alpine chill mild
      baseCold *= 1 - FUR_COAT_WARMTH_REDUCTION;
    } else {
      baseCold *= WARMTH_FROSTBITE_MULT;
    }
    if (nearShelter) {
      baseCold *= 1 - SHELTER_WARMTH_REDUCTION;
    }
    const netRate =
      handLightWarmth > 0 ? handLightWarmth * 0.65 - baseCold : -baseCold;
    p.warmth = Math.max(0, Math.min(p.maxWarmth, p.warmth + netRate * dt));
  } else if (state.isNight) {
    let nightDrain =
      (WARMTH_NIGHT_BASE_DRAIN + (state.dayNumber - 1) * WARMTH_NIGHT_ESCALATION) *
      restedWarmthMult;
    if (p.hasFurCoat) {
      nightDrain *= 1 - FUR_COAT_WARMTH_REDUCTION;
    }
    if (nearShelter) {
      nightDrain *= 1 - SHELTER_WARMTH_REDUCTION;
    }
    const netRate =
      handLightWarmth > 0
        ? handLightWarmth - nightDrain * 0.52
        : -nightDrain;
    p.warmth = Math.max(0, Math.min(p.maxWarmth, p.warmth + netRate * dt));
  } else {
    const dayWarmth = WARMTH_DAY_REGEN + handLightWarmth;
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

function stepBeaconDefense(
  state: WorldState,
  dt: number,
  events: SurvivalEvent[]
): void {
  const bcn = state.beacon;
  if (bcn.status !== "DEFENDING") return;

  bcn.defenseTimer = Math.max(0, bcn.defenseTimer - dt);
  if (bcn.defenseTimer <= 0) {
    bcn.status = "LIT";
    // Disperse active surface wave threats cleanly on Beacon blast (preserve cave state!)
    for (let i = state.monsters.length - 1; i >= 0; i--) {
      if (state.monsters[i].zone === "SURFACE") {
        state.monsters.splice(i, 1);
      }
    }
    cancelPlacementMode(state);
    state.phase = "VICTORY";
    events.push({
      type: "VICTORY",
      nightsSurvived: state.nightsSurvived,
      monstersSlain: state.monstersSlain,
    });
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

  // Brief ~60ms tactile hitstop freeze on Timed Parry
  if (state.hitstopTimer > 0) {
    state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
    return { state, events };
  }

  const p = state.player;
  p.hurtFlashTimer = Math.max(0, p.hurtFlashTimer - dt);
  p.interactCooldown = Math.max(0, p.interactCooldown - dt);

  // 0. Hotbar Slot Selection (1-6)
  if (input.selectSlot !== null) {
    const prevSlot = p.activeSlot;
    p.activeSlot = input.selectSlot;
    p.chargeTime = 0;
    if (input.selectSlot === 6) {
      activateQuickBuildSlot(state, input.cameraMode, input.tpsCamDist);
    } else if (prevSlot === 6 && state.placementMode !== null) {
      cancelPlacementMode(state);
    }
  }

  // 1. Day / Night Cycle Progression & Survival Record
  stepDayNightCycle(state, dt, events);

  // 2. Instant Primary Actions FIRST (Blueprint placement, Slot 5 Heal, Slot 6 Quick-Build)
  // If Slot 5 has nothing to heal or Slot 6 cannot build, fall through cleanly to melee combat!
  let primaryConsumedByUtility = false;
  if (state.placementMode && input.cancelBlueprint) {
    cancelPlacementMode(state);
  }
  if (input.primaryAction) {
    if (state.placementMode && state.blueprintPreview) {
      placeActiveBlueprint(state, events);
      primaryConsumedByUtility = true;
    } else if (p.activeSlot === 5) {
      primaryConsumedByUtility = consumeBestHealingItem(state, events);
    } else if (p.activeSlot === 6) {
      primaryConsumedByUtility = activateQuickBuildSlot(
        state,
        input.cameraMode,
        input.tpsCamDist
      );
    }
  }

  // 3. Block / Timed Parry Stance & Heavy Attack Charge State Machine
  updateCombatTimersAndStance(
    state,
    primaryConsumedByUtility ? false : input.primaryHeld,
    primaryConsumedByUtility ? false : input.primaryReleased,
    input.secondaryHeld,
    dt,
    events
  );

  // 4. Player Movement, Stamina (45% walk speed while Blocking) & Grounding
  stepPlayerMovement(state, input, dt, events);

  // 5. Food Buffs, Rested Comfort Buff & Warmth System
  stepFoodAndRestedBuffs(state, dt, events);
  stepWarmthAndCampfires(state, dt, events);

  // 6. Quick-Action Keys: Torch/Lantern (F), Best Heal (Q), Blueprint Rotate
  if (input.toggleTorch && p.hasTorch) {
    p.torchLit = !p.torchLit;
    events.push({
      type: "TOGGLE_TORCH",
      lit: p.torchLit,
      isLantern: p.lightGear === "lantern",
    });
  }

  if (input.eatBerry) {
    consumeBestHealingItem(state, events);
  }

  if (state.placementMode && input.rotateBlueprintRad !== 0) {
    state.blueprintYaw += input.rotateBlueprintRad;
  }

  const activePose = computeCameraPose(state, input.cameraMode, input.tpsCamDist);

  state.blueprintPreview = computeBlueprintPreview(
    state,
    activePose,
    input.cameraMode,
    input.tpsCamDist
  );
  state.crosshairPrompt = resolveCrosshairPrompt(state, activePose);

  // 7. Melee Swing Hit Frame (Light / Heavy / Post-Parry Riposte across Axe, Pickaxe, Spear)
  if (p.swingTimer > 0) {
    const elapsedSwing = p.swingDuration - p.swingTimer;
    const hitTime = p.swingIsHeavy ? AXE_HIT_TIME + 0.05 : AXE_HIT_TIME;
    if (!p.swingHitApplied && elapsedSwing >= hitTime) {
      p.swingHitApplied = true;
      resolvePlayerMeleeStrike(state, activePose, events);
    }
    p.swingTimer = Math.max(0, p.swingTimer - dt);
  }

  // 8. Interact Action (`E`: Refuel, Sleep at Shelter, Gather Fiber/Rock/Berry/Drop)
  if (input.interact) {
    resolveInteractAction(state, events);
  }

  // 9. Falling Trees -> Wood Drops, Slow Resource Regrowth (> 12m camp) & Drop Auto-Magnet
  stepFallingTreesAndDrops(state, dt, events);

  // 10. Update Night Forest Stalker & Snow Peak Frost Wolf AI + Spike Traps
  updateMonsters(state, dt, events);

  // 10a. Summit Beacon 45s Defense Countdown -> Victory
  stepBeaconDefense(state, dt, events);

  // 10b. Re-sync blueprint & crosshair prompt after frame actions
  if (state.phase === "PLAYING") {
    const postPose = computeCameraPose(state, input.cameraMode, input.tpsCamDist);
    state.blueprintPreview = computeBlueprintPreview(
      state,
      postPose,
      input.cameraMode,
      input.tpsCamDist
    );
    state.crosshairPrompt = resolveCrosshairPrompt(state, postPose);
  }

  // 11. Check Game Over (only if not just won!)
  if (state.phase === "PLAYING" && p.hp <= 0) {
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
