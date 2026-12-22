import { AttackAction, InputState, MoveFrameData } from "./types";

// Arena & Physics
export const ARENA_RADIUS = 5.5;
export const GRAVITY = -23.5;
export const JUMP_VELOCITY = 8.4;
export const MOVE_SPEED = 3.9;
export const SIDESTEP_SPEED = 4.3;
export const BLOCK_MOVE_MULTIPLIER = 0.35;
export const DASH_SPEED = 9.5;
export const DASH_DURATION = 0.2;
export const DASH_COOLDOWN = 0.7;
export const DASH_STAMINA_COST = 18;
export const GROUND_FRICTION = 14;
export const PUSHBOX_RADIUS = 0.56; // Min distance between fighters = 1.12m

// Fighter Stats
export const MAX_HP = 100;
export const MAX_STAMINA = 100;
export const MAX_RAGE = 100;
export const STAMINA_REGEN_PER_SEC = 19;
export const BLOCK_STAMINA_DRAIN_PER_SEC = 7.5;

// Combat Mechanics Tuning
export const PARRY_WINDOW = 0.18;
export const PARRY_POSE_DURATION = 0.24;
export const PARRY_STUN_DURATION = 0.54;
export const PARRY_STAMINA_RESTORE = 16;
export const PARRY_RAGE_GAIN = 18;
export const GUARD_BREAK_DURATION = 1.1;
export const COUNTER_DAMAGE_MULTIPLIER = 1.2;
export const COUNTER_HITSTUN_BONUS = 0.1;
export const COMBO_RESET_TIME = 1.75;
export const HIT_FLASH_DURATION = 0.11;

// Damage scaling per consecutive combo hit (index 0 = 1st hit, 1 = 2nd, 2 = 3rd, 3+ = 4th+)
export const COMBO_DAMAGE_SCALING: ReadonlyArray<number> = [1.0, 0.85, 0.72, 0.6];

// Match & Round Rules (Best of 3)
export const ROUND_TIME_SECONDS = 99;
export const ROUNDS_TO_WIN = 2;
export const INTRO_DURATION = 1.65;
export const ROUND_OVER_DURATION = 2.85;
export const KNOCKDOWN_DURATION = 0.96;
export const KO_DURATION = 1.5;

// Tiered Hitstop & KO Slow-Motion (real seconds)
export const HITSTOP_LIGHT = 0.04;
export const HITSTOP_HEAVY = 0.085;
export const HITSTOP_PARRY = 0.11;
export const HITSTOP_GUARD_BREAK = 0.11;
export const HITSTOP_SPECIAL = 0.13;
export const HITSTOP_COUNTER_BONUS = 0.03;
export const KO_SLOWMO_DURATION = 0.75;
export const KO_SLOWMO_SCALE = 0.25;

// Starting Spawn Positions (on XZ ground)
export const P1_START_X = -2.1;
export const P1_START_Z = 0;
export const P2_START_X = 2.1;
export const P2_START_Z = 0;

// Frame Data (seconds-based deterministic timing)
export const MOVE_DATA: Record<AttackAction, MoveFrameData> = {
  LIGHT_PUNCH: {
    action: "LIGHT_PUNCH",
    startup: 0.08,
    active: 0.11,
    recovery: 0.18,
    damage: 8,
    chipDamage: 2,
    blockStaminaCost: 11,
    staminaCost: 7,
    hitstun: 0.34,
    blockstun: 0.16,
    knockback: 2.3,
    launchY: 0,
    causesKnockdown: false,
    range: 1.9,
    hitWidth: 0.88,
    hitHeight: 1.15,
    lungeSpeed: 1.65,
    rageOnHit: 9,
    rageOnHurt: 7,
    hitStop: HITSTOP_LIGHT,
  },
  UPPERCUT: {
    action: "UPPERCUT",
    startup: 0.115,
    active: 0.125,
    recovery: 0.29,
    damage: 15,
    chipDamage: 3,
    blockStaminaCost: 19,
    staminaCost: 11,
    hitstun: 0.44,
    blockstun: 0.22,
    knockback: 4.9,
    launchY: 5.5,
    causesKnockdown: true,
    range: 2.0,
    hitWidth: 0.92,
    hitHeight: 1.45,
    lungeSpeed: 2.7,
    rageOnHit: 13,
    rageOnHurt: 10,
    hitStop: HITSTOP_HEAVY,
  },
  HEAVY_KICK: {
    action: "HEAVY_KICK",
    startup: 0.18,
    active: 0.145,
    recovery: 0.31,
    damage: 17,
    chipDamage: 4,
    blockStaminaCost: 23,
    staminaCost: 16,
    hitstun: 0.44,
    blockstun: 0.24,
    knockback: 6.1,
    launchY: 2.5,
    causesKnockdown: true,
    range: 2.2,
    hitWidth: 0.92,
    hitHeight: 1.25,
    lungeSpeed: 2.25,
    rageOnHit: 14,
    rageOnHurt: 11,
    hitStop: HITSTOP_HEAVY,
  },
  SPIN_KICK: {
    action: "SPIN_KICK",
    startup: 0.145,
    active: 0.15,
    recovery: 0.32,
    damage: 20,
    chipDamage: 5,
    blockStaminaCost: 26,
    staminaCost: 15,
    hitstun: 0.48,
    blockstun: 0.26,
    knockback: 7.5,
    launchY: 3.4,
    causesKnockdown: true,
    range: 2.38,
    hitWidth: 1.06,
    hitHeight: 1.3,
    lungeSpeed: 3.15,
    rageOnHit: 16,
    rageOnHurt: 12,
    hitStop: HITSTOP_HEAVY,
  },
  SPECIAL_BURST: {
    action: "SPECIAL_BURST",
    startup: 0.17,
    active: 0.16,
    recovery: 0.35,
    damage: 28,
    chipDamage: 8,
    blockStaminaCost: 42,
    staminaCost: 0,
    hitstun: 0.56,
    blockstun: 0.3,
    knockback: 9.2,
    launchY: 4.8,
    causesKnockdown: true,
    range: 2.75,
    hitWidth: 1.25,
    hitHeight: 1.5,
    lungeSpeed: 6.8,
    rageOnHit: 0,
    rageOnHurt: 16,
    hitStop: HITSTOP_SPECIAL,
  },
};

export const NEUTRAL_INPUT: InputState = {
  moveScreenX: 0,
  moveDepth: 0,
  jump: false,
  dash: false,
  lightPunch: false,
  heavyKick: false,
  block: false,
  special: false,
};
