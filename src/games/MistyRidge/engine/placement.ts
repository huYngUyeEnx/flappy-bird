import {
  ALTAR_X,
  ALTAR_Z,
  BEACON_COLLISION_RADIUS,
  CAMPFIRE_INITIAL_FUEL,
  CAMPFIRE_MAX_FUEL,
  CAVE_ENTRANCE_X,
  CAVE_ENTRANCE_Z,
  FENCE_MAX_HP,
  FURNACE_MAX_HP,
  MAX_PLACEMENT_DISTANCE,
  MAX_STRUCTURES,
  MIN_PLACEMENT_DISTANCE,
  PLACEMENT_DISTANCE,
  RECIPES,
  SHELTER_MAX_HP,
  SPIKE_TRAP_MAX_HP,
  STONE_WALL_MAX_HP,
  WORKBENCH_MAX_HP,
  WORLD_RADIUS,
} from "../constants";
import type {
  BlueprintPreview,
  CameraMode,
  CraftRecipeId,
  PlacementKind,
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
import {
  consumeRecipeResources,
  hasEnoughResources,
  isRecipeAlreadyOwned,
} from "./crafting";
import { allocEntityId } from "./physics";
import { getGroundHeight } from "./worldGen";

// ============================================================================
// Crafting & Blueprint Placement Validation (7 Structure Types)
// ============================================================================

export function canAffordRecipe(
  player: PlayerState,
  recipeId: CraftRecipeId
): boolean {
  if (isRecipeAlreadyOwned(player, recipeId)) return false;
  return hasEnoughResources(player, RECIPES[recipeId].costs);
}

function getStructureMaxHp(kind: PlacementKind): number {
  switch (kind) {
    case "STONE_WALL":
      return STONE_WALL_MAX_HP;
    case "FURNACE":
      return FURNACE_MAX_HP;
    case "SHELTER":
      return SHELTER_MAX_HP;
    case "WORKBENCH":
      return WORKBENCH_MAX_HP;
    case "SPIKE_TRAP":
      return SPIKE_TRAP_MAX_HP;
    case "FENCE":
      return FENCE_MAX_HP;
    default:
      return 100;
  }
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
  if (!kind || state.activeZone === "CAVE") return null;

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

  if (!hasEnoughResources(p, recipe.costs)) {
    valid = false;
    reason = "Thiếu tài nguyên";
  } else if (state.structures.length >= MAX_STRUCTURES) {
    valid = false;
    reason = `Đã đạt giới hạn căn cứ (${MAX_STRUCTURES} công trình)`;
  } else if (Math.hypot(bx, bz) > WORLD_RADIUS - 3.5) {
    valid = false;
    reason = "Quá sát mép bờ vực";
  } else if (Math.hypot(bx - p.x, bz - p.z) < 1.55) {
    valid = false;
    reason = "Quá gần vị trí đứng";
  } else if (
    Math.hypot(bx - state.beacon.x, bz - state.beacon.z) <
    BEACON_COLLISION_RADIUS + 1.4
  ) {
    valid = false;
    reason = "Quá gần Cột Tín Hiệu";
  } else if (Math.hypot(bx - CAVE_ENTRANCE_X, bz - CAVE_ENTRANCE_Z) < 4.5) {
    valid = false;
    reason = "Quá gần Cửa Hang";
  } else if (Math.hypot(bx - ALTAR_X, bz - ALTAR_Z) < 3.6) {
    valid = false;
    reason = "Quá gần Bàn Tế Đá";
  }

  if (valid) {
    const minTreeClear =
      kind === "SHELTER"
        ? 1.75
        : kind === "FENCE" || kind === "STONE_WALL"
          ? 1.25
          : 1.15;
    for (let i = 0; i < state.trees.length; i++) {
      const t = state.trees[i];
      if (!t.alive) continue;
      if (Math.hypot(bx - t.x, bz - t.z) < t.trunkRadius + minTreeClear) {
        valid = false;
        reason = "Vướng thân cây";
        break;
      }
    }
  }

  if (valid) {
    const minFallClear = kind === "FENCE" || kind === "STONE_WALL" ? 1.25 : 1.15;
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
    const isWall = kind === "FENCE" || kind === "STONE_WALL";
    for (let i = 0; i < state.structures.length; i++) {
      const s = state.structures[i];
      const sIsWall = s.kind === "FENCE" || s.kind === "STONE_WALL";
      const minClear =
        isWall && sIsWall
          ? 2.45
          : kind === "SHELTER" || s.kind === "SHELTER"
            ? 2.4
            : 1.7;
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
  if (!bp.valid || !hasEnoughResources(p, recipe.costs)) return;

  consumeRecipeResources(p, recipe.costs);
  const maxHp = getStructureMaxHp(bp.kind);
  const isFuelBurner = bp.kind === "CAMPFIRE";
  const prefix = bp.kind.toLowerCase();
  const newStruct: StructureEntity = {
    id: allocEntityId(state, prefix),
    kind: bp.kind,
    x: bp.x,
    y: bp.y,
    z: bp.z,
    yaw: bp.yaw,
    hp: maxHp,
    maxHp,
    fuel: isFuelBurner ? CAMPFIRE_INITIAL_FUEL : 0,
    maxFuel: isFuelBurner ? CAMPFIRE_MAX_FUEL : 0,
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

  // Keep repeatable defense blueprints active while player still has resources
  const repeatable =
    bp.kind === "FENCE" || bp.kind === "STONE_WALL" || bp.kind === "SPIKE_TRAP";
  if (!repeatable || !hasEnoughResources(p, recipe.costs)) {
    state.placementMode = null;
    state.blueprintPreview = null;
  }
}
