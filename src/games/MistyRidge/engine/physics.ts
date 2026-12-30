import {
  CAMPFIRE_COLLISION_RADIUS,
  DROP_MAGNET_RANGE,
  FENCE_COLLISION_RADIUS,
  GRAVITY,
  PLAYER_JUMP_VELOCITY,
  PLAYER_RADIUS,
  PLAYER_SPRINT_SPEED,
  PLAYER_WALK_SPEED,
  STAMINA_REGEN_IDLE,
  STAMINA_REGEN_WALK,
  STAMINA_SPRINT_DRAIN,
  WORLD_RADIUS,
} from "../constants";
import type { SurvivalEvent, SurvivalInput, WorldState } from "../types";
import { closestPointOnSegment2D, getFallingTreeFootprint } from "./cameraMath";
import { getGroundHeight } from "./worldGen";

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

  // Drop Physics + Gentle Auto-Magnet Pickup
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
}
