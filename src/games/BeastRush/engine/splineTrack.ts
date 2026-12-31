import {
  BIOME_CHASM_END,
  BIOME_FOREST_END,
  BIOME_SAKURA_END,
  RACE_SEED,
  TRACK_LENGTH,
  TRACK_SAMPLE_STEP,
} from "../constants";
import type {
  BiomeId,
  BoostRing,
  EnergyOrb,
  ObstacleKind,
  SplineSample,
  TrackData,
  TrackGap,
  TrackObstacle,
} from "../types";

// ============================================================================
// Pure Deterministic 3D Spline Track & Course Generator (0 Three / 0 DOM / seeded PRNG only)
// Coordinate convention:
//   +s advances smoothly along the spline centerline (mostly along -Z with sweeping X curves)
//   u in [-6.5, +6.5] shifts left (-u) / right (+u) along the horizontal right basis R
//   y is elevation above the local road surface (or absolute drop below deck in chasm gaps)
// ============================================================================

export function nextPrng(state: { value: number }): number {
  let t = (state.value += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function getBiomeAtS(s: number): BiomeId {
  if (s < BIOME_FOREST_END) return "FOREST_HILLS";
  if (s < BIOME_CHASM_END) return "CHASM_JUMP";
  if (s < BIOME_SAKURA_END) return "SAKURA_TUNNEL";
  return "OCEAN_BRIDGE";
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / Math.max(0.0001, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Analytic smooth centerline curvature & elevation profile over 2,600m:
 *  - 0..650m   : Rolling verdant forest hills with gentle S-bends
 *  - 650..950m : Elevated rocky ridge with 2 exhilarating chasm jump spans
 *  - 950..1750m: Sweeping downhill Sakura blossom tunnel heading toward the coast
 *  - 1750..2600m: Grand coastal arch bridge sweeping over turquoise ocean to Finish
 */
function evaluateHeadingRad(s: number): number {
  // Heading angle around Y (0 = straight along -Z, positive bends toward +X)
  const forestS =
    Math.sin(s * 0.0085) * 0.32 + Math.sin(s * 0.0038 + 0.6) * 0.16;
  const chasmStraight = smoothstep(635, 675, s) * (1 - smoothstep(915, 965, s));
  const sakuraSweep =
    smoothstep(940, 1020, s) *
    (1 - smoothstep(1710, 1780, s)) *
    (Math.sin((s - 950) * 0.0072) * 0.42 - 0.12);
  const bridgeArc =
    smoothstep(1740, 1840, s) * (Math.sin((s - 1750) * 0.0044) * 0.24 + 0.08);
  return forestS * (1 - chasmStraight * 0.85) + sakuraSweep + bridgeArc;
}

function evaluateElevation(s: number): number {
  // Forest hills climb gently from y=14m up to y=26m at the rocky chasm plateau
  const baseForest =
    14.0 +
    Math.sin(s * 0.011) * 2.8 +
    smoothstep(220, 660, s) * 11.5;

  // Sakura tunnel glides gracefully down from y=25.5m toward coastal bridge height ~12m
  const sakuraDescent = smoothstep(950, 1750, s) * -13.5;

  // Ocean bridge rises in a classic suspension arch peaking around s=2180m (+5.5m)
  const bridgeT = smoothstep(1750, 2600, s);
  const bridgeArch =
    Math.sin(bridgeT * Math.PI) * 5.8 * smoothstep(1740, 1810, s);

  const minorUndulation =
    (1 - smoothstep(1720, 1800, s)) * Math.sin(s * 0.019 + 1.1) * 1.15;

  return baseForest + sakuraDescent + bridgeArch + minorUndulation;
}

export function buildTrackData(seed = RACE_SEED): TrackData {
  const step = TRACK_SAMPLE_STEP;
  const count = Math.floor(TRACK_LENGTH / step) + 1;
  const rawPos: Array<{ s: number; x: number; y: number; z: number }> = [];

  let x = 0;
  let z = 0;
  for (let i = 0; i < count; i++) {
    const s = i * step;
    const y = evaluateElevation(s);
    rawPos.push({ s, x, y, z });
    const hMid = evaluateHeadingRad(s + step * 0.5);
    x += Math.sin(hMid) * step;
    z -= Math.cos(hMid) * step;
  }

  const samples: SplineSample[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const prev = rawPos[Math.max(0, i - 1)];
    const curr = rawPos[i];
    const next = rawPos[Math.min(count - 1, i + 1)];

    let tx = next.x - prev.x;
    let ty = next.y - prev.y;
    let tz = next.z - prev.z;
    const tLen = Math.hypot(tx, ty, tz) || 1;
    tx /= tLen;
    ty /= tLen;
    tz /= tLen;

    // Right vector = normalize(cross(T, WorldUp(0,1,0))) = (-tz, 0, tx) normalized
    let rx = -tz;
    let rz = tx;
    const rLen = Math.hypot(rx, rz) || 1;
    rx /= rLen;
    rz /= rLen;

    // Up vector = cross(R, T) so frame is strictly orthonormal right-handed
    const ux = -rz * ty;
    const uy = rz * tx - rx * tz;
    const uz = rx * ty;
    const uLen = Math.hypot(ux, uy, uz) || 1;

    const hPrev = evaluateHeadingRad(Math.max(0, curr.s - step));
    const hNext = evaluateHeadingRad(Math.min(TRACK_LENGTH, curr.s + step));
    const curvature = (hNext - hPrev) / (step * 2);

    samples[i] = {
      s: curr.s,
      x: curr.x,
      y: curr.y,
      z: curr.z,
      tx,
      ty,
      tz,
      rx,
      ry: 0,
      rz,
      ux: ux / uLen,
      uy: uy / uLen,
      uz: uz / uLen,
      curvature,
      biome: getBiomeAtS(curr.s),
    };
  }

  // 2 exhilarating Chasm Jumps in Zone 2 (650m - 950m) with generous launch ramps
  const gaps: TrackGap[] = [
    {
      id: "chasm_1",
      rampStartS: 682,
      rampEndS: 716,
      gapStartS: 716,
      gapEndS: 750,
      rampHeight: 3.1,
      launchVy: 13.4,
      recoverS: 690,
    },
    {
      id: "chasm_2",
      rampStartS: 822,
      rampEndS: 856,
      gapStartS: 856,
      gapEndS: 894,
      rampHeight: 3.6,
      launchVy: 14.6,
      recoverS: 830,
    },
  ];

  const rng = { value: seed ^ 0x51a7c3 };
  const orbs: EnergyOrb[] = [];
  const rings: BoostRing[] = [];
  const obstacles: TrackObstacle[] = [];

  const isNearGap = (s: number, pad = 22): boolean => {
    for (let i = 0; i < gaps.length; i++) {
      if (s >= gaps[i].rampStartS - pad && s <= gaps[i].gapEndS + pad) {
        return true;
      }
    }
    return false;
  };

  // --- A. Golden Boost Rings (iconic dense chain in Sakura Tunnel + highlights across all biomes) ---
  const ringLocations: Array<{ s: number; u: number; yOffset: number; radius: number }> = [
    // Forest Hills intro rings
    { s: 190, u: -1.8, yOffset: 1.75, radius: 2.35 },
    { s: 380, u: 2.1, yOffset: 1.75, radius: 2.35 },
    { s: 560, u: 0.0, yOffset: 1.75, radius: 2.4 },
    // Mid-air apex rings over the 2 Chasm Jumps!
    { s: 733, u: 0.0, yOffset: 4.5, radius: 2.85 },
    { s: 875, u: 0.0, yOffset: 5.1, radius: 2.85 },
    // Sakura Tunnel (950m - 1750m): exhilarating rhythmic chain of Golden Speed Rings!
    { s: 1005, u: 0.0, yOffset: 1.85, radius: 2.55 },
    { s: 1075, u: -2.4, yOffset: 1.85, radius: 2.5 },
    { s: 1145, u: 0.0, yOffset: 1.85, radius: 2.5 },
    { s: 1215, u: 2.5, yOffset: 1.85, radius: 2.5 },
    { s: 1285, u: 0.0, yOffset: 1.85, radius: 2.5 },
    { s: 1355, u: -2.5, yOffset: 1.85, radius: 2.5 },
    { s: 1425, u: 2.2, yOffset: 1.85, radius: 2.5 },
    { s: 1495, u: 0.0, yOffset: 1.85, radius: 2.55 },
    { s: 1565, u: -2.1, yOffset: 1.85, radius: 2.5 },
    { s: 1635, u: 2.0, yOffset: 1.85, radius: 2.5 },
    { s: 1705, u: 0.0, yOffset: 1.85, radius: 2.6 },
    // Ocean Bridge finale rings
    { s: 1860, u: -2.3, yOffset: 1.85, radius: 2.5 },
    { s: 2010, u: 2.3, yOffset: 1.85, radius: 2.5 },
    { s: 2170, u: 0.0, yOffset: 1.9, radius: 2.65 },
    { s: 2330, u: -2.0, yOffset: 1.85, radius: 2.5 },
    { s: 2470, u: 0.0, yOffset: 1.9, radius: 2.7 },
  ];

  for (let i = 0; i < ringLocations.length; i++) {
    const rl = ringLocations[i];
    rings.push({
      id: `ring_${i}`,
      s: rl.s,
      u: rl.u,
      yOffset: rl.yOffset,
      radius: rl.radius,
      biome: getBiomeAtS(rl.s),
      triggeredMask: 0,
    });
  }

  // --- B. Energy Orbs (clusters of 3 along ideal racing lines & ramp jump arcs) ---
  let orbIdx = 0;
  for (let clusterS = 75; clusterS < TRACK_LENGTH - 95; clusterS += 68) {
    if (isNearGap(clusterS, 14)) continue;
    const lanePick = Math.floor(nextPrng(rng) * 3) - 1; // -1, 0, +1
    const baseU = lanePick * 3.1;
    for (let k = 0; k < 3; k++) {
      const os = clusterS + k * 9.5;
      if (isNearGap(os, 6) || os > TRACK_LENGTH - 70) continue;
      orbs.push({
        id: `orb_${orbIdx++}`,
        s: os,
        u: baseU,
        yOffset: 1.15,
        biome: getBiomeAtS(os),
        collectedMask: 0,
      });
    }
  }
  // Bonus mid-air arc orbs over both chasm jumps
  for (const gap of gaps) {
    const midS = (gap.gapStartS + gap.gapEndS) * 0.5;
    for (let k = -1; k <= 1; k++) {
      const os = midS + k * 8.5;
      const arcH = gap.rampHeight + 1.85 - Math.abs(k) * 0.55;
      orbs.push({
        id: `orb_${orbIdx++}`,
        s: os,
        u: 0,
        yOffset: arcH,
        biome: "CHASM_JUMP",
        collectedMask: 0,
      });
    }
  }

  // --- C. Readable Obstacles (boulders, fallen logs, coastal barriers — never blocking all lanes) ---
  const ringConflict = (s: number, u: number): boolean => {
    for (let i = 0; i < rings.length; i++) {
      if (Math.abs(rings[i].s - s) < 18 && Math.abs(rings[i].u - u) < 3.4) {
        return true;
      }
    }
    return false;
  };

  let obsIdx = 0;
  for (let s = 145; s < TRACK_LENGTH - 110; s += 56) {
    if (isNearGap(s, 28)) continue;
    const biome = getBiomeAtS(s);
    const kind: ObstacleKind =
      biome === "FOREST_HILLS"
        ? nextPrng(rng) < 0.52
          ? "LOG"
          : "BOULDER"
        : biome === "CHASM_JUMP"
          ? "BOULDER"
          : biome === "SAKURA_TUNNEL"
            ? nextPrng(rng) < 0.5
              ? "BOULDER"
              : "LOG"
            : "BARRIER";

    const lanes = [-3.6, 0, 3.6];
    const laneA = lanes[Math.floor(nextPrng(rng) * lanes.length)];
    const uA = laneA + (nextPrng(rng) - 0.5) * 0.8;

    if (!ringConflict(s, uA)) {
      obstacles.push({
        id: `obs_${obsIdx++}`,
        s,
        u: uA,
        width: kind === "LOG" ? 3.2 : kind === "BARRIER" ? 3.0 : 2.35,
        height: kind === "LOG" ? 1.05 : kind === "BARRIER" ? 1.35 : 1.7,
        length: kind === "LOG" ? 1.35 : 2.1,
        kind,
        biome,
        smashedMask: 0,
      });
    }

    // Occasionally pair a second obstacle on another lane in later zones (always leaves >= 1 wide lane open!)
    if (s > 460 && nextPrng(rng) < 0.38) {
      const otherLanes = lanes.filter((l) => Math.abs(l - laneA) > 2.5);
      const laneB = otherLanes[Math.floor(nextPrng(rng) * otherLanes.length)];
      if (!ringConflict(s + 4, laneB)) {
        obstacles.push({
          id: `obs_${obsIdx++}`,
          s: s + 4,
          u: laneB,
          width: kind === "BARRIER" ? 2.8 : 2.25,
          height: kind === "LOG" ? 1.05 : 1.55,
          length: 1.9,
          kind,
          biome,
          smashedMask: 0,
        });
      }
    }
  }

  return {
    length: TRACK_LENGTH,
    sampleStep: step,
    samples,
    gaps,
    obstacles,
    orbs,
    rings,
  };
}

/**
 * O(1) linear-interpolated lookup along the pre-baked spline LUT.
 * Writes directly into an optional `out` object to enable zero-allocation hot loops!
 */
export function sampleTrackAt(
  track: TrackData,
  rawS: number,
  out?: SplineSample
): SplineSample {
  const s = Math.max(0, Math.min(track.length, rawS));
  const fIdx = s / track.sampleStep;
  const i0 = Math.min(track.samples.length - 2, Math.floor(fIdx));
  const i1 = i0 + 1;
  const t = Math.max(0, Math.min(1, fIdx - i0));
  const a = track.samples[i0];
  const b = track.samples[i1];

  const tx = a.tx + (b.tx - a.tx) * t;
  const ty = a.ty + (b.ty - a.ty) * t;
  const tz = a.tz + (b.tz - a.tz) * t;
  const tLen = Math.hypot(tx, ty, tz) || 1;

  const rx = a.rx + (b.rx - a.rx) * t;
  const rz = a.rz + (b.rz - a.rz) * t;
  const rLen = Math.hypot(rx, rz) || 1;

  const ux = a.ux + (b.ux - a.ux) * t;
  const uy = a.uy + (b.uy - a.uy) * t;
  const uz = a.uz + (b.uz - a.uz) * t;
  const uLen = Math.hypot(ux, uy, uz) || 1;

  const target: SplineSample = out ?? {
    s: 0,
    x: 0,
    y: 0,
    z: 0,
    tx: 0,
    ty: 0,
    tz: -1,
    rx: 1,
    ry: 0,
    rz: 0,
    ux: 0,
    uy: 1,
    uz: 0,
    curvature: 0,
    biome: "FOREST_HILLS",
  };

  target.s = s;
  target.x = a.x + (b.x - a.x) * t;
  target.y = a.y + (b.y - a.y) * t;
  target.z = a.z + (b.z - a.z) * t;
  target.tx = tx / tLen;
  target.ty = ty / tLen;
  target.tz = tz / tLen;
  target.rx = rx / rLen;
  target.ry = 0;
  target.rz = rz / rLen;
  target.ux = ux / uLen;
  target.uy = uy / uLen;
  target.uz = uz / uLen;
  target.curvature = a.curvature + (b.curvature - a.curvature) * t;
  target.biome = getBiomeAtS(s);
  return target;
}

/**
 * Evaluates local road surface offset relative to spline centerline `y = 0`:
 *  - Returns `null` when `s` is over an open Chasm Gap (no road floor beneath!)
 *  - Returns positive ramp elevation `> 0` on a launch ramp leading into a gap
 *  - Returns `0` on normal road deck
 */
export function getSurfaceHeightAtS(
  track: TrackData,
  s: number
): { floorY: number | null; rampSlope: number; activeGap: TrackGap | null } {
  for (let i = 0; i < track.gaps.length; i++) {
    const g = track.gaps[i];
    if (s >= g.gapStartS && s <= g.gapEndS) {
      return { floorY: null, rampSlope: 0, activeGap: g };
    }
    if (s >= g.rampStartS && s < g.rampEndS) {
      const span = Math.max(0.1, g.rampEndS - g.rampStartS);
      const t = (s - g.rampStartS) / span;
      // Smooth concave ski-jump ramp curve
      const floorY = g.rampHeight * t * t;
      const rampSlope = (2 * g.rampHeight * t) / span;
      return { floorY, rampSlope, activeGap: g };
    }
  }
  return { floorY: 0, rampSlope: 0, activeGap: null };
}
