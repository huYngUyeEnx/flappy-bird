import {
  CAMPFIRE_FEAR_RADIUS,
  FROST_WOLF_DAMAGE_BONUS,
  FROST_WOLF_HP_MULT,
  FROST_WOLF_SPEED_MULT,
  FROST_WOLF_WINDUP_MAX,
  FROST_WOLF_WINDUP_MIN,
  LANTERN_FEAR_RADIUS,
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
  MONSTER_RECOVER_DURATION,
  MONSTER_SPAWN_INTERVAL,
  MONSTER_SPEED_PER_NIGHT,
  MONSTER_STRIKE_DURATION,
  MONSTER_WINDUP_MAX,
  MONSTER_WINDUP_MIN,
  SNOW_LINE_Y,
  SNOW_WEATHER_START_Y,
  SPIKE_TRAP_DPS,
  SPIKE_TRAP_RADIUS,
  SPIKE_TRAP_SLOW_FACTOR,
  TORCH_FEAR_RADIUS,
  WORLD_RADIUS,
} from "../constants";
import type {
  MonsterEntity,
  MonsterKind,
  StructureEntity,
  SurvivalEvent,
  WorldState,
} from "../types";
import { resolveMonsterStrikeOnPlayer } from "./combat";
import {
  allocEntityId,
  nextStateRand,
  resolveEntityCollisions,
} from "./physics";
import { getGroundHeight } from "./worldGen";

// ============================================================================
// Forest Stalker & Snow Peak Frost Wolf Spawning & Telegraph AI
// ============================================================================

export function spawnMonster(
  state: WorldState,
  events: SurvivalEvent[],
  kind: MonsterKind,
  anchorX: number,
  anchorZ: number,
  minDist: number,
  maxDist: number,
  maxCap: number
): boolean {
  if (state.monsters.length >= maxCap) return false;

  const angle = nextStateRand(state) * Math.PI * 2;
  const dist = minDist + nextStateRand(state) * (maxDist - minDist);
  let sx = anchorX + Math.cos(angle) * dist;
  let sz = anchorZ + Math.sin(angle) * dist;
  const r = Math.hypot(sx, sz);
  if (r > WORLD_RADIUS - 4) {
    sx = (sx / r) * (WORLD_RADIUS - 4);
    sz = (sz / r) * (WORLD_RADIUS - 4);
  }

  const nightNum = state.dayNumber;
  const baseHp = MONSTER_BASE_HP + (nightNum - 1) * MONSTER_HP_PER_NIGHT;
  const baseSpeed = Math.min(
    MONSTER_MAX_SPEED,
    MONSTER_BASE_SPEED + (nightNum - 1) * MONSTER_SPEED_PER_NIGHT
  );
  const baseDamage =
    MONSTER_BASE_DAMAGE + (nightNum - 1) * MONSTER_DAMAGE_PER_NIGHT;

  const isWolf = kind === "FROST_WOLF";
  const maxHp = Math.round(baseHp * (isWolf ? FROST_WOLF_HP_MULT : 1.0));
  const speed = isWolf
    ? Math.min(MONSTER_MAX_SPEED * 1.25, baseSpeed * FROST_WOLF_SPEED_MULT)
    : baseSpeed;
  const damage = isWolf ? baseDamage + FROST_WOLF_DAMAGE_BONUS : baseDamage;

  const monster: MonsterEntity = {
    id: allocEntityId(state, isWolf ? "wolf" : "mob"),
    kind,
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
    attackPhase: "IDLE",
    attackPhaseTimer: 0,
    attackStrikeDealt: false,
    staggerTimer: 0,
    slowTimer: 0,
    trapTickAccum: 0,
    targetFenceId: null,
    attackCooldown: 0.55,
    attackAnimTimer: 0,
    hitFlashTimer: 0,
    growlCooldown: 2 + nextStateRand(state) * 4,
    patrolAngle: nextStateRand(state) * Math.PI * 2,
    patrolTimer: 2 + nextStateRand(state) * 3,
  };

  state.monsters.push(monster);
  events.push({ type: "MONSTER_GROWL", dist });
  return true;
}

export function spawnNightMonster(
  state: WorldState,
  events: SurvivalEvent[]
): void {
  const maxMonsters = Math.min(9, 2 + state.dayNumber);
  const kind: MonsterKind =
    state.player.y >= SNOW_LINE_Y - 0.8 && nextStateRand(state) < 0.72
      ? "FROST_WOLF"
      : "STALKER";
  spawnMonster(
    state,
    events,
    kind,
    state.player.x,
    state.player.z,
    26,
    44,
    maxMonsters
  );
}

function dropLootOnTrapKill(state: WorldState, m: MonsterEntity): void {
  const maxR = WORLD_RADIUS - 2.2;
  const pushDrop = (
    kind: "HIDE" | "RAW_MEAT" | "FROST_CRYSTAL",
    amount: number,
    ang: number
  ) => {
    let dx = m.x + Math.cos(ang) * 0.45;
    let dz = m.z + Math.sin(ang) * 0.45;
    const d = Math.hypot(dx, dz);
    if (d > maxR) {
      dx = (dx / d) * maxR;
      dz = (dz / d) * maxR;
    }
    state.drops.push({
      id: allocEntityId(state, "drop"),
      kind,
      amount,
      x: dx,
      y: getGroundHeight(dx, dz) + 0.5,
      z: dz,
      vx: Math.cos(ang) * 1.1,
      vy: 2.0,
      vz: Math.sin(ang) * 1.1,
      age: 0,
    });
  };
  const a = nextStateRand(state) * Math.PI * 2;
  if (m.kind === "FROST_WOLF") {
    pushDrop("HIDE", 2, a);
    pushDrop("FROST_CRYSTAL", 1, a + 2.1);
    pushDrop("RAW_MEAT", 1, a + 4.2);
  } else {
    pushDrop("HIDE", 1, a);
    pushDrop("RAW_MEAT", 1, a + 2.4);
  }
}

export function updateMonsters(
  state: WorldState,
  dt: number,
  events: SurvivalEvent[]
): void {
  const p = state.player;
  const isBeaconDefending = state.beacon.status === "DEFENDING";

  // 1. Night Forest Spawner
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

  // 2. Alpine Snow Peak Frost Wolf Spawner (active even in daylight when climbing Snow Peak!)
  if (p.y >= SNOW_WEATHER_START_Y && !isBeaconDefending) {
    state.snowMonsterSpawnTimer -= dt;
    if (state.snowMonsterSpawnTimer <= 0) {
      let wolfCount = 0;
      for (let i = 0; i < state.monsters.length; i++) {
        if (state.monsters[i].kind === "FROST_WOLF") wolfCount++;
      }
      if (wolfCount < 3) {
        spawnMonster(
          state,
          events,
          "FROST_WOLF",
          state.beacon.x,
          state.beacon.z,
          16,
          30,
          9
        );
      }
      state.snowMonsterSpawnTimer = 14 + nextStateRand(state) * 6;
    }
  }

  // 3. Summit Beacon 45-second Defense Wave Spawner
  if (isBeaconDefending) {
    state.beacon.waveSpawnTimer -= dt;
    if (state.beacon.waveSpawnTimer <= 0) {
      const waveKind: MonsterKind =
        nextStateRand(state) < 0.72 ? "FROST_WOLF" : "STALKER";
      spawnMonster(
        state,
        events,
        waveKind,
        state.beacon.x,
        state.beacon.z,
        17,
        28,
        7
      );
      state.beacon.waveSpawnTimer = 6.2;
    }
  }

  for (let i = state.monsters.length - 1; i >= 0; i--) {
    const m = state.monsters[i];
    m.attackCooldown = Math.max(0, m.attackCooldown - dt);
    m.attackAnimTimer = Math.max(0, m.attackAnimTimer - dt);
    m.hitFlashTimer = Math.max(0, m.hitFlashTimer - dt);
    m.growlCooldown = Math.max(0, m.growlCooldown - dt);
    m.slowTimer = Math.max(0, m.slowTimer - dt);

    // Check Spike Trap overlap -> 35% slow + periodic bleed damage
    let onSpikeTrap = false;
    for (let sIdx = state.structures.length - 1; sIdx >= 0; sIdx--) {
      const st = state.structures[sIdx];
      if (st.kind !== "SPIKE_TRAP") continue;
      if (Math.hypot(m.x - st.x, m.z - st.z) <= SPIKE_TRAP_RADIUS) {
        onSpikeTrap = true;
        m.slowTimer = 0.6;
        m.trapTickAccum += dt;
        if (m.trapTickAccum >= 0.65) {
          m.trapTickAccum = 0;
          m.hp -= SPIKE_TRAP_DPS * 0.65;
          m.hitFlashTimer = 0.12;
          st.hp -= 3;
          events.push({ type: "TRAP_TRIGGER", x: m.x, y: m.y + 0.35, z: m.z });
          if (st.hp <= 0) {
            const brokenId = st.id;
            state.structures.splice(sIdx, 1);
            events.push({ type: "FENCE_BROKEN", structureId: brokenId });
          }
        }
        break;
      }
    }
    if (!onSpikeTrap) {
      m.trapTickAccum = Math.min(m.trapTickAccum, 0.35);
    }
    if (m.hp <= 0) {
      state.monstersSlain += 1;
      dropLootOnTrapKill(state, m);
      events.push({
        type: "MONSTER_DEAD",
        monsterId: m.id,
        x: m.x,
        y: m.y + 1,
        z: m.z,
      });
      state.monsters.splice(i, 1);
      continue;
    }

    // Daytime retreat into mist (skip during Summit Beacon defense or for alpine Frost Wolves on Snow Peak!)
    const staysActiveInDay =
      isBeaconDefending ||
      (m.kind === "FROST_WOLF" && m.y >= SNOW_WEATHER_START_Y - 0.5);
    if (!state.isNight && !staysActiveInDay) {
      const outLen = Math.hypot(m.x, m.z) || 1;
      const rx = m.x / outLen;
      const rz = m.z / outLen;
      m.attackPhase = "IDLE";
      m.staggerTimer = 0;
      m.x += rx * m.speed * 1.15 * dt;
      m.z += rz * m.speed * 1.15 * dt;
      m.y = getGroundHeight(m.x, m.z);
      m.yaw = Math.atan2(rx, rz);
      if (Math.hypot(m.x, m.z) >= WORLD_RADIUS - 2.5) {
        state.monsters.splice(i, 1);
      }
      continue;
    }

    const effectiveSpeed =
      m.slowTimer > 0 ? m.speed * SPIKE_TRAP_SLOW_FACTOR : m.speed;

    // 0. STAGGERED state (1.6s after Timed Parry or heavy windup interrupt)
    if (m.staggerTimer > 0) {
      m.staggerTimer = Math.max(0, m.staggerTimer - dt);
      m.aiState = "STAGGERED";
      m.attackPhase = "IDLE";
      m.vx *= Math.exp(-7 * dt);
      m.vz *= Math.exp(-7 * dt);
      const [cx, cz] = resolveEntityCollisions(
        m.x + m.vx * dt,
        m.z + m.vz * dt,
        0.52,
        state,
        true
      );
      m.x = cx;
      m.z = cz;
      m.y = getGroundHeight(m.x, m.z);
      continue;
    }

    const dxP = p.x - m.x;
    const dzP = p.z - m.z;
    const distP = Math.hypot(dxP, dzP);

    if (m.growlCooldown <= 0 && distP < 26) {
      events.push({ type: "MONSTER_GROWL", dist: distP });
      m.growlCooldown = 5.5 + nextStateRand(state) * 6.5;
    }

    // Active Player Attack Telegraph State Machine: WINDUP (0.52-0.64s) -> STRIKE -> RECOVER
    if (m.attackPhase !== "IDLE") {
      m.aiState = "ATTACK_PLAYER";
      m.attackPhaseTimer = Math.max(0, m.attackPhaseTimer - dt);
      m.yaw = Math.atan2(dxP, dzP);

      if (m.attackPhase === "WINDUP") {
        // Telegraphed pause: monster plants feet & raises claws before lunging
        m.vx *= Math.exp(-10 * dt);
        m.vz *= Math.exp(-10 * dt);
        if (m.attackPhaseTimer <= 0) {
          m.attackPhase = "STRIKE";
          m.attackPhaseTimer = MONSTER_STRIKE_DURATION;
          m.attackAnimTimer = 0.34;
          m.attackStrikeDealt = false;
          // Short forward lunge impulse on strike release
          const dirX = dxP / (distP || 1);
          const dirZ = dzP / (distP || 1);
          m.vx = dirX * 3.8;
          m.vz = dirZ * 3.8;
        }
      } else if (m.attackPhase === "STRIKE") {
        if (!m.attackStrikeDealt && m.attackPhaseTimer <= MONSTER_STRIKE_DURATION * 0.65) {
          m.attackStrikeDealt = true;
          if (distP <= MONSTER_ATTACK_RANGE + 0.55) {
            resolveMonsterStrikeOnPlayer(state, m, events);
          }
        }
        if (m.attackPhase === "STRIKE" && m.attackPhaseTimer <= 0) {
          m.attackPhase = "RECOVER";
          m.attackPhaseTimer = MONSTER_RECOVER_DURATION;
        }
      } else if (m.attackPhase === "RECOVER") {
        m.vx *= Math.exp(-9 * dt);
        m.vz *= Math.exp(-9 * dt);
        if (m.attackPhaseTimer <= 0) {
          m.attackPhase = "IDLE";
          m.attackCooldown = MONSTER_ATTACK_COOLDOWN;
        }
      }

      const [cx, cz] = resolveEntityCollisions(
        m.x + m.vx * dt,
        m.z + m.vz * dt,
        0.52,
        state,
        true
      );
      m.x = cx;
      m.z = cz;
      m.y = getGroundHeight(m.x, m.z);
      continue;
    }

    // 1. Check Firelight Fear (Lit Campfires & Player Torch / Iron Lantern)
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

    const handFearR =
      p.lightGear === "lantern" ? LANTERN_FEAR_RADIUS : TORCH_FEAR_RADIUS;
    if (
      fleeFromX === null &&
      p.hasTorch &&
      p.torchLit &&
      distP < handFearR
    ) {
      fleeFromX = p.x;
      fleeFromZ = p.z;
    }

    let desiredVx = 0;
    let desiredVz = 0;

    const detectRadius = isBeaconDefending
      ? MONSTER_DETECT_RADIUS * 2.1
      : MONSTER_DETECT_RADIUS;

    if (fleeFromX !== null && fleeFromZ !== null) {
      m.aiState = "FLEE_LIGHT";
      m.targetFenceId = null;
      const fx = m.x - fleeFromX;
      const fz = m.z - fleeFromZ;
      const fLen = Math.hypot(fx, fz) || 1;
      const awayX = fx / fLen;
      const awayZ = fz / fLen;
      desiredVx = (awayX * 0.82 - awayZ * 0.45) * effectiveSpeed * 0.95;
      desiredVz = (awayZ * 0.82 + awayX * 0.45) * effectiveSpeed * 0.95;
      m.yaw = Math.atan2(-awayX, -awayZ);
    } else if (distP <= detectRadius) {
      // Check if a Fence or Stone Wall blocks direct path to player
      let blockingWall: StructureEntity | null = null;
      let blockingDist = 2.65;
      const dirToPX = dxP / (distP || 1);
      const dirToPZ = dzP / (distP || 1);

      for (let sIdx = 0; sIdx < state.structures.length; sIdx++) {
        const s = state.structures[sIdx];
        if (s.kind !== "FENCE" && s.kind !== "STONE_WALL") continue;
        const fdx = s.x - m.x;
        const fdz = s.z - m.z;
        const fDist = Math.hypot(fdx, fdz);
        if (fDist < blockingDist) {
          const alignment = (fdx * dirToPX + fdz * dirToPZ) / (fDist || 1);
          if (alignment > 0.35 && fDist < distP) {
            blockingDist = fDist;
            blockingWall = s;
          }
        }
      }

      if (blockingWall) {
        m.aiState = "ATTACK_FENCE";
        m.targetFenceId = blockingWall.id;
        m.yaw = Math.atan2(blockingWall.x - m.x, blockingWall.z - m.z);
        if (blockingDist > 1.85) {
          desiredVx = ((blockingWall.x - m.x) / blockingDist) * effectiveSpeed * 0.8;
          desiredVz = ((blockingWall.z - m.z) / blockingDist) * effectiveSpeed * 0.8;
        } else if (m.attackCooldown <= 0) {
          m.attackCooldown = MONSTER_ATTACK_COOLDOWN + 0.35;
          m.attackAnimTimer = 0.32;
          blockingWall.hp -= MONSTER_FENCE_DAMAGE;
          events.push({
            type: "FENCE_HIT",
            structureId: blockingWall.id,
            x: blockingWall.x,
            y: blockingWall.y + 0.9,
            z: blockingWall.z,
          });
          if (blockingWall.hp <= 0) {
            const brokenId = blockingWall.id;
            const rmIdx = state.structures.findIndex((st) => st.id === brokenId);
            if (rmIdx !== -1) state.structures.splice(rmIdx, 1);
            events.push({ type: "FENCE_BROKEN", structureId: brokenId });
            m.targetFenceId = null;
          }
        }
      } else if (distP <= MONSTER_ATTACK_RANGE && m.attackCooldown <= 0) {
        // Begin unmistakable WINDUP telegraph before STRIKE!
        m.aiState = "ATTACK_PLAYER";
        m.targetFenceId = null;
        m.yaw = Math.atan2(dxP, dzP);
        m.attackPhase = "WINDUP";
        const wMin =
          m.kind === "FROST_WOLF" ? FROST_WOLF_WINDUP_MIN : MONSTER_WINDUP_MIN;
        const wMax =
          m.kind === "FROST_WOLF" ? FROST_WOLF_WINDUP_MAX : MONSTER_WINDUP_MAX;
        m.attackPhaseTimer = wMin + nextStateRand(state) * (wMax - wMin);
        m.attackStrikeDealt = false;
        events.push({
          type: "MONSTER_WINDUP",
          monsterId: m.id,
          x: m.x,
          y: m.y + 1.45,
          z: m.z,
        });
      } else {
        m.aiState = "CHASE";
        m.targetFenceId = null;
        desiredVx = dirToPX * effectiveSpeed;
        desiredVz = dirToPZ * effectiveSpeed;
        m.yaw = Math.atan2(dirToPX, dirToPZ);
      }
    } else {
      m.aiState = "PATROL";
      m.targetFenceId = null;
      m.patrolTimer -= dt;
      if (m.patrolTimer <= 0) {
        m.patrolTimer = 2.5 + nextStateRand(state) * 3.5;
        m.patrolAngle += (nextStateRand(state) - 0.5) * 1.8;
      }
      desiredVx = Math.cos(m.patrolAngle) * effectiveSpeed * 0.45;
      desiredVz = Math.sin(m.patrolAngle) * effectiveSpeed * 0.45;
      m.yaw = Math.atan2(desiredVx, desiredVz);
    }

    const blend = Math.min(1, dt * 7);
    m.vx += (desiredVx - m.vx) * blend;
    m.vz += (desiredVz - m.vz) * blend;

    const [cx, cz] = resolveEntityCollisions(
      m.x + m.vx * dt,
      m.z + m.vz * dt,
      0.52,
      state,
      true
    );
    m.x = cx;
    m.z = cz;
    m.y = getGroundHeight(m.x, m.z);
  }
}
