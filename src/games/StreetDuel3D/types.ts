export type FighterSide = "p1" | "p2";

export type GameMode = "VS_BOT" | "LOCAL_2P";

export type BotDifficulty = "EASY" | "MEDIUM" | "HARD";

export type RoundPhase = "INTRO" | "FIGHTING" | "ROUND_OVER" | "MATCH_OVER";

export type AttackAction =
  | "LIGHT_PUNCH"
  | "HEAVY_KICK"
  | "UPPERCUT"
  | "SPIN_KICK"
  | "SPECIAL_BURST";

export type ComboBufferAction = "LIGHT_PUNCH" | "HEAVY_KICK" | "SPECIAL_BURST";

export type FighterAction =
  | "IDLE"
  | "MOVE"
  | "SIDESTEP"
  | "JUMP"
  | "DASH"
  | AttackAction
  | "BLOCK"
  | "PARRY"
  | "GUARD_BREAK"
  | "HIT_STUN"
  | "KNOCKDOWN"
  | "KO"
  | "VICTORY";

export interface InputState {
  /** -1 = left on screen, 0 = neutral, 1 = right on screen */
  moveScreenX: -1 | 0 | 1;
  /** 1 = deeper into screen (3D sidestep inward), -1 = closer to camera */
  moveDepth: -1 | 0 | 1;
  jump: boolean;
  dash: boolean;
  lightPunch: boolean;
  heavyKick: boolean;
  block: boolean;
  special: boolean;
}

export interface FighterState {
  side: FighterSide;
  name: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Radians around Y axis; 0 faces +Z */
  facingYaw: number;
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  /** Special / Rage meter: 0..100 */
  rage: number;
  maxRage: number;
  action: FighterAction;
  actionTimer: number;
  actionDuration: number;
  hitAppliedThisAction: boolean;
  swingEventEmitted: boolean;
  grounded: boolean;
  /** Direction sign for sidestep animation (-1 or 1) */
  sidestepDir: -1 | 0 | 1;
  /** Dash cooldown in seconds */
  dashCooldown: number;
  /** Strike chain step: 0 = neutral, 1 = jab, 2 = cross/hook, 3 = finisher */
  comboStep: 0 | 1 | 2 | 3;
  /** Consecutive hits landed in current exchange */
  comboCount: number;
  /** Seconds remaining before combo count & chain window expire */
  comboTimer: number;
  /** Next attack buffered during active/early-recovery cancel window */
  comboBufferAction: ComboBufferAction | null;
  /** Continuous time holding BLOCK (used for Parry window <= 0.18s) */
  blockHoldTime: number;
  /** Visual parry highlight timer (seconds) */
  parryFlashTimer: number;
  /** Remaining guard-broken vulnerable state timer (seconds) */
  guardBrokenTimer: number;
  /** Remaining brief white hit-flash timer (seconds) */
  hitFlashTimer: number;
}

export interface MoveFrameData {
  action: AttackAction;
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  chipDamage: number;
  blockStaminaCost: number;
  staminaCost: number;
  hitstun: number;
  blockstun: number;
  knockback: number;
  launchY: number;
  causesKnockdown: boolean;
  range: number;
  hitWidth: number;
  hitHeight: number;
  lungeSpeed: number;
  rageOnHit: number;
  rageOnHurt: number;
  hitStop: number;
}

export type CombatEvent =
  | {
      type: "HIT";
      attacker: FighterSide;
      defender: FighterSide;
      move: AttackAction;
      damage: number;
      heavy: boolean;
      impactX: number;
      impactY: number;
      impactZ: number;
    }
  | {
      type: "COMBO_HIT";
      attacker: FighterSide;
      defender: FighterSide;
      move: AttackAction;
      comboCount: number;
      damage: number;
      heavy: boolean;
      impactX: number;
      impactY: number;
      impactZ: number;
    }
  | {
      type: "COUNTER_HIT";
      attacker: FighterSide;
      defender: FighterSide;
      move: AttackAction;
      damage: number;
      impactX: number;
      impactY: number;
      impactZ: number;
    }
  | {
      type: "BLOCKED";
      attacker: FighterSide;
      defender: FighterSide;
      chipDamage: number;
      impactX: number;
      impactY: number;
      impactZ: number;
    }
  | {
      type: "PARRY";
      defender: FighterSide;
      attacker: FighterSide;
      impactX: number;
      impactY: number;
      impactZ: number;
    }
  | {
      type: "GUARD_BREAK";
      defender: FighterSide;
      attacker: FighterSide;
      impactX: number;
      impactY: number;
      impactZ: number;
    }
  | {
      type: "SPECIAL_ACTIVATE";
      fighter: FighterSide;
      x: number;
      y: number;
      z: number;
      facingYaw: number;
    }
  | {
      type: "DASH_START";
      fighter: FighterSide;
      x: number;
      y: number;
      z: number;
      dirX: number;
      dirZ: number;
    }
  | {
      type: "SWING";
      attacker: FighterSide;
      move: AttackAction;
      comboStep: 0 | 1 | 2 | 3;
      x: number;
      y: number;
      z: number;
      facingYaw: number;
    }
  | {
      type: "KO";
      winner: FighterSide;
      loser: FighterSide;
    }
  | {
      type: "KO_SLOWMO";
      winner: FighterSide;
      loser: FighterSide;
      x: number;
      y: number;
      z: number;
    }
  | {
      type: "ROUND_START";
      roundNumber: number;
    }
  | {
      type: "ROUND_END";
      winner: FighterSide | "DRAW";
      roundNumber: number;
    };

export interface CombatState {
  mode: GameMode;
  difficulty: BotDifficulty;
  phase: RoundPhase;
  roundNumber: number;
  roundTimer: number;
  phaseTimer: number;
  p1Wins: number;
  p2Wins: number;
  roundWinner: FighterSide | "DRAW" | null;
  matchWinner: FighterSide | null;
  /** Short hit-stop freeze frames on impact (real seconds) */
  hitStopTimer: number;
  /** Slow-motion KO duration timer (real seconds) */
  koSlowMoTimer: number;
  p1: FighterState;
  p2: FighterState;
}

export interface SimulationStepResult {
  state: CombatState;
  events: CombatEvent[];
}

export type HudCalloutKind =
  | "PARRY"
  | "COUNTER"
  | "GUARD_BREAK"
  | "SPECIAL";

export interface HudCallout {
  id: number;
  side: FighterSide;
  kind: HudCalloutKind;
  label: string;
}

export interface MatchSnapshot {
  mode: GameMode;
  difficulty: BotDifficulty;
  phase: RoundPhase;
  roundNumber: number;
  roundTimer: number;
  p1Wins: number;
  p2Wins: number;
  roundWinner: FighterSide | "DRAW" | null;
  matchWinner: FighterSide | null;
  cameraYaw: number;
  koSlowMoActive: boolean;
  p1: {
    name: string;
    hp: number;
    maxHp: number;
    stamina: number;
    maxStamina: number;
    rage: number;
    maxRage: number;
    action: FighterAction;
    comboStep: 0 | 1 | 2 | 3;
    comboCount: number;
    guardBroken: boolean;
    parryFlash: boolean;
  };
  p2: {
    name: string;
    hp: number;
    maxHp: number;
    stamina: number;
    maxStamina: number;
    rage: number;
    maxRage: number;
    action: FighterAction;
    comboStep: 0 | 1 | 2 | 3;
    comboCount: number;
    guardBroken: boolean;
    parryFlash: boolean;
  };
}
