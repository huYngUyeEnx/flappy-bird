import { MAX_RAGE, MOVE_DATA, NEUTRAL_INPUT } from "../constants";
import { BotDifficulty, CombatState, InputState } from "../types";
import { isAttackAction } from "./combatEngine";

interface DifficultyProfile {
  blockChance: number;
  parryChance: number;
  sidestepDodgeChance: number;
  tacticalSidestepChance: number;
  comboChainChance: number;
  specialUseChance: number;
  punishChance: number;
  reactionDelayMin: number;
  reactionDelayRange: number;
  attackCooldownMin: number;
  attackCooldownRange: number;
  dashApproachChance: number;
}

const PROFILES: Record<BotDifficulty, DifficultyProfile> = {
  EASY: {
    blockChance: 0.22,
    parryChance: 0.0,
    sidestepDodgeChance: 0.14,
    tacticalSidestepChance: 0.16,
    comboChainChance: 0.15,
    specialUseChance: 0.22,
    punishChance: 0.2,
    reactionDelayMin: 0.2,
    reactionDelayRange: 0.12,
    attackCooldownMin: 0.62,
    attackCooldownRange: 0.48,
    dashApproachChance: 0.03,
  },
  MEDIUM: {
    blockChance: 0.45,
    parryChance: 0.12,
    sidestepDodgeChance: 0.3,
    tacticalSidestepChance: 0.34,
    comboChainChance: 0.52,
    specialUseChance: 0.62,
    punishChance: 0.58,
    reactionDelayMin: 0.12,
    reactionDelayRange: 0.09,
    attackCooldownMin: 0.4,
    attackCooldownRange: 0.32,
    dashApproachChance: 0.08,
  },
  HARD: {
    blockChance: 0.56,
    parryChance: 0.27, // Fair & realistic skill — never 100% unbeatable
    sidestepDodgeChance: 0.42,
    tacticalSidestepChance: 0.44,
    comboChainChance: 0.82,
    specialUseChance: 0.88,
    punishChance: 0.9,
    reactionDelayMin: 0.06,
    reactionDelayRange: 0.06,
    attackCooldownMin: 0.28,
    attackCooldownRange: 0.24,
    dashApproachChance: 0.16,
  },
};

export interface BotMemory {
  decisionTimer: number;
  sidestepTimer: number;
  sidestepDir: -1 | 0 | 1;
  blockTimer: number;
  parryTapTimer: number;
  attackCooldown: number;
  reactionDelayTimer: number;
  pendingBlock: boolean;
  plannedComboFinisher: "UPPERCUT" | "SPIN_KICK";
  /** Tracks which opponent attack instance Bot already rolled defense for */
  reactedToOppAttack: boolean;
  /** Deterministic pseudo-random state (LCG) */
  rngSeed: number;
}

export function createBotMemory(seed = 1337): BotMemory {
  return {
    decisionTimer: 0.25,
    sidestepTimer: 0,
    sidestepDir: 0,
    blockTimer: 0,
    parryTapTimer: 0,
    attackCooldown: 0.45,
    reactionDelayTimer: 0,
    pendingBlock: false,
    plannedComboFinisher: "UPPERCUT",
    reactedToOppAttack: false,
    rngSeed: seed,
  };
}

function nextRandom(memory: BotMemory): number {
  memory.rngSeed = (memory.rngSeed * 1664525 + 1013904223) >>> 0;
  return memory.rngSeed / 4294967296;
}

/**
 * Computes Bot (P2) screen-relative InputState based on current combat state,
 * difficulty level (EASY / MEDIUM / HARD), and cameraYaw.
 */
export function computeBotInput(
  state: CombatState,
  cameraYaw: number,
  dt: number,
  memory: BotMemory
): InputState {
  if (state.phase !== "FIGHTING") {
    return NEUTRAL_INPUT;
  }

  const profile = PROFILES[state.difficulty];
  const bot = state.p2;
  const opp = state.p1;

  memory.decisionTimer = Math.max(0, memory.decisionTimer - dt);
  memory.sidestepTimer = Math.max(0, memory.sidestepTimer - dt);
  memory.blockTimer = Math.max(0, memory.blockTimer - dt);
  memory.parryTapTimer = Math.max(0, memory.parryTapTimer - dt);
  memory.attackCooldown = Math.max(0, memory.attackCooldown - dt);

  const dx = opp.x - bot.x;
  const dz = opp.z - bot.z;
  const dist = Math.hypot(dx, dz);

  // Project vector toward opponent onto cameraRight so Bot knows screenX approach direction
  const camRightX = Math.cos(cameraYaw);
  const camRightZ = -Math.sin(cameraYaw);
  const approachDot =
    dist > 0.001 ? (dx * camRightX + dz * camRightZ) / dist : -1;
  const towardScreenX: -1 | 1 = approachDot >= 0 ? 1 : -1;
  const awayScreenX: -1 | 1 = towardScreenX === 1 ? -1 : 1;

  // 1. Active Combo Chaining (uses real engine input buffer during LIGHT_PUNCH)
  if (
    bot.action === "LIGHT_PUNCH" &&
    bot.comboBufferAction === null &&
    (bot.comboStep === 1 || bot.comboStep === 2) &&
    bot.actionTimer >= 0.05 &&
    dist <= 2.35
  ) {
    // Cancel into Special Burst on Hard/Medium if Rage is full and opponent is stunned
    if (
      bot.rage >= MAX_RAGE &&
      opp.action === "HIT_STUN" &&
      nextRandom(memory) < profile.specialUseChance * 0.5
    ) {
      return { ...NEUTRAL_INPUT, special: true };
    }

    if (nextRandom(memory) < profile.comboChainChance) {
      if (bot.comboStep === 1) {
        // Choose Jab -> Cross -> Finisher OR quick Jab -> Spin Kick mixup
        const quickSpin =
          state.difficulty !== "EASY" &&
          nextRandom(memory) < 0.25 &&
          bot.stamina >= MOVE_DATA.SPIN_KICK.staminaCost;
        if (quickSpin) {
          return { ...NEUTRAL_INPUT, heavyKick: true };
        }
        return { ...NEUTRAL_INPUT, lightPunch: true };
      }

      if (bot.comboStep === 2) {
        if (
          memory.plannedComboFinisher === "SPIN_KICK" &&
          bot.stamina >= MOVE_DATA.SPIN_KICK.staminaCost
        ) {
          return { ...NEUTRAL_INPUT, heavyKick: true };
        }
        if (bot.stamina >= MOVE_DATA.UPPERCUT.staminaCost) {
          return { ...NEUTRAL_INPUT, lightPunch: true };
        }
      }
    }
  }

  // 2. Reactive Defense (Parry, Block, or 3D Sidestep)
  const oppMove = isAttackAction(opp.action) ? MOVE_DATA[opp.action] : null;
  if (!oppMove) {
    memory.reactedToOppAttack = false;
  }

  const oppInThreatWindow =
    oppMove !== null &&
    opp.actionTimer < oppMove.startup + oppMove.active * 0.5;

  if (
    oppMove !== null &&
    oppInThreatWindow &&
    !memory.reactedToOppAttack &&
    dist < 2.85 &&
    bot.guardBrokenTimer <= 0 &&
    memory.blockTimer <= 0 &&
    memory.parryTapTimer <= 0 &&
    memory.sidestepTimer <= 0
  ) {
    memory.reactedToOppAttack = true;
    const roll = nextRandom(memory);

    if (roll < profile.parryChance && bot.stamina > 12) {
      // Timed Parry tap right as the incoming strike enters active frames
      const timeToImpact = Math.max(0, oppMove.startup - opp.actionTimer);
      if (timeToImpact <= 0.14) {
        memory.parryTapTimer = 0.14;
      } else {
        memory.pendingBlock = true;
        memory.reactionDelayTimer = Math.max(0.02, timeToImpact - 0.08);
      }
    } else if (
      roll < profile.parryChance + profile.sidestepDodgeChance &&
      bot.stamina > 16
    ) {
      // 3D Sidestep around incoming linear attack
      memory.sidestepDir = nextRandom(memory) < 0.5 ? 1 : -1;
      memory.sidestepTimer = 0.38 + nextRandom(memory) * 0.28;
    } else if (
      roll <
        profile.parryChance +
          profile.sidestepDodgeChance +
          profile.blockChance &&
      bot.stamina > 18
    ) {
      memory.pendingBlock = true;
      memory.reactionDelayTimer =
        profile.reactionDelayMin +
        nextRandom(memory) * profile.reactionDelayRange;
    }
  }

  if (memory.parryTapTimer > 0 && bot.guardBrokenTimer <= 0) {
    return { ...NEUTRAL_INPUT, block: true };
  }

  if (memory.pendingBlock) {
    memory.reactionDelayTimer -= dt;
    if (memory.reactionDelayTimer <= 0) {
      memory.pendingBlock = false;
      memory.blockTimer = 0.26 + nextRandom(memory) * 0.22;
    }
  }

  if (
    memory.blockTimer > 0 &&
    bot.guardBrokenTimer <= 0 &&
    bot.stamina > 14
  ) {
    return { ...NEUTRAL_INPUT, block: true };
  }

  // 3. Punish Opportunity Detection (Guard Break, Parried Stun, or Heavy Whiff Recovery)
  const oppWhiffingHeavy =
    (opp.action === "HEAVY_KICK" ||
      opp.action === "SPIN_KICK" ||
      opp.action === "UPPERCUT" ||
      opp.action === "SPECIAL_BURST") &&
    opp.actionTimer > MOVE_DATA[opp.action].startup + MOVE_DATA[opp.action].active;

  const oppVulnerable =
    opp.action === "GUARD_BREAK" ||
    (opp.action === "HIT_STUN" && opp.actionDuration >= 0.42) ||
    oppWhiffingHeavy;

  if (
    oppVulnerable &&
    dist <= 2.7 &&
    nextRandom(memory) < profile.punishChance
  ) {
    if (bot.rage >= MAX_RAGE && dist <= 2.65) {
      return { ...NEUTRAL_INPUT, special: true };
    }
    if (dist <= 1.85 && bot.stamina >= 15) {
      memory.plannedComboFinisher =
        nextRandom(memory) < 0.55 ? "SPIN_KICK" : "UPPERCUT";
      memory.attackCooldown = 0.22;
      return { ...NEUTRAL_INPUT, lightPunch: true };
    }
    if (dist <= 2.25 && bot.stamina >= MOVE_DATA.HEAVY_KICK.staminaCost) {
      memory.attackCooldown = 0.45;
      return { ...NEUTRAL_INPUT, heavyKick: true };
    }
    // Close gap fast to punish Guard Break
    if (bot.dashCooldown <= 0 && bot.stamina > 30) {
      return {
        ...NEUTRAL_INPUT,
        moveScreenX: towardScreenX,
        dash: true,
      };
    }
    return { ...NEUTRAL_INPUT, moveScreenX: towardScreenX };
  }

  // 4. Periodic Tactical Movement Decisions (3D Sidestep Orbit / Spacing)
  if (memory.decisionTimer <= 0) {
    memory.decisionTimer = 0.35 + nextRandom(memory) * 0.4;
    const roll = nextRandom(memory);
    if (dist >= 1.45 && dist <= 3.7 && roll < profile.tacticalSidestepChance) {
      memory.sidestepDir = nextRandom(memory) < 0.5 ? 1 : -1;
      memory.sidestepTimer = 0.48 + nextRandom(memory) * 0.42;
    }
  }

  const input: InputState = { ...NEUTRAL_INPUT };

  // Movement & 3D Sidestep
  if (memory.sidestepTimer > 0 && memory.sidestepDir !== 0) {
    input.moveDepth = memory.sidestepDir;
  } else if (dist > 2.35) {
    input.moveScreenX = towardScreenX;
    if (
      dist > 3.8 &&
      bot.dashCooldown <= 0 &&
      bot.stamina > 42 &&
      nextRandom(memory) < profile.dashApproachChance
    ) {
      input.dash = true;
    }
  } else if (dist < 1.2 && opp.action !== "HIT_STUN") {
    input.moveScreenX = awayScreenX;
  } else if (dist > 1.72) {
    input.moveScreenX = towardScreenX;
  }

  // 5. Offense Mixup (Special Burst, Combo Starters, Heavy Kick)
  if (
    memory.attackCooldown <= 0 &&
    opp.action !== "KNOCKDOWN" &&
    opp.action !== "KO"
  ) {
    // Full Rage Special Burst
    if (
      bot.rage >= MAX_RAGE &&
      dist <= 2.6 &&
      nextRandom(memory) < profile.specialUseChance
    ) {
      input.special = true;
      memory.attackCooldown = 0.7;
      return input;
    }

    if (dist <= 1.8 && bot.stamina >= 12) {
      const r = nextRandom(memory);
      if (r < 0.68) {
        input.lightPunch = true;
        memory.plannedComboFinisher =
          nextRandom(memory) < 0.5 ? "UPPERCUT" : "SPIN_KICK";
        memory.attackCooldown =
          profile.attackCooldownMin +
          nextRandom(memory) * profile.attackCooldownRange;
      } else if (bot.stamina >= MOVE_DATA.HEAVY_KICK.staminaCost) {
        input.heavyKick = true;
        memory.attackCooldown =
          profile.attackCooldownMin +
          0.25 +
          nextRandom(memory) * profile.attackCooldownRange;
      }
    } else if (
      dist <= 2.18 &&
      bot.stamina >= MOVE_DATA.HEAVY_KICK.staminaCost &&
      nextRandom(memory) < 0.45
    ) {
      input.heavyKick = true;
      memory.attackCooldown =
        profile.attackCooldownMin +
        0.28 +
        nextRandom(memory) * profile.attackCooldownRange;
    }
  }

  return input;
}
