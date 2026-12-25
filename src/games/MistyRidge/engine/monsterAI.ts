import {
  CAMPFIRE_FEAR_RADIUS,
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
  TORCH_FEAR_RADIUS,
  WORLD_RADIUS,
} from "../constants";
import type {
  MonsterEntity,
  StructureEntity,
  SurvivalEvent,
  WorldState,
} from "../types";
import {
  allocEntityId,
  nextStateRand,
  resolveEntityCollisions,
} from "./physics";
import { getGroundHeight } from "./worldGen";

// ============================================================================
// Night Forest Stalker Spawning & 4-State AI
// ============================================================================

export function spawnNightMonster(
  state: WorldState,
  events: SurvivalEvent[]
): void {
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

export function updateMonsters(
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
