import {
  ACCEL_RATE,
  BIOME_META,
  CHASM_FALL_THRESHOLD_Y,
  CHASM_RECOVER_DURATION,
  CHASM_RECOVER_SPEED_MULT,
  COUNTDOWN_SECONDS,
  COYOTE_TIME,
  ENABLE_EXTERNAL_BEAST_ASSETS,
  EVOLUTION_ENERGY_TARGET,
  GRAVITY,
  JUMP_BUFFER_TIME,
  JUMP_VELOCITY,
  LANE_CLAMP_U,
  LATERAL_ACCEL,
  LATERAL_SPEED,
  MAX_BANK_ANGLE_RAD,
  MS_TO_KMH,
  OBSTACLE_SPEED_MULT,
  OBSTACLE_STUMBLE_DURATION,
  ORB_ENERGY_VALUE,
  ORB_ULT_VALUE,
  PASSIVE_ULT_CHARGE_PER_SEC,
  RACER_ROSTER,
  RACE_SEED,
  RING_BOOST_ADD_MS,
  RING_BOOST_DURATION,
  RING_ENERGY_VALUE,
  RING_ULT_VALUE,
  SKILL1_BONUS_MS,
  SKILL1_COOLDOWN,
  SKILL1_DURATION,
  SKILL1_PUSH_IMPULSE,
  SKILL1_PUSH_RANGE_S,
  SKILL1_PUSH_RANGE_U,
  SKILL1_ULT_GAIN,
  STAGE1_MAX_SPEED,
  STAGE1_MIN_SPEED,
  STAGE1_SCALE,
  STAGE2_MAX_SPEED,
  STAGE2_MIN_SPEED,
  STAGE2_SCALE,
  ULT_ACTIVE_DURATION,
  ULT_SPEED_MAX_MS,
  ULT_SPEED_MIN_MS,
  ULT_WINDUP_DURATION,
  getPlayableBeastSpec,
} from "../constants";
import type {
  PlayableBeastId,
  RaceEvent,
  RaceHudSnapshot,
  RaceInput,
  RaceState,
  RaceStepResult,
  RacerStandingsRow,
  RacerState,
} from "../types";
import {
  buildTrackData,
  getBiomeAtS,
  getSurfaceHeightAtS,
  nextPrng,
} from "./splineTrack";

// ============================================================================
// Pure Deterministic BeastRush Simulation Engine (0 React / 0 Three / 0 DOM / seeded PRNG only)
// ============================================================================

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function nextStateRand(state: RaceState): number {
  const holder = { value: state.rngState };
  const val = nextPrng(holder);
  state.rngState = holder.value;
  return val;
}

export function createInitialRaceState(
  bestTimeSeconds: number | null = null,
  seed = RACE_SEED,
  startImmediately = false,
  selectedBeastId: PlayableBeastId = "wolf"
): RaceState {
  const track = buildTrackData(seed);
  const chosenBeast = getPlayableBeastSpec(selectedBeastId);
  const racers: RacerState[] = RACER_ROSTER.map((entry, idx) => {
    const isPlayer = entry.isPlayer;
    return {
      index: idx,
      id: entry.id,
      name: isPlayer ? chosenBeast.name : entry.name,
      titleStage1: isPlayer ? chosenBeast.titleStage1 : entry.titleStage1,
      titleStage2: isPlayer ? chosenBeast.titleStage2 : entry.titleStage2,
      isPlayer,
      colorHex: isPlayer ? chosenBeast.colorHex : entry.colorHex,
      accentHex: isPlayer ? chosenBeast.accentHex : entry.accentHex,
      rimHex: isPlayer ? chosenBeast.rimHex : entry.rimHex,
      modelSlot: isPlayer ? chosenBeast.modelSlot : entry.modelSlot,

    s: entry.startS,
    u: entry.startU,
    y: 0,
    vy: 0,
    speed: 0,
    lateralVel: 0,
    bankAngle: 0,
    pitchAngle: 0,
    grounded: true,
    coyoteTimer: 0,
    jumpBufferTimer: 0,

    evolutionStage: 1,
    evolutionEnergy: 0,
    evolutionFlashTimer: 0,
    skill1Cooldown: 0,
    skill1ActiveTimer: 0,
    ultCharge: 0,
    ultPhase: "NONE",
    ultTimer: 0,
    ringBoostTimer: 0,
    stumbleTimer: 0,
    recoverTimer: 0,
    invulnTimer: 0,

    animState: "IDLE",
    stridePhase: idx * 1.15,
    scale: STAGE1_SCALE,

    biome: getBiomeAtS(entry.startS),
    rank: idx + 1,
    finished: false,
    finishTime: null,

    aiTargetU: entry.startU,
    aiLaneTimer: 0.4 + idx * 0.15,
    aiPaceFactor: entry.aiBasePace,
    aiSkillTimer: 3.5 + idx * 1.2,
    aiJumpCooldown: 0,
    };
  });

  const state: RaceState = {
    seed,
    rngState: seed ^ 0x9e3779b9,
    phase: startImmediately ? "COUNTDOWN" : "TITLE",
    countdownTimer: COUNTDOWN_SECONDS,
    lastCountdownDigit: 3,
    raceTime: 0,
    bestTimeSeconds,
    isNewRecord: false,
    track,
    racers,
    cameraShake: 0,
  };
  updateRankings(state);
  return state;
}

function updateRankings(state: RaceState): void {
  const order = state.racers.slice().sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTime ?? 9999) - (b.finishTime ?? 9999);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.s - a.s;
  });
  for (let i = 0; i < order.length; i++) {
    order[i].rank = i + 1;
  }
}

export function createHudSnapshot(
  state: RaceState,
  externalAssetsActive = ENABLE_EXTERNAL_BEAST_ASSETS
): RaceHudSnapshot {
  const p = state.racers[0];
  const biomeMeta = BIOME_META[p.biome];

  const standings: RacerStandingsRow[] = state.racers
    .slice()
    .sort((a, b) => a.rank - b.rank)
    .map((r) => ({
      index: r.index,
      id: r.id,
      name: r.name,
      isPlayer: r.isPlayer,
      rank: r.rank,
      progress: clamp(r.s / state.track.length, 0, 1),
      evolutionStage: r.evolutionStage,
      finished: r.finished,
      finishTime: r.finishTime,
      colorHex: r.colorHex,
    }));

  return {
    phase: state.phase,
    countdownDigit: Math.max(0, Math.ceil(state.countdownTimer / (COUNTDOWN_SECONDS / 3))),
    raceTime: state.raceTime,
    bestTimeSeconds: state.bestTimeSeconds,
    isNewRecord: state.isNewRecord,

    speedKmh: Math.round(p.speed * MS_TO_KMH),
    distanceM: Math.min(state.track.length, Math.round(p.s)),
    trackLengthM: state.track.length,
    rank: p.rank,
    totalRacers: state.racers.length,
    biome: p.biome,
    biomeLabel: biomeMeta.label,

    beastName: p.evolutionStage === 2 ? p.titleStage2 : p.titleStage1,
    evolutionStage: p.evolutionStage,
    evolutionEnergy: p.evolutionEnergy,
    evolutionTarget: EVOLUTION_ENERGY_TARGET,
    skill1Cooldown: p.skill1Cooldown,
    skill1MaxCooldown: SKILL1_COOLDOWN,
    skill1Active: p.skill1ActiveTimer > 0,
    ultCharge: Math.min(100, Math.round(p.ultCharge)),
    ultPhase: p.ultPhase,
    ultTimer: p.ultTimer,
    ultDuration: ULT_ACTIVE_DURATION,

    standings,
    externalAssetsActive,
  };
}

function addEnergyAndCheckEvolution(
  r: RacerState,
  energyGain: number,
  ultGain: number,
  events: RaceEvent[]
): void {
  if (r.evolutionStage === 1) {
    r.evolutionEnergy = Math.min(
      EVOLUTION_ENERGY_TARGET,
      r.evolutionEnergy + energyGain
    );
    if (r.evolutionEnergy >= EVOLUTION_ENERGY_TARGET) {
      r.evolutionStage = 2;
      r.evolutionFlashTimer = 1.6;
      r.scale = STAGE2_SCALE;
      r.ultCharge = Math.min(100, r.ultCharge + 28);
      events.push({ type: "EVOLVE", racerIndex: r.index, stage: 2 });
    }
  }
  if (r.ultPhase === "NONE") {
    r.ultCharge = Math.min(100, r.ultCharge + ultGain);
  }
}

function triggerSkill1(
  state: RaceState,
  r: RacerState,
  events: RaceEvent[]
): void {
  if (r.skill1Cooldown > 0 || r.ultPhase !== "NONE" || r.recoverTimer > 0) {
    return;
  }
  r.skill1Cooldown = SKILL1_COOLDOWN;
  r.skill1ActiveTimer = SKILL1_DURATION;
  if (r.ultPhase === "NONE") {
    r.ultCharge = Math.min(100, r.ultCharge + SKILL1_ULT_GAIN);
  }
  events.push({ type: "SKILL_DASH", racerIndex: r.index });

  // Push nearby rivals sideways with Wind Dash gust!
  for (let i = 0; i < state.racers.length; i++) {
    const other = state.racers[i];
    if (other.index === r.index || other.finished || other.ultPhase === "ACTIVE") {
      continue;
    }
    const ds = Math.abs(other.s - r.s);
    const du = other.u - r.u;
    if (ds <= SKILL1_PUSH_RANGE_S && Math.abs(du) <= SKILL1_PUSH_RANGE_U) {
      const dir: -1 | 1 = du >= 0 ? 1 : -1;
      other.lateralVel += dir * SKILL1_PUSH_IMPULSE;
      other.stumbleTimer = Math.max(other.stumbleTimer, 0.25);
      events.push({ type: "RIVAL_PUSH", victimIndex: other.index, dir });
    }
  }
}

function triggerUltimate(
  state: RaceState,
  r: RacerState,
  events: RaceEvent[]
): void {
  if (r.ultCharge < 100 || r.ultPhase !== "NONE" || r.recoverTimer > 0) {
    return;
  }
  r.ultCharge = 0;
  r.ultPhase = "WINDUP";
  r.ultTimer = ULT_WINDUP_DURATION;
  r.skill1ActiveTimer = 0;
  r.stumbleTimer = 0;
  if (r.isPlayer) {
    state.cameraShake = Math.max(state.cameraShake, 0.45);
  }
  events.push({ type: "ULT_WINDUP", racerIndex: r.index });
}

function computeAiInput(
  state: RaceState,
  r: RacerState,
  dt: number
): RaceInput {
  r.aiLaneTimer -= dt;
  r.aiSkillTimer -= dt;
  r.aiJumpCooldown = Math.max(0, r.aiJumpCooldown - dt);

  const track = state.track;
  const lookAheadS = 26 + r.speed * 0.42;

  // 1. Check upcoming Chasm Ramp -> steer center & jump near lip!
  let mustCenterForRamp = false;
  let wantJump = false;
  for (let i = 0; i < track.gaps.length; i++) {
    const g = track.gaps[i];
    if (r.s >= g.rampStartS - 28 && r.s <= g.gapStartS + 2) {
      mustCenterForRamp = true;
      if (
        r.s >= g.rampEndS - 9 &&
        r.s <= g.rampEndS + 1 &&
        r.grounded &&
        r.aiJumpCooldown <= 0
      ) {
        wantJump = true;
        r.aiJumpCooldown = 1.4;
      }
      break;
    }
  }

  // 2. Scan obstacles ahead to dodge cleanly
  let dangerObs: { u: number; width: number; dist: number } | null = null;
  for (let i = 0; i < track.obstacles.length; i++) {
    const obs = track.obstacles[i];
    const dist = obs.s - r.s;
    if (dist > 2 && dist < lookAheadS) {
      if (Math.abs(obs.u - r.u) < obs.width * 0.65 + 1.15) {
        if (!dangerObs || dist < dangerObs.dist) {
          dangerObs = { u: obs.u, width: obs.width, dist };
        }
      }
    }
  }

  if (mustCenterForRamp) {
    r.aiTargetU = (r.index - 2.5) * 0.55;
  } else if (dangerObs) {
    // Dodge to safer side of the road
    const dodgeRight = dangerObs.u <= 0;
    r.aiTargetU = clamp(
      dangerObs.u + (dodgeRight ? 3.5 : -3.5),
      -LANE_CLAMP_U + 0.6,
      LANE_CLAMP_U - 0.6
    );
    r.aiLaneTimer = 0.45;
  } else if (r.aiLaneTimer <= 0) {
    // Look for golden rings first, then energy orbs!
    let bestTargetU: number | null = null;
    let bestDist = 75;
    for (let i = 0; i < track.rings.length; i++) {
      const ring = track.rings[i];
      const dist = ring.s - r.s;
      if (dist > 6 && dist < bestDist) {
        bestDist = dist;
        bestTargetU = ring.u;
      }
    }
    if (bestTargetU === null) {
      let orbDist = 52;
      for (let i = 0; i < track.orbs.length; i++) {
        const orb = track.orbs[i];
        const bit = 1 << r.index;
        if ((orb.collectedMask & bit) !== 0) continue;
        const dist = orb.s - r.s;
        if (dist > 5 && dist < orbDist) {
          orbDist = dist;
          bestTargetU = orb.u;
        }
      }
    }
    if (bestTargetU !== null) {
      r.aiTargetU = clamp(
        bestTargetU + (nextStateRand(state) - 0.5) * 0.7,
        -LANE_CLAMP_U + 0.5,
        LANE_CLAMP_U - 0.5
      );
    } else {
      r.aiTargetU = (nextStateRand(state) - 0.5) * 7.8;
    }
    r.aiLaneTimer = 0.55 + nextStateRand(state) * 0.55;
  }

  const diffU = r.aiTargetU - r.u;
  const steer: -1 | 0 | 1 = diffU > 0.45 ? 1 : diffU < -0.45 ? -1 : 0;

  let skill1Pressed = false;
  let ultPressed = false;
  if (r.aiSkillTimer <= 0 && !mustCenterForRamp) {
    if (r.ultCharge >= 100 && r.s > 420 && r.s < state.track.length - 140) {
      ultPressed = true;
      r.aiSkillTimer = 3.2;
    } else if (r.skill1Cooldown <= 0 && nextStateRand(state) < 0.72) {
      skill1Pressed = true;
      r.aiSkillTimer = 4.6 + nextStateRand(state) * 2.2;
    } else {
      r.aiSkillTimer = 1.1;
    }
  }

  return {
    steer,
    jumpPressed: wantJump,
    skill1Pressed,
    ultPressed,
  };
}

function stepSingleRacer(
  state: RaceState,
  r: RacerState,
  input: RaceInput,
  dt: number,
  events: RaceEvent[]
): void {
  const track = state.track;
  const playerS = state.racers[0].s;

  // Timers decay
  r.skill1Cooldown = Math.max(0, r.skill1Cooldown - dt);
  r.skill1ActiveTimer = Math.max(0, r.skill1ActiveTimer - dt);
  r.ringBoostTimer = Math.max(0, r.ringBoostTimer - dt);
  r.stumbleTimer = Math.max(0, r.stumbleTimer - dt);
  r.evolutionFlashTimer = Math.max(0, r.evolutionFlashTimer - dt);
  r.invulnTimer = Math.max(0, r.invulnTimer - dt);

  if (r.finished) {
    // Victory cruise gently slowing down after finish line
    r.speed = Math.max(12, r.speed - 22 * dt);
    r.s = Math.min(track.length + 55, r.s + r.speed * dt);
    r.bankAngle *= Math.exp(-8 * dt);
    r.pitchAngle *= Math.exp(-8 * dt);
    r.stridePhase += dt * r.speed * 0.28;
    r.animState = "RUN";
    return;
  }

  // Fast chasm fall recovery (no harsh Game Over!)
  if (r.recoverTimer > 0) {
    r.recoverTimer = Math.max(0, r.recoverTimer - dt);
    r.speed = Math.max(STAGE1_MIN_SPEED * 0.65, r.speed);
    r.bankAngle *= Math.exp(-10 * dt);
    r.pitchAngle *= Math.exp(-10 * dt);
    r.animState = "RUN";
    return;
  }

  // Passive Ultimate trickle so players reliably experience Ultimate bursts
  if (r.ultPhase === "NONE") {
    r.ultCharge = Math.min(
      100,
      r.ultCharge +
        PASSIVE_ULT_CHARGE_PER_SEC * (r.evolutionStage === 2 ? 1.2 : 1.0) * dt
    );
  }

  // Skill / Ultimate Triggers
  if (input.ultPressed) {
    triggerUltimate(state, r, events);
  } else if (input.skill1Pressed) {
    triggerSkill1(state, r, events);
  }

  // Ultimate State Machine: 0.45s cinematic windup -> 4.5s 340-385 km/h burst!
  if (r.ultPhase === "WINDUP") {
    r.ultTimer -= dt;
    if (r.ultTimer <= 0) {
      r.ultPhase = "ACTIVE";
      r.ultTimer = ULT_ACTIVE_DURATION;
      r.speed = Math.max(r.speed, ULT_SPEED_MIN_MS);
      if (r.isPlayer) {
        state.cameraShake = Math.max(state.cameraShake, 0.72);
      }
      events.push({ type: "ULT_BURST", racerIndex: r.index });
    }
  } else if (r.ultPhase === "ACTIVE") {
    r.ultTimer -= dt;
    if (r.ultTimer <= 0) {
      r.ultPhase = "NONE";
      r.ultTimer = 0;
    }
  }

  // Target Forward Speed Calculation
  const progressRatio = clamp(r.s / track.length, 0, 1);
  const stageBase =
    r.evolutionStage === 2
      ? STAGE2_MIN_SPEED + (STAGE2_MAX_SPEED - STAGE2_MIN_SPEED) * progressRatio
      : STAGE1_MIN_SPEED + (STAGE1_MAX_SPEED - STAGE1_MIN_SPEED) * progressRatio;

  let targetSpeed = stageBase;

  // Fair gentle rubber-banding for AI rivals (±9% max so racing stays tight & authentic)
  if (!r.isPlayer) {
    const gapToPlayer = r.s - playerS;
    const rubberBand = clamp(-gapToPlayer * 0.0014, -0.09, 0.11);
    targetSpeed *= r.aiPaceFactor * (1 + rubberBand);
  }

  if (r.skill1ActiveTimer > 0) {
    targetSpeed += SKILL1_BONUS_MS;
  }
  if (r.ringBoostTimer > 0) {
    targetSpeed += RING_BOOST_ADD_MS;
  }
  if (r.ultPhase === "WINDUP") {
    // Brief coil tension before launching at 340-385 km/h
    targetSpeed = Math.max(targetSpeed * 1.05, STAGE2_MAX_SPEED);
  } else if (r.ultPhase === "ACTIVE") {
    const burstProgress = 1 - clamp(r.ultTimer / ULT_ACTIVE_DURATION, 0, 1);
    targetSpeed =
      ULT_SPEED_MIN_MS +
      (ULT_SPEED_MAX_MS - ULT_SPEED_MIN_MS) * Math.sin(burstProgress * Math.PI * 0.85 + 0.15);
  }
  if (r.stumbleTimer > 0 && r.ultPhase !== "ACTIVE") {
    targetSpeed *= OBSTACLE_SPEED_MULT;
  }

  // Accelerate smoothly toward targetSpeed
  const accel =
    r.ultPhase === "ACTIVE"
      ? 110
      : r.skill1ActiveTimer > 0 || r.ringBoostTimer > 0
        ? 44
        : targetSpeed > r.speed
          ? ACCEL_RATE
          : 20;
  if (r.speed < targetSpeed) {
    r.speed = Math.min(targetSpeed, r.speed + accel * dt);
  } else {
    r.speed = Math.max(targetSpeed, r.speed - accel * dt);
  }

  // Lateral Steering & Banking Tilt
  const desiredLatVel =
    input.steer *
    LATERAL_SPEED *
    (r.ultPhase === "ACTIVE" ? 1.25 : r.skill1ActiveTimer > 0 ? 1.15 : 1.0);
  const latDelta = desiredLatVel - r.lateralVel;
  const maxStep = LATERAL_ACCEL * dt;
  r.lateralVel += clamp(latDelta, -maxStep, maxStep);
  r.u += r.lateralVel * dt;

  if (r.u < -LANE_CLAMP_U) {
    r.u = -LANE_CLAMP_U;
    if (r.lateralVel < 0) r.lateralVel = 0;
  } else if (r.u > LANE_CLAMP_U) {
    r.u = LANE_CLAMP_U;
    if (r.lateralVel > 0) r.lateralVel = 0;
  }

  const targetBank = clamp(
    (-r.lateralVel / LATERAL_SPEED) * MAX_BANK_ANGLE_RAD,
    -MAX_BANK_ANGLE_RAD,
    MAX_BANK_ANGLE_RAD
  );
  r.bankAngle += (targetBank - r.bankAngle) * Math.min(1, dt * 11);

  // Advance Spline Position
  const prevS = r.s;
  const prevBiome = r.biome;
  r.s += r.speed * dt;
  r.biome = getBiomeAtS(r.s);
  if (r.isPlayer && r.biome !== prevBiome) {
    events.push({ type: "BIOME_CHANGE", biome: r.biome });
  }

  // Jump Buffer & Coyote Time
  if (input.jumpPressed) {
    r.jumpBufferTimer = JUMP_BUFFER_TIME;
  } else {
    r.jumpBufferTimer = Math.max(0, r.jumpBufferTimer - dt);
  }

  const surf = getSurfaceHeightAtS(track, r.s);

  // Automatic launch assist right off the lip of a Chasm Ramp!
  if (surf.activeGap && prevS < surf.activeGap.rampEndS && r.s >= surf.activeGap.rampEndS) {
    if (r.y <= surf.activeGap.rampHeight + 1.2 && r.vy < surf.activeGap.launchVy) {
      r.vy = Math.max(r.vy, surf.activeGap.launchVy);
      r.grounded = false;
      r.coyoteTimer = 0;
      r.ringBoostTimer = Math.max(r.ringBoostTimer, 0.75);
      events.push({ type: "JUMP", racerIndex: r.index, isRampBoost: true });
    }
  }

  if (r.grounded) {
    r.coyoteTimer = COYOTE_TIME;
  } else {
    r.coyoteTimer = Math.max(0, r.coyoteTimer - dt);
  }

  if (r.jumpBufferTimer > 0 && r.coyoteTimer > 0) {
    const onRamp = surf.rampSlope > 0.01;
    r.vy = onRamp ? JUMP_VELOCITY * 1.18 : JUMP_VELOCITY;
    r.grounded = false;
    r.coyoteTimer = 0;
    r.jumpBufferTimer = 0;
    events.push({ type: "JUMP", racerIndex: r.index, isRampBoost: onRamp });
  }

  // Vertical Kinematics vs Road Surface / Chasm Gap
  if (surf.floorY === null) {
    // Airborne over open Chasm Gap (Ultimate surges smoothly straight across!)
    if (r.ultPhase === "ACTIVE" && r.y < 1.2) {
      r.y = 1.2;
      r.vy = 0;
      r.grounded = false;
    } else {
      r.grounded = false;
      r.vy += GRAVITY * dt;
      r.y += r.vy * dt;
      if (r.y < CHASM_FALL_THRESHOLD_Y && surf.activeGap) {
        // Forgiving fast recovery right before the ramp, gentle speed trim
        r.s = surf.activeGap.recoverS;
        r.u = 0;
        r.y = 1.2;
        r.vy = 0;
        r.lateralVel = 0;
        r.grounded = false;
        r.speed = Math.max(STAGE1_MIN_SPEED * 0.78, r.speed * CHASM_RECOVER_SPEED_MULT);
        r.recoverTimer = CHASM_RECOVER_DURATION;
        r.invulnTimer = 1.0;
        events.push({ type: "CHASM_RECOVER", racerIndex: r.index });
      }
    }
  } else {
    if (!r.grounded || r.y > surf.floorY + 0.08 || r.vy > 0) {
      r.vy += GRAVITY * dt;
      r.y += r.vy * dt;
      if (r.y <= surf.floorY) {
        const impact = Math.abs(r.vy);
        r.y = surf.floorY;
        r.vy = 0;
        r.grounded = true;
        if (impact > 4.5) {
          events.push({ type: "LAND", racerIndex: r.index, impactVy: impact });
        }
      }
    } else {
      r.y = surf.floorY;
      r.vy = 0;
      r.grounded = true;
    }
  }

  // Pitch angle follows ramp slope when grounded or velocity arc when airborne
  const targetPitch = r.grounded
    ? Math.atan(surf.rampSlope)
    : clamp(r.vy * 0.028, -0.35, 0.42);
  r.pitchAngle += (targetPitch - r.pitchAngle) * Math.min(1, dt * 12);

  // --- Collisions: Energy Orbs (Swept-segment along [prevS, r.s] — tunnel-proof at 385 km/h!) ---
  const bit = 1 << r.index;
  for (let i = 0; i < track.orbs.length; i++) {
    const orb = track.orbs[i];
    if ((orb.collectedMask & bit) !== 0) continue;
    if (r.s < orb.s - 1.9 || prevS > orb.s + 1.9) continue;
    const du = Math.abs(orb.u - r.u);
    const dy = Math.abs(orb.yOffset - (r.y + 0.9));
    if (du < 1.85 && dy < 1.85) {
      orb.collectedMask |= bit;
      addEnergyAndCheckEvolution(r, ORB_ENERGY_VALUE, ORB_ULT_VALUE, events);
      events.push({
        type: "ORB_COLLECT",
        racerIndex: r.index,
        s: orb.s,
        u: orb.u,
        y: orb.yOffset,
      });
    }
  }

  // --- Collisions: Golden Speed Rings ---
  for (let i = 0; i < track.rings.length; i++) {
    const ring = track.rings[i];
    if ((ring.triggeredMask & bit) !== 0) continue;
    if (prevS <= ring.s + 1.4 && r.s >= ring.s - 1.4) {
      const du = Math.abs(ring.u - r.u);
      const dy = Math.abs(ring.yOffset - (r.y + 1.0));
      if (du <= ring.radius + 0.85 && dy <= ring.radius + 1.1) {
        ring.triggeredMask |= bit;
        r.ringBoostTimer = Math.max(r.ringBoostTimer, RING_BOOST_DURATION);
        addEnergyAndCheckEvolution(r, RING_ENERGY_VALUE, RING_ULT_VALUE, events);
        if (r.isPlayer) {
          state.cameraShake = Math.max(state.cameraShake, 0.2);
        }
        events.push({
          type: "RING_BOOST",
          racerIndex: r.index,
          s: ring.s,
          u: ring.u,
          y: ring.yOffset,
        });
      }
    }
  }

  // --- Collisions: Track Obstacles (Swept-segment along [prevS, r.s] — tunnel-proof at 385 km/h!) ---
  for (let i = 0; i < track.obstacles.length; i++) {
    const obs = track.obstacles[i];
    if ((obs.smashedMask & bit) !== 0) continue;
    const halfSpan = obs.length * 0.5 + 1.05;
    if (r.s < obs.s - halfSpan || prevS > obs.s + halfSpan) continue;
    const du = Math.abs(obs.u - r.u);
    if (du > obs.width * 0.5 + 0.65) continue;
    if (r.y >= obs.height - 0.15) continue; // cleanly jumped over!

    if (r.ultPhase === "ACTIVE") {
      // Ultimate smashes straight through obstacles with zero slowdown!
      obs.smashedMask |= bit;
      if (r.isPlayer) {
        state.cameraShake = Math.max(state.cameraShake, 0.36);
      }
      events.push({
        type: "OBSTACLE_SMASH",
        racerIndex: r.index,
        obstacleId: obs.id,
        s: obs.s,
        u: obs.u,
        y: obs.height * 0.5,
      });
    } else if (r.invulnTimer <= 0) {
      r.stumbleTimer = OBSTACLE_STUMBLE_DURATION;
      r.invulnTimer = 0.85;
      r.speed *= OBSTACLE_SPEED_MULT;
      const pushDir = r.u >= obs.u ? 1 : -1;
      r.lateralVel += pushDir * 7.2;
      if (r.isPlayer) {
        state.cameraShake = Math.max(state.cameraShake, 0.42);
      }
      events.push({
        type: "OBSTACLE_HIT",
        racerIndex: r.index,
        obstacleId: obs.id,
      });
    }
  }

  // Animation state & stride phase
  r.stridePhase += dt * Math.max(5.5, r.speed * 0.34);
  if (r.ultPhase !== "NONE") {
    r.animState = "ULTIMATE";
  } else if (r.skill1ActiveTimer > 0) {
    r.animState = "SKILL";
  } else if (!r.grounded) {
    r.animState = "JUMP";
  } else if (r.speed > 1.0) {
    r.animState = "RUN";
  } else {
    r.animState = "IDLE";
  }

  // Smooth scale lerp toward target stage scale (1.0 -> 1.28 on Evolution, slight surge on Ult)
  const desiredScale =
    (r.evolutionStage === 2 ? STAGE2_SCALE : STAGE1_SCALE) *
    (r.ultPhase === "ACTIVE" ? 1.08 : r.ultPhase === "WINDUP" ? 1.14 : 1.0);
  r.scale += (desiredScale - r.scale) * Math.min(1, dt * 7);

  // Finish Line Check
  if (r.s >= track.length && !r.finished) {
    r.finished = true;
    r.finishTime = state.raceTime;
    updateRankings(state);
    events.push({
      type: "FINISH",
      racerIndex: r.index,
      rank: r.rank,
      finishTime: state.raceTime,
    });

    if (r.isPlayer) {
      state.phase = "FINISHED";
      if (
        state.bestTimeSeconds === null ||
        state.raceTime < state.bestTimeSeconds
      ) {
        state.bestTimeSeconds = Number(state.raceTime.toFixed(2));
        state.isNewRecord = true;
      }
    }
  }
}

export function stepRace(
  state: RaceState,
  playerInput: RaceInput,
  rawDt: number
): RaceStepResult {
  const dt = Math.min(0.05, Math.max(0.0001, rawDt));
  const events: RaceEvent[] = [];

  state.cameraShake = Math.max(0, state.cameraShake - dt * 1.9);

  if (state.phase === "TITLE") {
    // Gentle idle breathing / preview pose on start line
    for (let i = 0; i < state.racers.length; i++) {
      state.racers[i].stridePhase += dt * 2.2;
      state.racers[i].animState = "IDLE";
    }
    return { state, events };
  }

  if (state.phase === "COUNTDOWN") {
    state.countdownTimer -= dt;
    const digit = Math.max(
      0,
      Math.ceil(state.countdownTimer / (COUNTDOWN_SECONDS / 3))
    );
    if (digit < state.lastCountdownDigit && digit > 0) {
      state.lastCountdownDigit = digit;
      events.push({ type: "COUNTDOWN_TICK", value: digit });
    }
    for (let i = 0; i < state.racers.length; i++) {
      state.racers[i].stridePhase += dt * 3.8;
      state.racers[i].animState = "IDLE";
    }
    if (state.countdownTimer <= 0) {
      state.phase = "RACING";
      state.countdownTimer = 0;
      for (let i = 0; i < state.racers.length; i++) {
        state.racers[i].speed = STAGE1_MIN_SPEED * 0.55;
      }
      events.push({ type: "RACE_START" });
    }
    return { state, events };
  }

  if (state.phase === "RACING") {
    state.raceTime += dt;
  }

  // Step Player + 5 AI Rivals
  for (let i = 0; i < state.racers.length; i++) {
    const r = state.racers[i];
    const input = r.isPlayer ? playerInput : computeAiInput(state, r, dt);
    stepSingleRacer(state, r, input, dt, events);
  }

  // Gentle soft racer-to-racer body separation so beasts never clip straight inside each other
  for (let i = 0; i < state.racers.length; i++) {
    const a = state.racers[i];
    if (a.finished || a.recoverTimer > 0) continue;
    for (let j = i + 1; j < state.racers.length; j++) {
      const b = state.racers[j];
      if (b.finished || b.recoverTimer > 0) continue;
      const ds = Math.abs(a.s - b.s);
      const du = b.u - a.u;
      if (ds < 2.2 && Math.abs(du) < 1.55 && Math.abs(a.y - b.y) < 1.3) {
        const push = (1.55 - Math.abs(du)) * 0.5;
        const dir = du >= 0 ? 1 : -1;
        a.u = clamp(a.u - dir * push, -LANE_CLAMP_U, LANE_CLAMP_U);
        b.u = clamp(b.u + dir * push, -LANE_CLAMP_U, LANE_CLAMP_U);
      }
    }
  }

  updateRankings(state);

  return { state, events };
}
