import {
  ARENA_RADIUS,
  BLOCK_MOVE_MULTIPLIER,
  BLOCK_STAMINA_DRAIN_PER_SEC,
  COMBO_DAMAGE_SCALING,
  COMBO_RESET_TIME,
  COUNTER_DAMAGE_MULTIPLIER,
  COUNTER_HITSTUN_BONUS,
  DASH_COOLDOWN,
  DASH_DURATION,
  DASH_SPEED,
  DASH_STAMINA_COST,
  GRAVITY,
  GROUND_FRICTION,
  GUARD_BREAK_DURATION,
  HIT_FLASH_DURATION,
  HITSTOP_COUNTER_BONUS,
  HITSTOP_GUARD_BREAK,
  HITSTOP_LIGHT,
  HITSTOP_PARRY,
  INTRO_DURATION,
  JUMP_VELOCITY,
  KNOCKDOWN_DURATION,
  KO_DURATION,
  KO_SLOWMO_DURATION,
  KO_SLOWMO_SCALE,
  MAX_HP,
  MAX_RAGE,
  MAX_STAMINA,
  MOVE_DATA,
  MOVE_SPEED,
  P1_START_X,
  P1_START_Z,
  P2_START_X,
  P2_START_Z,
  PARRY_POSE_DURATION,
  PARRY_RAGE_GAIN,
  PARRY_STAMINA_RESTORE,
  PARRY_STUN_DURATION,
  PARRY_WINDOW,
  PUSHBOX_RADIUS,
  ROUND_OVER_DURATION,
  ROUND_TIME_SECONDS,
  ROUNDS_TO_WIN,
  SIDESTEP_SPEED,
  STAMINA_REGEN_PER_SEC,
} from "../constants";
import {
  AttackAction,
  BotDifficulty,
  CombatEvent,
  CombatState,
  FighterAction,
  FighterSide,
  FighterState,
  GameMode,
  InputState,
  MatchSnapshot,
  SimulationStepResult,
} from "../types";

// ============================================================================
// Angle & Vector Utilities (Pure Math)
// ============================================================================

export function normalizeAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function shortestAngleDelta(from: number, to: number): number {
  return normalizeAngle(to - from);
}

export function shortestAngleLerp(from: number, to: number, t: number): number {
  const clampedT = Math.max(0, Math.min(1, t));
  return normalizeAngle(from + shortestAngleDelta(from, to) * clampedT);
}

export function isAttackAction(action: FighterAction): action is AttackAction {
  return (
    action === "LIGHT_PUNCH" ||
    action === "HEAVY_KICK" ||
    action === "UPPERCUT" ||
    action === "SPIN_KICK" ||
    action === "SPECIAL_BURST"
  );
}

function clampToArena(f: FighterState): FighterState {
  const dist = Math.hypot(f.x, f.z);
  if (dist <= ARENA_RADIUS) return f;

  const nx = f.x / dist;
  const nz = f.z / dist;
  const radialVel = f.vx * nx + f.vz * nz;

  return {
    ...f,
    x: nx * ARENA_RADIUS,
    z: nz * ARENA_RADIUS,
    vx: radialVel > 0 ? f.vx - radialVel * nx : f.vx,
    vz: radialVel > 0 ? f.vz - radialVel * nz : f.vz,
  };
}

function getComboScaling(hitIndex1Based: number): number {
  const idx = Math.max(
    0,
    Math.min(COMBO_DAMAGE_SCALING.length - 1, hitIndex1Based - 1)
  );
  return COMBO_DAMAGE_SCALING[idx];
}

// ============================================================================
// Factory & Snapshot Helpers
// ============================================================================

function createFighter(
  side: FighterSide,
  name: string,
  x: number,
  z: number,
  facingYaw: number,
  initialRage = 0
): FighterState {
  return {
    side,
    name,
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    facingYaw,
    hp: MAX_HP,
    maxHp: MAX_HP,
    stamina: MAX_STAMINA,
    maxStamina: MAX_STAMINA,
    rage: Math.max(0, Math.min(MAX_RAGE, initialRage)),
    maxRage: MAX_RAGE,
    action: "IDLE",
    actionTimer: 0,
    actionDuration: 0,
    hitAppliedThisAction: false,
    swingEventEmitted: false,
    grounded: true,
    sidestepDir: 0,
    dashCooldown: 0,
    comboStep: 0,
    comboCount: 0,
    comboTimer: 0,
    comboBufferAction: null,
    blockHoldTime: 0,
    parryFlashTimer: 0,
    guardBrokenTimer: 0,
    hitFlashTimer: 0,
  };
}

export function createInitialCombatState(
  mode: GameMode,
  difficulty: BotDifficulty = "MEDIUM",
  p1Name = "MINH ĐỎ",
  p2Name?: string
): CombatState {
  const resolvedP2Name =
    p2Name ??
    (mode === "VS_BOT"
      ? difficulty === "EASY"
        ? "BOT TẬP SỰ"
        : difficulty === "HARD"
          ? "CAO THỦ PHỐ CỔ"
          : "BOT PHỐ CỔ"
      : "LONG XANH");

  return {
    mode,
    difficulty,
    phase: "INTRO",
    roundNumber: 1,
    roundTimer: ROUND_TIME_SECONDS,
    phaseTimer: INTRO_DURATION,
    p1Wins: 0,
    p2Wins: 0,
    roundWinner: null,
    matchWinner: null,
    hitStopTimer: 0,
    koSlowMoTimer: 0,
    p1: createFighter("p1", p1Name, P1_START_X, P1_START_Z, Math.PI / 2, 0),
    p2: createFighter(
      "p2",
      resolvedP2Name,
      P2_START_X,
      P2_START_Z,
      -Math.PI / 2,
      0
    ),
  };
}

function resetFightersForRound(state: CombatState): CombatState {
  return {
    ...state,
    phase: "INTRO",
    roundNumber: state.roundNumber + 1,
    roundTimer: ROUND_TIME_SECONDS,
    phaseTimer: INTRO_DURATION,
    roundWinner: null,
    hitStopTimer: 0,
    koSlowMoTimer: 0,
    // Carry Rage across rounds for Best-of-3 tactical tension
    p1: createFighter(
      "p1",
      state.p1.name,
      P1_START_X,
      P1_START_Z,
      Math.PI / 2,
      state.p1.rage
    ),
    p2: createFighter(
      "p2",
      state.p2.name,
      P2_START_X,
      P2_START_Z,
      -Math.PI / 2,
      state.p2.rage
    ),
  };
}

export function createMatchSnapshot(
  state: CombatState,
  cameraYaw: number
): MatchSnapshot {
  return {
    mode: state.mode,
    difficulty: state.difficulty,
    phase: state.phase,
    roundNumber: state.roundNumber,
    roundTimer: state.roundTimer,
    p1Wins: state.p1Wins,
    p2Wins: state.p2Wins,
    roundWinner: state.roundWinner,
    matchWinner: state.matchWinner,
    cameraYaw,
    koSlowMoActive: state.koSlowMoTimer > 0,
    p1: {
      name: state.p1.name,
      hp: state.p1.hp,
      maxHp: state.p1.maxHp,
      stamina: state.p1.stamina,
      maxStamina: state.p1.maxStamina,
      rage: state.p1.rage,
      maxRage: state.p1.maxRage,
      action: state.p1.action,
      comboStep: state.p1.comboStep,
      comboCount: state.p1.comboCount,
      guardBroken: state.p1.guardBrokenTimer > 0,
      parryFlash: state.p1.parryFlashTimer > 0,
    },
    p2: {
      name: state.p2.name,
      hp: state.p2.hp,
      maxHp: state.p2.maxHp,
      stamina: state.p2.stamina,
      maxStamina: state.p2.maxStamina,
      rage: state.p2.rage,
      maxRage: state.p2.maxRage,
      action: state.p2.action,
      comboStep: state.p2.comboStep,
      comboCount: state.p2.comboCount,
      guardBroken: state.p2.guardBrokenTimer > 0,
      parryFlash: state.p2.parryFlashTimer > 0,
    },
  };
}

// ============================================================================
// Attack Initiation Helper
// ============================================================================

function beginAttack(
  f: FighterState,
  action: AttackAction,
  comboStep: 0 | 1 | 2 | 3,
  lockYaw: number,
  events: CombatEvent[]
): FighterState {
  const m = MOVE_DATA[action];
  const isSpecial = action === "SPECIAL_BURST";
  const next: FighterState = {
    ...f,
    action,
    actionTimer: 0,
    actionDuration: m.startup + m.active + m.recovery,
    hitAppliedThisAction: false,
    swingEventEmitted: false,
    comboStep,
    comboBufferAction: null,
    blockHoldTime: 0,
    sidestepDir: 0,
    facingYaw: lockYaw,
    stamina: isSpecial ? f.stamina : Math.max(0, f.stamina - m.staminaCost),
    rage: isSpecial ? 0 : f.rage,
    vx: Math.sin(lockYaw) * m.lungeSpeed,
    vz: Math.cos(lockYaw) * m.lungeSpeed,
  };

  if (isSpecial) {
    events.push({
      type: "SPECIAL_ACTIVATE",
      fighter: f.side,
      x: f.x,
      y: f.y,
      z: f.z,
      facingYaw: lockYaw,
    });
  }

  return next;
}

// ============================================================================
// Per-Fighter Kinematics & State Machine
// ============================================================================

function isLockedInAction(action: FighterAction): boolean {
  return (
    isAttackAction(action) ||
    action === "DASH" ||
    action === "PARRY" ||
    action === "GUARD_BREAK" ||
    action === "HIT_STUN" ||
    action === "KNOCKDOWN" ||
    action === "KO" ||
    action === "VICTORY"
  );
}

function updateFighterPreCollision(
  self: FighterState,
  opp: FighterState,
  input: InputState,
  dt: number,
  cameraYaw: number,
  canAct: boolean,
  events: CombatEvent[]
): FighterState {
  let f: FighterState = {
    ...self,
    dashCooldown: Math.max(0, self.dashCooldown - dt),
    actionTimer: self.actionTimer + dt,
    comboTimer: Math.max(0, self.comboTimer - dt),
    parryFlashTimer: Math.max(0, self.parryFlashTimer - dt),
    guardBrokenTimer: Math.max(0, self.guardBrokenTimer - dt),
    hitFlashTimer: Math.max(0, self.hitFlashTimer - dt),
  };

  if (f.comboTimer === 0 && f.comboCount > 0) {
    f.comboCount = 0;
  }

  // Direction toward opponent on XZ plane
  const toOppX = opp.x - f.x;
  const toOppZ = opp.z - f.z;
  const distToOpp = Math.hypot(toOppX, toOppZ);
  const lockYaw =
    distToOpp > 0.001 ? Math.atan2(toOppX, toOppZ) : f.facingYaw;

  // Input Buffering during LIGHT_PUNCH (Steps 1 & 2) so combos chain fluidly!
  if (
    canAct &&
    f.action === "LIGHT_PUNCH" &&
    (f.comboStep === 1 || f.comboStep === 2) &&
    f.actionTimer >= 0.035
  ) {
    if (input.special && f.rage >= MAX_RAGE) {
      f.comboBufferAction = "SPECIAL_BURST";
    } else if (input.heavyKick) {
      f.comboBufferAction = "HEAVY_KICK";
    } else if (input.lightPunch) {
      f.comboBufferAction = "LIGHT_PUNCH";
    }
  }

  // Execute buffered combo follow-up once inside the cancel window
  if (
    canAct &&
    f.action === "LIGHT_PUNCH" &&
    f.comboBufferAction !== null &&
    (f.comboStep === 1 || f.comboStep === 2)
  ) {
    const lpMove = MOVE_DATA.LIGHT_PUNCH;
    const pastActiveOnset = f.actionTimer >= lpMove.startup + lpMove.active * 0.55;
    const readyToCancel =
      f.hitAppliedThisAction
        ? f.actionTimer >= lpMove.startup + 0.045
        : pastActiveOnset;

    if (readyToCancel) {
      const buffered = f.comboBufferAction;
      if (buffered === "SPECIAL_BURST" && f.rage >= MAX_RAGE && f.grounded) {
        f = beginAttack(f, "SPECIAL_BURST", 0, lockYaw, events);
      } else if (
        buffered === "HEAVY_KICK" &&
        f.grounded &&
        f.stamina >= MOVE_DATA.SPIN_KICK.staminaCost
      ) {
        f = beginAttack(f, "SPIN_KICK", 3, lockYaw, events);
      } else if (buffered === "LIGHT_PUNCH") {
        if (
          f.comboStep === 1 &&
          f.stamina >= MOVE_DATA.LIGHT_PUNCH.staminaCost
        ) {
          // Step 2: Cross / Hook
          f = beginAttack(f, "LIGHT_PUNCH", 2, lockYaw, events);
        } else if (
          f.comboStep === 2 &&
          f.grounded &&
          f.stamina >= MOVE_DATA.UPPERCUT.staminaCost
        ) {
          // Step 3: Launching Uppercut Finisher
          f = beginAttack(f, "UPPERCUT", 3, lockYaw, events);
        } else {
          f.comboBufferAction = null;
        }
      } else {
        f.comboBufferAction = null;
      }
    }
  }

  // Emit SWING event right before active frames begin (for whoosh audio & swing arc VFX)
  if (isAttackAction(f.action) && !f.swingEventEmitted) {
    const m = MOVE_DATA[f.action];
    if (f.actionTimer >= m.startup * 0.45) {
      f.swingEventEmitted = true;
      events.push({
        type: "SWING",
        attacker: f.side,
        move: f.action,
        comboStep: f.comboStep,
        x: f.x,
        y: f.y,
        z: f.z,
        facingYaw: f.facingYaw,
      });
    }
  }

  // Complete timed actions
  if (
    (isAttackAction(f.action) ||
      f.action === "DASH" ||
      f.action === "PARRY" ||
      f.action === "GUARD_BREAK" ||
      f.action === "HIT_STUN" ||
      f.action === "KNOCKDOWN") &&
    f.actionTimer >= f.actionDuration
  ) {
    const wasGuardBroken = f.action === "GUARD_BREAK";
    f.action = f.grounded ? "IDLE" : "JUMP";
    f.actionTimer = 0;
    f.actionDuration = 0;
    f.hitAppliedThisAction = false;
    f.swingEventEmitted = false;
    f.sidestepDir = 0;
    f.comboStep = 0;
    f.comboBufferAction = null;
    if (wasGuardBroken && f.stamina < 30) {
      // Recover a small breath of stamina right after surviving Guard Break
      f.stamina = Math.min(f.maxStamina, f.stamina + 30);
    }
  }

  // Facing Yaw Lock-On Logic:
  // Track smoothly during neutral/movement/block/parry, lightly in early startup,
  // then LOCK during active frames so 3D sidesteps cleanly dodge straight strikes!
  if (
    f.action === "IDLE" ||
    f.action === "MOVE" ||
    f.action === "SIDESTEP" ||
    f.action === "BLOCK" ||
    f.action === "PARRY" ||
    f.action === "JUMP"
  ) {
    f.facingYaw = shortestAngleLerp(
      f.facingYaw,
      lockYaw,
      Math.min(1, dt * 16)
    );
  } else if (isAttackAction(f.action)) {
    const move = MOVE_DATA[f.action];
    if (f.actionTimer < move.startup * 0.45) {
      f.facingYaw = shortestAngleLerp(
        f.facingYaw,
        lockYaw,
        Math.min(1, dt * 7.5)
      );
    }
  }

  // Screen-relative movement basis derived from cameraYaw
  const camFwdX = -Math.sin(cameraYaw);
  const camFwdZ = -Math.cos(cameraYaw);
  const camRightX = Math.cos(cameraYaw);
  const camRightZ = -Math.sin(cameraYaw);

  const buildWorldMoveDir = (): {
    dx: number;
    dz: number;
    isPureSidestep: boolean;
  } => {
    const sx = input.moveScreenX;
    const sd = input.moveDepth;
    if (sx === 0 && sd === 0) {
      return { dx: 0, dz: 0, isPureSidestep: false };
    }

    // Pure depth input (W / S) while facing opponent -> smooth 360° circular orbit tangent
    if (sx === 0 && sd !== 0 && distToOpp > 0.45 && distToOpp < 5.2) {
      const rx = toOppX / distToOpp;
      const rz = toOppZ / distToOpp;
      const radialDot = camFwdX * rx + camFwdZ * rz;
      let tx = camFwdX - radialDot * rx;
      let tz = camFwdZ - radialDot * rz;
      const tLen = Math.hypot(tx, tz);
      if (tLen > 0.1) {
        tx = (tx / tLen) * sd;
        tz = (tz / tLen) * sd;
        return { dx: tx, dz: tz, isPureSidestep: true };
      }
    }

    let wx = sx * camRightX + sd * camFwdX;
    let wz = sx * camRightZ + sd * camFwdZ;
    const len = Math.hypot(wx, wz);
    if (len > 0.001) {
      wx /= len;
      wz /= len;
    }
    return {
      dx: wx,
      dz: wz,
      isPureSidestep: sd !== 0 && sx === 0,
    };
  };

  // Process Player Actions when controllable
  if (canAct && !isLockedInAction(f.action)) {
    const moveVec = buildWorldMoveDir();

    // 1. Special Burst (consumes 100 Rage)
    if (input.special && f.grounded && f.rage >= MAX_RAGE) {
      f = beginAttack(f, "SPECIAL_BURST", 0, lockYaw, events);
    } else if (
      input.heavyKick &&
      f.grounded &&
      f.stamina >= MOVE_DATA.HEAVY_KICK.staminaCost
    ) {
      // 2. Heavy Kick
      f = beginAttack(f, "HEAVY_KICK", 0, lockYaw, events);
    } else if (
      input.lightPunch &&
      f.stamina >= MOVE_DATA.LIGHT_PUNCH.staminaCost
    ) {
      // 3. Light Punch (Combo Step 1: Jab)
      f = beginAttack(f, "LIGHT_PUNCH", 1, lockYaw, events);
    } else if (
      input.dash &&
      f.grounded &&
      f.dashCooldown <= 0 &&
      f.stamina >= DASH_STAMINA_COST
    ) {
      // 4. Directional 3D Dash
      const hasInputDir = moveVec.dx !== 0 || moveVec.dz !== 0;
      const dashX = hasInputDir ? moveVec.dx : Math.sin(f.facingYaw);
      const dashZ = hasInputDir ? moveVec.dz : Math.cos(f.facingYaw);
      f.action = "DASH";
      f.actionTimer = 0;
      f.actionDuration = DASH_DURATION;
      f.dashCooldown = DASH_COOLDOWN;
      f.stamina = Math.max(0, f.stamina - DASH_STAMINA_COST);
      f.vx = dashX * DASH_SPEED;
      f.vz = dashZ * DASH_SPEED;
      f.sidestepDir = 0;
      f.blockHoldTime = 0;
      events.push({
        type: "DASH_START",
        fighter: f.side,
        x: f.x,
        y: f.y,
        z: f.z,
        dirX: dashX,
        dirZ: dashZ,
      });
    } else if (input.jump && f.grounded) {
      // 5. Jump
      f.vy = JUMP_VELOCITY;
      f.grounded = false;
      f.action = "JUMP";
      f.actionTimer = 0;
      f.vx = moveVec.dx * MOVE_SPEED * 0.9;
      f.vz = moveVec.dz * MOVE_SPEED * 0.9;
      f.sidestepDir = 0;
      f.blockHoldTime = 0;
    } else if (
      input.block &&
      f.grounded &&
      f.guardBrokenTimer <= 0 &&
      f.stamina > 1
    ) {
      // 6. Guard / Block (first 0.18s triggers Parry if struck!)
      const wasBlocking = f.action === "BLOCK";
      f.action = "BLOCK";
      f.blockHoldTime = wasBlocking ? f.blockHoldTime + dt : 0;
      f.stamina = Math.max(0, f.stamina - BLOCK_STAMINA_DRAIN_PER_SEC * dt);
      f.vx = moveVec.dx * MOVE_SPEED * BLOCK_MOVE_MULTIPLIER;
      f.vz = moveVec.dz * MOVE_SPEED * BLOCK_MOVE_MULTIPLIER;
      f.sidestepDir = 0;
    } else if (moveVec.dx !== 0 || moveVec.dz !== 0) {
      // 7. Free 3D Movement & Sidestep
      const speed = moveVec.isPureSidestep ? SIDESTEP_SPEED : MOVE_SPEED;
      f.vx = moveVec.dx * speed;
      f.vz = moveVec.dz * speed;
      f.blockHoldTime = 0;

      const rightX = Math.cos(f.facingYaw);
      const rightZ = -Math.sin(f.facingYaw);
      const lateralDot = moveVec.dx * rightX + moveVec.dz * rightZ;

      if (f.grounded) {
        if (moveVec.isPureSidestep || Math.abs(lateralDot) > 0.72) {
          f.action = "SIDESTEP";
          f.sidestepDir = lateralDot >= 0 ? 1 : -1;
        } else {
          f.action = "MOVE";
          f.sidestepDir = 0;
        }
      }
    } else {
      // Neutral Idle
      f.blockHoldTime = 0;
      if (f.grounded) {
        f.action = "IDLE";
        f.sidestepDir = 0;
      }
      const damp = Math.exp(-GROUND_FRICTION * dt);
      f.vx *= damp;
      f.vz *= damp;
    }
  } else {
    if (f.action !== "BLOCK") {
      f.blockHoldTime = 0;
    }

    if (
      f.action === "HIT_STUN" ||
      f.action === "GUARD_BREAK" ||
      f.action === "PARRY" ||
      f.action === "KNOCKDOWN" ||
      f.action === "KO" ||
      isAttackAction(f.action) ||
      f.action === "VICTORY" ||
      !canAct
    ) {
      const friction =
        f.action === "KNOCKDOWN" || f.action === "KO"
          ? 6.2
          : f.action === "SPECIAL_BURST"
            ? 8.0
            : 10.5;
      const damp = Math.exp(-friction * dt);
      f.vx *= damp;
      f.vz *= damp;
    }
  }

  // Passive Stamina Regen when not blocking, attacking, or guard broken
  if (
    f.action === "IDLE" ||
    f.action === "MOVE" ||
    f.action === "SIDESTEP" ||
    f.action === "JUMP"
  ) {
    f.stamina = Math.min(f.maxStamina, f.stamina + STAMINA_REGEN_PER_SEC * dt);
  }

  // Integrate XZ & Vertical Gravity
  f.x += f.vx * dt;
  f.z += f.vz * dt;

  if (!f.grounded || f.vy > 0) {
    f.vy += GRAVITY * dt;
    f.y += f.vy * dt;
    if (f.y <= 0) {
      f.y = 0;
      f.vy = 0;
      f.grounded = true;
      if (f.action === "JUMP") {
        f.action = "IDLE";
        f.actionTimer = 0;
      }
    }
  }

  return clampToArena(f);
}

// ============================================================================
// Cylindrical 3D Pushbox Separation
// ============================================================================

function resolvePushbox(
  p1: FighterState,
  p2: FighterState
): [FighterState, FighterState] {
  if (Math.abs(p1.y - p2.y) > 1.35) {
    return [p1, p2];
  }

  const dx = p2.x - p1.x;
  const dz = p2.z - p1.z;
  const dist = Math.hypot(dx, dz);
  const minDist = PUSHBOX_RADIUS * 2;

  if (dist >= minDist) {
    return [p1, p2];
  }

  const nx = dist > 0.0001 ? dx / dist : 1;
  const nz = dist > 0.0001 ? dz / dist : 0;
  const overlap = (minDist - dist) * 0.5;

  const nextP1 = clampToArena({
    ...p1,
    x: p1.x - nx * overlap,
    z: p1.z - nz * overlap,
  });
  const nextP2 = clampToArena({
    ...p2,
    x: p2.x + nx * overlap,
    z: p2.z + nz * overlap,
  });

  return [nextP1, nextP2];
}

// ============================================================================
// 3D Local-Space Hitbox Evaluation (Parry, Guard Break, Counter, Scaling, Armor)
// ============================================================================

interface AttackEvalResult {
  attacker: FighterState;
  defender: FighterState;
  events: CombatEvent[];
  hitStop: number;
  connected: boolean;
}

function evaluateAttackHit(
  attacker: FighterState,
  defender: FighterState
): AttackEvalResult {
  if (!isAttackAction(attacker.action) || attacker.hitAppliedThisAction) {
    return { attacker, defender, events: [], hitStop: 0, connected: false };
  }

  // Invulnerable while lying knocked down or KO'd
  if (defender.action === "KNOCKDOWN" || defender.action === "KO") {
    return { attacker, defender, events: [], hitStop: 0, connected: false };
  }

  const move = MOVE_DATA[attacker.action];
  const inActiveWindow =
    attacker.actionTimer >= move.startup &&
    attacker.actionTimer <= move.startup + move.active;
  if (!inActiveWindow) {
    return { attacker, defender, events: [], hitStop: 0, connected: false };
  }

  // Transform defender position into attacker's local coordinate frame
  const dx = defender.x - attacker.x;
  const dz = defender.z - attacker.z;
  const fwdX = Math.sin(attacker.facingYaw);
  const fwdZ = Math.cos(attacker.facingYaw);
  const rightX = Math.cos(attacker.facingYaw);
  const rightZ = -Math.sin(attacker.facingYaw);

  const forwardDist = dx * fwdX + dz * fwdZ;
  const lateralDist = dx * rightX + dz * rightZ;
  const heightDiff = Math.abs(defender.y - attacker.y);

  const isHit =
    forwardDist >= -0.25 &&
    forwardDist <= move.range &&
    Math.abs(lateralDist) <= move.hitWidth &&
    heightDiff <= move.hitHeight;

  if (!isHit) {
    return { attacker, defender, events: [], hitStop: 0, connected: false };
  }

  const nextAttacker: FighterState = {
    ...attacker,
    hitAppliedThisAction: true,
  };

  const impactX = (attacker.x + defender.x) * 0.5;
  const impactY =
    Math.max(defender.y, attacker.y) +
    (move.action === "HEAVY_KICK" || move.action === "SPIN_KICK" ? 1.0 : 1.32);
  const impactZ = (attacker.z + defender.z) * 0.5;

  // Check if defender is facing attacker and actively guarding
  const dist = Math.hypot(dx, dz) || 1;
  const defFwdX = Math.sin(defender.facingYaw);
  const defFwdZ = Math.cos(defender.facingYaw);
  const toAttDot = defFwdX * (-dx / dist) + defFwdZ * (-dz / dist);

  const canGuard =
    defender.action === "BLOCK" &&
    defender.guardBrokenTimer <= 0 &&
    toAttDot > 0.15;

  if (canGuard) {
    // 1. JUST GUARD / PARRY (within first 0.18s of holding BLOCK)
    if (defender.blockHoldTime <= PARRY_WINDOW) {
      const parriedDefender: FighterState = {
        ...defender,
        action: "PARRY",
        actionTimer: 0,
        actionDuration: PARRY_POSE_DURATION,
        blockHoldTime: 0,
        parryFlashTimer: 0.36,
        stamina: Math.min(
          defender.maxStamina,
          defender.stamina + PARRY_STAMINA_RESTORE
        ),
        rage: Math.min(defender.maxRage, defender.rage + PARRY_RAGE_GAIN),
        vx: -fwdX * 0.8,
        vz: -fwdZ * 0.8,
      };

      const stunnedAttacker: FighterState = {
        ...nextAttacker,
        action: "HIT_STUN",
        actionTimer: 0,
        actionDuration: PARRY_STUN_DURATION,
        hitFlashTimer: HIT_FLASH_DURATION,
        comboStep: 0,
        comboBufferAction: null,
        vx: -fwdX * 3.3,
        vz: -fwdZ * 3.3,
      };

      return {
        attacker: stunnedAttacker,
        defender: parriedDefender,
        events: [
          {
            type: "PARRY",
            defender: defender.side,
            attacker: attacker.side,
            impactX,
            impactY,
            impactZ,
          },
        ],
        hitStop: HITSTOP_PARRY,
        connected: true,
      };
    }

    // 2. GUARD BREAK (block depletes stamina to 0)
    const remainingStamina = defender.stamina - move.blockStaminaCost;
    if (remainingStamina <= 0) {
      const nextHp = Math.max(1, defender.hp - move.chipDamage);
      const brokenDefender: FighterState = {
        ...defender,
        hp: nextHp,
        stamina: 0,
        action: "GUARD_BREAK",
        actionTimer: 0,
        actionDuration: GUARD_BREAK_DURATION,
        guardBrokenTimer: GUARD_BREAK_DURATION,
        hitFlashTimer: HIT_FLASH_DURATION * 1.4,
        blockHoldTime: 0,
        vx: fwdX * move.knockback * 0.65,
        vz: fwdZ * move.knockback * 0.65,
      };
      nextAttacker.rage = Math.min(
        nextAttacker.maxRage,
        nextAttacker.rage + Math.round(move.rageOnHit * 0.6)
      );

      return {
        attacker: nextAttacker,
        defender: brokenDefender,
        events: [
          {
            type: "GUARD_BREAK",
            defender: defender.side,
            attacker: attacker.side,
            impactX,
            impactY,
            impactZ,
          },
        ],
        hitStop: HITSTOP_GUARD_BREAK,
        connected: true,
      };
    }

    // 3. STANDARD BLOCK
    const nextHp = Math.max(1, defender.hp - move.chipDamage);
    const blockedDefender: FighterState = {
      ...defender,
      hp: nextHp,
      stamina: remainingStamina,
      rage: Math.min(defender.maxRage, defender.rage + 3),
      vx: fwdX * move.knockback * 0.42,
      vz: fwdZ * move.knockback * 0.42,
    };
    nextAttacker.rage = Math.min(nextAttacker.maxRage, nextAttacker.rage + 3);

    return {
      attacker: nextAttacker,
      defender: blockedDefender,
      events: [
        {
          type: "BLOCKED",
          attacker: attacker.side,
          defender: defender.side,
          chipDamage: move.chipDamage,
          impactX,
          impactY,
          impactZ,
        },
      ],
      hitStop: HITSTOP_LIGHT * 0.85,
      connected: true,
    };
  }

  // 4. LIGHT SUPER ARMOR during SPECIAL_BURST startup against LIGHT_PUNCH
  const hasSuperArmor =
    defender.action === "SPECIAL_BURST" &&
    defender.actionTimer < MOVE_DATA.SPECIAL_BURST.startup + 0.08 &&
    move.action === "LIGHT_PUNCH";

  if (hasSuperArmor) {
    const armoredDmg = Math.max(1, Math.round(move.damage * 0.5));
    const nextHp = Math.max(0, defender.hp - armoredDmg);
    const isKo = nextHp <= 0;
    const armoredDefender: FighterState = {
      ...defender,
      hp: nextHp,
      hitFlashTimer: HIT_FLASH_DURATION,
      action: isKo ? "KO" : defender.action,
      actionTimer: isKo ? 0 : defender.actionTimer,
      actionDuration: isKo ? KO_DURATION : defender.actionDuration,
    };
    return {
      attacker: nextAttacker,
      defender: armoredDefender,
      events: [
        {
          type: "HIT",
          attacker: attacker.side,
          defender: defender.side,
          move: move.action,
          damage: armoredDmg,
          heavy: false,
          impactX,
          impactY,
          impactZ,
        },
      ],
      hitStop: HITSTOP_LIGHT * 0.75,
      connected: true,
    };
  }

  // 5. CLEAN HIT (check Counter Hit & Combo Damage Scaling)
  const isCounterHit =
    isAttackAction(defender.action) &&
    defender.actionTimer < MOVE_DATA[defender.action].startup;

  const isContinuingCombo =
    attacker.comboTimer > 0 &&
    (defender.action === "HIT_STUN" ||
      defender.action === "GUARD_BREAK" ||
      attacker.comboStep >= 2);
  const nextComboCount = isContinuingCombo ? attacker.comboCount + 1 : 1;

  const scaling = getComboScaling(nextComboCount);
  const counterMult = isCounterHit ? COUNTER_DAMAGE_MULTIPLIER : 1.0;
  const finalDamage = Math.max(
    1,
    Math.round(move.damage * scaling * counterMult)
  );

  const nextHp = Math.max(0, defender.hp - finalDamage);
  const isHeavy = move.action !== "LIGHT_PUNCH";
  const isKo = nextHp <= 0;

  nextAttacker.comboCount = nextComboCount;
  nextAttacker.comboTimer = COMBO_RESET_TIME;
  nextAttacker.rage = Math.min(
    nextAttacker.maxRage,
    nextAttacker.rage + move.rageOnHit
  );

  const launchVy = isKo
    ? Math.max(3.2, move.launchY)
    : move.launchY > 0
      ? move.launchY
      : 0;

  const nextDefender: FighterState = {
    ...defender,
    hp: nextHp,
    rage: Math.min(defender.maxRage, defender.rage + move.rageOnHurt),
    vx: fwdX * move.knockback * (isCounterHit ? 1.12 : 1),
    vz: fwdZ * move.knockback * (isCounterHit ? 1.12 : 1),
    vy: launchVy,
    grounded: launchVy <= 0 && defender.grounded,
    action: isKo ? "KO" : move.causesKnockdown ? "KNOCKDOWN" : "HIT_STUN",
    actionTimer: 0,
    actionDuration: isKo
      ? KO_DURATION
      : move.causesKnockdown
        ? KNOCKDOWN_DURATION
        : move.hitstun + (isCounterHit ? COUNTER_HITSTUN_BONUS : 0),
    hitAppliedThisAction: false,
    swingEventEmitted: false,
    comboStep: 0,
    comboBufferAction: null,
    blockHoldTime: 0,
    guardBrokenTimer: 0,
    hitFlashTimer: HIT_FLASH_DURATION,
    sidestepDir: 0,
  };

  const outEvents: CombatEvent[] = [];
  if (isCounterHit) {
    outEvents.push({
      type: "COUNTER_HIT",
      attacker: attacker.side,
      defender: defender.side,
      move: move.action,
      damage: finalDamage,
      impactX,
      impactY,
      impactZ,
    });
  }

  if (nextComboCount >= 2) {
    outEvents.push({
      type: "COMBO_HIT",
      attacker: attacker.side,
      defender: defender.side,
      move: move.action,
      comboCount: nextComboCount,
      damage: finalDamage,
      heavy: isHeavy,
      impactX,
      impactY,
      impactZ,
    });
  } else if (!isCounterHit) {
    outEvents.push({
      type: "HIT",
      attacker: attacker.side,
      defender: defender.side,
      move: move.action,
      damage: finalDamage,
      heavy: isHeavy,
      impactX,
      impactY,
      impactZ,
    });
  }

  const totalHitStop =
    move.hitStop + (isCounterHit ? HITSTOP_COUNTER_BONUS : 0);

  return {
    attacker: nextAttacker,
    defender: nextDefender,
    events: outEvents,
    hitStop: totalHitStop,
    connected: true,
  };
}

// ============================================================================
// Main Pure Step Function
// ============================================================================

export function stepCombat(
  state: CombatState,
  p1Input: InputState,
  p2Input: InputState,
  rawDt: number,
  cameraYaw: number
): SimulationStepResult {
  const realDt = Math.max(0, Math.min(0.05, rawDt));
  const events: CombatEvent[] = [];

  if (state.phase === "MATCH_OVER") {
    const nextState: CombatState = {
      ...state,
      koSlowMoTimer: 0,
      p1: {
        ...state.p1,
        actionTimer: state.p1.actionTimer + realDt,
        hitFlashTimer: Math.max(0, state.p1.hitFlashTimer - realDt),
        parryFlashTimer: Math.max(0, state.p1.parryFlashTimer - realDt),
      },
      p2: {
        ...state.p2,
        actionTimer: state.p2.actionTimer + realDt,
        hitFlashTimer: Math.max(0, state.p2.hitFlashTimer - realDt),
        parryFlashTimer: Math.max(0, state.p2.parryFlashTimer - realDt),
      },
    };
    return { state: nextState, events };
  }

  // Brief impact hitstop freeze frames (real-time countdown)
  if (state.hitStopTimer > 0) {
    return {
      state: {
        ...state,
        hitStopTimer: Math.max(0, state.hitStopTimer - realDt),
        p1: {
          ...state.p1,
          hitFlashTimer: Math.max(0, state.p1.hitFlashTimer - realDt * 0.4),
          parryFlashTimer: Math.max(0, state.p1.parryFlashTimer - realDt * 0.4),
        },
        p2: {
          ...state.p2,
          hitFlashTimer: Math.max(0, state.p2.hitFlashTimer - realDt * 0.4),
          parryFlashTimer: Math.max(0, state.p2.parryFlashTimer - realDt * 0.4),
        },
      },
      events,
    };
  }

  // Slow-Motion KO scaling (pure & deterministic)
  const inSlowMo = state.koSlowMoTimer > 0;
  const nextKoSlowMoTimer = inSlowMo
    ? Math.max(0, state.koSlowMoTimer - realDt)
    : 0;
  const dt = inSlowMo ? realDt * KO_SLOWMO_SCALE : realDt;

  // INTRO Countdown -> FIGHTING
  if (state.phase === "INTRO") {
    const nextPhaseTimer = state.phaseTimer - realDt;
    const p1 = updateFighterPreCollision(
      state.p1,
      state.p2,
      p1Input,
      dt,
      cameraYaw,
      false,
      events
    );
    const p2 = updateFighterPreCollision(
      state.p2,
      state.p1,
      p2Input,
      dt,
      cameraYaw,
      false,
      events
    );

    if (nextPhaseTimer <= 0) {
      events.push({ type: "ROUND_START", roundNumber: state.roundNumber });
      return {
        state: {
          ...state,
          phase: "FIGHTING",
          phaseTimer: 0,
          koSlowMoTimer: 0,
          p1,
          p2,
        },
        events,
      };
    }

    return {
      state: {
        ...state,
        phaseTimer: nextPhaseTimer,
        koSlowMoTimer: 0,
        p1,
        p2,
      },
      events,
    };
  }

  // ROUND_OVER Countdown -> Next Round or MATCH_OVER
  if (state.phase === "ROUND_OVER") {
    const nextPhaseTimer = state.phaseTimer - realDt;
    const p1 = updateFighterPreCollision(
      state.p1,
      state.p2,
      p1Input,
      dt,
      cameraYaw,
      false,
      events
    );
    const p2 = updateFighterPreCollision(
      state.p2,
      state.p1,
      p2Input,
      dt,
      cameraYaw,
      false,
      events
    );

    if (nextPhaseTimer <= 0) {
      if (state.p1Wins >= ROUNDS_TO_WIN || state.p2Wins >= ROUNDS_TO_WIN) {
        const matchWinner: FighterSide =
          state.p1Wins >= ROUNDS_TO_WIN ? "p1" : "p2";
        return {
          state: {
            ...state,
            phase: "MATCH_OVER",
            phaseTimer: 0,
            koSlowMoTimer: 0,
            matchWinner,
            p1,
            p2,
          },
          events,
        };
      }
      return {
        state: resetFightersForRound({ ...state, p1, p2 }),
        events,
      };
    }

    return {
      state: {
        ...state,
        phaseTimer: nextPhaseTimer,
        koSlowMoTimer: nextKoSlowMoTimer,
        p1,
        p2,
      },
      events,
    };
  }

  // ==========================================================================
  // FIGHTING PHASE
  // ==========================================================================
  let p1 = updateFighterPreCollision(
    state.p1,
    state.p2,
    p1Input,
    dt,
    cameraYaw,
    true,
    events
  );
  let p2 = updateFighterPreCollision(
    state.p2,
    state.p1,
    p2Input,
    dt,
    cameraYaw,
    true,
    events
  );

  [p1, p2] = resolvePushbox(p1, p2);

  // Evaluate both attackers against snapshot states so trades resolve cleanly
  const hit1 = evaluateAttackHit(p1, p2);
  const hit2 = evaluateAttackHit(p2, p1);

  if (hit1.connected && !hit2.connected) {
    p1 = hit1.attacker;
    p2 = hit1.defender;
  } else if (hit2.connected && !hit1.connected) {
    p2 = hit2.attacker;
    p1 = hit2.defender;
  } else if (hit1.connected && hit2.connected) {
    // True simultaneous trade: preserve hitApplied, combo, rage, and defender recoil on both
    p1 = {
      ...hit2.defender,
      hitAppliedThisAction:
        hit1.attacker.hitAppliedThisAction ||
        hit2.defender.hitAppliedThisAction,
      comboCount: Math.max(hit1.attacker.comboCount, hit2.defender.comboCount),
      comboTimer: Math.max(hit1.attacker.comboTimer, hit2.defender.comboTimer),
      rage: Math.min(
        MAX_RAGE,
        Math.max(hit1.attacker.rage, hit2.defender.rage)
      ),
    };
    p2 = {
      ...hit1.defender,
      hitAppliedThisAction:
        hit2.attacker.hitAppliedThisAction ||
        hit1.defender.hitAppliedThisAction,
      comboCount: Math.max(hit2.attacker.comboCount, hit1.defender.comboCount),
      comboTimer: Math.max(hit2.attacker.comboTimer, hit1.defender.comboTimer),
      rage: Math.min(
        MAX_RAGE,
        Math.max(hit2.attacker.rage, hit1.defender.rage)
      ),
    };
  }

  if (hit1.events.length > 0) events.push(...hit1.events);
  if (hit2.events.length > 0) events.push(...hit2.events);

  const hitStopTimer = Math.max(hit1.hitStop, hit2.hitStop);
  const nextRoundTimer = Math.max(0, state.roundTimer - dt);

  // Check KO or Time Over
  let roundWinner: FighterSide | "DRAW" | null = null;
  let triggeredKoSlowMo = false;

  if (p1.hp <= 0 && p2.hp <= 0) {
    roundWinner = "DRAW";
    triggeredKoSlowMo = true;
    events.push({
      type: "KO_SLOWMO",
      winner: "p1",
      loser: "p2",
      x: (p1.x + p2.x) * 0.5,
      y: 1.0,
      z: (p1.z + p2.z) * 0.5,
    });
  } else if (p2.hp <= 0) {
    roundWinner = "p1";
    triggeredKoSlowMo = true;
    events.push({ type: "KO", winner: "p1", loser: "p2" });
    events.push({
      type: "KO_SLOWMO",
      winner: "p1",
      loser: "p2",
      x: p2.x,
      y: p2.y + 1.0,
      z: p2.z,
    });
  } else if (p1.hp <= 0) {
    roundWinner = "p2";
    triggeredKoSlowMo = true;
    events.push({ type: "KO", winner: "p2", loser: "p1" });
    events.push({
      type: "KO_SLOWMO",
      winner: "p2",
      loser: "p1",
      x: p1.x,
      y: p1.y + 1.0,
      z: p1.z,
    });
  } else if (nextRoundTimer <= 0) {
    if (p1.hp > p2.hp) roundWinner = "p1";
    else if (p2.hp > p1.hp) roundWinner = "p2";
    else roundWinner = "DRAW";
  }

  if (roundWinner !== null) {
    const nextP1Wins = state.p1Wins + (roundWinner === "p1" ? 1 : 0);
    const nextP2Wins = state.p2Wins + (roundWinner === "p2" ? 1 : 0);

    if (roundWinner === "p1" && p1.hp > 0) {
      p1 = { ...p1, action: "VICTORY", actionTimer: 0, vx: 0, vz: 0 };
    } else if (roundWinner === "p2" && p2.hp > 0) {
      p2 = { ...p2, action: "VICTORY", actionTimer: 0, vx: 0, vz: 0 };
    }

    events.push({
      type: "ROUND_END",
      winner: roundWinner,
      roundNumber: state.roundNumber,
    });

    return {
      state: {
        ...state,
        phase: "ROUND_OVER",
        roundTimer: nextRoundTimer,
        phaseTimer: ROUND_OVER_DURATION,
        p1Wins: nextP1Wins,
        p2Wins: nextP2Wins,
        roundWinner,
        hitStopTimer,
        koSlowMoTimer: triggeredKoSlowMo ? KO_SLOWMO_DURATION : 0,
        p1,
        p2,
      },
      events,
    };
  }

  return {
    state: {
      ...state,
      roundTimer: nextRoundTimer,
      hitStopTimer,
      koSlowMoTimer: nextKoSlowMoTimer,
      p1,
      p2,
    },
    events,
  };
}
