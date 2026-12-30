import {
  CLEARING_RADIUS,
  INITIAL_BERRY_BUSH_COUNT,
  INITIAL_ROCK_COUNT,
  INITIAL_TREE_COUNT,
  TREE_ARCHETYPES,
  TREE_KIND_ORDER,
  TREE_MAX_HP,
  WORLD_RADIUS,
} from "../constants";
import type { BerryBushNode, RockNode, TreeKind, TreeNode } from "../types";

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
 * blueprint placement, and TPS camera collision.
 * - Gentle Northwest Vietnam pine ridge inside `WORLD_RADIUS` (~0m..3.8m)
 * - Subtle slope downward toward `-Z` overlooking the misty Hanoi valley skyline
 * - Steep cliff drop-off outside `WORLD_RADIUS` forming a natural shore boundary
 */
export function getGroundHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);

  // Rolling organic hills inside the pine ridge
  const hillA = Math.sin(x * 0.055 + 0.4) * Math.cos(z * 0.055 - 0.3) * 1.45;
  const hillB = Math.sin((x + z) * 0.095) * 0.52;
  const hillC = Math.cos(x * 0.14 - z * 0.11) * 0.24;

  // Keep central spawn clearing gently level for clean first camp building
  const clearingBlend = Math.min(1, Math.max(0, (r - 4.5) / 8.0));
  // Slight southern rise so looking north (-Z) frames the distant Hanoi skyline below
  const ridgeTilt = Math.max(-1.6, Math.min(2.2, z * 0.036));
  const baseElevation = (hillA + hillB + hillC) * clearingBlend + ridgeTilt;

  // Natural misty cliff/shoreline slope outside playable WORLD_RADIUS
  if (r > WORLD_RADIUS - 3) {
    const excess = r - (WORLD_RADIUS - 3);
    const drop = Math.min(14, excess * excess * 0.055 + excess * 0.28);
    return baseElevation - drop;
  }

  return baseElevation;
}

export interface GeneratedWorldNodes {
  trees: TreeNode[];
  rocks: RockNode[];
  berryBushes: BerryBushNode[];
}

export function generateWorldNodes(seed: number): GeneratedWorldNodes {
  const rng = createSeededRng(seed);
  const trees: TreeNode[] = [];
  const rocks: RockNode[] = [];
  const berryBushes: BerryBushNode[] = [];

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

  return { trees, rocks, berryBushes };
}
