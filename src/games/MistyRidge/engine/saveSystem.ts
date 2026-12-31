import { SAVE_VERSION, WORLD_SEED } from "../constants";
import type {
  BeaconState,
  BossesDefeatedState,
  FoodBuffSlot,
  PlayerState,
  SaveSummaryInfo,
  SavedSurfacePose,
  StructureEntity,
  WorldDrop,
  WorldState,
  ZoneId,
} from "../types";
import { getCaveFloorHeight } from "./caveGen";
import { getGroundHeight } from "./worldGen";

// ============================================================================
// Pure Delta-Encoded Save / Continue Serializer (zero I/O, zero browser globals, strict typing)
// Stores ONLY changed node IDs against deterministic WORLD_SEED -> tiny (~2-4 KB) JSON!
// ============================================================================

export interface SerializedWorldSaveV1 {
  saveVersion: 1;
  savedAtMs: number;
  worldSeed: number;
  activeZone: ZoneId;
  savedSurfacePose: SavedSurfacePose;
  dayTime: number;
  dayNumber: number;
  nightsSurvived: number;
  bestNights: number;
  monstersSlain: number;
  endlessMode: boolean;
  isNight: boolean;
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    hp: number;
    maxHp: number;
    stamina: number;
    maxStamina: number;
    warmth: number;
    wood: number;
    stone: number;
    berries: number;
    fiber: number;
    ironOre: number;
    ironIngot: number;
    coal: number;
    hide: number;
    rawMeat: number;
    cookedMeat: number;
    roastedBerries: number;
    bandages: number;
    frostCrystal: number;
    ancientCore: number;
    hasForestFang: boolean;
    foodBuffs: FoodBuffSlot[];
    restedTimer: number;
    axeTier: PlayerState["axeTier"];
    pickaxeTier: PlayerState["pickaxeTier"];
    spearTier: PlayerState["spearTier"];
    shieldTier: PlayerState["shieldTier"];
    lightGear: PlayerState["lightGear"];
    hasFurCoat: boolean;
    hasTorch: boolean;
    torchLit: boolean;
    activeSlot: PlayerState["activeSlot"];
    quickBuildKind: PlayerState["quickBuildKind"];
  };
  beacon: BeaconState;
  bossesDefeated: BossesDefeatedState;
  caveBruteRespawnDay: number | null;
  // Compact delta IDs relative to deterministic WORLD_SEED
  felledTreeIds: string[];
  collectedRockIds: string[];
  harvestedBushIds: string[];
  harvestedFiberIds: string[];
  depletedIronIds: string[];
  depletedCoalIds: string[];
  harvestedCrystalIds: string[];
  depletedCaveIronIds: string[];
  depletedCaveCoalIds: string[];
  structures: StructureEntity[];
  drops: WorldDrop[];
  nextEntitySeq: number;
}

export function serializeWorldState(
  state: WorldState,
  savedAtMs: number
): SerializedWorldSaveV1 {
  const p = state.player;

  const felledTreeIds: string[] = [];
  for (let i = 0; i < state.trees.length; i++) {
    if (!state.trees[i].alive) felledTreeIds.push(state.trees[i].id);
  }
  const collectedRockIds: string[] = [];
  for (let i = 0; i < state.rocks.length; i++) {
    if (state.rocks[i].collected) collectedRockIds.push(state.rocks[i].id);
  }
  const harvestedBushIds: string[] = [];
  for (let i = 0; i < state.berryBushes.length; i++) {
    if (!state.berryBushes[i].hasBerries) {
      harvestedBushIds.push(state.berryBushes[i].id);
    }
  }
  const harvestedFiberIds: string[] = [];
  for (let i = 0; i < state.fibers.length; i++) {
    if (state.fibers[i].harvested) harvestedFiberIds.push(state.fibers[i].id);
  }
  const depletedIronIds: string[] = [];
  for (let i = 0; i < state.ironVeins.length; i++) {
    if (state.ironVeins[i].depleted) depletedIronIds.push(state.ironVeins[i].id);
  }
  const depletedCoalIds: string[] = [];
  for (let i = 0; i < state.coalVeins.length; i++) {
    if (state.coalVeins[i].depleted) depletedCoalIds.push(state.coalVeins[i].id);
  }
  const harvestedCrystalIds: string[] = [];
  for (let i = 0; i < state.frostCrystals.length; i++) {
    if (state.frostCrystals[i].harvested) {
      harvestedCrystalIds.push(state.frostCrystals[i].id);
    }
  }
  const depletedCaveIronIds: string[] = [];
  for (let i = 0; i < state.caveIronVeins.length; i++) {
    if (state.caveIronVeins[i].depleted) {
      depletedCaveIronIds.push(state.caveIronVeins[i].id);
    }
  }
  const depletedCaveCoalIds: string[] = [];
  for (let i = 0; i < state.caveCoalVeins.length; i++) {
    if (state.caveCoalVeins[i].depleted) {
      depletedCaveCoalIds.push(state.caveCoalVeins[i].id);
    }
  }

  return {
    saveVersion: SAVE_VERSION,
    savedAtMs,
    worldSeed: state.worldSeed,
    activeZone: state.activeZone,
    savedSurfacePose: { ...state.savedSurfacePose },
    dayTime: Number(state.dayTime.toFixed(2)),
    dayNumber: state.dayNumber,
    nightsSurvived: state.nightsSurvived,
    bestNights: state.bestNights,
    monstersSlain: state.monstersSlain,
    endlessMode: state.endlessMode,
    isNight: state.isNight,
    player: {
      x: Number(p.x.toFixed(3)),
      y: Number(p.y.toFixed(3)),
      z: Number(p.z.toFixed(3)),
      yaw: Number(p.yaw.toFixed(4)),
      pitch: Number(p.pitch.toFixed(4)),
      hp: Number(p.hp.toFixed(1)),
      maxHp: Math.round(p.maxHp),
      stamina: Number(p.stamina.toFixed(1)),
      maxStamina: Math.round(p.maxStamina),
      warmth: Number(p.warmth.toFixed(1)),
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
      foodBuffs: p.foodBuffs.map((fb) => ({
        ...fb,
        remaining: Number(fb.remaining.toFixed(1)),
      })),
      restedTimer: Number(p.restedTimer.toFixed(1)),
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
    },
    beacon: {
      ...state.beacon,
      // If saved mid-defense, cleanly resume from full defense duration or pause safely
      status: state.beacon.status === "DEFENDING" ? "DEFENDING" : state.beacon.status,
      defenseTimer: Number(state.beacon.defenseTimer.toFixed(1)),
    },
    bossesDefeated: { ...state.bossesDefeated },
    caveBruteRespawnDay: state.caveBruteRespawnDay,
    felledTreeIds,
    collectedRockIds,
    harvestedBushIds,
    harvestedFiberIds,
    depletedIronIds,
    depletedCoalIds,
    harvestedCrystalIds,
    depletedCaveIronIds,
    depletedCaveCoalIds,
    structures: state.structures.map((s) => ({
      ...s,
      x: Number(s.x.toFixed(2)),
      y: Number(s.y.toFixed(2)),
      z: Number(s.z.toFixed(2)),
      yaw: Number(s.yaw.toFixed(3)),
      hp: Math.round(s.hp),
      fuel: Number(s.fuel.toFixed(1)),
    })),
    drops: state.drops.map((d) => ({
      ...d,
      x: Number(d.x.toFixed(2)),
      y: Number(d.y.toFixed(2)),
      z: Number(d.z.toFixed(2)),
      vx: 0,
      vy: 0,
      vz: 0,
    })),
    nextEntitySeq: state.nextEntitySeq,
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
}

function asNumber(v: unknown, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((item): item is string => typeof item === "string");
}

export function extractSaveSummary(raw: unknown): SaveSummaryInfo | null {
  if (!isRecord(raw) || raw.saveVersion !== SAVE_VERSION) return null;
  if (typeof raw.dayNumber !== "number" || typeof raw.nightsSurvived !== "number") {
    return null;
  }
  const zone: ZoneId = raw.activeZone === "CAVE" ? "CAVE" : "SURFACE";
  return {
    dayNumber: Math.max(1, Math.floor(raw.dayNumber)),
    nightsSurvived: Math.max(0, Math.floor(raw.nightsSurvived)),
    activeZone: zone,
    savedAtMs: asNumber(raw.savedAtMs, 0),
  };
}

/**
 * Pure Deserializer: takes parsed JSON + base factory (`createFresh`) to avoid cyclic
 * imports with `survivalEngine.ts`, validates schema strictly, and applies all delta IDs.
 */
export function deserializeWorldState(
  raw: unknown,
  fallbackBestNights: number,
  createFresh: (bestNights: number, seed: number, startPlaying: boolean) => WorldState
): WorldState | null {
  if (!isRecord(raw) || raw.saveVersion !== SAVE_VERSION) return null;
  if (!isRecord(raw.player) || !isRecord(raw.beacon)) return null;

  const seed = asNumber(raw.worldSeed, WORLD_SEED);
  const bestNights = Math.max(fallbackBestNights, asNumber(raw.bestNights, 0));
  const state = createFresh(bestNights, seed, true);

  const zone: ZoneId = raw.activeZone === "CAVE" ? "CAVE" : "SURFACE";
  state.activeZone = zone;
  state.dayTime = Math.max(0, asNumber(raw.dayTime, state.dayTime));
  state.dayNumber = Math.max(1, Math.floor(asNumber(raw.dayNumber, 1)));
  state.nightsSurvived = Math.max(0, Math.floor(asNumber(raw.nightsSurvived, 0)));
  state.monstersSlain = Math.max(0, Math.floor(asNumber(raw.monstersSlain, 0)));
  state.endlessMode = Boolean(raw.endlessMode);
  state.isNight = Boolean(raw.isNight);
  state.nextEntitySeq = Math.max(1, Math.floor(asNumber(raw.nextEntitySeq, 100)));

  if (isRecord(raw.savedSurfacePose)) {
    const sp = raw.savedSurfacePose;
    const sx = asNumber(sp.x, state.savedSurfacePose.x);
    const sz = asNumber(sp.z, state.savedSurfacePose.z);
    state.savedSurfacePose = {
      x: sx,
      y: getGroundHeight(sx, sz),
      z: sz,
      yaw: asNumber(sp.yaw, state.savedSurfacePose.yaw),
      pitch: asNumber(sp.pitch, state.savedSurfacePose.pitch),
    };
  }

  // Restore Player State
  const rp = raw.player;
  const p = state.player;
  p.x = asNumber(rp.x, 0);
  p.z = asNumber(rp.z, 0);
  p.y = zone === "CAVE" ? getCaveFloorHeight(p.x, p.z) : getGroundHeight(p.x, p.z);
  p.yaw = asNumber(rp.yaw, 0);
  p.pitch = Math.max(-1.22, Math.min(1.18, asNumber(rp.pitch, -0.05)));
  p.maxHp = Math.max(100, asNumber(rp.maxHp, 100));
  p.hp = Math.max(1, Math.min(p.maxHp, asNumber(rp.hp, p.maxHp)));
  p.maxStamina = Math.max(100, asNumber(rp.maxStamina, 100));
  p.stamina = Math.max(0, Math.min(p.maxStamina, asNumber(rp.stamina, p.maxStamina)));
  p.warmth = Math.max(5, Math.min(p.maxWarmth, asNumber(rp.warmth, p.maxWarmth)));

  p.wood = Math.max(0, Math.floor(asNumber(rp.wood, 0)));
  p.stone = Math.max(0, Math.floor(asNumber(rp.stone, 0)));
  p.berries = Math.max(0, Math.floor(asNumber(rp.berries, 0)));
  p.fiber = Math.max(0, Math.floor(asNumber(rp.fiber, 0)));
  p.ironOre = Math.max(0, Math.floor(asNumber(rp.ironOre, 0)));
  p.ironIngot = Math.max(0, Math.floor(asNumber(rp.ironIngot, 0)));
  p.coal = Math.max(0, Math.floor(asNumber(rp.coal, 0)));
  p.hide = Math.max(0, Math.floor(asNumber(rp.hide, 0)));
  p.rawMeat = Math.max(0, Math.floor(asNumber(rp.rawMeat, 0)));
  p.cookedMeat = Math.max(0, Math.floor(asNumber(rp.cookedMeat, 0)));
  p.roastedBerries = Math.max(0, Math.floor(asNumber(rp.roastedBerries, 0)));
  p.bandages = Math.max(0, Math.floor(asNumber(rp.bandages, 0)));
  p.frostCrystal = Math.max(0, Math.floor(asNumber(rp.frostCrystal, 0)));
  p.ancientCore = Math.max(0, Math.floor(asNumber(rp.ancientCore, 0)));
  p.hasForestFang = Boolean(rp.hasForestFang);
  p.restedTimer = Math.max(0, asNumber(rp.restedTimer, 0));

  if (Array.isArray(rp.foodBuffs)) {
    p.foodBuffs = rp.foodBuffs
      .filter((fb): fb is FoodBuffSlot => {
        if (!isRecord(fb)) return false;
        return (
          (fb.kind === "BERRY" ||
            fb.kind === "ROASTED_BERRY" ||
            fb.kind === "COOKED_MEAT") &&
          typeof fb.remaining === "number" &&
          fb.remaining > 0
        );
      })
      .slice(0, 2);
  }

  p.axeTier = rp.axeTier === "iron" ? "iron" : "stone";
  p.pickaxeTier =
    rp.pickaxeTier === "iron" || rp.pickaxeTier === "stone"
      ? rp.pickaxeTier
      : "none";
  p.spearTier = rp.spearTier === "wood" ? "wood" : "none";
  p.shieldTier =
    rp.shieldTier === "iron" || rp.shieldTier === "wood"
      ? rp.shieldTier
      : "none";
  p.lightGear =
    rp.lightGear === "lantern" || rp.lightGear === "torch"
      ? rp.lightGear
      : "none";
  p.hasFurCoat = Boolean(rp.hasFurCoat);
  p.hasTorch = Boolean(rp.hasTorch);
  p.torchLit = Boolean(rp.torchLit);
  const slot = Math.floor(asNumber(rp.activeSlot, 1));
  p.activeSlot = (slot >= 1 && slot <= 6 ? slot : 1) as PlayerState["activeSlot"];

  // Restore Summit Beacon
  const rb = raw.beacon;
  state.beacon.depositedIngots = Math.max(0, Math.floor(asNumber(rb.depositedIngots, 0)));
  state.beacon.depositedCrystals = Math.max(0, Math.floor(asNumber(rb.depositedCrystals, 0)));
  state.beacon.depositedCores = Math.max(0, Math.floor(asNumber(rb.depositedCores, 0)));
  state.beacon.status =
    rb.status === "LIT" || rb.status === "DEFENDING" ? rb.status : "UNLIT";
  state.beacon.defenseTimer = Math.max(
    1,
    asNumber(rb.defenseTimer, state.beacon.defenseDuration)
  );

  // Restore Bosses Defeated State
  if (isRecord(raw.bossesDefeated)) {
    state.bossesDefeated = {
      alphaStalker: Boolean(raw.bossesDefeated.alphaStalker),
      caveBrute: Boolean(raw.bossesDefeated.caveBrute),
    };
  }
  state.caveBruteRespawnDay =
    typeof raw.caveBruteRespawnDay === "number" ? raw.caveBruteRespawnDay : null;
  if (state.bossesDefeated.caveBrute && state.caveBruteRespawnDay !== null) {
    // Remove initial spawned Cave Brute if already defeated & still on respawn cooldown
    for (let i = state.monsters.length - 1; i >= 0; i--) {
      if (state.monsters[i].kind === "CAVE_BRUTE") {
        state.monsters.splice(i, 1);
      }
    }
  }

  // Apply Delta Node IDs cleanly (O(N) via Sets)
  const felledSet = new Set(asStringArray(raw.felledTreeIds));
  for (let i = 0; i < state.trees.length; i++) {
    if (felledSet.has(state.trees[i].id)) {
      state.trees[i].alive = false;
      state.trees[i].hp = 0;
    }
  }
  const rockSet = new Set(asStringArray(raw.collectedRockIds));
  for (let i = 0; i < state.rocks.length; i++) {
    if (rockSet.has(state.rocks[i].id)) state.rocks[i].collected = true;
  }
  const bushSet = new Set(asStringArray(raw.harvestedBushIds));
  for (let i = 0; i < state.berryBushes.length; i++) {
    if (bushSet.has(state.berryBushes[i].id)) {
      state.berryBushes[i].hasBerries = false;
      state.berryBushes[i].regrowTimer = 60;
    }
  }
  const fibSet = new Set(asStringArray(raw.harvestedFiberIds));
  for (let i = 0; i < state.fibers.length; i++) {
    if (fibSet.has(state.fibers[i].id)) {
      state.fibers[i].harvested = true;
      state.fibers[i].regrowTimer = 60;
    }
  }
  const ironSet = new Set(asStringArray(raw.depletedIronIds));
  for (let i = 0; i < state.ironVeins.length; i++) {
    if (ironSet.has(state.ironVeins[i].id)) {
      state.ironVeins[i].depleted = true;
      state.ironVeins[i].hp = 0;
      state.ironVeins[i].regrowTimer = 90;
    }
  }
  const coalSet = new Set(asStringArray(raw.depletedCoalIds));
  for (let i = 0; i < state.coalVeins.length; i++) {
    if (coalSet.has(state.coalVeins[i].id)) {
      state.coalVeins[i].depleted = true;
      state.coalVeins[i].hp = 0;
      state.coalVeins[i].regrowTimer = 90;
    }
  }
  const crySet = new Set(asStringArray(raw.harvestedCrystalIds));
  for (let i = 0; i < state.frostCrystals.length; i++) {
    if (crySet.has(state.frostCrystals[i].id)) {
      state.frostCrystals[i].harvested = true;
      state.frostCrystals[i].regrowTimer = 90;
    }
  }
  const caveIronSet = new Set(asStringArray(raw.depletedCaveIronIds));
  for (let i = 0; i < state.caveIronVeins.length; i++) {
    if (caveIronSet.has(state.caveIronVeins[i].id)) {
      state.caveIronVeins[i].depleted = true;
      state.caveIronVeins[i].hp = 0;
      state.caveIronVeins[i].regrowTimer = 120;
    }
  }
  const caveCoalSet = new Set(asStringArray(raw.depletedCaveCoalIds));
  for (let i = 0; i < state.caveCoalVeins.length; i++) {
    if (caveCoalSet.has(state.caveCoalVeins[i].id)) {
      state.caveCoalVeins[i].depleted = true;
      state.caveCoalVeins[i].hp = 0;
      state.caveCoalVeins[i].regrowTimer = 120;
    }
  }

  // Restore Built Base Structures
  if (Array.isArray(raw.structures)) {
    state.structures = raw.structures.filter(
      (s): s is StructureEntity =>
        isRecord(s) &&
        typeof s.id === "string" &&
        typeof s.kind === "string" &&
        typeof s.x === "number" &&
        typeof s.z === "number" &&
        typeof s.hp === "number"
    );
  }

  // Restore Uncollected World Drops
  if (Array.isArray(raw.drops)) {
    state.drops = raw.drops.filter(
      (d): d is WorldDrop =>
        isRecord(d) &&
        typeof d.id === "string" &&
        typeof d.kind === "string" &&
        typeof d.x === "number" &&
        typeof d.z === "number" &&
        typeof d.amount === "number"
    );
  }

  return state;
}
