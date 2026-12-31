import {
  ALTAR_INTERACT_RADIUS,
  ALTAR_SUMMON_STONE_COST,
  ALTAR_X,
  ALTAR_Z,
  AXE_RANGE,
  BEACON_DEFENSE_DURATION,
  BEACON_INTERACT_RADIUS,
  BEACON_REQUIRED_CORES,
  BEACON_REQUIRED_CRYSTALS,
  BEACON_REQUIRED_INGOTS,
  BERRIES_PER_BUSH,
  BERRY_REGROW_SECONDS,
  CAMPFIRE_COAL_REFUEL_SECONDS,
  CAMPFIRE_REFUEL_SECONDS,
  CAVE_ENTRANCE_X,
  CAVE_ENTRANCE_Z,
  CAVE_EXIT_X,
  CAVE_EXIT_Z,
  CAVE_INTERACT_RADIUS,
  FIBER_PER_NODE,
  FIBER_REGROW_SECONDS,
  FROST_CRYSTAL_REGROW_SECONDS,
  INTERACT_COOLDOWN,
  INTERACT_RANGE,
  PLAYER_EYE_HEIGHT,
  RECIPES,
  SPEAR_RANGE,
  STONE_PER_ROCK,
  STRUCTURE_LABELS,
  TREE_ARCHETYPES,
} from "../constants";
import type {
  CrosshairPrompt,
  DropKind,
  MonsterAttackPattern,
  MonsterKind,
  PlayerState,
  StructureEntity,
  SurvivalEvent,
  TreeKind,
  WorldState,
} from "../types";
import type { CameraPose } from "./cameraMath";
import { getCaveFloorHeight } from "./caveGen";
import { spawnAlphaStalker } from "./monsterAI";
import { getGroundHeight } from "./worldGen";

const DROP_LABELS: Readonly<Record<DropKind, string>> = {
  WOOD: "Gỗ",
  STONE: "Đá",
  BERRY: "Quả mọng",
  FIBER: "Sợi cỏ",
  IRON_ORE: "Quặng Sắt",
  COAL: "Than đá",
  HIDE: "Da thú",
  RAW_MEAT: "Thịt sống",
  FROST_CRYSTAL: "Tinh thể Băng",
  ANCIENT_CORE: "Lõi Cổ Đại",
  FOREST_FANG: "Nanh Rừng (-15% Thể lực)",
};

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
  const pdx = tx - player.x;
  const pdy = ty - (player.y + PLAYER_EYE_HEIGHT);
  const pdz = tz - player.z;
  const playerDist = Math.hypot(pdx, pdy, pdz);
  if (playerDist > maxPlayerRange || playerDist < 0.05) return null;

  const fwdX = Math.sin(player.yaw);
  const fwdZ = -Math.cos(player.yaw);
  if (pdx * fwdX + pdz * fwdZ < -0.15) return null;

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

function isShelterSafeToSleep(state: WorldState): boolean {
  const p = state.player;
  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    if (m.zone !== "SURFACE") continue;
    if (Math.hypot(m.x - p.x, m.z - p.z) < 16) {
      return false;
    }
  }
  return true;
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
  const activeReach =
    p.activeSlot === 3 && p.spearTier !== "none" ? SPEAR_RANGE : AXE_RANGE;

  // =========================================================================
  // DEEP MINE CAVE TARGETING (strictly zero overlap with Surface entities!)
  // =========================================================================
  if (state.activeZone === "CAVE") {
    const exitY = getCaveFloorHeight(CAVE_EXIT_X, CAVE_EXIT_Z);
    const exitHit = targetAimCheck(
      pose,
      p,
      CAVE_EXIT_X,
      exitY + 1.8,
      CAVE_EXIT_Z,
      CAVE_INTERACT_RADIUS,
      2.2
    );
    if (exitHit) {
      return {
        kind: "CAVE_EXIT",
        label: "Rời Hang Sâu trở ra sườn núi",
        keyHint: "E",
        targetId: "cave_exit",
      };
    }

    // Loose drops inside Cave (Ancient Core, Iron Ore, Coal)
    let bestCaveDrop: {
      id: string;
      kind: DropKind;
      amount: number;
      perpDist: number;
    } | null = null;
    for (let i = 0; i < state.drops.length; i++) {
      const d = state.drops[i];
      if (d.zone !== "CAVE") continue;
      const hit = targetAimCheck(
        pose,
        p,
        d.x,
        d.y + 0.25,
        d.z,
        INTERACT_RANGE,
        0.72
      );
      if (hit && (!bestCaveDrop || hit.perpDist < bestCaveDrop.perpDist)) {
        bestCaveDrop = {
          id: d.id,
          kind: d.kind,
          amount: d.amount,
          perpDist: hit.perpDist,
        };
      }
    }
    if (bestCaveDrop) {
      return {
        kind: "DROP",
        label: `Nhặt +${bestCaveDrop.amount} ${DROP_LABELS[bestCaveDrop.kind]}`,
        keyHint: "E",
        targetId: bestCaveDrop.id,
      };
    }

    // Cave Brute Boss in melee range
    for (let i = 0; i < state.monsters.length; i++) {
      const m = state.monsters[i];
      if (m.zone !== "CAVE") continue;
      const hit = targetAimCheck(
        pose,
        p,
        m.x,
        m.y + 1.55,
        m.z,
        activeReach + 1.45,
        1.45
      );
      if (hit) {
        const broken = m.armorBrokenTimer > 0;
        const statusTag =
          m.attackPhase === "WINDUP"
            ? " · ĐẬP ĐẤT — PARRY CHUỘT PHẢI!"
            : broken
              ? ` · VỠ GIÁP (${Math.ceil(m.armorBrokenTimer)}s)!`
              : " · GIÁP ĐÁ (Parry phá giáp)";
        return {
          kind: "MONSTER",
          label: `Khổng Lồ Đá (${Math.ceil(m.hp)}/${m.maxHp} HP)${statusTag}`,
          keyHint:
            m.attackPhase === "WINDUP"
              ? "Chuột phải Parry phá giáp!"
              : "Chuột trái đánh · Chuột phải canh Parry",
          targetId: m.id,
        };
      }
    }

    // Cave Iron Ore Veins
    let bestCaveIron: { id: string; hp: number; maxHp: number; perpDist: number } | null = null;
    for (let i = 0; i < state.caveIronVeins.length; i++) {
      const v = state.caveIronVeins[i];
      if (v.depleted) continue;
      const hit = targetAimCheck(
        pose,
        p,
        v.x,
        v.y + 0.52,
        v.z,
        activeReach + 0.45,
        0.85 * v.scale
      );
      if (hit && (!bestCaveIron || hit.perpDist < bestCaveIron.perpDist)) {
        bestCaveIron = { id: v.id, hp: v.hp, maxHp: v.maxHp, perpDist: hit.perpDist };
      }
    }
    if (bestCaveIron) {
      const usingPick = p.activeSlot === 2 && p.pickaxeTier !== "none";
      return {
        kind: "IRON_VEIN",
        label: usingPick
          ? `Đào Vỉa Quặng Sắt Hầm Mỏ (${bestCaveIron.hp}/${bestCaveIron.maxHp})`
          : p.pickaxeTier !== "none"
            ? "Vỉa Quặng Sắt — Bấm [2] cầm Cuốc để đào"
            : "Vỉa Quặng Sắt — Cần Cuốc đá (chế tạo trên mặt đất)",
        keyHint: usingPick ? "Chuột trái đào" : "",
        targetId: bestCaveIron.id,
      };
    }

    // Cave Coal Veins
    let bestCaveCoal: { id: string; hp: number; maxHp: number; perpDist: number } | null = null;
    for (let i = 0; i < state.caveCoalVeins.length; i++) {
      const cv = state.caveCoalVeins[i];
      if (cv.depleted) continue;
      const hit = targetAimCheck(
        pose,
        p,
        cv.x,
        cv.y + 0.5,
        cv.z,
        activeReach + 0.45,
        0.85 * cv.scale
      );
      if (hit && (!bestCaveCoal || hit.perpDist < bestCaveCoal.perpDist)) {
        bestCaveCoal = { id: cv.id, hp: cv.hp, maxHp: cv.maxHp, perpDist: hit.perpDist };
      }
    }
    if (bestCaveCoal) {
      const usingPick = p.activeSlot === 2 && p.pickaxeTier !== "none";
      return {
        kind: "COAL_VEIN",
        label: usingPick
          ? `Đào Vỉa Than Đá (${bestCaveCoal.hp}/${bestCaveCoal.maxHp})`
          : p.pickaxeTier !== "none"
            ? "Vỉa Than Đá — Bấm [2] cầm Cuốc để đào"
            : "Vỉa Than Đá — Cần Cuốc đá để khai thác",
        keyHint: usingPick ? "Chuột trái đào" : "",
        targetId: bestCaveCoal.id,
      };
    }

    return null;
  }

  // 0a. Surface Cave Entrance Portal (on eastern mountain flank!)
  const caveMouthY = getGroundHeight(CAVE_ENTRANCE_X, CAVE_ENTRANCE_Z);
  const caveMouthHit = targetAimCheck(
    pose,
    p,
    CAVE_ENTRANCE_X,
    caveMouthY + 1.8,
    CAVE_ENTRANCE_Z,
    CAVE_INTERACT_RADIUS,
    2.25
  );
  if (caveMouthHit) {
    return {
      kind: "CAVE_ENTRANCE",
      label: p.hasTorch
        ? "Bước vào Hang Sâu Hầm Mỏ (Sắt, Than & Lõi Cổ Đại)"
        : "Hang Sâu Hầm Mỏ — Cực tối! Nên chế Đuốc/Lồng đèn trước",
      keyHint: "E",
      targetId: "cave_entrance",
    };
  }

  // 0a2. Stone Summoning Altar (Mini-Boss 1: Lãnh Chúa Sương Mù!)
  const altarY = getGroundHeight(ALTAR_X, ALTAR_Z);
  const altarHit = targetAimCheck(
    pose,
    p,
    ALTAR_X,
    altarY + 1.25,
    ALTAR_Z,
    ALTAR_INTERACT_RADIUS,
    1.55
  );
  if (altarHit) {
    const alphaActive = state.monsters.some((m) => m.kind === "ALPHA_STALKER");
    if (alphaActive) {
      return {
        kind: "STONE_ALTAR",
        label: "Bàn Tế Đá đang rung chuyển — Lãnh Chúa Sương Mù đã xuất hiện!",
        keyHint: "",
        targetId: "stone_altar",
      };
    }
    const canSummon = p.stone >= ALTAR_SUMMON_STONE_COST;
    return {
      kind: "STONE_ALTAR",
      label: state.bossesDefeated.alphaStalker
        ? `Bàn Tế Đá · Tái đấu Lãnh Chúa Sương Mù (${ALTAR_SUMMON_STONE_COST} Đá)`
        : `Bàn Tế Đá · Triệu hồi Boss Lãnh Chúa Sương Mù (${ALTAR_SUMMON_STONE_COST} Đá · Rơi Nanh Rừng)`,
      keyHint: canSummon
        ? "E"
        : `Cần ${ALTAR_SUMMON_STONE_COST} Đá để tế lễ triệu hồi`,
      targetId: "stone_altar",
    };
  }

  // 0b. Summit Beacon on Snow Peak (Requires 3 Ingots + 3 Frost Crystals + 1 Ancient Core!)
  const bcn = state.beacon;
  const beaconHit = targetAimCheck(
    pose,
    p,
    bcn.x,
    bcn.y + 2.0,
    bcn.z,
    BEACON_INTERACT_RADIUS,
    1.65
  );
  if (beaconHit) {
    if (bcn.status === "LIT") {
      return {
        kind: "BEACON",
        label: "Cột Tín Hiệu đã rực sáng dẫn đường!",
        keyHint: "",
        targetId: "summit_beacon",
      };
    }
    if (bcn.status === "DEFENDING") {
      return {
        kind: "BEACON",
        label: `Cột Tín Hiệu đang kích hoạt — Thủ đỉnh núi (${Math.ceil(bcn.defenseTimer)}s)!`,
        keyHint: "",
        targetId: "summit_beacon",
      };
    }
    const needIngots = Math.max(0, BEACON_REQUIRED_INGOTS - bcn.depositedIngots);
    const needCrystals = Math.max(
      0,
      BEACON_REQUIRED_CRYSTALS - bcn.depositedCrystals
    );
    const needCores = Math.max(0, BEACON_REQUIRED_CORES - bcn.depositedCores);
    const canDeposit =
      (needIngots > 0 && p.ironIngot > 0) ||
      (needCrystals > 0 && p.frostCrystal > 0) ||
      (needCores > 0 && p.ancientCore > 0);
    const willIgnite =
      bcn.depositedIngots + Math.min(needIngots, p.ironIngot) >=
        BEACON_REQUIRED_INGOTS &&
      bcn.depositedCrystals + Math.min(needCrystals, p.frostCrystal) >=
        BEACON_REQUIRED_CRYSTALS &&
      bcn.depositedCores + Math.min(needCores, p.ancientCore) >=
        BEACON_REQUIRED_CORES;

    return {
      kind: "BEACON",
      label: willIgnite
        ? `Cột Tín Hiệu · Nạp đủ & Thắp sáng (Thủ ${BEACON_DEFENSE_DURATION}s)`
        : `Cột Tín Hiệu · Sắt ${bcn.depositedIngots}/${BEACON_REQUIRED_INGOTS} · Băng ${bcn.depositedCrystals}/${BEACON_REQUIRED_CRYSTALS} · Lõi Cổ Đại ${bcn.depositedCores}/${BEACON_REQUIRED_CORES}`,
      keyHint: canDeposit
        ? "E"
        : needCores > 0
          ? "Hạ Khổng Lồ Đá trong Hang Sâu để lấy Lõi Cổ Đại!"
          : "Cần nung Thỏi Sắt & thu Tinh thể Băng trên đỉnh tuyết",
      targetId: "summit_beacon",
    };
  }

  // 1. Nearby Campfire to refuel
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

  // 2. Nearby Shelter (Sleep until Dawn when Night & safe!)
  let bestShelter: { s: StructureEntity; perpDist: number } | null = null;
  for (let i = 0; i < state.structures.length; i++) {
    const s = state.structures[i];
    if (s.kind !== "SHELTER") continue;
    const hit = targetAimCheck(
      pose,
      p,
      s.x,
      s.y + 0.9,
      s.z,
      INTERACT_RANGE + 0.6,
      1.15
    );
    if (hit && (!bestShelter || hit.perpDist < bestShelter.perpDist)) {
      bestShelter = { s, perpDist: hit.perpDist };
    }
  }
  if (bestShelter) {
    if (!state.isNight) {
      return {
        kind: "SHELTER",
        label: "Lều trú ẩn (chỉ ngủ qua sáng vào ban đêm)",
        keyHint: "",
        targetId: bestShelter.s.id,
      };
    }
    const safe = isShelterSafeToSleep(state);
    return {
      kind: "SHELTER",
      label: safe
        ? "Lều trú ẩn · Nghỉ qua sáng (+25 Máu, +35 Nhiệt)"
        : "Không thể ngủ — Sinh vật rừng đang ở quá gần!",
      keyHint: safe ? "E" : "",
      targetId: bestShelter.s.id,
    };
  }

  // 2b. Damaged Base Structure Quick Repair (`E`: 1 Wood or 1 Stone -> +50% HP!)
  let bestDamaged: { s: StructureEntity; perpDist: number } | null = null;
  for (let i = 0; i < state.structures.length; i++) {
    const s = state.structures[i];
    if (s.kind === "CAMPFIRE" || s.hp >= s.maxHp) continue;
    const hit = targetAimCheck(
      pose,
      p,
      s.x,
      s.y + 0.8,
      s.z,
      INTERACT_RANGE + 0.3,
      1.15
    );
    if (hit && (!bestDamaged || hit.perpDist < bestDamaged.perpDist)) {
      bestDamaged = { s, perpDist: hit.perpDist };
    }
  }
  if (bestDamaged) {
    const s = bestDamaged.s;
    const needsStone = s.kind === "STONE_WALL" || s.kind === "FURNACE";
    const hasMat = needsStone ? p.stone >= 1 : p.wood >= 1;
    const matLabel = needsStone ? "1 Đá" : "1 Gỗ";
    return {
      kind: "REPAIR_STRUCTURE",
      label: `Sửa ${STRUCTURE_LABELS[s.kind]} (${Math.ceil(s.hp)}/${s.maxHp} HP) · ${matLabel}`,
      keyHint: hasMat ? "E" : `Thiếu ${matLabel}`,
      targetId: s.id,
    };
  }

  // 3. Loose resource drops on ground (Surface only)
  let bestDrop: {
    id: string;
    kind: DropKind;
    amount: number;
    perpDist: number;
  } | null = null;
  for (let i = 0; i < state.drops.length; i++) {
    const d = state.drops[i];
    if (d.zone !== "SURFACE") continue;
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
    return {
      kind: "DROP",
      label: `Nhặt +${bestDrop.amount} ${DROP_LABELS[bestDrop.kind]}`,
      keyHint: "E",
      targetId: bestDrop.id,
    };
  }

  // 4. Wild Fiber Reeds
  let bestFiber: { id: string; perpDist: number } | null = null;
  for (let i = 0; i < state.fibers.length; i++) {
    const f = state.fibers[i];
    if (f.harvested) continue;
    const hit = targetAimCheck(
      pose,
      p,
      f.x,
      f.y + 0.48,
      f.z,
      INTERACT_RANGE,
      0.65
    );
    if (hit && (!bestFiber || hit.perpDist < bestFiber.perpDist)) {
      bestFiber = { id: f.id, perpDist: hit.perpDist };
    }
  }
  if (bestFiber) {
    return {
      kind: "FIBER",
      label: `Thu hoạch Sợi cỏ (+${FIBER_PER_NODE})`,
      keyHint: "E",
      targetId: bestFiber.id,
    };
  }

  // 5. Loose Rock cluster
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

  // 6. Berry Bush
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

  // 6b. Snow Peak Frost Crystal Cluster
  let bestCrystal: { id: string; perpDist: number } | null = null;
  for (let i = 0; i < state.frostCrystals.length; i++) {
    const fc = state.frostCrystals[i];
    if (fc.harvested) continue;
    const hit = targetAimCheck(
      pose,
      p,
      fc.x,
      fc.y + 0.52,
      fc.z,
      INTERACT_RANGE + 0.2,
      0.78
    );
    if (hit && (!bestCrystal || hit.perpDist < bestCrystal.perpDist)) {
      bestCrystal = { id: fc.id, perpDist: hit.perpDist };
    }
  }
  if (bestCrystal) {
    return {
      kind: "FROST_CRYSTAL",
      label: "Thu thập Tinh thể Băng (+1)",
      keyHint: "E",
      targetId: bestCrystal.id,
    };
  }

  // 7. Monster in melee range (shows STAGGERED / WINDUP / SWEEP status)
  let bestMonster: {
    id: string;
    kind: MonsterKind;
    hp: number;
    maxHp: number;
    bossPhase: 1 | 2;
    isBoss: boolean;
    staggered: boolean;
    windingUp: boolean;
    attackPattern: MonsterAttackPattern;
    perpDist: number;
  } | null = null;
  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    if (m.zone !== "SURFACE") continue;
    const hit = targetAimCheck(
      pose,
      p,
      m.x,
      m.y + (m.isBoss ? 1.45 : 1.05),
      m.z,
      activeReach + (m.isBoss ? 1.2 : 0.85),
      m.isBoss ? 1.35 : 0.88
    );
    if (hit && (!bestMonster || hit.perpDist < bestMonster.perpDist)) {
      bestMonster = {
        id: m.id,
        kind: m.kind,
        hp: m.hp,
        maxHp: m.maxHp,
        bossPhase: m.bossPhase,
        isBoss: m.isBoss,
        staggered: m.staggerTimer > 0,
        windingUp: m.attackPhase === "WINDUP",
        attackPattern: m.attackPattern,
        perpDist: hit.perpDist,
      };
    }
  }
  if (bestMonster) {
    const name =
      bestMonster.kind === "ALPHA_STALKER"
        ? `Lãnh Chúa Sương Mù (GĐ ${bestMonster.bossPhase})`
        : bestMonster.kind === "FROST_WOLF"
          ? "Sói Băng"
          : "Sinh vật rừng";
    const tag = bestMonster.staggered
      ? " · CHOÁNG (x1.8)"
      : bestMonster.windingUp
        ? bestMonster.attackPattern === "SWEEP"
          ? " · QUÉT VÒNG — NÉ RA!"
          : " · ĐÒN NẶNG — PARRY!"
        : "";
    return {
      kind: "MONSTER",
      label: `${name} (${Math.ceil(bestMonster.hp)}/${bestMonster.maxHp} HP)${tag}`,
      keyHint: bestMonster.windingUp
        ? bestMonster.attackPattern === "SWEEP"
          ? "Lùi khỏi vòng đỏ hoặc Chuột phải Đỡ/Parry"
          : "Chuột phải Đỡ/Parry · Chuột trái đánh"
        : "Chuột trái đánh (giữ 0.35s đánh mạnh)",
      targetId: bestMonster.id,
    };
  }

  // 8. Iron Ore Vein (requires Stone/Iron Pickaxe on slot 2)
  let bestVein: {
    id: string;
    hp: number;
    maxHp: number;
    perpDist: number;
  } | null = null;
  for (let i = 0; i < state.ironVeins.length; i++) {
    const v = state.ironVeins[i];
    if (v.depleted) continue;
    const hit = targetAimCheck(
      pose,
      p,
      v.x,
      v.y + 0.52,
      v.z,
      activeReach + 0.35,
      0.82 * v.scale
    );
    if (hit && (!bestVein || hit.perpDist < bestVein.perpDist)) {
      bestVein = {
        id: v.id,
        hp: v.hp,
        maxHp: v.maxHp,
        perpDist: hit.perpDist,
      };
    }
  }
  if (bestVein) {
    const usingPick = p.activeSlot === 2 && p.pickaxeTier !== "none";
    return {
      kind: "IRON_VEIN",
      label: usingPick
        ? `Đào Vỉa Quặng Sắt (${bestVein.hp}/${bestVein.maxHp})`
        : p.pickaxeTier !== "none"
          ? "Vỉa Quặng Sắt — Bấm phím [2] cầm Cuốc để đào"
          : "Vỉa Quặng Sắt — Chế tạo Cuốc đá ở Bàn chế tạo",
      keyHint: usingPick ? "Chuột trái đào" : "",
      targetId: bestVein.id,
    };
  }

  // 8b. Surface Coal Vein
  let bestCoal: { id: string; hp: number; maxHp: number; perpDist: number } | null = null;
  for (let i = 0; i < state.coalVeins.length; i++) {
    const cv = state.coalVeins[i];
    if (cv.depleted) continue;
    const hit = targetAimCheck(
      pose,
      p,
      cv.x,
      cv.y + 0.5,
      cv.z,
      activeReach + 0.35,
      0.82 * cv.scale
    );
    if (hit && (!bestCoal || hit.perpDist < bestCoal.perpDist)) {
      bestCoal = { id: cv.id, hp: cv.hp, maxHp: cv.maxHp, perpDist: hit.perpDist };
    }
  }
  if (bestCoal) {
    const usingPick = p.activeSlot === 2 && p.pickaxeTier !== "none";
    return {
      kind: "COAL_VEIN",
      label: usingPick
        ? `Đào Vỉa Than Đá (${bestCoal.hp}/${bestCoal.maxHp})`
        : p.pickaxeTier !== "none"
          ? "Vỉa Than Đá — Bấm phím [2] cầm Cuốc để đào"
          : "Vỉa Than Đá — Chế tạo Cuốc đá ở Bàn chế tạo",
      keyHint: usingPick ? "Chuột trái đào" : "",
      targetId: bestCoal.id,
    };
  }

  // 9. Live Tree (clamped vertically along actual trunk height & radius)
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
      activeReach + t.trunkRadius * 0.55,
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
      keyHint: "Chuột trái (giữ đánh mạnh)",
      targetId: bestTree.id,
    };
  }

  return null;
}

// ============================================================================
// Interact Action (`E`: Refuel, Sleep at Shelter, Gather Fiber/Rock/Berry/Drop)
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
  if (prompt.kind === "CAVE_ENTRANCE") {
    p.interactCooldown = 0.6;
    events.push({ type: "ZONE_TRANSITION_REQUEST", targetZone: "CAVE" });
  } else if (prompt.kind === "CAVE_EXIT") {
    p.interactCooldown = 0.6;
    events.push({ type: "ZONE_TRANSITION_REQUEST", targetZone: "SURFACE" });
  } else if (prompt.kind === "STONE_ALTAR") {
    const alphaActive = state.monsters.some((m) => m.kind === "ALPHA_STALKER");
    if (!alphaActive && p.stone >= ALTAR_SUMMON_STONE_COST) {
      p.stone -= ALTAR_SUMMON_STONE_COST;
      p.interactCooldown = 0.8;
      spawnAlphaStalker(state, events, ALTAR_X, ALTAR_Z);
    }
  } else if (prompt.kind === "REPAIR_STRUCTURE" && prompt.targetId) {
    const s = state.structures.find((st) => st.id === prompt.targetId);
    if (s && s.hp < s.maxHp) {
      const needsStone = s.kind === "STONE_WALL" || s.kind === "FURNACE";
      if (needsStone && p.stone >= 1) {
        p.stone -= 1;
        s.hp = Math.min(s.maxHp, s.hp + Math.round(s.maxHp * 0.5));
        p.interactCooldown = INTERACT_COOLDOWN;
        events.push({
          type: "REPAIR",
          structureId: s.id,
          kind: s.kind,
          x: s.x,
          y: s.y + 0.8,
          z: s.z,
        });
      } else if (!needsStone && p.wood >= 1) {
        p.wood -= 1;
        s.hp = Math.min(s.maxHp, s.hp + Math.round(s.maxHp * 0.5));
        p.interactCooldown = INTERACT_COOLDOWN;
        events.push({
          type: "REPAIR",
          structureId: s.id,
          kind: s.kind,
          x: s.x,
          y: s.y + 0.8,
          z: s.z,
        });
      }
    }
  } else if (prompt.kind === "BEACON" && state.beacon.status === "UNLIT") {
    const bcn = state.beacon;
    const needIngots = Math.max(0, BEACON_REQUIRED_INGOTS - bcn.depositedIngots);
    const needCrystals = Math.max(
      0,
      BEACON_REQUIRED_CRYSTALS - bcn.depositedCrystals
    );
    const needCores = Math.max(0, BEACON_REQUIRED_CORES - bcn.depositedCores);
    const ingotsAdded = Math.min(needIngots, p.ironIngot);
    const crystalsAdded = Math.min(needCrystals, p.frostCrystal);
    const coresAdded = Math.min(needCores, p.ancientCore);

    if (ingotsAdded > 0 || crystalsAdded > 0 || coresAdded > 0) {
      p.ironIngot -= ingotsAdded;
      p.frostCrystal -= crystalsAdded;
      p.ancientCore -= coresAdded;
      bcn.depositedIngots += ingotsAdded;
      bcn.depositedCrystals += crystalsAdded;
      bcn.depositedCores += coresAdded;
      p.interactCooldown = 0.25;
      events.push({
        type: "BEACON_DEPOSIT",
        ingotsAdded,
        crystalsAdded,
        coresAdded,
        depositedIngots: bcn.depositedIngots,
        depositedCrystals: bcn.depositedCrystals,
        depositedCores: bcn.depositedCores,
      });

      if (
        bcn.depositedIngots >= BEACON_REQUIRED_INGOTS &&
        bcn.depositedCrystals >= BEACON_REQUIRED_CRYSTALS &&
        bcn.depositedCores >= BEACON_REQUIRED_CORES
      ) {
        bcn.status = "DEFENDING";
        bcn.defenseTimer = bcn.defenseDuration;
        bcn.waveSpawnTimer = 1.4;
        events.push({
          type: "BEACON_IGNITE",
          x: bcn.x,
          y: bcn.y,
          z: bcn.z,
        });
      }
    }
  } else if (prompt.kind === "FROST_CRYSTAL" && prompt.targetId) {
    const fc = state.frostCrystals.find((c) => c.id === prompt.targetId);
    if (fc && !fc.harvested) {
      fc.harvested = true;
      fc.regrowTimer = FROST_CRYSTAL_REGROW_SECONDS;
      p.frostCrystal += 1;
      p.interactCooldown = INTERACT_COOLDOWN;
      events.push({ type: "PICKUP", kind: "FROST_CRYSTAL", amount: 1 });
    }
  } else if (
    prompt.kind === "CAMPFIRE" &&
    prompt.targetId &&
    (p.wood >= 1 || p.coal >= 1)
  ) {
    const fire = state.structures.find((s) => s.id === prompt.targetId);
    if (fire && fire.kind === "CAMPFIRE" && fire.fuel < fire.maxFuel - 0.5) {
      if (p.wood >= 1) {
        p.wood -= 1;
        fire.fuel = Math.min(fire.maxFuel, fire.fuel + CAMPFIRE_REFUEL_SECONDS);
      } else {
        p.coal -= 1;
        fire.fuel = Math.min(
          fire.maxFuel,
          fire.fuel + CAMPFIRE_COAL_REFUEL_SECONDS
        );
      }
      p.interactCooldown = INTERACT_COOLDOWN;
      events.push({ type: "REFUEL", structureId: fire.id });
    }
  } else if (prompt.kind === "SHELTER" && state.isNight) {
    if (isShelterSafeToSleep(state)) {
      state.dayTime = 2;
      state.isNight = false;
      state.dayNumber += 1;
      state.nightsSurvived += 1;
      const isNewRecord = state.nightsSurvived > state.bestNights;
      if (isNewRecord) {
        state.bestNights = state.nightsSurvived;
      }
      p.hp = Math.min(p.maxHp, p.hp + 25);
      p.warmth = Math.min(p.maxWarmth, p.warmth + 35);
      p.interactCooldown = 0.6;
      events.push({
        type: "SLEEP_TO_DAWN",
        nightsSurvived: state.nightsSurvived,
        isNewRecord,
      });
      if (isNewRecord) {
        events.push({ type: "NEW_RECORD", bestNights: state.bestNights });
      }
    }
  } else if (prompt.kind === "FIBER" && prompt.targetId) {
    const fib = state.fibers.find((f) => f.id === prompt.targetId);
    if (fib && !fib.harvested) {
      fib.harvested = true;
      fib.regrowTimer = FIBER_REGROW_SECONDS;
      p.fiber += FIBER_PER_NODE;
      p.interactCooldown = INTERACT_COOLDOWN;
      events.push({ type: "PICKUP", kind: "FIBER", amount: FIBER_PER_NODE });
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
      else if (drop.kind === "BERRY") p.berries += drop.amount;
      else if (drop.kind === "FIBER") p.fiber += drop.amount;
      else if (drop.kind === "IRON_ORE") p.ironOre += drop.amount;
      else if (drop.kind === "COAL") p.coal += drop.amount;
      else if (drop.kind === "HIDE") p.hide += drop.amount;
      else if (drop.kind === "RAW_MEAT") p.rawMeat += drop.amount;
      else if (drop.kind === "FROST_CRYSTAL") p.frostCrystal += drop.amount;
      else if (drop.kind === "ANCIENT_CORE") p.ancientCore += drop.amount;
      else if (drop.kind === "FOREST_FANG") p.hasForestFang = true;
      p.interactCooldown = INTERACT_COOLDOWN;
      events.push({ type: "PICKUP", kind: drop.kind, amount: drop.amount });
      state.drops.splice(dIdx, 1);
    }
  }
}
