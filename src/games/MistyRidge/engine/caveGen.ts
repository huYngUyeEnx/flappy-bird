import {
  CAVE_BOSS_X,
  CAVE_BOSS_Z,
  COAL_VEIN_MAX_HP,
  IRON_VEIN_MAX_HP,
} from "../constants";
import type {
  CavePillarNode,
  CoalVeinNode,
  IronVeinNode,
} from "../types";
import { createSeededRng } from "./worldGen";

// ============================================================================
// Pure Zero-Overlap Deep Mine Cave Architecture (0 React / 0 Three.js / 0 DOM)
// Shared 1-to-1 by cave physics, TPS camera clamping, and `scene/caveBuilder.ts`!
// ============================================================================

export interface CaveSlice {
  z: number;
  cx: number;
  halfWidth: number;
  floorY: number;
  ceilHeight: number;
}

export interface CaveCrystalAnchor {
  x: number;
  y: number;
  z: number;
  scale: number;
  yaw: number;
  isLightGuide: boolean;
}

export interface GeneratedCaveData {
  caveIronVeins: IronVeinNode[];
  caveCoalVeins: CoalVeinNode[];
  cavePillars: CavePillarNode[];
  crystalAnchors: CaveCrystalAnchor[];
}

export const CAVE_Z_MIN = -82.5;
export const CAVE_Z_MAX = 7.4;

/**
 * Smooth analytic cave profile along Z from entry alcove (+7.4) -> narrow glowing
 * S-curve corridor -> Chamber 1 (Crystal Vein Antechamber, z=-34) -> bridge tunnel
 * -> Chamber 2 (Great Cavern Boss Arena, z=-66, radius 16.5m).
 * Guaranteeing continuous derivatives makes wall collisions & 3D cavity mesh seamless!
 */
export function evaluateCaveProfileAtZ(z: number): CaveSlice {
  const cz = Math.max(CAVE_Z_MIN, Math.min(CAVE_Z_MAX, z));

  // Centerline meanders smoothly through narrow passage & widens into both chambers
  const entryBlend = Math.exp(-Math.pow((cz - 2.0) / 8.0, 2));
  const c1Blend = Math.exp(-Math.pow((cz + 34.0) / 9.8, 2));
  const c2Blend = Math.exp(-Math.pow((cz - CAVE_BOSS_Z) / 14.5, 2));

  const meander = Math.sin((cz + 4.0) * 0.145) * 3.1;
  const cx =
    meander * (1 - entryBlend * 0.9 - c2Blend * 0.85) +
    -2.2 * c1Blend * 0.55 +
    CAVE_BOSS_X * c2Blend * 0.95;

  // Half-width smoothly balloons at entry alcove, Chamber 1 (~10.8m), and Chamber 2 (~16.2m),
  // while tapering to zero caps cleanly at both ends (`CAVE_Z_MAX` and `CAVE_Z_MIN`).
  let halfWidth = 3.55;
  halfWidth += Math.exp(-Math.pow((cz - 1.2) / 5.4, 2)) * 3.4; // Entry alcove ~6.9m wide
  halfWidth += c1Blend * 7.4; // Chamber 1: ~10.9m half-width
  halfWidth += c2Blend * 12.8; // Chamber 2 (Boss Arena): ~16.3m half-width

  // Smooth semicircular end caps at z = +7.4 and z = -82.5
  const distToFrontEnd = Math.max(0, CAVE_Z_MAX - cz);
  if (distToFrontEnd < 3.6) {
    const t = distToFrontEnd / 3.6;
    halfWidth *= Math.sqrt(Math.max(0.02, 1 - (1 - t) * (1 - t)));
  }
  const distToBackEnd = Math.max(0, cz - CAVE_Z_MIN);
  if (distToBackEnd < 8.5) {
    const t = distToBackEnd / 8.5;
    halfWidth *= Math.sqrt(Math.max(0.02, 1 - (1 - t) * (1 - t)));
  }

  // Floor descends gently from 0.0m at entrance -> -2.2m Chamber 1 -> -3.6m Boss Arena
  const progress = Math.max(0, Math.min(1, (4.0 - cz) / 70.0));
  const floorY =
    -3.6 * (progress * progress * (3 - 2 * progress)) +
    Math.sin(cz * 0.22) * 0.08 * (1 - c2Blend);

  // Vaulted ceiling rises dramatically inside both chambers
  const ceilHeight =
    4.3 +
    entryBlend * 1.4 +
    c1Blend * 4.4 +
    c2Blend * 8.6;

  return { z: cz, cx, halfWidth: Math.max(0.9, halfWidth), floorY, ceilHeight };
}

export function getCaveFloorHeight(x: number, z: number): number {
  const sl = evaluateCaveProfileAtZ(z);
  const dx = Math.abs(x - sl.cx);
  const edgeRatio = Math.min(1.2, dx / Math.max(1.0, sl.halfWidth));
  // Subtle natural concave bowl near rock walls + gentle stone unevenness
  const edgeRise = Math.max(0, edgeRatio - 0.72) * 0.65;
  const micro = Math.sin(x * 0.65 + z * 0.48) * 0.06;
  return sl.floorY + edgeRise + micro;
}

export function getCaveCeilingHeight(x: number, z: number): number {
  const sl = evaluateCaveProfileAtZ(z);
  const dx = Math.abs(x - sl.cx);
  const norm = Math.min(0.98, dx / Math.max(1.0, sl.halfWidth));
  // Elliptical rock arch ceiling vault
  const arch = Math.sqrt(Math.max(0.08, 1 - norm * norm * 0.86));
  return sl.floorY + Math.max(2.35, sl.ceilHeight * arch);
}

/**
 * Signed wall clearance inside the cave: negative = strictly inside, positive = outside wall.
 */
export function sampleCaveWallClearance(x: number, z: number): number {
  const sl = evaluateCaveProfileAtZ(z);
  const dx = Math.abs(x - sl.cx) - sl.halfWidth;
  const dzFront = z - (CAVE_Z_MAX - 0.5);
  const dzBack = (CAVE_Z_MIN + 0.9) - z;
  return Math.max(dx, dzFront, dzBack);
}

/**
 * Clean, deterministic wall + interior rock pillar containment for player & Cave Brute.
 */
export function constrainEntityToCave(
  x: number,
  z: number,
  radius: number,
  pillars: readonly CavePillarNode[]
): [number, number] {
  let nz = Math.max(CAVE_Z_MIN + 1.2 + radius, Math.min(CAVE_Z_MAX - 0.9 - radius, z));
  const sl = evaluateCaveProfileAtZ(nz);
  const maxOffset = Math.max(0.4, sl.halfWidth - radius - 0.45);
  let nx = Math.max(sl.cx - maxOffset, Math.min(sl.cx + maxOffset, x));

  // Push out of cave interior stone pillars
  for (let i = 0; i < pillars.length; i++) {
    const pil = pillars[i];
    const dx = nx - pil.x;
    const dz = nz - pil.z;
    const d = Math.hypot(dx, dz);
    const minD = radius + pil.radius;
    if (d < minD && d > 0.0001) {
      const push = minD - d;
      nx += (dx / d) * push;
      nz += (dz / d) * push;
    }
  }

  // Re-clamp against outer cave rock walls after pillar push
  nz = Math.max(CAVE_Z_MIN + 1.2 + radius, Math.min(CAVE_Z_MAX - 0.9 - radius, nz));
  const sl2 = evaluateCaveProfileAtZ(nz);
  const maxOffset2 = Math.max(0.4, sl2.halfWidth - radius - 0.45);
  nx = Math.max(sl2.cx - maxOffset2, Math.min(sl2.cx + maxOffset2, nx));

  return [nx, nz];
}

/**
 * Deterministically populates Cave Iron Veins, Coal Veins, Structural Stone Pillars,
 * and Glowing Guide Crystals across the corridor & both chambers.
 */
export function generateCaveNodes(seed: number): GeneratedCaveData {
  const rng = createSeededRng(seed ^ 0x43415645);

  // 1. Tactical Stone Pillars in Chamber 1 (2) & Chamber 2 Boss Arena (4)
  const rawPillars: ReadonlyArray<[number, number, number]> = [
    [-6.6, -33.5, 1.15],
    [3.8, -36.2, 1.05],
    [CAVE_BOSS_X - 8.2, CAVE_BOSS_Z + 6.4, 1.35],
    [CAVE_BOSS_X + 8.4, CAVE_BOSS_Z + 5.8, 1.35],
    [CAVE_BOSS_X - 7.8, CAVE_BOSS_Z - 7.2, 1.4],
    [CAVE_BOSS_X + 8.1, CAVE_BOSS_Z - 6.8, 1.4],
  ];

  const cavePillars: CavePillarNode[] = rawPillars.map(([px, pz, r], idx) => {
    const fy = getCaveFloorHeight(px, pz);
    const cy = getCaveCeilingHeight(px, pz);
    return {
      id: `cave-pil-${idx}`,
      x: px,
      y: fy - 0.2,
      z: pz,
      radius: r,
      height: Math.max(4.5, cy - fy + 0.8),
    };
  });

  // 2. Rich Cave Iron Ore Veins (12 nodes concentrated in Chamber 1 + Boss Arena perimeter)
  const ironCoords: ReadonlyArray<[number, number]> = [
    [-7.8, -29.5],
    [-8.6, -36.0],
    [4.4, -31.8],
    [5.2, -39.2],
    [-3.4, -40.5],
    [CAVE_BOSS_X - 11.4, CAVE_BOSS_Z + 3.2],
    [CAVE_BOSS_X + 11.6, CAVE_BOSS_Z + 2.4],
    [CAVE_BOSS_X - 12.2, CAVE_BOSS_Z - 3.6],
    [CAVE_BOSS_X + 11.8, CAVE_BOSS_Z - 4.4],
    [CAVE_BOSS_X - 5.2, CAVE_BOSS_Z - 11.8],
    [CAVE_BOSS_X + 6.0, CAVE_BOSS_Z - 11.4],
    [1.8, -19.5],
  ];
  const caveIronVeins: IronVeinNode[] = ironCoords.map(([vx, vz], idx) => {
    const [cx, cz] = constrainEntityToCave(vx, vz, 1.0, cavePillars);
    return {
      id: `cave-iron-${String(idx).padStart(2, "0")}`,
      x: cx,
      y: getCaveFloorHeight(cx, cz),
      z: cz,
      scale: 0.92 + rng() * 0.3,
      yaw: rng() * Math.PI * 2,
      hp: IRON_VEIN_MAX_HP,
      maxHp: IRON_VEIN_MAX_HP,
      depleted: false,
      regrowTimer: 0,
    };
  });

  // 3. Rich Cave Coal Veins (11 nodes along corridor alcoves, Chamber 1 & Boss Arena walls)
  const coalCoords: ReadonlyArray<[number, number]> = [
    [-3.2, -3.5],
    [2.6, -11.5],
    [-1.4, -24.0],
    [-6.2, -39.5],
    [4.8, -35.0],
    [-4.5, -28.0],
    [CAVE_BOSS_X - 10.6, CAVE_BOSS_Z + 8.5],
    [CAVE_BOSS_X + 10.4, CAVE_BOSS_Z + 8.2],
    [CAVE_BOSS_X - 11.2, CAVE_BOSS_Z - 8.6],
    [CAVE_BOSS_X + 11.4, CAVE_BOSS_Z - 8.2],
    [CAVE_BOSS_X + 0.4, CAVE_BOSS_Z - 13.0],
  ];
  const caveCoalVeins: CoalVeinNode[] = coalCoords.map(([vx, vz], idx) => {
    const [cx, cz] = constrainEntityToCave(vx, vz, 0.95, cavePillars);
    return {
      id: `cave-coal-${String(idx).padStart(2, "0")}`,
      x: cx,
      y: getCaveFloorHeight(cx, cz),
      z: cz,
      scale: 0.9 + rng() * 0.32,
      yaw: rng() * Math.PI * 2,
      hp: COAL_VEIN_MAX_HP,
      maxHp: COAL_VEIN_MAX_HP,
      depleted: false,
      regrowTimer: 0,
    };
  });

  // 4. Luminous Blue-Teal Guide Crystals & Glowing Moss Anchors (corridor trail + chamber mood)
  const crystalAnchors: CaveCrystalAnchor[] = [];
  for (let z = 3; z >= -76; z -= 4.2) {
    const sl = evaluateCaveProfileAtZ(z);
    const side = Math.round(z) % 2 === 0 ? 1 : -1;
    const wallX = sl.cx + side * (sl.halfWidth - 0.85);
    const isMajorGuide =
      Math.abs(z - 1) < 3 ||
      Math.abs(z + 12) < 2.5 ||
      Math.abs(z + 24) < 2.5 ||
      Math.abs(z + 34) < 2.5 ||
      Math.abs(z + 48) < 2.5 ||
      Math.abs(z - CAVE_BOSS_Z) < 3.0;
    crystalAnchors.push({
      x: wallX,
      y: getCaveFloorHeight(wallX, z),
      z,
      scale: isMajorGuide ? 1.18 + rng() * 0.38 : 0.72 + rng() * 0.4,
      yaw: rng() * Math.PI * 2,
      isLightGuide: isMajorGuide,
    });
  }
  // Extra dramatic glowing crystal clusters flanking the Great Cavern Boss Arena
  const bossRingAngles = [0.4, 1.4, 2.3, 3.6, 4.7, 5.7];
  for (const ang of bossRingAngles) {
    const rx = CAVE_BOSS_X + Math.cos(ang) * 14.4;
    const rz = CAVE_BOSS_Z + Math.sin(ang) * 13.8;
    const [cx, cz] = constrainEntityToCave(rx, rz, 0.8, cavePillars);
    crystalAnchors.push({
      x: cx,
      y: getCaveFloorHeight(cx, cz),
      z: cz,
      scale: 1.32 + rng() * 0.45,
      yaw: rng() * Math.PI * 2,
      isLightGuide: true,
    });
  }

  return { caveIronVeins, caveCoalVeins, cavePillars, crystalAnchors };
}

