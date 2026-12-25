import {
  CAMPFIRE_INITIAL_FUEL,
  CAMPFIRE_MAX_FUEL,
  FENCE_MAX_HP,
  MAX_PLACEMENT_DISTANCE,
  MIN_PLACEMENT_DISTANCE,
  PLACEMENT_DISTANCE,
  RECIPES,
  WORLD_RADIUS,
} from "../constants";
import type {
  BlueprintPreview,
  CameraMode,
  CraftRecipeId,
  PlayerState,
  StructureEntity,
  SurvivalEvent,
  WorldState,
} from "../types";
import {
  type CameraPose,
  closestPointOnSegment2D,
  getFallingTreeFootprint,
} from "./cameraMath";
import { allocEntityId } from "./physics";
import { getGroundHeight } from "./worldGen";

// ============================================================================
// Crafting & Blueprint Placement Validation
// ============================================================================

export function canAffordRecipe(
  player: PlayerState,
  recipeId: CraftRecipeId
): boolean {
  const r = RECIPES[recipeId];
  if (recipeId === "TORCH" && player.hasTorch) return false;
  return player.wood >= r.woodCost && player.stone >= r.stoneCost;
}

export function cancelPlacementMode(state: WorldState): void {
  state.placementMode = null;
  state.blueprintPreview = null;
}

export function raycastTerrainForBlueprint(
  pose: CameraPose,
  player: PlayerState,
  cameraMode: CameraMode,
  tpsCamDist: number
): [number, number, number] {
  const fwdX = Math.sin(player.yaw);
  const fwdZ = -Math.cos(player.yaw);

  // Start marching past the survivor body so TPS never intersects ground behind the player
  const tStart =
    cameraMode === "TPS" ? Math.max(0.8, tpsCamDist + 0.35) : 0.9;
  const tMax = tStart + MAX_PLACEMENT_DISTANCE + 5.5;
  const step = 0.22;

  let prevT = tStart;
  let prevDiff =
    pose.camY +
    pose.aimDirY * prevT -
    getGroundHeight(
      pose.camX + pose.aimDirX * prevT,
      pose.camZ + pose.aimDirZ * prevT
    );

  let hitX: number | null = null;
  let hitZ: number | null = null;

  if (prevDiff <= 0) {
    hitX = pose.camX + pose.aimDirX * prevT;
    hitZ = pose.camZ + pose.aimDirZ * prevT;
  } else {
    for (let t = tStart + step; t <= tMax; t += step) {
      const rx = pose.camX + pose.aimDirX * t;
      const ry = pose.camY + pose.aimDirY * t;
      const rz = pose.camZ + pose.aimDirZ * t;
      const diff = ry - getGroundHeight(rx, rz);
      if (diff <= 0) {
        // 4-step binary refinement for sub-centimeter terrain intersection
        let lo = prevT;
        let hi = t;
        for (let iter = 0; iter < 4; iter++) {
          const mid = (lo + hi) * 0.5;
          const mx = pose.camX + pose.aimDirX * mid;
          const my = pose.camY + pose.aimDirY * mid;
          const mz = pose.camZ + pose.aimDirZ * mid;
          if (my - getGroundHeight(mx, mz) <= 0) {
            hi = mid;
          } else {
            lo = mid;
          }
        }
        const bestT = (lo + hi) * 0.5;
        hitX = pose.camX + pose.aimDirX * bestT;
        hitZ = pose.camZ + pose.aimDirZ * bestT;
        break;
      }
      prevT = t;
      prevDiff = diff;
    }
  }

  let bx: number;
  let bz: number;

  if (hitX !== null && hitZ !== null) {
    const dx = hitX - player.x;
    const dz = hitZ - player.z;
    const d = Math.hypot(dx, dz);
    const inFront = dx * fwdX + dz * fwdZ >= 0.25;

    if (!inFront || d < MIN_PLACEMENT_DISTANCE) {
      const dirX = d > 0.1 && inFront ? dx / d : fwdX;
      const dirZ = d > 0.1 && inFront ? dz / d : fwdZ;
      bx = player.x + dirX * MIN_PLACEMENT_DISTANCE;
      bz = player.z + dirZ * MIN_PLACEMENT_DISTANCE;
    } else if (d > MAX_PLACEMENT_DISTANCE) {
      bx = player.x + (dx / d) * MAX_PLACEMENT_DISTANCE;
      bz = player.z + (dz / d) * MAX_PLACEMENT_DISTANCE;
    } else {
      bx = hitX;
      bz = hitZ;
    }
  } else {
    // Looking at sky/horizon: project smoothly along horizontal crosshair aim ray
    const hLen = Math.hypot(pose.aimDirX, pose.aimDirZ);
    const dirX = hLen > 0.05 ? pose.aimDirX / hLen : fwdX;
    const dirZ = hLen > 0.05 ? pose.aimDirZ / hLen : fwdZ;
    bx = player.x + dirX * PLACEMENT_DISTANCE;
    bz = player.z + dirZ * PLACEMENT_DISTANCE;
  }

  return [bx, getGroundHeight(bx, bz), bz];
}

export function computeBlueprintPreview(
  state: WorldState,
  pose: CameraPose,
  cameraMode: CameraMode,
  tpsCamDist: number
): BlueprintPreview | null {
  const kind = state.placementMode;
  if (!kind) return null;

  const p = state.player;
  const [bx, by, bz] = raycastTerrainForBlueprint(
    pose,
    p,
    cameraMode,
    tpsCamDist
  );

  const recipe = RECIPES[kind];
  let valid = true;
  let reason: string | null = null;

  if (p.wood < recipe.woodCost || p.stone < recipe.stoneCost) {
    valid = false;
    reason = "Thiếu tài nguyên";
  } else if (Math.hypot(bx, bz) > WORLD_RADIUS - 3.5) {
    valid = false;
    reason = "Quá sát mép bờ vực";
  } else if (Math.hypot(bx - p.x, bz - p.z) < 1.55) {
    valid = false;
    reason = "Quá gần vị trí đứng";
  }

  if (valid) {
    const minTreeClear = kind === "FENCE" ? 1.25 : 1.15;
    for (let i = 0; i < state.trees.length; i++) {
      const t = state.trees[i];
      if (!t.alive) continue;
      if (Math.hypot(bx - t.x, bz - t.z) < t.trunkRadius + minTreeClear) {
        valid = false;
        reason = "Vướng thân cây thông";
        break;
      }
    }
  }

  if (valid) {
    const minFallClear = kind === "FENCE" ? 1.25 : 1.15;
    for (let i = 0; i < state.fallingTrees.length; i++) {
      const fp = getFallingTreeFootprint(state.fallingTrees[i]);
      const seg = closestPointOnSegment2D(
        bx,
        bz,
        fp.startX,
        fp.startZ,
        fp.endX,
        fp.endZ
      );
      const minR = fp.radius + minFallClear;
      if (seg.distSq < minR * minR) {
        valid = false;
        reason = "Vướng cây đang đổ";
        break;
      }
    }
  }

  if (valid) {
    for (let i = 0; i < state.structures.length; i++) {
      const s = state.structures[i];
      const minClear =
        kind === "FENCE" && s.kind === "FENCE" ? 2.45 : 1.75;
      if (Math.hypot(bx - s.x, bz - s.z) < minClear) {
        valid = false;
        reason = "Chồng lên công trình khác";
        break;
      }
    }
  }

  return {
    kind,
    x: bx,
    y: by,
    z: bz,
    yaw: state.blueprintYaw,
    valid,
    reason,
  };
}

export function placeActiveBlueprint(
  state: WorldState,
  events: SurvivalEvent[]
): void {
  const bp = state.blueprintPreview;
  if (!state.placementMode || !bp) return;

  const p = state.player;
  const recipe = RECIPES[bp.kind];
  if (!bp.valid || !canAffordRecipe(p, bp.kind)) return;

  p.wood -= recipe.woodCost;
  p.stone -= recipe.stoneCost;
  const newStruct: StructureEntity = {
    id: allocEntityId(state, bp.kind === "CAMPFIRE" ? "fire" : "fence"),
    kind: bp.kind,
    x: bp.x,
    y: bp.y,
    z: bp.z,
    yaw: bp.yaw,
    hp: bp.kind === "FENCE" ? FENCE_MAX_HP : 100,
    maxHp: bp.kind === "FENCE" ? FENCE_MAX_HP : 100,
    fuel: bp.kind === "CAMPFIRE" ? CAMPFIRE_INITIAL_FUEL : 0,
    maxFuel: bp.kind === "CAMPFIRE" ? CAMPFIRE_MAX_FUEL : 0,
  };
  state.structures.push(newStruct);
  events.push({
    type: "BUILD",
    kind: bp.kind,
    id: newStruct.id,
    x: bp.x,
    y: bp.y,
    z: bp.z,
  });

  // Keep fence placement active if player still has wood to build a palisade wall quickly!
  if (bp.kind === "CAMPFIRE" || !canAffordRecipe(p, bp.kind)) {
    state.placementMode = null;
    state.blueprintPreview = null;
  }
}
