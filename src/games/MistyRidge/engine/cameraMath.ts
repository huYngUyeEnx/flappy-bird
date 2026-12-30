import {
  PLAYER_EYE_HEIGHT,
  TPS_CONVERGENCE_DIST,
  TPS_DESIRED_DIST,
  TPS_HEIGHT_OFFSET,
  TPS_SHOULDER_OFFSET,
} from "../constants";
import type { CameraMode, FallingTreeAnim, WorldState } from "../types";
import {
  getCaveCeilingHeight,
  getCaveFloorHeight,
  sampleCaveWallClearance,
} from "./caveGen";
import { getGroundHeight } from "./worldGen";

export interface CameraPose {
  camX: number;
  camY: number;
  camZ: number;
  lookAtX: number;
  lookAtY: number;
  lookAtZ: number;
  aimDirX: number;
  aimDirY: number;
  aimDirZ: number;
}

export interface FallingTreeFootprint {
  tiltAngle: number;
  startX: number;
  startZ: number;
  endX: number;
  endZ: number;
  radius: number;
}

/**
 * Pure look vector from player yaw/pitch (yaw = 0 faces -Z toward Hanoi skyline).
 */
export function getLookVector(yaw: number, pitch: number): [number, number, number] {
  const cosP = Math.cos(pitch);
  return [Math.sin(yaw) * cosP, Math.sin(pitch), -Math.cos(yaw) * cosP];
}

/**
 * Shared math for a falling tree's tilt progress and ground footprint segment.
 * Used identically by physics collision, blueprint validation, TPS camera avoidance, and 3D rendering.
 */
export function getFallingTreeFootprint(ft: FallingTreeAnim): FallingTreeFootprint {
  const p = Math.min(1, Math.max(0, ft.timer / ft.duration));
  const tiltAngle = p * p * (Math.PI * 0.48);
  const horizReach = Math.sin(tiltAngle) * ft.height * ft.fallReachFactor;
  return {
    tiltAngle,
    startX: ft.x,
    startZ: ft.z,
    endX: ft.x + ft.fallDirX * horizReach,
    endZ: ft.z + ft.fallDirZ * horizReach,
    radius: ft.trunkRadius,
  };
}

/**
 * Closest point on 2D segment AB to point P, plus squared distance.
 */
export function closestPointOnSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number
): { cx: number; cz: number; distSq: number } {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  let t = 0;
  if (abLenSq > 0.000001) {
    t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / abLenSq));
  }
  const cx = ax + abx * t;
  const cz = az + abz * t;
  const dx = px - cx;
  const dz = pz - cz;
  return { cx, cz, distSq: dx * dx + dz * dz };
}

/**
 * Pure TPS camera distance check against terrain height, live trees, falling trees, and fences.
 */
export function computeTpsSafeDistance(state: WorldState): number {
  const p = state.player;
  const [lookX, lookY, lookZ] = getLookVector(p.yaw, p.pitch);
  const pivotX = p.x;
  const pivotY = p.y + PLAYER_EYE_HEIGHT;
  const pivotZ = p.z;
  const rightX = Math.cos(p.yaw);
  const rightZ = Math.sin(p.yaw);

  let safeDist = TPS_DESIRED_DIST;
  const samples = 8;
  const inCave = state.activeZone === "CAVE";

  for (let step = 1; step <= samples; step++) {
    const frac = step / samples;
    const d = TPS_DESIRED_DIST * frac;
    const sx = pivotX + rightX * TPS_SHOULDER_OFFSET * frac - lookX * d;
    const sy = pivotY - lookY * d + TPS_HEIGHT_OFFSET * frac;
    const sz = pivotZ + rightZ * TPS_SHOULDER_OFFSET * frac - lookZ * d;

    if (inCave) {
      const floorClear = getCaveFloorHeight(sx, sz) + 0.36;
      const ceilClear = getCaveCeilingHeight(sx, sz) - 0.42;
      const wallClear = sampleCaveWallClearance(sx, sz);
      if (sy < floorClear || sy > ceilClear || wallClear > -0.42) {
        safeDist = Math.min(safeDist, Math.max(1.15, d - 0.4));
        break;
      }
      let pillarBlocked = false;
      for (let pIdx = 0; pIdx < state.cavePillars.length; pIdx++) {
        const pil = state.cavePillars[pIdx];
        if (Math.hypot(sx - pil.x, sz - pil.z) < pil.radius + 0.42) {
          pillarBlocked = true;
          break;
        }
      }
      if (pillarBlocked) {
        safeDist = Math.min(safeDist, Math.max(1.15, d - 0.4));
        break;
      }
      continue;
    }

    const groundClear = getGroundHeight(sx, sz) + 0.38;
    if (sy < groundClear) {
      safeDist = Math.min(safeDist, Math.max(1.2, d - 0.35));
      break;
    }

    let blocked = false;
    for (let tIdx = 0; tIdx < state.trees.length; tIdx++) {
      const tr = state.trees[tIdx];
      if (!tr.alive) continue;
      if (
        sy <= tr.y + tr.height * 0.92 &&
        Math.hypot(sx - tr.x, sz - tr.z) < tr.trunkRadius + 0.48
      ) {
        blocked = true;
        break;
      }
    }

    if (!blocked) {
      for (let fIdx = 0; fIdx < state.fallingTrees.length; fIdx++) {
        const fp = getFallingTreeFootprint(state.fallingTrees[fIdx]);
        const seg = closestPointOnSegment2D(
          sx,
          sz,
          fp.startX,
          fp.startZ,
          fp.endX,
          fp.endZ
        );
        const minR = fp.radius + 0.42;
        if (seg.distSq < minR * minR) {
          blocked = true;
          break;
        }
      }
    }

    if (!blocked) {
      for (let sIdx = 0; sIdx < state.structures.length; sIdx++) {
        const st = state.structures[sIdx];
        if (
          (st.kind === "FENCE" ||
            st.kind === "STONE_WALL" ||
            st.kind === "SHELTER") &&
          Math.hypot(sx - st.x, sz - st.z) < 1.15
        ) {
          blocked = true;
          break;
        }
      }
    }

    if (blocked) {
      safeDist = Math.min(safeDist, Math.max(1.25, d - 0.4));
      break;
    }
  }

  return safeDist;
}

/**
 * Exponential smoothing for local client TPS camera distance (keeps view state out of WorldState).
 */
export function smoothTpsCameraDistance(
  currentDist: number,
  targetDist: number,
  dt: number
): number {
  const alpha = 1 - Math.exp(-12 * dt);
  return currentDist + (targetDist - currentDist) * alpha;
}

/**
 * Single source of truth for camera origin, look-at target, and screen-center crosshair ray
 * in both FPS and TPS modes. Keeps Three.js camera and engine raycast 100% aligned when toggling V.
 */
export function computeCameraPose(
  state: WorldState,
  cameraMode: CameraMode,
  tpsDist: number
): CameraPose {
  const p = state.player;
  const [lookX, lookY, lookZ] = getLookVector(p.yaw, p.pitch);
  const eyeY = p.y + PLAYER_EYE_HEIGHT;

  if (cameraMode === "FPS") {
    return {
      camX: p.x,
      camY: eyeY,
      camZ: p.z,
      lookAtX: p.x + lookX * 16,
      lookAtY: eyeY + lookY * 16,
      lookAtZ: p.z + lookZ * 16,
      aimDirX: lookX,
      aimDirY: lookY,
      aimDirZ: lookZ,
    };
  }

  const clampedDist = Math.max(1.2, Math.min(TPS_DESIRED_DIST, tpsDist));
  const ratio = clampedDist / TPS_DESIRED_DIST;
  const rightX = Math.cos(p.yaw);
  const rightZ = Math.sin(p.yaw);

  const camX = p.x + rightX * TPS_SHOULDER_OFFSET * ratio - lookX * clampedDist;
  const camZ = p.z + rightZ * TPS_SHOULDER_OFFSET * ratio - lookZ * clampedDist;
  const rawCamY = eyeY - lookY * clampedDist + TPS_HEIGHT_OFFSET * ratio;
  const floorY =
    state.activeZone === "CAVE"
      ? getCaveFloorHeight(camX, camZ)
      : getGroundHeight(camX, camZ);
  let camY = Math.max(floorY + 0.38, rawCamY);
  if (state.activeZone === "CAVE") {
    camY = Math.min(getCaveCeilingHeight(camX, camZ) - 0.36, camY);
  }

  const lookAtX = p.x + lookX * TPS_CONVERGENCE_DIST;
  const lookAtY = eyeY + lookY * TPS_CONVERGENCE_DIST;
  const lookAtZ = p.z + lookZ * TPS_CONVERGENCE_DIST;

  const dx = lookAtX - camX;
  const dy = lookAtY - camY;
  const dz = lookAtZ - camZ;
  const len = Math.hypot(dx, dy, dz) || 1;

  return {
    camX,
    camY,
    camZ,
    lookAtX,
    lookAtY,
    lookAtZ,
    aimDirX: dx / len,
    aimDirY: dy / len,
    aimDirZ: dz / len,
  };
}
