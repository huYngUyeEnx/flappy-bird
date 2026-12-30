import {
  AXE_MONSTER_DAMAGE,
  AXE_RANGE,
  BERRIES_PER_BUSH,
  BERRY_REGROW_SECONDS,
  CAMPFIRE_REFUEL_SECONDS,
  INTERACT_COOLDOWN,
  INTERACT_RANGE,
  PLAYER_EYE_HEIGHT,
  RECIPES,
  STONE_PER_ROCK,
  TREE_ARCHETYPES,
  TREE_FALL_DURATION,
} from "../constants";
import type {
  CrosshairPrompt,
  PlayerState,
  StructureEntity,
  SurvivalEvent,
  TreeKind,
  WorldState,
} from "../types";
import type { CameraPose } from "./cameraMath";

// ============================================================================
// Screen-Center Crosshair Raycast Helpers
// ============================================================================

export function targetAimCheck(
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

export function resolveCrosshairPrompt(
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

  // 6. Best matching Live Tree (clamped vertically along actual trunk height & radius)
  let bestTree: {
    id: string;
    kind: TreeKind;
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
    const maxSampleY = t.y + Math.min(3.4, t.height * 0.72);
    const sampleY = Math.max(
      t.y + 0.35,
      Math.min(maxSampleY, pose.camY + pose.aimDirY * along)
    );
    const hit = targetAimCheck(
      pose,
      p,
      t.x,
      sampleY,
      t.z,
      AXE_RANGE + t.trunkRadius * 0.55,
      t.trunkRadius + 0.44
    );
    if (hit && (!bestTree || hit.perpDist < bestTree.perpDist)) {
      bestTree = {
        id: t.id,
        kind: t.kind,
        hp: t.hp,
        maxHp: t.maxHp,
        perpDist: hit.perpDist,
      };
    }
  }
  if (bestTree) {
    const treeLabel = TREE_ARCHETYPES[bestTree.kind].label;
    return {
      kind: "TREE",
      label: `Chặt ${treeLabel} (${bestTree.hp}/${bestTree.maxHp})`,
      keyHint: "Chuột trái",
      targetId: bestTree.id,
    };
  }

  return null;
}

// ============================================================================
// Melee Strike Resolution (Trees & Night Stalkers)
// ============================================================================

export function resolveAxeStrike(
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

  // 2. Otherwise check closest live Tree along the active crosshair ray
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
    const maxSampleY = t.y + Math.min(3.4, t.height * 0.72);
    const sampleY = Math.max(
      t.y + 0.35,
      Math.min(maxSampleY, pose.camY + pose.aimDirY * along)
    );
    const align = targetAimCheck(
      pose,
      p,
      t.x,
      sampleY,
      t.z,
      AXE_RANGE + 0.25 + t.trunkRadius * 0.55,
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
      const fallDuration =
        TREE_FALL_DURATION * (0.86 + Math.min(0.48, tree.height / 32));
      state.fallingTrees.push({
        id: tree.id,
        kind: tree.kind,
        x: tree.x,
        y: tree.y,
        z: tree.z,
        height: tree.height,
        trunkRadius: tree.trunkRadius,
        scale: tree.scale,
        yaw: tree.yaw,
        leanX: tree.leanX,
        leanZ: tree.leanZ,
        woodYield: tree.woodYield,
        fallReachFactor: tree.fallReachFactor,
        fallDirX: dx / len,
        fallDirZ: dz / len,
        timer: 0,
        duration: fallDuration,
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
// Interact Action (`E`: Refuel Campfire, Collect Rock, Harvest Berries, Pick Up Drop)
// ============================================================================

export function resolveInteractAction(
  state: WorldState,
  events: SurvivalEvent[]
): void {
  const p = state.player;
  if (p.interactCooldown > 0 || state.placementMode || !state.crosshairPrompt) {
    return;
  }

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
