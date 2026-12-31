import {
  AXE_MONSTER_DAMAGE,
  AXE_RANGE,
  AXE_SWING_DURATION,
  BLOCK_REDUCTION_IRON_SHIELD,
  BLOCK_REDUCTION_WEAPON,
  BLOCK_REDUCTION_WOOD_SHIELD,
  BOSS_PARRY_STAGGER_DURATION,
  CAVE_BRUTE_ARMOR_BREAK_DURATION,
  CAVE_BRUTE_ARMOR_DMG_MULT,
  COAL_PER_VEIN,
  COAL_VEIN_REGROW_SECONDS,
  FOREST_FANG_STAMINA_DISCOUNT,
  HEAVY_CHARGE_THRESHOLD,
  HEAVY_DAMAGE_MULT,
  HEAVY_SWING_DURATION,
  IRON_AXE_MONSTER_DAMAGE,
  IRON_AXE_RANGE,
  IRON_ORE_PER_VEIN,
  IRON_PICKAXE_MONSTER_DAMAGE,
  IRON_VEIN_REGROW_SECONDS,
  PARRY_BASE_WINDOW,
  PARRY_HITSTOP_SECONDS,
  PARRY_IRON_SHIELD_BONUS,
  PARRY_RIPOSTE_MULT,
  PARRY_RIPOSTE_WINDOW,
  PARRY_STAGGER_DURATION,
  PARRY_WOOD_SHIELD_BONUS,
  PICKAXE_MONSTER_DAMAGE,
  SPEAR_MONSTER_DAMAGE,
  SPEAR_RANGE,
  SPEAR_SWING_DURATION,
  STAMINA_BLOCK_HIT_COST,
  STAMINA_HEAVY_SWING_COST,
  STAMINA_PARRY_REFUND,
  STAMINA_SWING_COST,
  TREE_FALL_DURATION,
  WORLD_RADIUS,
} from "../constants";
import type {
  DropKind,
  MonsterEntity,
  PlayerState,
  SurvivalEvent,
  WorldState,
} from "../types";
import type { CameraPose } from "./cameraMath";
import { constrainEntityToCave } from "./caveGen";
import { allocEntityId, getActiveFloorHeight, nextStateRand } from "./physics";
import { targetAimCheck } from "./targeting";

// ============================================================================
// Active Weapon Stats & Block/Parry Parameters
// ============================================================================

export function getActiveWeaponKind(
  p: PlayerState
): "AXE" | "PICKAXE" | "SPEAR" {
  if (p.activeSlot === 2 && p.pickaxeTier !== "none") return "PICKAXE";
  if (p.activeSlot === 3 && p.spearTier !== "none") return "SPEAR";
  return "AXE";
}

export function getParryWindowSeconds(p: PlayerState): number {
  if (p.shieldTier === "iron") return PARRY_BASE_WINDOW + PARRY_IRON_SHIELD_BONUS;
  if (p.shieldTier === "wood") return PARRY_BASE_WINDOW + PARRY_WOOD_SHIELD_BONUS;
  return PARRY_BASE_WINDOW;
}

export function getBlockReductionRatio(p: PlayerState): number {
  if (p.shieldTier === "iron") return BLOCK_REDUCTION_IRON_SHIELD;
  if (p.shieldTier === "wood") return BLOCK_REDUCTION_WOOD_SHIELD;
  return BLOCK_REDUCTION_WEAPON;
}

export function getWeaponCombatProfile(
  p: PlayerState,
  weapon: "AXE" | "PICKAXE" | "SPEAR"
): {
  range: number;
  monsterDamage: number;
  swingDuration: number;
  treePower: number;
  orePower: number;
  knockback: number;
} {
  if (weapon === "SPEAR") {
    return {
      range: SPEAR_RANGE,
      monsterDamage: SPEAR_MONSTER_DAMAGE,
      swingDuration: SPEAR_SWING_DURATION,
      treePower: 1,
      orePower: 0,
      knockback: 7.4,
    };
  }
  if (weapon === "PICKAXE") {
    const isIron = p.pickaxeTier === "iron";
    return {
      range: AXE_RANGE,
      monsterDamage: isIron
        ? IRON_PICKAXE_MONSTER_DAMAGE
        : PICKAXE_MONSTER_DAMAGE,
      swingDuration: AXE_SWING_DURATION,
      treePower: 1,
      orePower: isIron ? 3 : 2,
      knockback: 5.8,
    };
  }
  const isIronAxe = p.axeTier === "iron";
  return {
    range: isIronAxe ? IRON_AXE_RANGE : AXE_RANGE,
    monsterDamage: isIronAxe ? IRON_AXE_MONSTER_DAMAGE : AXE_MONSTER_DAMAGE,
    swingDuration: AXE_SWING_DURATION,
    treePower: isIronAxe ? 2 : 1,
    orePower: 0,
    knockback: isIronAxe ? 7.2 : 6.4,
  };
}

// ============================================================================
// Block / Parry & Heavy Attack Input State Machine
// ============================================================================

export function updateCombatTimersAndStance(
  state: WorldState,
  primaryHeld: boolean,
  primaryReleased: boolean,
  secondaryHeld: boolean,
  dt: number,
  events: SurvivalEvent[]
): void {
  const p = state.player;
  p.parryBonusTimer = Math.max(0, p.parryBonusTimer - dt);
  p.parryFlashTimer = Math.max(0, p.parryFlashTimer - dt);
  p.swingBufferTimer = Math.max(0, p.swingBufferTimer - dt);

  // 1. RMB Block / Timed Parry (cancels late swing recovery <= 0.16s for snappy Parry!)
  const wantsBlock =
    secondaryHeld && state.placementMode === null && p.swingTimer <= 0.16;
  if (wantsBlock) {
    if (p.swingTimer > 0) {
      p.swingTimer = 0;
      p.swingHitApplied = true;
    }
    if (!p.isBlocking) {
      p.isBlocking = true;
      p.blockHeldTime = 0;
      p.chargeTime = 0;
      p.swingBufferTimer = 0;
    } else {
      p.blockHeldTime += dt;
    }
    return;
  }

  p.isBlocking = false;
  p.blockHeldTime = 0;

  // 2. LMB Light vs Heavy Attack Charge (with 0.22s input buffer + 0.72s auto-unleash)
  if (state.placementMode !== null) {
    p.chargeTime = 0;
    p.swingBufferTimer = 0;
    return;
  }

  const triggerSwing = (wantsHeavy: boolean) => {
    const weapon = getActiveWeaponKind(p);
    const profile = getWeaponCombatProfile(p, weapon);
    const fangMult = p.hasForestFang ? 1 - FOREST_FANG_STAMINA_DISCOUNT : 1.0;
    const heavyCost = STAMINA_HEAVY_SWING_COST * fangMult;
    const lightCost = STAMINA_SWING_COST * fangMult;
    const actualHeavy = wantsHeavy && p.stamina >= heavyCost * 0.65;
    const stamCost = actualHeavy ? heavyCost : lightCost;

    if (p.stamina >= lightCost * 0.45) {
      p.swingWeapon = weapon;
      p.swingIsHeavy = actualHeavy;
      p.swingDuration = actualHeavy
        ? HEAVY_SWING_DURATION
        : profile.swingDuration;
      p.swingTimer = p.swingDuration;
      p.swingHitApplied = false;
      p.swingBufferTimer = 0;
      p.swingBufferHeavy = false;
      p.chargeTime = 0;
      p.stamina = Math.max(0, p.stamina - stamCost);
      events.push({ type: "PLAYER_SWING", heavy: actualHeavy, weapon });
    }
  };

  if (primaryHeld && p.swingTimer <= 0) {
    p.chargeTime = Math.min(1.0, p.chargeTime + dt);
    // Auto-unleash Heavy Attack if held past 0.72s so holding LMB feels weighty and never stalls!
    if (p.chargeTime >= 0.72) {
      triggerSwing(true);
      return;
    }
  }

  if (primaryReleased) {
    const wantsHeavy = p.chargeTime >= HEAVY_CHARGE_THRESHOLD;
    p.chargeTime = 0;
    if (p.swingTimer <= 0) {
      triggerSwing(wantsHeavy);
    } else {
      // Buffer clicks made during the tail of an active swing so fast clicking never drops!
      p.swingBufferTimer = 0.24;
      p.swingBufferHeavy = wantsHeavy;
    }
    return;
  }

  if (p.swingTimer <= 0 && p.swingBufferTimer > 0) {
    triggerSwing(p.swingBufferHeavy);
    return;
  }

  if (!primaryHeld && p.swingTimer <= 0) {
    p.chargeTime = 0;
  }
}

// ============================================================================
// Incoming Monster Strike -> Timed Parry (0.22s+) / Shield-Weapon Block / Direct Hit
// ============================================================================

export function resolveMonsterStrikeOnPlayer(
  state: WorldState,
  monster: MonsterEntity,
  events: SurvivalEvent[],
  isSweep = false
): void {
  const p = state.player;
  const incomingDamage = isSweep
    ? Math.round(monster.damage * 1.15)
    : monster.damage;
  const fangMult = p.hasForestFang ? 1 - FOREST_FANG_STAMINA_DISCOUNT : 1.0;

  // Check facing arc so player must roughly face the attacker to Block/Parry
  const toMobX = monster.x - p.x;
  const toMobZ = monster.z - p.z;
  const dist = Math.hypot(toMobX, toMobZ) || 1;
  const fwdX = Math.sin(p.yaw);
  const fwdZ = -Math.cos(p.yaw);
  const facingDot = (toMobX / dist) * fwdX + (toMobZ / dist) * fwdZ;

  const hasShield = p.shieldTier !== "none";
  const inFrontArc = facingDot > (hasShield ? -0.35 : -0.15);
  const impactX = p.x + (toMobX / dist) * 0.72;
  const impactY = p.y + 1.28;
  const impactZ = p.z + (toMobZ / dist) * 0.72;

  if (p.isBlocking && inFrontArc) {
    const parryWindow = getParryWindowSeconds(p);
    if (p.blockHeldTime <= parryWindow) {
      // TIMED PARRY: 0 damage, +15 stamina refund, 1.6s Stagger, x1.8 Riposte ready, ~60ms hitstop!
      p.stamina = Math.min(p.maxStamina, p.stamina + STAMINA_PARRY_REFUND);
      p.parryBonusTimer = PARRY_RIPOSTE_WINDOW;
      p.parryFlashTimer = 0.28;
      state.hitstopTimer = PARRY_HITSTOP_SECONDS;

      monster.staggerTimer = monster.isBoss
        ? BOSS_PARRY_STAGGER_DURATION
        : PARRY_STAGGER_DURATION;
      monster.aiState = "STAGGERED";
      monster.attackPhase = "IDLE";
      monster.attackPhaseTimer = 0;
      monster.attackStrikeDealt = false;
      monster.hitFlashTimer = 0.28;
      monster.vx = (toMobX / dist) * (monster.isBoss ? 3.5 : 5.8);
      monster.vz = (toMobZ / dist) * (monster.isBoss ? 3.5 : 5.8);

      if (monster.kind === "CAVE_BRUTE" && monster.armored) {
        monster.armorBrokenTimer = CAVE_BRUTE_ARMOR_BREAK_DURATION;
        events.push({
          type: "ARMOR_BREAK",
          monsterId: monster.id,
          x: monster.x,
          y: monster.y + 1.5,
          z: monster.z,
        });
      }

      events.push({
        type: "PARRY",
        x: impactX,
        y: impactY,
        z: impactZ,
        hasShield,
        monsterId: monster.id,
      });
      return;
    }

    // REGULAR BLOCK: 65% reduction (Axe/Spear) or 80-85% (Wood/Iron Shield), costs Stamina
    const baseReduction = getBlockReductionRatio(p);
    const blockCost = STAMINA_BLOCK_HIT_COST * fangMult;
    const hasStamina = p.stamina >= blockCost * 0.5;
    const reduction = hasStamina ? baseReduction : baseReduction * 0.55;
    p.stamina = Math.max(0, p.stamina - blockCost);
    const blockedDmg = Math.max(1, Math.round(incomingDamage * (1 - reduction)));
    p.hp = Math.max(0, p.hp - blockedDmg);
    p.hurtFlashTimer = 0.16;

    // Gentle pushback on attacker
    monster.vx = (toMobX / dist) * 2.4;
    monster.vz = (toMobZ / dist) * 2.4;

    events.push({
      type: "BLOCK_HIT",
      damage: blockedDmg,
      x: impactX,
      y: impactY,
      z: impactZ,
      hasShield,
    });
    return;
  }

  // UNBLOCKED DIRECT HIT
  p.hp = Math.max(0, p.hp - incomingDamage);
  p.hurtFlashTimer = 0.34;
  events.push({
    type: "PLAYER_HURT",
    damage: incomingDamage,
    cause: "MONSTER",
  });
}

// ============================================================================
// Player Melee Strike Resolution (Monsters, Iron Ore Veins, Trees + Loot Drops)
// ============================================================================

function spawnMonsterLootDrops(state: WorldState, m: MonsterEntity): void {
  const maxR = WORLD_RADIUS - 2.2;

  const pushDrop = (kind: DropKind, amount: number, angleOffset: number) => {
    let dx = m.x + Math.cos(angleOffset) * 0.65;
    let dz = m.z + Math.sin(angleOffset) * 0.65;
    if (m.zone === "CAVE") {
      [dx, dz] = constrainEntityToCave(dx, dz, 0.5, state.cavePillars);
    } else {
      const d = Math.hypot(dx, dz);
      if (d > maxR) {
        dx = (dx / d) * maxR;
        dz = (dz / d) * maxR;
      }
    }
    state.drops.push({
      id: allocEntityId(state, "drop"),
      zone: m.zone,
      kind,
      amount,
      x: dx,
      y: getActiveFloorHeight(m.zone, dx, dz) + 0.55,
      z: dz,
      vx: Math.cos(angleOffset) * (1.2 + nextStateRand(state) * 0.9),
      vy: 2.3 + nextStateRand(state) * 0.9,
      vz: Math.sin(angleOffset) * (1.2 + nextStateRand(state) * 0.9),
      age: 0,
    });
  };

  const baseAngle = nextStateRand(state) * Math.PI * 2;
  if (m.kind === "ALPHA_STALKER") {
    // Guaranteed Forest Fang relic (-15% stamina drain!) + rich Hide & Raw Meat bounty
    if (!state.player.hasForestFang) {
      pushDrop("FOREST_FANG", 1, baseAngle);
    }
    pushDrop("HIDE", 3, baseAngle + Math.PI * 0.66);
    pushDrop("RAW_MEAT", 2, baseAngle + Math.PI * 1.33);
    return;
  }
  if (m.kind === "CAVE_BRUTE") {
    // Guaranteed Ancient Core + rich subterranean Iron Ore & Coal bounty!
    pushDrop("ANCIENT_CORE", 1, baseAngle);
    pushDrop("IRON_ORE", 3, baseAngle + Math.PI * 0.66);
    pushDrop("COAL", 2, baseAngle + Math.PI * 1.33);
    return;
  }

  const isFrostWolf = m.kind === "FROST_WOLF";
  const hideCount = isFrostWolf
    ? 2 + (nextStateRand(state) < 0.5 ? 1 : 0)
    : 1 + (nextStateRand(state) < 0.45 ? 1 : 0);
  const meatCount = isFrostWolf
    ? 1
    : 1 + (nextStateRand(state) < 0.55 ? 1 : 0);
  const crystalCount = isFrostWolf
    ? 1 + (nextStateRand(state) < 0.45 ? 1 : 0)
    : 0;

  pushDrop("HIDE", hideCount, baseAngle);
  pushDrop("RAW_MEAT", meatCount, baseAngle + Math.PI * 0.72);
  if (crystalCount > 0) {
    pushDrop("FROST_CRYSTAL", crystalCount, baseAngle + Math.PI * 1.44);
  }
}

export function resolvePlayerMeleeStrike(
  state: WorldState,
  pose: CameraPose,
  events: SurvivalEvent[]
): void {
  const p = state.player;
  const weapon = p.swingWeapon;
  const isHeavy = p.swingIsHeavy;
  const profile = getWeaponCombatProfile(p, weapon);

  // 1. Prioritize striking a Monster inside weapon reach (strictly in activeZone!)
  let hitMonsterIdx = -1;
  let bestMonsterPerp = Number.POSITIVE_INFINITY;
  for (let i = 0; i < state.monsters.length; i++) {
    const m = state.monsters[i];
    if (m.zone !== state.activeZone) continue;
    const isLargeBoss = m.isBoss;
    const align = targetAimCheck(
      pose,
      p,
      m.x,
      m.y + (isLargeBoss ? 1.5 : 1.05),
      m.z,
      profile.range + (isLargeBoss ? 1.15 : 0.55),
      isLargeBoss ? 1.45 : 0.95
    );
    if (align && align.perpDist < bestMonsterPerp) {
      bestMonsterPerp = align.perpDist;
      hitMonsterIdx = i;
    }
  }

  if (hitMonsterIdx !== -1) {
    const m = state.monsters[hitMonsterIdx];
    const riposte = p.parryBonusTimer > 0;
    if (riposte) {
      p.parryBonusTimer = 0;
    }
    const armorMult =
      m.armored && m.armorBrokenTimer <= 0
        ? isHeavy
          ? 0.65
          : CAVE_BRUTE_ARMOR_DMG_MULT
        : 1.0;
    const mult =
      (isHeavy ? HEAVY_DAMAGE_MULT : 1.0) *
      (riposte ? PARRY_RIPOSTE_MULT : 1.0) *
      armorMult;
    const dmg = Math.max(1, Math.round(profile.monsterDamage * mult));

    m.hp -= dmg;
    m.hitFlashTimer = isHeavy || riposte ? 0.22 : 0.15;

    const kbResist = m.isBoss ? 0.35 : 1.0;
    const kbMult = (isHeavy ? 1.55 : riposte ? 1.35 : 1.0) * kbResist;
    const kbX = Math.sin(p.yaw);
    const kbZ = -Math.cos(p.yaw);
    m.vx = kbX * profile.knockback * kbMult;
    m.vz = kbZ * profile.knockback * kbMult;

    if (isHeavy && m.attackPhase === "WINDUP" && !m.isBoss) {
      // Heavy strike can interrupt regular monster windup; Bosses require Timed Parry!
      m.staggerTimer = Math.max(m.staggerTimer, 0.55);
      m.aiState = "STAGGERED";
      m.attackPhase = "IDLE";
    }

    if (m.hp <= 0) {
      state.monstersSlain += 1;
      spawnMonsterLootDrops(state, m);
      if (m.kind === "ALPHA_STALKER") {
        state.bossesDefeated.alphaStalker = true;
        events.push({
          type: "ALPHA_BOSS_DEAD",
          x: m.x,
          y: m.y + 1.4,
          z: m.z,
        });
      } else if (m.kind === "CAVE_BRUTE") {
        state.bossesDefeated.caveBrute = true;
        state.caveBruteRespawnDay = state.dayNumber + 2;
        events.push({
          type: "CAVE_BRUTE_DEAD",
          x: m.x,
          y: m.y + 1.4,
          z: m.z,
        });
      }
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
        heavy: isHeavy,
        riposte,
      });
    }
    return;
  }

  // 2. Check Iron Ore Vein along crosshair ray (activeZone veins!)
  const activeIronVeins =
    state.activeZone === "CAVE" ? state.caveIronVeins : state.ironVeins;
  let hitVeinIdx = -1;
  let bestVeinPerp = Number.POSITIVE_INFINITY;
  for (let i = 0; i < activeIronVeins.length; i++) {
    const v = activeIronVeins[i];
    if (v.depleted) continue;
    const align = targetAimCheck(
      pose,
      p,
      v.x,
      v.y + 0.52,
      v.z,
      profile.range + 0.35,
      0.85 * v.scale
    );
    if (align && align.perpDist < bestVeinPerp) {
      bestVeinPerp = align.perpDist;
      hitVeinIdx = i;
    }
  }

  if (hitVeinIdx !== -1) {
    const vein = activeIronVeins[hitVeinIdx];
    const effective = profile.orePower > 0;
    events.push({
      type: "MINE",
      x: vein.x,
      y: vein.y + 0.55,
      z: vein.z,
      effective,
    });
    if (effective) {
      const dmg = profile.orePower + (isHeavy ? 1 : 0);
      vein.hp -= dmg;
      if (vein.hp <= 0) {
        vein.depleted = true;
        vein.regrowTimer = IRON_VEIN_REGROW_SECONDS;
        for (let k = 0; k < IRON_ORE_PER_VEIN; k++) {
          const ang = nextStateRand(state) * Math.PI * 2;
          let dx = vein.x + Math.cos(ang) * (0.4 + nextStateRand(state) * 0.45);
          let dz = vein.z + Math.sin(ang) * (0.4 + nextStateRand(state) * 0.45);
          if (state.activeZone === "CAVE") {
            [dx, dz] = constrainEntityToCave(dx, dz, 0.4, state.cavePillars);
          }
          state.drops.push({
            id: allocEntityId(state, "drop"),
            zone: state.activeZone,
            kind: "IRON_ORE",
            amount: 1,
            x: dx,
            y: getActiveFloorHeight(state.activeZone, dx, dz) + 0.55,
            z: dz,
            vx: Math.cos(ang) * 1.4,
            vy: 2.4 + nextStateRand(state) * 0.9,
            vz: Math.sin(ang) * 1.4,
            age: 0,
          });
        }
      }
    }
    return;
  }

  // 2b. Check Coal Vein along crosshair ray (Surface or Deep Mine Cave)
  const activeCoalVeins =
    state.activeZone === "CAVE" ? state.caveCoalVeins : state.coalVeins;
  let hitCoalIdx = -1;
  let bestCoalPerp = Number.POSITIVE_INFINITY;
  for (let i = 0; i < activeCoalVeins.length; i++) {
    const cv = activeCoalVeins[i];
    if (cv.depleted) continue;
    const align = targetAimCheck(
      pose,
      p,
      cv.x,
      cv.y + 0.5,
      cv.z,
      profile.range + 0.35,
      0.85 * cv.scale
    );
    if (align && align.perpDist < bestCoalPerp) {
      bestCoalPerp = align.perpDist;
      hitCoalIdx = i;
    }
  }

  if (hitCoalIdx !== -1) {
    const vein = activeCoalVeins[hitCoalIdx];
    const effective = profile.orePower > 0;
    events.push({
      type: "MINE",
      x: vein.x,
      y: vein.y + 0.52,
      z: vein.z,
      effective,
    });
    if (effective) {
      const dmg = profile.orePower + (isHeavy ? 1 : 0);
      vein.hp -= dmg;
      if (vein.hp <= 0) {
        vein.depleted = true;
        vein.regrowTimer = COAL_VEIN_REGROW_SECONDS;
        for (let k = 0; k < COAL_PER_VEIN; k++) {
          const ang = nextStateRand(state) * Math.PI * 2;
          let dx = vein.x + Math.cos(ang) * (0.4 + nextStateRand(state) * 0.45);
          let dz = vein.z + Math.sin(ang) * (0.4 + nextStateRand(state) * 0.45);
          if (state.activeZone === "CAVE") {
            [dx, dz] = constrainEntityToCave(dx, dz, 0.4, state.cavePillars);
          }
          state.drops.push({
            id: allocEntityId(state, "drop"),
            zone: state.activeZone,
            kind: "COAL",
            amount: 1,
            x: dx,
            y: getActiveFloorHeight(state.activeZone, dx, dz) + 0.55,
            z: dz,
            vx: Math.cos(ang) * 1.4,
            vy: 2.4 + nextStateRand(state) * 0.9,
            vz: Math.sin(ang) * 1.4,
            age: 0,
          });
        }
      }
    }
    return;
  }

  // No trees inside the Cave!
  if (state.activeZone === "CAVE") return;

  // 3. Otherwise check closest live Tree along the active crosshair ray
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
      profile.range + 0.25 + t.trunkRadius * 0.55,
      t.trunkRadius + 0.5
    );
    if (align && align.perpDist < bestTreePerp) {
      bestTreePerp = align.perpDist;
      hitTreeIdx = i;
    }
  }

  if (hitTreeIdx !== -1) {
    const tree = state.trees[hitTreeIdx];
    const chopPower = profile.treePower + (isHeavy ? 1 : 0);
    tree.hp = Math.max(0, tree.hp - chopPower);
    events.push({
      type: "CHOP",
      x: tree.x,
      y: tree.y + 1.2,
      z: tree.z,
      heavy: isHeavy,
    });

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
