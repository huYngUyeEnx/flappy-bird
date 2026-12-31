import {
  ALTAR_CLEARING_RADIUS,
  ALTAR_X,
  ALTAR_Z,
  CAVE_ENTRANCE_CLEARING_RADIUS,
  CAVE_ENTRANCE_X,
  CAVE_ENTRANCE_Z,
  CLEARING_RADIUS,
  COAL_VEIN_MAX_HP,
  INITIAL_BERRY_BUSH_COUNT,
  INITIAL_FIBER_COUNT,
  INITIAL_FROST_CRYSTAL_COUNT,
  INITIAL_IRON_VEIN_COUNT,
  INITIAL_ROCK_COUNT,
  INITIAL_SURFACE_COAL_COUNT,
  INITIAL_TREE_COUNT,
  IRON_VEIN_MAX_HP,
  SNOW_LINE_Y,
  SUMMIT_CLEARING_RADIUS,
  SUMMIT_X,
  SUMMIT_Z,
  TREE_ARCHETYPES,
  TREE_KIND_ORDER,
  TREE_MAX_HP,
  WORLD_RADIUS,
} from "../constants";
import type {
  BerryBushNode,
  CoalVeinNode,
  FiberNode,
  FrostCrystalNode,
  IronVeinNode,
  RockNode,
  TreeKind,
  TreeNode,
} from "../types";

/**
 * Deterministic PRNG (Mulberry32) so both offline & future online peers
 * generate the exact same terrain objects and deterministic IDs from `worldSeed`.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Single source of truth for terrain elevation across render, physics,
 * blueprint placement, and TPS camera collision (~108m radius):
 * - Lush rolling Northwest Vietnam forest plateau around spawn (y ~ 0..3.8m)
 * - Smooth climb up the northern slope into the Snow Peak Summit at (SUMMIT_X, SUMMIT_Z)
 *   reaching y ~ 17.5m with a flat alpine altar crest overlooking the glowing Hanoi skyline!
 * - Natural steep coastal/valley cliff outside WORLD_RADIUS
 */
export function getGroundHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // Rolling organic hills inside the lower pine plateau
  const hillA = Math.sin(x * 0.048 + 0.4) * Math.cos(z * 0.048 - 0.3) * 1.45;
  const hillB = Math.sin((x + z) * 0.085) * 0.52;
  const hillC = Math.cos(x * 0.13 - z * 0.11) * 0.24;

  // Keep central spawn clearing gently level for clean first camp building
  const clearingBlend = Math.min(1, Math.max(0, (r - 4.5) / 8.5));
  const ridgeTilt = Math.max(-1.6, Math.min(2.2, z * 0.024));

  // Northern Snow Peak massif centered at (SUMMIT_X, SUMMIT_Z) + eastern ridge shoulder
  const dxS = x - SUMMIT_X;
  const dzS = z - SUMMIT_Z;
  const distSummit = Math.hypot(dxS, dzS);
  const summitGauss =
    17.4 * Math.exp(-(dxS * dxS) / (37 * 37) - (dzS * dzS) / (31 * 31));
  // Secondary snow shoulder extending gently eastward along north rim (frames valley overlook!)
  const dxSh = x - 18;
  const dzSh = z + 74;
  const shoulderGauss =
    10.4 * Math.exp(-(dxSh * dxSh) / (32 * 32) - (dzSh * dzSh) / (24 * 24));
  const alpineRise = summitGauss + shoulderGauss * 0.65;

  // Smooth flat summit plateau around Summit Beacon (distSummit < 8.5m)
  const summitFlatBlend = Math.min(1, Math.max(0, (distSummit - 5.2) / 5.5));
  const hillNoise = (hillA + hillB + hillC) * clearingBlend * summitFlatBlend;
  const peakFlattened =
    distSummit < 9.0
      ? alpineRise * summitFlatBlend + 17.6 * (1 - summitFlatBlend)
      : alpineRise;

  const baseElevation = hillNoise + ridgeTilt * summitFlatBlend + peakFlattened;

  // Natural misty cliff/shoreline slope outside playable WORLD_RADIUS
  if (r > WORLD_RADIUS - 4) {
    const excess = r - (WORLD_RADIUS - 4);
    const drop = Math.min(24, excess * excess * 0.055 + excess * 0.34);
    return baseElevation - drop;
  }

  return baseElevation;
}

export interface GeneratedWorldNodes {
  trees: TreeNode[];
  rocks: RockNode[];
  berryBushes: BerryBushNode[];
  fibers: FiberNode[];
  ironVeins: IronVeinNode[];
  coalVeins: CoalVeinNode[];
  frostCrystals: FrostCrystalNode[];
}

export function generateWorldNodes(seed: number): GeneratedWorldNodes {
  const rng = createSeededRng(seed);
  const trees: TreeNode[] = [];
  const rocks: RockNode[] = [];
  const berryBushes: BerryBushNode[] = [];
  const fibers: FiberNode[] = [];
  const ironVeins: IronVeinNode[] = [];
  const coalVeins: CoalVeinNode[] = [];
  const frostCrystals: FrostCrystalNode[] = [];

  const isFarEnoughFromTrees = (
    x: number,
    z: number,
    candidateRadius: number,
    extraPad: number
  ): boolean => {
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      const pad = (extraPad + TREE_ARCHETYPES[t.kind].minSpacingPad) * 0.5;
      const minDist = candidateRadius + t.trunkRadius + pad;
      if (Math.hypot(x - t.x, z - t.z) < minDist) return false;
    }
    return true;
  };

  const isFarFromTreeTrunksForProp = (
    x: number,
    z: number,
    propClearance: number
  ): boolean => {
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      if (Math.hypot(x - t.x, z - t.z) < t.trunkRadius + propClearance) {
        return false;
      }
    }
    return true;
  };

  const buildTreeNode = (
    kind: TreeKind,
    x: number,
    z: number,
    index: number
  ): TreeNode => {
    const spec = TREE_ARCHETYPES[kind];
    const sizeT = rng();
    const height = spec.minHeight + sizeT * (spec.maxHeight - spec.minHeight);
    const girthT = Math.min(1, Math.max(0, sizeT + (rng() - 0.5) * 0.24));
    const trunkRadius =
      spec.minTrunkRadius + girthT * (spec.maxTrunkRadius - spec.minTrunkRadius);
    const maxHp = Math.max(2, Math.round(TREE_MAX_HP * spec.hpMultiplier));
    const leanX = (rng() - 0.5) * 2 * spec.maxLeanRad;
    const leanZ = (rng() - 0.5) * 2 * spec.maxLeanRad;

    return {
      id: `tree-${String(index).padStart(3, "0")}`,
      instanceIndex: index,
      kind,
      x,
      y: getGroundHeight(x, z),
      z,
      height,
      trunkRadius,
      scale: height / spec.baseHeight,
      yaw: rng() * Math.PI * 2,
      leanX,
      leanZ,
      seedOffset: Math.floor(rng() * 100000),
      hp: maxHp,
      maxHp,
      woodYield: spec.woodYield,
      fallReachFactor: spec.fallReachFactor,
      alive: true,
    };
  };

  // Place 3 guaranteed starter trees right around the clearing edge (10m..13m)
  // mixing 3 distinct accessible silhouettes without placing giants inside the 18m safe ring
  const starterSpecs: ReadonlyArray<{ angle: number; kind: TreeKind }> = [
    { angle: -0.72, kind: "pine_tall" },
    { angle: 0.64, kind: "broadleaf_round" },
    { angle: 2.35, kind: "sapling_short" },
  ];
  const countsByKind: Record<TreeKind, number> = {
    sapling_short: 0,
    pine_tall: 0,
    broadleaf_round: 0,
    oak_wide: 0,
    ancient_giant: 0,
  };
  for (let i = 0; i < starterSpecs.length; i++) {
    const { angle, kind } = starterSpecs[i];
    const dist = 10.6 + rng() * 2.4;
    const x = Math.sin(angle) * dist;
    const z = -Math.cos(angle) * dist;
    trees.push(buildTreeNode(kind, x, z, trees.length));
    countsByKind[kind] += 1;
  }

  // Compute exact deterministic quotas from TREE_ARCHETYPES weights (22% / 32% / 22% / 14% / 10%)
  // and place largest crowns FIRST so ancient giants & wide oaks are never starved by small trees!
  const targetByKind: Record<TreeKind, number> = {
    sapling_short: 0,
    pine_tall: 0,
    broadleaf_round: 0,
    oak_wide: 0,
    ancient_giant: 0,
  };
  let allocated = 0;
  for (let i = TREE_KIND_ORDER.length - 1; i >= 1; i--) {
    const k = TREE_KIND_ORDER[i];
    const q = Math.round(INITIAL_TREE_COUNT * TREE_ARCHETYPES[k].weight);
    targetByKind[k] = q;
    allocated += q;
  }
  targetByKind.sapling_short = Math.max(0, INITIAL_TREE_COUNT - allocated);

  const placementOrder: readonly TreeKind[] = [
    "ancient_giant",
    "oak_wide",
    "broadleaf_round",
    "pine_tall",
    "sapling_short",
  ];

  for (let pIdx = 0; pIdx < placementOrder.length; pIdx++) {
    const kind = placementOrder[pIdx];
    const spec = TREE_ARCHETYPES[kind];
    const goal = targetByKind[kind];
    const minRadius = Math.max(CLEARING_RADIUS + 1.4, spec.minDistFromSpawn);
    const maxRadius = WORLD_RADIUS - (kind === "ancient_giant" ? 5.8 : 4.2);
    const minR2 = minRadius * minRadius;
    const maxR2 = maxRadius * maxRadius;
    const estRadius = (spec.minTrunkRadius + spec.maxTrunkRadius) * 0.5;

    let attempts = 0;
    while (
      countsByKind[kind] < goal &&
      trees.length < INITIAL_TREE_COUNT &&
      attempts < 1200
    ) {
      attempts++;
      const radius = Math.sqrt(minR2 + rng() * (maxR2 - minR2));
      const angle = rng() * Math.PI * 2;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;

      // Keep Summit Beacon, Cave Entrance & Stone Altar clearings open!
      if (Math.hypot(x - SUMMIT_X, z - SUMMIT_Z) < SUMMIT_CLEARING_RADIUS) {
        continue;
      }
      if (
        Math.hypot(x - CAVE_ENTRANCE_X, z - CAVE_ENTRANCE_Z) <
        CAVE_ENTRANCE_CLEARING_RADIUS
      ) {
        continue;
      }
      if (Math.hypot(x - ALTAR_X, z - ALTAR_Z) < ALTAR_CLEARING_RADIUS) {
        continue;
      }

      // On the high snow slopes, favor hardy alpine pines & ancient giants over wide oaks
      const yCand = getGroundHeight(x, z);
      if (
        yCand > SNOW_LINE_Y + 3.5 &&
        (kind === "oak_wide" || kind === "broadleaf_round")
      ) {
        continue;
      }

      // Keep clean scenic sightline corridor north (-Z) from Title camera to Hanoi skyline
      if (z < -5 && Math.abs(x) < 4.8 && Math.abs(z) < 28) continue;
      if (
        (kind === "ancient_giant" || kind === "oak_wide") &&
        z < -6 &&
        Math.abs(x) < 8.5 + Math.max(0, -z - 12) * 0.22
      ) {
        continue;
      }

      if (!isFarEnoughFromTrees(x, z, estRadius, spec.minSpacingPad)) continue;

      trees.push(buildTreeNode(kind, x, z, trees.length));
      countsByKind[kind] += 1;
    }
  }

  // Starter rocks near clearing so player can craft first Campfire within 60s
  const starterRockCoords: ReadonlyArray<[number, number]> = [
    [-5.8, -6.2],
    [6.4, -4.8],
    [3.2, 6.5],
  ];
  for (const [rx, rz] of starterRockCoords) {
    rocks.push({
      id: `rock-${String(rocks.length).padStart(3, "0")}`,
      x: rx,
      y: getGroundHeight(rx, rz),
      z: rz,
      scale: 0.85 + rng() * 0.35,
      yaw: rng() * Math.PI * 2,
      collected: false,
    });
  }

  let rockAttempts = 0;
  while (rocks.length < INITIAL_ROCK_COUNT && rockAttempts < 900) {
    rockAttempts++;
    const angle = rng() * Math.PI * 2;
    const radius = 8 + Math.sqrt(rng()) * (WORLD_RADIUS - 13);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isFarFromTreeTrunksForProp(x, z, 1.75)) continue;

    rocks.push({
      id: `rock-${String(rocks.length).padStart(3, "0")}`,
      x,
      y: getGroundHeight(x, z),
      z,
      scale: 0.72 + rng() * 0.55,
      yaw: rng() * Math.PI * 2,
      collected: false,
    });
  }

  // Starter berry bush near clearing + forest berry bushes
  const starterBushCoords: ReadonlyArray<[number, number]> = [
    [-4.6, -8.5],
    [7.2, -7.8],
  ];
  for (const [bx, bz] of starterBushCoords) {
    berryBushes.push({
      id: `bush-${String(berryBushes.length).padStart(3, "0")}`,
      x: bx,
      y: getGroundHeight(bx, bz),
      z: bz,
      scale: 0.9 + rng() * 0.25,
      yaw: rng() * Math.PI * 2,
      hasBerries: true,
      regrowTimer: 0,
    });
  }

  let bushAttempts = 0;
  while (berryBushes.length < INITIAL_BERRY_BUSH_COUNT && bushAttempts < 800) {
    bushAttempts++;
    const angle = rng() * Math.PI * 2;
    const radius = 9 + Math.sqrt(rng()) * (WORLD_RADIUS - 14);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isFarFromTreeTrunksForProp(x, z, 1.85)) continue;

    berryBushes.push({
      id: `bush-${String(berryBushes.length).padStart(3, "0")}`,
      x,
      y: getGroundHeight(x, z),
      z,
      scale: 0.8 + rng() * 0.35,
      yaw: rng() * Math.PI * 2,
      hasBerries: true,
      regrowTimer: 0,
    });
  }

  // Starter wild Fiber reeds near clearing + forest fibers (used for Torch, Bandage, Spear, Shield)
  const starterFiberCoords: ReadonlyArray<[number, number]> = [
    [-3.4, -7.2],
    [5.4, -6.6],
    [-6.2, 4.4],
  ];
  for (const [fx, fz] of starterFiberCoords) {
    fibers.push({
      id: `fiber-${String(fibers.length).padStart(3, "0")}`,
      x: fx,
      y: getGroundHeight(fx, fz),
      z: fz,
      scale: 0.88 + rng() * 0.32,
      yaw: rng() * Math.PI * 2,
      harvested: false,
      regrowTimer: 0,
    });
  }

  let fiberAttempts = 0;
  while (fibers.length < INITIAL_FIBER_COUNT && fiberAttempts < 900) {
    fiberAttempts++;
    const angle = rng() * Math.PI * 2;
    const radius = 9 + Math.sqrt(rng()) * (WORLD_RADIUS - 14);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isFarFromTreeTrunksForProp(x, z, 1.45)) continue;

    fibers.push({
      id: `fiber-${String(fibers.length).padStart(3, "0")}`,
      x,
      y: getGroundHeight(x, z),
      z,
      scale: 0.8 + rng() * 0.42,
      yaw: rng() * Math.PI * 2,
      harvested: false,
      regrowTimer: 0,
    });
  }

  // Rare Iron Ore Veins (outer highland ring >= 16m; requires Stone/Iron Pickaxe to mine!)
  let veinAttempts = 0;
  while (ironVeins.length < INITIAL_IRON_VEIN_COUNT && veinAttempts < 900) {
    veinAttempts++;
    const angle = rng() * Math.PI * 2;
    const radius = 16 + Math.sqrt(rng()) * (WORLD_RADIUS - 21);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isFarFromTreeTrunksForProp(x, z, 2.2)) continue;

    let tooCloseVein = false;
    for (let i = 0; i < ironVeins.length; i++) {
      if (Math.hypot(x - ironVeins[i].x, z - ironVeins[i].z) < 7.5) {
        tooCloseVein = true;
        break;
      }
    }
    if (tooCloseVein) continue;

    ironVeins.push({
      id: `iron-${String(ironVeins.length).padStart(3, "0")}`,
      x,
      y: getGroundHeight(x, z),
      z,
      scale: 0.92 + rng() * 0.36,
      yaw: rng() * Math.PI * 2,
      hp: IRON_VEIN_MAX_HP,
      maxHp: IRON_VEIN_MAX_HP,
      depleted: false,
      regrowTimer: 0,
    });
  }

  // Glowing Frost Crystal Clusters on the Snow Peak slopes (y >= SNOW_LINE_Y - 0.5)
  let crystalAttempts = 0;
  while (
    frostCrystals.length < INITIAL_FROST_CRYSTAL_COUNT &&
    crystalAttempts < 900
  ) {
    crystalAttempts++;
    const angle = rng() * Math.PI * 2;
    const dist = SUMMIT_CLEARING_RADIUS + 1.5 + rng() * 34;
    const x = SUMMIT_X + Math.cos(angle) * dist;
    const z = SUMMIT_Z + Math.sin(angle) * dist;
    if (Math.hypot(x, z) > WORLD_RADIUS - 7) continue;
    const y = getGroundHeight(x, z);
    if (y < SNOW_LINE_Y - 0.4) continue;
    if (!isFarFromTreeTrunksForProp(x, z, 1.8)) continue;

    let tooClose = false;
    for (let i = 0; i < frostCrystals.length; i++) {
      if (Math.hypot(x - frostCrystals[i].x, z - frostCrystals[i].z) < 5.5) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    frostCrystals.push({
      id: `crystal-${String(frostCrystals.length).padStart(3, "0")}`,
      x,
      y,
      z,
      scale: 0.85 + rng() * 0.42,
      yaw: rng() * Math.PI * 2,
      harvested: false,
      regrowTimer: 0,
    });
  }

  // Surface Coal Veins (rocky mountain slopes & near cave entrance)
  let coalAttempts = 0;
  while (coalVeins.length < INITIAL_SURFACE_COAL_COUNT && coalAttempts < 700) {
    coalAttempts++;
    const angle = rng() * Math.PI * 2;
    const radius = 18 + Math.sqrt(rng()) * (WORLD_RADIUS - 24);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (
      Math.hypot(x - CAVE_ENTRANCE_X, z - CAVE_ENTRANCE_Z) < 5.5 ||
      Math.hypot(x - SUMMIT_X, z - SUMMIT_Z) < SUMMIT_CLEARING_RADIUS
    ) {
      continue;
    }
    if (!isFarFromTreeTrunksForProp(x, z, 2.0)) continue;

    coalVeins.push({
      id: `coal-${String(coalVeins.length).padStart(3, "0")}`,
      x,
      y: getGroundHeight(x, z),
      z,
      scale: 0.88 + rng() * 0.34,
      yaw: rng() * Math.PI * 2,
      hp: COAL_VEIN_MAX_HP,
      maxHp: COAL_VEIN_MAX_HP,
      depleted: false,
      regrowTimer: 0,
    });
  }

  return { trees, rocks, berryBushes, fibers, ironVeins, coalVeins, frostCrystals };
}
