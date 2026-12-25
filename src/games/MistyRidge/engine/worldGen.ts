import {
  CLEARING_RADIUS,
  INITIAL_BERRY_BUSH_COUNT,
  INITIAL_ROCK_COUNT,
  INITIAL_TREE_COUNT,
  TREE_MAX_HP,
  WORLD_RADIUS,
} from "../constants";
import type { BerryBushNode, RockNode, TreeNode } from "../types";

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

  const isFarEnoughFromTrees = (x: number, z: number, minDist: number): boolean => {
    for (let i = 0; i < trees.length; i++) {
      if (Math.hypot(x - trees[i].x, z - trees[i].z) < minDist) return false;
    }
    return true;
  };

  // Place 3 guaranteed starter pine trees right around the clearing edge (10m..14m)
  // so the player immediately sees choppable trees within the first 5 seconds!
  const starterAngles = [-0.65, 0.55, 2.35];
  for (let i = 0; i < starterAngles.length; i++) {
    const angle = starterAngles[i];
    const dist = 10.2 + rng() * 2.5;
    const x = Math.sin(angle) * dist;
    const z = -Math.cos(angle) * dist;
    const scale = 0.92 + rng() * 0.28;
    trees.push({
      id: `tree-${String(trees.length).padStart(3, "0")}`,
      instanceIndex: trees.length,
      x,
      y: getGroundHeight(x, z),
      z,
      trunkRadius: 0.34 * scale,
      scale,
      yaw: rng() * Math.PI * 2,
      hp: TREE_MAX_HP,
      maxHp: TREE_MAX_HP,
      alive: true,
    });
  }

  // Distribute remaining pine forest deterministically up to WORLD_RADIUS - 4m
  let attempts = 0;
  while (trees.length < INITIAL_TREE_COUNT && attempts < 2200) {
    attempts++;
    const angle = rng() * Math.PI * 2;
    const radialNorm = Math.sqrt(rng());
    const radius =
      CLEARING_RADIUS + 1.4 + radialNorm * (WORLD_RADIUS - CLEARING_RADIUS - 5.2);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    // Leave a narrow scenic overlook corridor directly north (-Z) toward the skyline
    if (z < -6 && Math.abs(x) < 4.5 && Math.abs(z) < 28) continue;
    if (!isFarEnoughFromTrees(x, z, 3.6)) continue;

    const scale = 0.8 + rng() * 0.55;
    trees.push({
      id: `tree-${String(trees.length).padStart(3, "0")}`,
      instanceIndex: trees.length,
      x,
      y: getGroundHeight(x, z),
      z,
      trunkRadius: 0.34 * scale,
      scale,
      yaw: rng() * Math.PI * 2,
      hp: TREE_MAX_HP,
      maxHp: TREE_MAX_HP,
      alive: true,
    });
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

  attempts = 0;
  while (rocks.length < INITIAL_ROCK_COUNT && attempts < 900) {
    attempts++;
    const angle = rng() * Math.PI * 2;
    const radius = 8 + Math.sqrt(rng()) * (WORLD_RADIUS - 13);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isFarEnoughFromTrees(x, z, 2.0)) continue;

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

  attempts = 0;
  while (berryBushes.length < INITIAL_BERRY_BUSH_COUNT && attempts < 800) {
    attempts++;
    const angle = rng() * Math.PI * 2;
    const radius = 9 + Math.sqrt(rng()) * (WORLD_RADIUS - 14);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (!isFarEnoughFromTrees(x, z, 2.1)) continue;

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
