import {
  AXE_HIT_TIME,
  AXE_MONSTER_DAMAGE,
  AXE_RANGE,
  AXE_SWING_DURATION,
  BERRIES_PER_BUSH,
  BERRY_HEAL_AMOUNT,
  BERRY_REGROW_SECONDS,
  CAMPFIRE_COLLISION_RADIUS,
  CAMPFIRE_FEAR_RADIUS,
  CAMPFIRE_INITIAL_FUEL,
  CAMPFIRE_MAX_FUEL,
  CAMPFIRE_REFUEL_SECONDS,
  CAMPFIRE_WARMTH_RADIUS,
  DAY_CYCLE_SECONDS,
  DAY_DURATION_SECONDS,
  DROP_MAGNET_RANGE,
  FENCE_COLLISION_RADIUS,
  FENCE_MAX_HP,
  GRAVITY,
  HYPOTHERMIA_HP_DRAIN,
  INTERACT_COOLDOWN,
  INTERACT_RANGE,
  MAX_HP,
  MAX_PLACEMENT_DISTANCE,
  MAX_STAMINA,
  MAX_WARMTH,
  MIN_PLACEMENT_DISTANCE,
  MONSTER_ATTACK_COOLDOWN,
  MONSTER_ATTACK_RANGE,
  MONSTER_BASE_DAMAGE,
  MONSTER_BASE_HP,
  MONSTER_BASE_SPEED,
  MONSTER_DAMAGE_PER_NIGHT,
  MONSTER_DETECT_RADIUS,
  MONSTER_FENCE_DAMAGE,
  MONSTER_HP_PER_NIGHT,
  MONSTER_MAX_SPEED,
  MONSTER_SPAWN_INTERVAL,
  MONSTER_SPEED_PER_NIGHT,
  PLACEMENT_DISTANCE,
  PLAYER_EYE_HEIGHT,
  PLAYER_JUMP_VELOCITY,
  PLAYER_RADIUS,
  PLAYER_SPRINT_SPEED,
  PLAYER_WALK_SPEED,
  RECIPES,
  STAMINA_REGEN_IDLE,
  STAMINA_REGEN_WALK,
  STAMINA_SPRINT_DRAIN,
  STAMINA_SWING_COST,
  START_DAY_TIME_SECONDS,
  STONE_PER_ROCK,
  TORCH_FEAR_RADIUS,
  TPS_DESIRED_DIST,
  TREE_FALL_DURATION,
  WARMTH_CAMPFIRE_REGEN,
  WARMTH_DAY_REGEN,
  WARMTH_NIGHT_BASE_DRAIN,
  WARMTH_NIGHT_ESCALATION,
  WARMTH_TORCH_REGEN,
  WOOD_PER_TREE,
  WORLD_RADIUS,
  WORLD_SEED,
} from "../constants";
import type {
  BlueprintPreview,
  CameraMode,
  CraftRecipeId,
  CrosshairPrompt,
  HudSnapshot,
  MonsterEntity,
  PlayerState,
  SimulationResult,
  StructureEntity,
  SurvivalEvent,
  SurvivalInput,
  WorldState,
} from "../types";
import {
  type CameraPose,
  closestPointOnSegment2D,
  computeCameraPose,
  computeTpsSafeDistance,
  getFallingTreeFootprint,
} from "./cameraMath";
import { generateWorldNodes, getGroundHeight } from "./worldGen";

// ============================================================================
// Pure Deterministic RNG Helper (inside WorldState for future Online sync)
// ============================================================================

function nextStateRand(state: WorldState): number {
  state.rngState = (state.rngState * 1664525 + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}

function allocEntityId(state: WorldState, prefix: string): string {
  const id = `${prefix}-${String(state.nextEntitySeq).padStart(4, "0")}`;
  state.nextEntitySeq += 1;
  return id;
}

// ============================================================================
// Initial State & Lightweight HUD Snapshot
// ============================================================================

export function createInitialWorldState(
  bestNights = 0,
  seed = WORLD_SEED,
  startPlaying = false
): WorldState {
  const { trees, rocks, berryBushes } = generateWorldNodes(seed);
  const spawnY = getGroundHeight(0, 0);

  return {
    worldSeed: seed,
    phase: startPlaying ? "PLAYING" : "TITLE",
    dayTime: START_DAY_TIME_SECONDS,
    dayNumber: 1,
    nightsSurvived: 0,
    bestNights,
    isNight: false,
    gameOverCause: null,
    player: {
      x: 0,
      y: spawnY,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: 0, // Looks straight north (-Z) toward the misty Hanoi skyline!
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
      hasTorch: false,
      torchLit: false,
      swingTimer: 0,
      swingDuration: AXE_SWING_DURATION,
      swingHitApplied: false,
      interactCooldown: 0,
      stepAccum: 0,
      hurtFlashTimer: 0,
      isMoving: false,
      isSprinting: false,
      nearCampfire: false,
    },
    trees,
    fallingTrees: [],
    rocks,
    berryBushes,
    drops: [],
    structures: [],
    monsters: [],
    placementMode: null,
    blueprintYaw: 0,
    blueprintPreview: null,
    crosshairPrompt: null,
    tpsCamDist: TPS_DESIRED_DIST,
    monsterSpawnTimer: 4.5,
    rngState: (seed ^ 0x9e3779b9) >>> 0,
    nextEntitySeq: 1,
  };
}

export function createHudSnapshot(state: WorldState): HudSnapshot {
  const secondsToPhaseFlip = state.isNight
    ? Math.max(0, DAY_CYCLE_SECONDS - state.dayTime)
    : Math.max(0, DAY_DURATION_SECONDS - state.dayTime);

  return {
    phase: state.phase,
    dayTime: state.dayTime,
    dayNumber: state.dayNumber,
    nightsSurvived: state.nightsSurvived,
    bestNights: state.bestNights,
    isNight: state.isNight,
    secondsToPhaseFlip,
    gameOverCause: state.gameOverCause,
    hp: state.player.hp,
    maxHp: state.player.maxHp,
    stamina: state.player.stamina,
    maxStamina: state.player.maxStamina,
    warmth: state.player.warmth,
    maxWarmth: state.player.maxWarmth,
    wood: state.player.wood,
    stone: state.player.stone,
    berries: state.player.berries,
    hasTorch: state.player.hasTorch,
    torchLit: state.player.torchLit,
    nearCampfire: state.player.nearCampfire,
    hurtFlash: state.player.hurtFlashTimer > 0,
    placementMode: state.placementMode,
    blueprintValid: state.blueprintPreview?.valid ?? false,
    blueprintReason: state.blueprintPreview?.reason ?? null,
    crosshairPrompt: state.crosshairPrompt,
    activeMonstersCount: state.monsters.length,
    activeCampfiresCount: state.structures.filter(
      (s) => s.kind === "CAMPFIRE" && s.fuel > 0
    ).length,
    playerX: state.player.x,
    playerZ: state.player.z,
    playerYaw: state.player.yaw,
  };
}

// ============================================================================
// Crafting & Placement Mode Commands
// ============================================================================

export function canAffordRecipe(
  player: PlayerState,
  recipeId: CraftRecipeId
): boolean {
  const r = RECIPES[recipeId];
  if (recipeId === "TORCH" && player.hasTorch) return false;
  return player.wood >= r.woodCost && player.stone >= r.stoneCost;
}

export function triggerCraftOrBlueprint(
  state: WorldState,
  recipeId: CraftRecipeId,
  cameraMode: CameraMode = "FPS"
): SimulationResult {
  const events: SurvivalEvent[] = [];
  if (state.phase !== "PLAYING") return { state, events };

  const recipe = RECIPES[recipeId];
  if (!canAffordRecipe(state.player, recipeId)) {
    return { state, events };
  }

  if (recipeId === "TORCH") {
    state.player.wood -= recipe.woodCost;
    state.player.hasTorch = true;
    state.player.torchLit = true;
    state.placementMode = null;
    state.blueprintPreview = null;
    events.push({ type: "TOGGLE_TORCH", lit: true });
    return { state, events };
  }

  // Enter blueprint placement mode aligned nicely perpendicular to player look
  state.placementMode = recipeId;
  state.blueprintYaw = Math.atan2(
    Math.sin(state.player.yaw),
    -Math.cos(state.player.yaw)
  );
  refreshAimingState(state, cameraMode);
  return { state, events };
}

export function cancelPlacementMode(state: WorldState): void {
  state.placementMode = null;
  state.blueprintPreview = null;
}

/**
 * Recomputes camera pose, blueprint preview & crosshair prompt immediately
 * (used when switching FPS <-> TPS via `V` or Settings so aiming never drifts).
 */
export function refreshAimingState(
  state: WorldState,
  cameraMode: CameraMode
): void {
  if (state.phase !== "PLAYING") return;
  if (cameraMode === "TPS") {
    state.tpsCamDist = computeTpsSafeDistance(state);
  }
  const pose = computeCameraPose(state, cameraMode, state.tpsCamDist);
  state.blueprintPreview = computeBlueprintPreview(state, pose, cameraMode);
  state.crosshairPrompt = resolveCrosshairPrompt(state, pose);
}

// ============================================================================
// Screen-Center Crosshair Raycast & Blueprint Validation Helpers
// ============================================================================

function targetAimCheck(
  pose: CameraPose,
  player: PlayerState,
  tx: number,
  ty: number,
  tz: number,
  maxPlayerRange: number,
  maxPerpRadius: number
): { playerDist: number; perpDist: number } | null {
  // 1. Validate physical player reach (independent of FPS vs TPS camera offset)
  const pdx = tx - player.x;
  const pdy = ty - (player.y + PLAYER_EYE_HEIGHT);
  const pdz = tz - player.z;
  const playerDist = Math.hypot(pdx, pdy, pdz);
  if (playerDist > maxPlayerRange || playerDist < 0.05) return null;

  // 2. Keep targets in front of the survivor so TPS never selects behind the player's back
  const fwdX = Math.sin(player.yaw);
  const fwdZ = -Math.cos(player.yaw);
  if (pdx * fwdX + pdz * fwdZ < -0.15) return null;

  // 3. Test exact perpendicular distance to the active camera's center crosshair ray
  const rdx = tx - pose.camX;
  const rdy = ty - pose.camY;
  const rdz = tz - pose.camZ;
  const along = rdx * pose.aimDirX + rdy * pose.aimDirY + rdz * pose.aimDirZ;
  if (along <= 0.25) return null;

  const px = rdx - pose.aimDirX * along;
  const py = rdy - pose.aimDirY * along;
  const pz = rdz - pose.aimDirZ * along;
  const perpDist = Math.hypot(px, py, pz);
  if (perpDist > maxPerpRadius) return null;

  return { playerDist, perpDist };
}

function raycastTerrainForBlueprint(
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

function computeBlueprintPreview(
  state: WorldState,
  pose: CameraPose,
  cameraMode: CameraMode
): BlueprintPreview | null {
  const kind = state.placementMode;
  if (!kind) return null;

  const p = state.player;
  const [bx, by, bz] = raycastTerrainForBlueprint(
    pose,
    p,
    cameraMode,
    state.tpsCamDist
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

function resolveCrosshairPrompt(
  state: WorldState,
  pose: CameraPose
): CrosshairPrompt | null {
  if (state.placementMode && state.blueprintPreview) {
    const name = RECIPES[state.placementMode].name;
    if (!state.blueprintPreview.valid) {
      return {
        kind: "BLUEPRINT",
        label: `${name}: ${state.blueprintPreview.reason ?? "Không thể đặt"}`,
        keyHint: "R xoay · Chuột phải hủy",
      };
    }
    return {
      kind: "BLUEPRINT",
      label: `Đặt ${name}`,
      keyHint: "Chuột trái đặt · R xoay · Chuột phải hủy",
    };
  }

  const p = state.player;

  // 1. Best matching nearby Campfire to refuel
  let bestCamp: { s: StructureEntity; perpDist: number } | null = null;
  for (let i = 0; i < state.structures.length; i++) {
    const s = state.structures[i];
    if (s.kind !== "CAMPFIRE") continue;
    const hit = targetAimCheck(
      pose,
      p,
      s.x,
      s.y + 0.45,
      s.z,
      INTERACT_RANGE,
      0.8
    );
    if (hit && (!bestCamp || hit.perpDist < bestCamp.perpDist)) {
      bestCamp = { s, perpDist: hit.perpDist };
    }
  }
  if (bestCamp) {
    const s = bestCamp.s;
    const fuelSec = Math.ceil(s.fuel);
    const isFull = s.fuel >= s.maxFuel - 0.5;
    return {
      kind: "CAMPFIRE",
      label: isFull
        ? `Lửa trại đang cháy mạnh (${fuelSec}s · Đầy)`
        : fuelSec > 0
          ? `Lửa trại (còn ${fuelSec}s) · Nạp +1 Gỗ`
          : "Lửa trại đã tắt · Nạp +1 Gỗ nhóm lại",
      keyHint: isFull ? "" : "E",
      targetId: s.id,
    };
  }

  // 2. Best matching loose resource drop on ground
  let bestDrop: {
    id: string;
    kind: "WOOD" | "STONE" | "BERRY";
    amount: number;
    perpDist: number;
  } | null = null;
  for (let i = 0; i < state.drops.length; i++) {
    const d = state.drops[i];
    const hit = targetAimCheck(
      pose,
      p,
      d.x,
      d.y + 0.25,
      d.z,
      INTERACT_RANGE,
      0.65
    );
    if (hit && (!bestDrop || hit.perpDist < bestDrop.perpDist)) {
      bestDrop = {
        id: d.id,
        kind: d.kind,
        amount: d.amount,
        perpDist: hit.perpDist,
      };
    }
  }
  if (bestDrop) {
    const name =
      bestDrop.kind === "WOOD"
        ? "Gỗ"
        : bestDrop.kind === "STONE"
          ? "Đá"
          : "Quả mọng";
    return {
      kind: "DROP",
      label: `Nhặt +${bestDrop.amount} ${name}`,
      keyHint: "E",
      targetId: bestDrop.id,
    };
  }

  // 3. Best matching Rock cluster
  let bestRock: { id: string; perpDist: number } | null = null;
  for (let i = 0; i < state.rocks.length; i++) {
    const r = state.rocks[i];
    if (r.collected) continue;
    const hit = targetAimCheck(
      pose,
      p,
      r.x,
      r.y + 0.35,
      r.z,
      INTERACT_RANGE,
      0.66
    );
    if (hit && (!bestRock || hit.perpDist < bestRock.perpDist)) {
      bestRock = { id: r.id, perpDist: hit.perpDist };
    }
  }
  if (bestRock) {
    return {
      kind: "ROCK",
      label: `Nhặt Đá (+${STONE_PER_ROCK})`,
      keyHint: "E",
      targetId: bestRock.id,
    };
  }

  // 4. Best matching Berry Bush
  let bestBush: { id: string; perpDist: number } | null = null;
  for (let i = 0; i < state.berryBushes.length; i++) {
    const b = state.berryBushes[i];
    if (!b.hasBerries) continue;
    const hit = targetAimCheck(
      pose,
      p,
      b.x,
      b.y + 0.55,
      b.z,
      INTERACT_RANGE,
      0.72
    );
    if (hit && (!bestBush || hit.perpDist < bestBush.perpDist)) {
      bestBush = { id: b.id, perpDist: hit.perpDist };
    }
  }
  if (bestBush) {
    return {
      kind: "BERRY",
      label: `Hái Quả mọng (+${BERRIES_PER_BUSH})`,
      keyHint: "E",
      targetId: bestBush.id,
    };
  }

  // 5. Best matching Monster in melee range
  let bestMonster: {
    id: string;
    hp: number;
    maxHp: number;
    perpDist: number;
  } | null = null;
  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    const hit = targetAimCheck(
      pose,
      p,
      m.x,
      m.y + 1.05,
      m.z,
      AXE_RANGE + 0.8,
      0.85
    );
    if (hit && (!bestMonster || hit.perpDist < bestMonster.perpDist)) {
      bestMonster = {
        id: m.id,
        hp: m.hp,
        maxHp: m.maxHp,
        perpDist: hit.perpDist,
      };
    }
  }
  if (bestMonster) {
    return {
      kind: "MONSTER",
      label: `Sinh vật rừng (${Math.ceil(bestMonster.hp)}/${bestMonster.maxHp} HP)`,
      keyHint: "Chuột trái đánh",
      targetId: bestMonster.id,
    };
  }

  // 6. Best matching Live Pine Tree (clamped vertically along trunk height)
  let bestTree: {
    id: string;
    hp: number;
    maxHp: number;
    perpDist: number;
  } | null = null;
  for (let i = 0; i < state.trees.length; i++) {
    const t = state.trees[i];
    if (!t.alive) continue;
    const along = Math.max(
      0.3,
      (t.x - pose.camX) * pose.aimDirX +
        (t.y + 1.4 - pose.camY) * pose.aimDirY +
        (t.z - pose.camZ) * pose.aimDirZ
    );
    const sampleY = Math.max(
      t.y + 0.35,
      Math.min(t.y + 2.5, pose.camY + pose.aimDirY * along)
    );
    const hit = targetAimCheck(
      pose,
      p,
      t.x,
      sampleY,
      t.z,
      AXE_RANGE,
      t.trunkRadius + 0.44
    );
    if (hit && (!bestTree || hit.perpDist < bestTree.perpDist)) {
      bestTree = {
        id: t.id,
        hp: t.hp,
        maxHp: t.maxHp,
        perpDist: hit.perpDist,
      };
    }
  }
  if (bestTree) {
    return {
      kind: "TREE",
      label: `Chặt cây thông (${bestTree.hp}/${bestTree.maxHp})`,
      keyHint: "Chuột trái",
      targetId: bestTree.id,
    };
  }

  return null;
}

// ============================================================================
// Solid Collision Resolution (Trees, Structures, Playable Ridge Boundary)
// ============================================================================

function pushOutOfCircle(
  x: number,
  z: number,
  cx: number,
  cz: number,
  minDist: number
): [number, number] {
  const dx = x - cx;
  const dz = z - cz;
  const d = Math.hypot(dx, dz);
  if (d >= minDist || d < 0.0001) return [x, z];
  const push = minDist - d;
  return [x + (dx / d) * push, z + (dz / d) * push];
}

function resolveEntityCollisions(
  x: number,
  z: number,
  radius: number,
  state: WorldState,
  includeFences = true
): [number, number] {
  let nx = x;
  let nz = z;

  // Keep inside playable misty plateau ridge
  const distFromCenter = Math.hypot(nx, nz);
  const maxR = WORLD_RADIUS - 1.2;
  if (distFromCenter > maxR) {
    nx = (nx / distFromCenter) * maxR;
    nz = (nz / distFromCenter) * maxR;
  }

  for (let i = 0; i < state.trees.length; i++) {
    const t = state.trees[i];
    if (!t.alive) continue;
    [nx, nz] = pushOutOfCircle(nx, nz, t.x, t.z, radius + t.trunkRadius);
  }

  // Active falling 3D trunks block along their ground footprint until they break into wood logs
  for (let i = 0; i < state.fallingTrees.length; i++) {
    const fp = getFallingTreeFootprint(state.fallingTrees[i]);
    const seg = closestPointOnSegment2D(
      nx,
      nz,
      fp.startX,
      fp.startZ,
      fp.endX,
      fp.endZ
    );
    const minDist = radius + fp.radius;
    if (seg.distSq < minDist * minDist) {
      [nx, nz] = pushOutOfCircle(nx, nz, seg.cx, seg.cz, minDist);
    }
  }

  for (let i = 0; i < state.structures.length; i++) {
    const s = state.structures[i];
    if (s.kind === "CAMPFIRE") {
      [nx, nz] = pushOutOfCircle(
        nx,
        nz,
        s.x,
        s.z,
        radius + CAMPFIRE_COLLISION_RADIUS
      );
    } else if (includeFences && s.kind === "FENCE") {
      [nx, nz] = pushOutOfCircle(
        nx,
        nz,
        s.x,
        s.z,
        radius + FENCE_COLLISION_RADIUS
      );
    }
  }

  return [nx, nz];
}

// ============================================================================
// Melee Strike Resolution (Trees & Night Stalkers)
// ============================================================================

function resolveAxeStrike(
  state: WorldState,
  pose: CameraPose,
  events: SurvivalEvent[]
): void {
  const p = state.player;

  // 1. Prioritize striking a Monster inside axe reach along the active crosshair ray
  let hitMonsterIdx = -1;
  let bestMonsterPerp = Number.POSITIVE_INFINITY;
  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    const align = targetAimCheck(
      pose,
      p,
      m.x,
      m.y + 1.05,
      m.z,
      AXE_RANGE + 0.55,
      0.92
    );
    if (align && align.perpDist < bestMonsterPerp) {
      bestMonsterPerp = align.perpDist;
      hitMonsterIdx = i;
    }
  }

  if (hitMonsterIdx !== -1) {
    const m = state.monsters[hitMonsterIdx];
    m.hp -= AXE_MONSTER_DAMAGE;
    m.hitFlashTimer = 0.16;
    const kbX = Math.sin(p.yaw);
    const kbZ = -Math.cos(p.yaw);
    m.vx = kbX * 6.5;
    m.vz = kbZ * 6.5;
    if (m.hp <= 0) {
      events.push({
        type: "MONSTER_DEAD",
        monsterId: m.id,
        x: m.x,
        y: m.y + 1,
        z: m.z,
      });
      state.monsters.splice(hitMonsterIdx, 1);
    } else {
      events.push({
        type: "MONSTER_HIT",
        monsterId: m.id,
        x: m.x,
        y: m.y + 1.05,
        z: m.z,
      });
    }
    return;
  }

  // 2. Otherwise check closest live Pine Tree along the active crosshair ray
  let hitTreeIdx = -1;
  let bestTreePerp = Number.POSITIVE_INFINITY;
  for (let i = 0; i < state.trees.length; i++) {
    const t = state.trees[i];
    if (!t.alive) continue;
    const along = Math.max(
      0.3,
      (t.x - pose.camX) * pose.aimDirX +
        (t.y + 1.4 - pose.camY) * pose.aimDirY +
        (t.z - pose.camZ) * pose.aimDirZ
    );
    const sampleY = Math.max(
      t.y + 0.35,
      Math.min(t.y + 2.5, pose.camY + pose.aimDirY * along)
    );
    const align = targetAimCheck(
      pose,
      p,
      t.x,
      sampleY,
      t.z,
      AXE_RANGE + 0.25,
      t.trunkRadius + 0.5
    );
    if (align && align.perpDist < bestTreePerp) {
      bestTreePerp = align.perpDist;
      hitTreeIdx = i;
    }
  }

  if (hitTreeIdx !== -1) {
    const tree = state.trees[hitTreeIdx];
    tree.hp -= 1;
    events.push({ type: "CHOP", x: tree.x, y: tree.y + 1.2, z: tree.z });

    if (tree.hp <= 0) {
      tree.alive = false;
      const dx = tree.x - p.x;
      const dz = tree.z - p.z;
      const len = Math.hypot(dx, dz) || 1;
      state.fallingTrees.push({
        id: tree.id,
        x: tree.x,
        y: tree.y,
        z: tree.z,
        trunkRadius: tree.trunkRadius,
        scale: tree.scale,
        yaw: tree.yaw,
        fallDirX: dx / len,
        fallDirZ: dz / len,
        timer: 0,
        duration: TREE_FALL_DURATION,
      });
      events.push({
        type: "TREE_FALL",
        treeId: tree.id,
        x: tree.x,
        y: tree.y,
        z: tree.z,
      });
    }
  }
}

// ============================================================================
// Night Forest Stalker Spawning & 4-State AI
// ============================================================================

function spawnNightMonster(state: WorldState, events: SurvivalEvent[]): void {
  const nightNum = state.dayNumber;
  const maxMonsters = Math.min(9, 2 + nightNum);
  if (state.monsters.length >= maxMonsters) return;

  const angle = nextStateRand(state) * Math.PI * 2;
  const dist = 28 + nextStateRand(state) * 18;
  let sx = state.player.x + Math.cos(angle) * dist;
  let sz = state.player.z + Math.sin(angle) * dist;
  const r = Math.hypot(sx, sz);
  if (r > WORLD_RADIUS - 4) {
    sx = (sx / r) * (WORLD_RADIUS - 4);
    sz = (sz / r) * (WORLD_RADIUS - 4);
  }

  const maxHp = MONSTER_BASE_HP + (nightNum - 1) * MONSTER_HP_PER_NIGHT;
  const speed = Math.min(
    MONSTER_MAX_SPEED,
    MONSTER_BASE_SPEED + (nightNum - 1) * MONSTER_SPEED_PER_NIGHT
  );
  const damage = MONSTER_BASE_DAMAGE + (nightNum - 1) * MONSTER_DAMAGE_PER_NIGHT;

  const monster: MonsterEntity = {
    id: allocEntityId(state, "mob"),
    x: sx,
    y: getGroundHeight(sx, sz),
    z: sz,
    vx: 0,
    vz: 0,
    yaw: Math.atan2(state.player.x - sx, state.player.z - sz),
    hp: maxHp,
    maxHp,
    speed,
    damage,
    aiState: "PATROL",
    targetFenceId: null,
    attackCooldown: 0.6,
    attackAnimTimer: 0,
    hitFlashTimer: 0,
    growlCooldown: 2 + nextStateRand(state) * 4,
    patrolAngle: nextStateRand(state) * Math.PI * 2,
    patrolTimer: 2 + nextStateRand(state) * 3,
  };

  state.monsters.push(monster);
  events.push({ type: "MONSTER_GROWL", dist });
}

function updateMonsters(
  state: WorldState,
  dt: number,
  events: SurvivalEvent[]
): void {
  const p = state.player;

  // Spawn stalkers during Night; gently disperse them back into mist at Dawn
  if (state.isNight) {
    state.monsterSpawnTimer -= dt;
    if (state.monsterSpawnTimer <= 0) {
      spawnNightMonster(state, events);
      state.monsterSpawnTimer = Math.max(
        5.5,
        MONSTER_SPAWN_INTERVAL - (state.dayNumber - 1) * 1.1
      );
    }
  }

  for (let i = state.monsters.length - 1; i >= 0; i--) {
    const m = state.monsters[i];
    m.attackCooldown = Math.max(0, m.attackCooldown - dt);
    m.attackAnimTimer = Math.max(0, m.attackAnimTimer - dt);
    m.hitFlashTimer = Math.max(0, m.hitFlashTimer - dt);
    m.growlCooldown = Math.max(0, m.growlCooldown - dt);

    // At daytime, monsters retreat outward into deep fog and despawn cleanly
    if (!state.isNight) {
      const outLen = Math.hypot(m.x, m.z) || 1;
      const rx = m.x / outLen;
      const rz = m.z / outLen;
      m.x += rx * m.speed * 1.15 * dt;
      m.z += rz * m.speed * 1.15 * dt;
      m.y = getGroundHeight(m.x, m.z);
      m.yaw = Math.atan2(rx, rz);
      if (Math.hypot(m.x, m.z) >= WORLD_RADIUS - 2.5) {
        state.monsters.splice(i, 1);
      }
      continue;
    }

    const dxP = p.x - m.x;
    const dzP = p.z - m.z;
    const distP = Math.hypot(dxP, dzP);

    // Ambient distant growl cue
    if (m.growlCooldown <= 0 && distP < 26) {
      events.push({ type: "MONSTER_GROWL", dist: distP });
      m.growlCooldown = 5.5 + nextStateRand(state) * 6.5;
    }

    // 1. Check Firelight Fear (Lit Campfires & Lit Player Torch)
    let fleeFromX: number | null = null;
    let fleeFromZ: number | null = null;

    for (let sIdx = 0; sIdx < state.structures.length; sIdx++) {
      const s = state.structures[sIdx];
      if (s.kind !== "CAMPFIRE" || s.fuel <= 0) continue;
      if (Math.hypot(m.x - s.x, m.z - s.z) < CAMPFIRE_FEAR_RADIUS) {
        fleeFromX = s.x;
        fleeFromZ = s.z;
        break;
      }
    }

    if (
      fleeFromX === null &&
      p.hasTorch &&
      p.torchLit &&
      distP < TORCH_FEAR_RADIUS
    ) {
      fleeFromX = p.x;
      fleeFromZ = p.z;
    }

    let desiredVx = 0;
    let desiredVz = 0;

    if (fleeFromX !== null && fleeFromZ !== null) {
      // State: FLEE_LIGHT — sidestep and back away from firelight!
      m.aiState = "FLEE_LIGHT";
      m.targetFenceId = null;
      const fx = m.x - fleeFromX;
      const fz = m.z - fleeFromZ;
      const fLen = Math.hypot(fx, fz) || 1;
      const awayX = fx / fLen;
      const awayZ = fz / fLen;
      // Blend outward retreat + subtle circling strafe at edge of firelight
      desiredVx = (awayX * 0.82 - awayZ * 0.45) * m.speed * 0.95;
      desiredVz = (awayZ * 0.82 + awayX * 0.45) * m.speed * 0.95;
      m.yaw = Math.atan2(-awayX, -awayZ); // Keeps eerie eyes staring toward fire while backing off
    } else if (distP <= MONSTER_DETECT_RADIUS) {
      // Check if a wooden fence stands closely between monster and player
      let blockingFence: StructureEntity | null = null;
      let blockingDist = 2.65;
      const dirToPX = dxP / (distP || 1);
      const dirToPZ = dzP / (distP || 1);

      for (let sIdx = 0; sIdx < state.structures.length; sIdx++) {
        const s = state.structures[sIdx];
        if (s.kind !== "FENCE") continue;
        const fdx = s.x - m.x;
        const fdz = s.z - m.z;
        const fDist = Math.hypot(fdx, fdz);
        if (fDist < blockingDist) {
          const alignment = (fdx * dirToPX + fdz * dirToPZ) / (fDist || 1);
          if (alignment > 0.35 && fDist < distP) {
            blockingDist = fDist;
            blockingFence = s;
          }
        }
      }

      if (blockingFence) {
        // State: ATTACK_FENCE — smash nearest wooden palisade blocking the path!
        m.aiState = "ATTACK_FENCE";
        m.targetFenceId = blockingFence.id;
        m.yaw = Math.atan2(blockingFence.x - m.x, blockingFence.z - m.z);
        if (blockingDist > 1.85) {
          desiredVx = ((blockingFence.x - m.x) / blockingDist) * m.speed * 0.8;
          desiredVz = ((blockingFence.z - m.z) / blockingDist) * m.speed * 0.8;
        } else if (m.attackCooldown <= 0) {
          m.attackCooldown = MONSTER_ATTACK_COOLDOWN;
          m.attackAnimTimer = 0.32;
          blockingFence.hp -= MONSTER_FENCE_DAMAGE;
          events.push({
            type: "FENCE_HIT",
            structureId: blockingFence.id,
            x: blockingFence.x,
            y: blockingFence.y + 0.9,
            z: blockingFence.z,
          });
          if (blockingFence.hp <= 0) {
            const brokenId = blockingFence.id;
            const rmIdx = state.structures.findIndex((st) => st.id === brokenId);
            if (rmIdx !== -1) state.structures.splice(rmIdx, 1);
            events.push({ type: "FENCE_BROKEN", structureId: brokenId });
            m.targetFenceId = null;
          }
        }
      } else if (distP <= MONSTER_ATTACK_RANGE) {
        // State: ATTACK_PLAYER
        m.aiState = "ATTACK_PLAYER";
        m.targetFenceId = null;
        m.yaw = Math.atan2(dxP, dzP);
        if (m.attackCooldown <= 0) {
          m.attackCooldown = MONSTER_ATTACK_COOLDOWN;
          m.attackAnimTimer = 0.34;
          p.hp = Math.max(0, p.hp - m.damage);
          p.hurtFlashTimer = 0.32;
          events.push({
            type: "PLAYER_HURT",
            damage: m.damage,
            cause: "MONSTER",
          });
        }
      } else {
        // State: CHASE
        m.aiState = "CHASE";
        m.targetFenceId = null;
        desiredVx = dirToPX * m.speed;
        desiredVz = dirToPZ * m.speed;
        m.yaw = Math.atan2(dirToPX, dirToPZ);
      }
    } else {
      // State: PATROL around misty forest perimeter
      m.aiState = "PATROL";
      m.targetFenceId = null;
      m.patrolTimer -= dt;
      if (m.patrolTimer <= 0) {
        m.patrolTimer = 2.5 + nextStateRand(state) * 3.5;
        m.patrolAngle += (nextStateRand(state) - 0.5) * 1.8;
      }
      desiredVx = Math.cos(m.patrolAngle) * m.speed * 0.45;
      desiredVz = Math.sin(m.patrolAngle) * m.speed * 0.45;
      m.yaw = Math.atan2(desiredVx, desiredVz);
    }

    // Smooth knockback decay + velocity blending
    const blend = Math.min(1, dt * 7);
    m.vx += (desiredVx - m.vx) * blend;
    m.vz += (desiredVz - m.vz) * blend;

    const nextX = m.x + m.vx * dt;
    const nextZ = m.z + m.vz * dt;
    const [cx, cz] = resolveEntityCollisions(nextX, nextZ, 0.52, state, true);
    m.x = cx;
    m.z = cz;
    m.y = getGroundHeight(m.x, m.z);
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

  const p = state.player;
  p.hurtFlashTimer = Math.max(0, p.hurtFlashTimer - dt);
  p.interactCooldown = Math.max(0, p.interactCooldown - dt);

  // 1. Day / Night Cycle Progression & Survival Record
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
      state.monsterSpawnTimer = 2.0; // First stalker appears quickly after darkness falls
      events.push({ type: "NIGHT_START", nightNumber: state.dayNumber });
    }
  }

  // 2. Player Movement, Stamina & Vertical Grounding
  const fwdX = Math.sin(p.yaw);
  const fwdZ = -Math.cos(p.yaw);
  const rightX = Math.cos(p.yaw);
  const rightZ = Math.sin(p.yaw);

  let moveX = input.moveForward * fwdX + input.moveRight * rightX;
  let moveZ = input.moveForward * fwdZ + input.moveRight * rightZ;
  const moveLen = Math.hypot(moveX, moveZ);
  p.isMoving = moveLen > 0.01;

  if (p.isMoving) {
    moveX /= moveLen;
    moveZ /= moveLen;
  }

  const wantsSprint = input.sprint && p.isMoving && p.stamina > 2;
  p.isSprinting = wantsSprint;
  const moveSpeed = wantsSprint ? PLAYER_SPRINT_SPEED : PLAYER_WALK_SPEED;

  if (wantsSprint) {
    p.stamina = Math.max(0, p.stamina - STAMINA_SPRINT_DRAIN * dt);
  } else {
    const regen = p.isMoving ? STAMINA_REGEN_WALK : STAMINA_REGEN_IDLE;
    p.stamina = Math.min(p.maxStamina, p.stamina + regen * dt);
  }

  p.vx = moveX * moveSpeed;
  p.vz = moveZ * moveSpeed;

  if (input.jump && p.grounded && p.stamina >= 8) {
    p.vy = PLAYER_JUMP_VELOCITY;
    p.grounded = false;
    p.stamina = Math.max(0, p.stamina - 8);
  }

  const [resolvedX, resolvedZ] = resolveEntityCollisions(
    p.x + p.vx * dt,
    p.z + p.vz * dt,
    PLAYER_RADIUS,
    state,
    true
  );
  p.x = resolvedX;
  p.z = resolvedZ;

  const groundY = getGroundHeight(p.x, p.z);
  if (!p.grounded || p.vy > 0) {
    p.vy += GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y <= groundY) {
      p.y = groundY;
      p.vy = 0;
      p.grounded = true;
    }
  } else {
    p.y = groundY;
  }

  // Footstep cadence sound events
  if (p.grounded && p.isMoving) {
    p.stepAccum += dt * (p.isSprinting ? 1.5 : 1.0);
    if (p.stepAccum >= 0.44) {
      p.stepAccum = 0;
      events.push({ type: "FOOTSTEP", sprint: p.isSprinting });
    }
  } else {
    p.stepAccum = 0.25;
  }

  // 3. Structures Burn Fuel & Warmth System
  let nearLitCampfire = false;
  for (let i = 0; i < state.structures.length; i++) {
    const s = state.structures[i];
    if (s.kind === "CAMPFIRE" && s.fuel > 0) {
      s.fuel = Math.max(0, s.fuel - dt);
      if (
        s.fuel > 0 &&
        Math.hypot(p.x - s.x, p.z - s.z) <= CAMPFIRE_WARMTH_RADIUS
      ) {
        nearLitCampfire = true;
      }
    }
  }
  p.nearCampfire = nearLitCampfire;

  if (nearLitCampfire) {
    p.warmth = Math.min(p.maxWarmth, p.warmth + WARMTH_CAMPFIRE_REGEN * dt);
  } else if (state.isNight) {
    const nightDrain =
      WARMTH_NIGHT_BASE_DRAIN + (state.dayNumber - 1) * WARMTH_NIGHT_ESCALATION;
    const netRate =
      p.hasTorch && p.torchLit ? WARMTH_TORCH_REGEN - nightDrain * 0.55 : -nightDrain;
    p.warmth = Math.max(0, Math.min(p.maxWarmth, p.warmth + netRate * dt));
  } else {
    const dayWarmth =
      WARMTH_DAY_REGEN + (p.hasTorch && p.torchLit ? WARMTH_TORCH_REGEN : 0);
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

  // 4. Quick-Action Keys: Torch (F), Eat Berry (Q), Blueprint Rotate/Cancel
  if (input.toggleTorch && p.hasTorch) {
    p.torchLit = !p.torchLit;
    events.push({ type: "TOGGLE_TORCH", lit: p.torchLit });
  }

  if (input.eatBerry && p.berries > 0 && p.hp < p.maxHp) {
    p.berries -= 1;
    const prevHp = p.hp;
    p.hp = Math.min(p.maxHp, p.hp + BERRY_HEAL_AMOUNT);
    events.push({ type: "EAT_BERRY", healed: Math.round(p.hp - prevHp) });
  }

  if (state.placementMode) {
    if (input.cancelBlueprint) {
      state.placementMode = null;
      state.blueprintPreview = null;
    } else if (input.rotateBlueprintRad !== 0) {
      state.blueprintYaw += input.rotateBlueprintRad;
    }
  }

  // Smooth TPS camera distance deterministically in Engine so Scene & Raycast never diverge
  const targetTpsDist = computeTpsSafeDistance(state);
  const tpsSmoothAlpha = 1 - Math.exp(-12 * dt);
  state.tpsCamDist += (targetTpsDist - state.tpsCamDist) * tpsSmoothAlpha;

  const activePose = computeCameraPose(state, input.cameraMode, state.tpsCamDist);

  // Update live blueprint preview & crosshair prompt for this frame's action checks
  state.blueprintPreview = computeBlueprintPreview(
    state,
    activePose,
    input.cameraMode
  );
  state.crosshairPrompt = resolveCrosshairPrompt(state, activePose);

  // 5. Primary Action (Place Blueprint OR Swing Stone-Wood Axe)
  if (input.primaryAction) {
    if (state.placementMode && state.blueprintPreview) {
      const bp = state.blueprintPreview;
      const recipe = RECIPES[bp.kind];
      if (bp.valid && canAffordRecipe(p, bp.kind)) {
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
    } else if (p.swingTimer <= 0 && p.stamina >= STAMINA_SWING_COST * 0.5) {
      p.swingTimer = p.swingDuration;
      p.swingHitApplied = false;
      p.stamina = Math.max(0, p.stamina - STAMINA_SWING_COST);
      events.push({ type: "PLAYER_SWING" });
    }
  }

  if (p.swingTimer > 0) {
    const elapsedSwing = p.swingDuration - p.swingTimer;
    if (!p.swingHitApplied && elapsedSwing >= AXE_HIT_TIME) {
      p.swingHitApplied = true;
      resolveAxeStrike(state, activePose, events);
    }
    p.swingTimer = Math.max(0, p.swingTimer - dt);
  }

  // 6. Interact Action (`E`: Refuel Campfire, Collect Rock, Harvest Berries, Pick Up Drop)
  if (
    input.interact &&
    p.interactCooldown <= 0 &&
    !state.placementMode &&
    state.crosshairPrompt
  ) {
    const prompt = state.crosshairPrompt;
    if (prompt.kind === "CAMPFIRE" && prompt.targetId && p.wood >= 1) {
      const fire = state.structures.find((s) => s.id === prompt.targetId);
      if (fire && fire.kind === "CAMPFIRE" && fire.fuel < fire.maxFuel - 0.5) {
        p.wood -= 1;
        fire.fuel = Math.min(fire.maxFuel, fire.fuel + CAMPFIRE_REFUEL_SECONDS);
        p.interactCooldown = INTERACT_COOLDOWN;
        events.push({ type: "REFUEL", structureId: fire.id });
      }
    } else if (prompt.kind === "ROCK" && prompt.targetId) {
      const rock = state.rocks.find((r) => r.id === prompt.targetId);
      if (rock && !rock.collected) {
        rock.collected = true;
        p.stone += STONE_PER_ROCK;
        p.interactCooldown = INTERACT_COOLDOWN;
        events.push({ type: "PICKUP", kind: "STONE", amount: STONE_PER_ROCK });
      }
    } else if (prompt.kind === "BERRY" && prompt.targetId) {
      const bush = state.berryBushes.find((b) => b.id === prompt.targetId);
      if (bush && bush.hasBerries) {
        bush.hasBerries = false;
        bush.regrowTimer = BERRY_REGROW_SECONDS;
        p.berries += BERRIES_PER_BUSH;
        p.interactCooldown = INTERACT_COOLDOWN;
        events.push({
          type: "PICKUP",
          kind: "BERRY",
          amount: BERRIES_PER_BUSH,
        });
      }
    } else if (prompt.kind === "DROP" && prompt.targetId) {
      const dIdx = state.drops.findIndex((d) => d.id === prompt.targetId);
      if (dIdx !== -1) {
        const drop = state.drops[dIdx];
        if (drop.kind === "WOOD") p.wood += drop.amount;
        else if (drop.kind === "STONE") p.stone += drop.amount;
        else p.berries += drop.amount;
        p.interactCooldown = INTERACT_COOLDOWN;
        events.push({ type: "PICKUP", kind: drop.kind, amount: drop.amount });
        state.drops.splice(dIdx, 1);
      }
    }
  }

  // 7. Falling Trees Animation -> Spawn Scattered Wood Logs on Ground
  for (let i = state.fallingTrees.length - 1; i >= 0; i--) {
    const ft = state.fallingTrees[i];
    ft.timer += dt;
    if (ft.timer >= ft.duration) {
      for (let k = 0; k < WOOD_PER_TREE; k++) {
        const offsetAlong = 1.4 + k * 1.15;
        const sideJitter = (nextStateRand(state) - 0.5) * 0.9;
        const dx = ft.x + ft.fallDirX * offsetAlong - ft.fallDirZ * sideJitter;
        const dz = ft.z + ft.fallDirZ * offsetAlong + ft.fallDirX * sideJitter;
        state.drops.push({
          id: allocEntityId(state, "drop"),
          kind: "WOOD",
          amount: 1,
          x: dx,
          y: getGroundHeight(dx, dz) + 0.65,
          z: dz,
          vx: (nextStateRand(state) - 0.5) * 1.6,
          vy: 2.2 + nextStateRand(state) * 1.2,
          vz: (nextStateRand(state) - 0.5) * 1.6,
          age: 0,
        });
      }
      state.fallingTrees.splice(i, 1);
    }
  }

  // 8. Berry Bush Regrowth & Drop Physics + Gentle Auto-Magnet Pickup
  for (let i = 0; i < state.berryBushes.length; i++) {
    const b = state.berryBushes[i];
    if (!b.hasBerries) {
      b.regrowTimer -= dt;
      if (b.regrowTimer <= 0) {
        b.hasBerries = true;
        b.regrowTimer = 0;
      }
    }
  }

  for (let i = state.drops.length - 1; i >= 0; i--) {
    const d = state.drops[i];
    d.age += dt;
    d.x += d.vx * dt;
    d.z += d.vz * dt;
    d.vx *= Math.exp(-5 * dt);
    d.vz *= Math.exp(-5 * dt);
    const dgY = getGroundHeight(d.x, d.z) + 0.16;
    if (d.y > dgY || d.vy > 0) {
      d.vy += GRAVITY * dt;
      d.y += d.vy * dt;
      if (d.y <= dgY) {
        d.y = dgY;
        d.vy = 0;
      }
    }

    // Gentle auto-magnet pickup when player walks closely over fallen logs
    const distToPlayer = Math.hypot(d.x - p.x, d.z - p.z);
    if (d.age > 0.35 && distToPlayer < DROP_MAGNET_RANGE) {
      const pull = Math.min(1, dt * 11);
      d.x += (p.x - d.x) * pull;
      d.z += (p.z - d.z) * pull;
      if (distToPlayer < 0.85) {
        if (d.kind === "WOOD") p.wood += d.amount;
        else if (d.kind === "STONE") p.stone += d.amount;
        else p.berries += d.amount;
        events.push({ type: "PICKUP", kind: d.kind, amount: d.amount });
        state.drops.splice(i, 1);
      }
    }
  }

  // 9. Update Night Forest Stalker AI
  updateMonsters(state, dt, events);

  // 9b. Re-sync blueprint & crosshair prompt after interact/pickup/build/combat so HUD never shows a stale item
  const postPose = computeCameraPose(state, input.cameraMode, state.tpsCamDist);
  state.blueprintPreview = computeBlueprintPreview(
    state,
    postPose,
    input.cameraMode
  );
  state.crosshairPrompt = resolveCrosshairPrompt(state, postPose);

  // 10. Check Game Over
  if (p.hp <= 0) {
    const cause: "MONSTER" | "COLD" = p.warmth <= 0 ? "COLD" : "MONSTER";
    state.phase = "GAME_OVER";
    state.gameOverCause = cause;
    state.placementMode = null;
    state.blueprintPreview = null;
    events.push({
      type: "GAME_OVER",
      nightsSurvived: state.nightsSurvived,
      cause,
    });
  }

  return { state, events };
}
