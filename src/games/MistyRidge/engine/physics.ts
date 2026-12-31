import {
  ALTAR_X,
  ALTAR_Z,
  BEACON_COLLISION_RADIUS,
  CAMPFIRE_COLLISION_RADIUS,
  COAL_VEIN_MAX_HP,
  DROP_MAGNET_RANGE,
  FENCE_COLLISION_RADIUS,
  FOREST_FANG_STAMINA_DISCOUNT,
  FURNACE_COLLISION_RADIUS,
  GRAVITY,
  IRON_VEIN_MAX_HP,
  PLAYER_BLOCK_SPEED_MULT,
  PLAYER_JUMP_VELOCITY,
  PLAYER_RADIUS,
  PLAYER_SPRINT_SPEED,
  PLAYER_WALK_SPEED,
  RESOURCE_REGROW_SAFE_CAMP_RADIUS,
  RESTED_STAMINA_REGEN_MULT,
  SHELTER_COLLISION_RADIUS,
  STAMINA_REGEN_BLOCK,
  STAMINA_REGEN_IDLE,
  STAMINA_REGEN_WALK,
  STAMINA_SPRINT_DRAIN,
  WORKBENCH_COLLISION_RADIUS,
  WORLD_RADIUS,
} from "../constants";
import type { SurvivalEvent, SurvivalInput, WorldState, ZoneId } from "../types";
import { closestPointOnSegment2D, getFallingTreeFootprint } from "./cameraMath";
import {
  constrainEntityToCave,
  getCaveCeilingHeight,
  getCaveFloorHeight,
} from "./caveGen";
import { getGroundHeight } from "./worldGen";

export function getActiveFloorHeight(
  zone: ZoneId,
  x: number,
  z: number
): number {
  return zone === "CAVE" ? getCaveFloorHeight(x, z) : getGroundHeight(x, z);
}

// ============================================================================
// Pure Deterministic State Helpers (ready for Online delta-sync)
// ============================================================================

export function nextStateRand(state: WorldState): number {
  state.rngState = (state.rngState * 1664525 + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}

export function allocEntityId(state: WorldState, prefix: string): string {
  const id = `${prefix}-${String(state.nextEntitySeq).padStart(4, "0")}`;
  state.nextEntitySeq += 1;
  return id;
}

// ============================================================================
// Solid Collision Resolution (Trees, Falling Trunks, Structures, Ridge Edge)
// ============================================================================

export function pushOutOfCircle(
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

export function resolveEntityCollisions(
  x: number,
  z: number,
  radius: number,
  state: WorldState,
  includeFences = true,
  zone: ZoneId = state.activeZone
): [number, number] {
  if (zone === "CAVE") {
    return constrainEntityToCave(x, z, radius, state.cavePillars);
  }

  let nx = x;
  let nz = z;

  // Keep inside playable misty plateau ridge
  const distFromCenter = Math.hypot(nx, nz);
  const maxR = WORLD_RADIUS - 1.2;
  if (distFromCenter > maxR) {
    nx = (nx / distFromCenter) * maxR;
    nz = (nz / distFromCenter) * maxR;
  }

  // Solid Summit Beacon plinth & Stone Altar collision on Surface
  [nx, nz] = pushOutOfCircle(
    nx,
    nz,
    state.beacon.x,
    state.beacon.z,
    radius + BEACON_COLLISION_RADIUS
  );
  [nx, nz] = pushOutOfCircle(nx, nz, ALTAR_X, ALTAR_Z, radius + 1.25);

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
    if (s.kind === "SPIKE_TRAP") continue; // Walkable spike bed
    if (s.kind === "CAMPFIRE") {
      [nx, nz] = pushOutOfCircle(
        nx,
        nz,
        s.x,
        s.z,
        radius + CAMPFIRE_COLLISION_RADIUS
      );
    } else if (s.kind === "WORKBENCH") {
      [nx, nz] = pushOutOfCircle(
        nx,
        nz,
        s.x,
        s.z,
        radius + WORKBENCH_COLLISION_RADIUS
      );
    } else if (s.kind === "FURNACE") {
      [nx, nz] = pushOutOfCircle(
        nx,
        nz,
        s.x,
        s.z,
        radius + FURNACE_COLLISION_RADIUS
      );
    } else if (s.kind === "SHELTER") {
      [nx, nz] = pushOutOfCircle(
        nx,
        nz,
        s.x,
        s.z,
        radius + SHELTER_COLLISION_RADIUS
      );
    } else if (includeFences && (s.kind === "FENCE" || s.kind === "STONE_WALL")) {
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
// Player Movement, Stamina, Grounding & Footsteps
// ============================================================================

export function stepPlayerMovement(
  state: WorldState,
  input: SurvivalInput,
  dt: number,
  events: SurvivalEvent[]
): void {
  const p = state.player;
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

  const wantsSprint =
    !p.isBlocking && input.sprint && p.isMoving && p.stamina > 2;
  p.isSprinting = wantsSprint;
  const moveSpeed = p.isBlocking
    ? PLAYER_WALK_SPEED * PLAYER_BLOCK_SPEED_MULT
    : wantsSprint
      ? PLAYER_SPRINT_SPEED
      : PLAYER_WALK_SPEED;

  const fangMult = p.hasForestFang ? 1 - FOREST_FANG_STAMINA_DISCOUNT : 1.0;
  const restedMult = p.restedTimer > 0 ? RESTED_STAMINA_REGEN_MULT : 1.0;

  if (wantsSprint) {
    p.stamina = Math.max(0, p.stamina - STAMINA_SPRINT_DRAIN * fangMult * dt);
  } else if (p.isBlocking) {
    p.stamina = Math.min(
      p.maxStamina,
      p.stamina + STAMINA_REGEN_BLOCK * restedMult * dt
    );
  } else {
    const regen = (p.isMoving ? STAMINA_REGEN_WALK : STAMINA_REGEN_IDLE) * restedMult;
    p.stamina = Math.min(p.maxStamina, p.stamina + regen * dt);
  }

  p.vx = moveX * moveSpeed;
  p.vz = moveZ * moveSpeed;

  const jumpCost = 8 * fangMult;
  if (input.jump && p.grounded && p.stamina >= jumpCost) {
    p.vy = PLAYER_JUMP_VELOCITY;
    p.grounded = false;
    p.stamina = Math.max(0, p.stamina - jumpCost);
  }

  const [resolvedX, resolvedZ] = resolveEntityCollisions(
    p.x + p.vx * dt,
    p.z + p.vz * dt,
    PLAYER_RADIUS,
    state,
    true,
    state.activeZone
  );
  p.x = resolvedX;
  p.z = resolvedZ;

  const groundY = getActiveFloorHeight(state.activeZone, p.x, p.z);
  const ceilMaxY =
    state.activeZone === "CAVE"
      ? getCaveCeilingHeight(p.x, p.z) - 1.85
      : Number.POSITIVE_INFINITY;
  if (!p.grounded || p.vy > 0) {
    p.vy += GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y > ceilMaxY) {
      p.y = ceilMaxY;
      p.vy = Math.min(0, p.vy);
    }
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
}

// ============================================================================
// Falling Trees -> Scattered Wood Logs, Berry Regrowth & Drop Auto-Magnet
// ============================================================================

export function stepFallingTreesAndDrops(
  state: WorldState,
  dt: number,
  events: SurvivalEvent[]
): void {
  const p = state.player;

  // Falling Trees Animation -> Spawn Scattered Wood Logs evenly along fallen trunk length
  for (let i = state.fallingTrees.length - 1; i >= 0; i--) {
    const ft = state.fallingTrees[i];
    ft.timer += dt;
    if (ft.timer >= ft.duration) {
      const dropCount = Math.max(1, ft.woodYield);
      const trunkSpan = Math.max(2.2, ft.height * ft.fallReachFactor * 0.85);
      const maxDropR = WORLD_RADIUS - 2.2;
      for (let k = 0; k < dropCount; k++) {
        const tFrac = dropCount === 1 ? 0.5 : k / (dropCount - 1);
        const offsetAlong = 1.2 + tFrac * trunkSpan;
        const sideBase = (k % 2 === 0 ? 1 : -1) * 0.34;
        const sideJitter = sideBase + (nextStateRand(state) - 0.5) * 0.65;
        let dx = ft.x + ft.fallDirX * offsetAlong - ft.fallDirZ * sideJitter;
        let dz = ft.z + ft.fallDirZ * offsetAlong + ft.fallDirX * sideJitter;
        const dropDist = Math.hypot(dx, dz);
        if (dropDist > maxDropR) {
          dx = (dx / dropDist) * maxDropR;
          dz = (dz / dropDist) * maxDropR;
        }
        state.drops.push({
          id: allocEntityId(state, "drop"),
          zone: "SURFACE",
          kind: "WOOD",
          amount: 1,
          x: dx,
          y: getGroundHeight(dx, dz) + 0.65,
          z: dz,
          vx: (nextStateRand(state) - 0.5) * 1.8,
          vy: 2.1 + nextStateRand(state) * 1.3,
          vz: (nextStateRand(state) - 0.5) * 1.8,
          age: 0,
        });
      }
      state.fallingTrees.splice(i, 1);
    }
  }

  // Helper: new Phase 3A nodes only regrow outside > 12m from spawn & any camp structure
  const isOutsideCampZone = (x: number, z: number): boolean => {
    if (Math.hypot(x, z) <= RESOURCE_REGROW_SAFE_CAMP_RADIUS) return false;
    for (let sIdx = 0; sIdx < state.structures.length; sIdx++) {
      const s = state.structures[sIdx];
      if (
        (s.kind === "CAMPFIRE" || s.kind === "SHELTER" || s.kind === "WORKBENCH") &&
        Math.hypot(x - s.x, z - s.z) <= RESOURCE_REGROW_SAFE_CAMP_RADIUS
      ) {
        return false;
      }
    }
    return true;
  };

  // Berry Bush Regrowth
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

  // Fiber Regrowth (slow respawn outside > 12m camp radius)
  for (let i = 0; i < state.fibers.length; i++) {
    const f = state.fibers[i];
    if (f.harvested) {
      f.regrowTimer -= dt;
      if (f.regrowTimer <= 0 && isOutsideCampZone(f.x, f.z)) {
        f.harvested = false;
        f.regrowTimer = 0;
      }
    }
  }

  // Iron Ore Vein Regrowth (slow respawn outside > 12m camp radius)
  for (let i = 0; i < state.ironVeins.length; i++) {
    const v = state.ironVeins[i];
    if (v.depleted) {
      v.regrowTimer -= dt;
      if (v.regrowTimer <= 0 && isOutsideCampZone(v.x, v.z)) {
        v.depleted = false;
        v.hp = IRON_VEIN_MAX_HP;
        v.regrowTimer = 0;
      }
    }
  }

  // Surface Coal Vein Regrowth (slow respawn outside > 12m camp radius)
  for (let i = 0; i < state.coalVeins.length; i++) {
    const cv = state.coalVeins[i];
    if (cv.depleted) {
      cv.regrowTimer -= dt;
      if (cv.regrowTimer <= 0 && isOutsideCampZone(cv.x, cv.z)) {
        cv.depleted = false;
        cv.hp = COAL_VEIN_MAX_HP;
        cv.regrowTimer = 0;
      }
    }
  }

  // Cave Iron & Coal Vein Regrowth (slow respawn over time / new day)
  for (let i = 0; i < state.caveIronVeins.length; i++) {
    const v = state.caveIronVeins[i];
    if (v.depleted) {
      v.regrowTimer -= dt;
      if (v.regrowTimer <= 0 && state.activeZone === "SURFACE") {
        v.depleted = false;
        v.hp = IRON_VEIN_MAX_HP;
        v.regrowTimer = 0;
      }
    }
  }
  for (let i = 0; i < state.caveCoalVeins.length; i++) {
    const cv = state.caveCoalVeins[i];
    if (cv.depleted) {
      cv.regrowTimer -= dt;
      if (cv.regrowTimer <= 0 && state.activeZone === "SURFACE") {
        cv.depleted = false;
        cv.hp = COAL_VEIN_MAX_HP;
        cv.regrowTimer = 0;
      }
    }
  }

  // Frost Crystal Regrowth on Snow Peak
  for (let i = 0; i < state.frostCrystals.length; i++) {
    const c = state.frostCrystals[i];
    if (c.harvested) {
      c.regrowTimer -= dt;
      if (c.regrowTimer <= 0 && isOutsideCampZone(c.x, c.z)) {
        c.harvested = false;
        c.regrowTimer = 0;
      }
    }
  }

  // Drop Physics + Gentle Auto-Magnet Pickup (strictly isolated per active zone!)
  for (let i = state.drops.length - 1; i >= 0; i--) {
    const d = state.drops[i];
    if (d.zone !== state.activeZone) continue;

    d.age += dt;
    d.x += d.vx * dt;
    d.z += d.vz * dt;
    d.vx *= Math.exp(-5 * dt);
    d.vz *= Math.exp(-5 * dt);
    const dgY = getActiveFloorHeight(d.zone, d.x, d.z) + 0.16;
    if (d.y > dgY || d.vy > 0) {
      d.vy += GRAVITY * dt;
      d.y += d.vy * dt;
      if (d.y <= dgY) {
        d.y = dgY;
        d.vy = 0;
      }
    }

    const distToPlayer = Math.hypot(d.x - p.x, d.z - p.z);
    if (d.age > 0.35 && distToPlayer < DROP_MAGNET_RANGE) {
      const pull = Math.min(1, dt * 11);
      d.x += (p.x - d.x) * pull;
      d.z += (p.z - d.z) * pull;
      if (distToPlayer < 0.85) {
        if (d.kind === "WOOD") p.wood += d.amount;
        else if (d.kind === "STONE") p.stone += d.amount;
        else if (d.kind === "BERRY") p.berries += d.amount;
        else if (d.kind === "FIBER") p.fiber += d.amount;
        else if (d.kind === "IRON_ORE") p.ironOre += d.amount;
        else if (d.kind === "COAL") p.coal += d.amount;
        else if (d.kind === "HIDE") p.hide += d.amount;
        else if (d.kind === "RAW_MEAT") p.rawMeat += d.amount;
        else if (d.kind === "FROST_CRYSTAL") p.frostCrystal += d.amount;
        else if (d.kind === "ANCIENT_CORE") p.ancientCore += d.amount;
        else if (d.kind === "FOREST_FANG") p.hasForestFang = true;
        events.push({ type: "PICKUP", kind: d.kind, amount: d.amount });
        state.drops.splice(i, 1);
      }
    }
  }
}
