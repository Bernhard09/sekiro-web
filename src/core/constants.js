export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05;
export const INPUT_BUFFER_FRAMES = 9; // ~150 ms
export const COYOTE_FRAMES = 6;       // ~100 ms

export const DEFLECT_CONFIG = Object.freeze({
  baseWindowFrames: 12,
  antiSpamWindows: Object.freeze([12, 6, 4, 2, 0]),
  spamDecayFrames: 30,
  counterSlashWindowFrames: 12,
  counterSlashPostureMult: 1.15,
});

export const POSTURE_CONFIG = Object.freeze({
  recoveryDelayFrames: 96, // 1.6s at 60Hz
  baseRecoveryPerSec: 18,
  guardRecoveryMult: 2.2,
  deflectSelfPostureRatio: 0.5,
  vitalityTiers: Object.freeze({
    high: 1.0,       // 100% - 75% HP
    midHigh: 0.66,   // 75% - 50% HP
    midLow: 0.33,    // 50% - 25% HP
    lowPlayer: 0.01, // < 25% HP (player)
    lowEnemy: 0.0,   // < 25% HP (enemy)
  }),
});

export const PLAYER_CONFIG = Object.freeze({
  radius: 0.38,
  standHeight: 1.80,
  crouchHeight: 1.30,
  walkSpeed: 4.2,
  sprintSpeed: 7.4,
  crouchSpeed: 2.4,
  guardWalkSpeed: 2.2,
  gravity: 26.0,
  jumpVelocity: 8.6,
  dodgeSpeed: 11.5,
  dodgeIFrames: 11,
  maxHp: 100,
  maxPosture: 100,
  gourdMaxCharges: 3,
  gourdHealAmount: 55,
  chargedThrustHoldFrames: 21, // 350ms at 60Hz
});

export const ACTIONS = Object.freeze({
  IDLE: 'IDLE',
  MOVE: 'MOVE',
  CROUCH: 'CROUCH',
  JUMP: 'JUMP',
  FALL: 'FALL',
  DODGE: 'DODGE',
  GUARD: 'GUARD',
  ATTACK_1: 'ATTACK_1',
  ATTACK_2: 'ATTACK_2',
  ATTACK_3: 'ATTACK_3',
  CHARGED_THRUST: 'CHARGED_THRUST',
  HITSTUN: 'HITSTUN',
  GUARD_BREAK: 'GUARD_BREAK',
  DEATHBLOW: 'DEATHBLOW',
  MIKIRI: 'MIKIRI',
  HEAD_STOMP: 'HEAD_STOMP',
  HEAL: 'HEAL',
  DEAD: 'DEAD',
  RESURRECTING: 'RESURRECTING',
  PERILOUS_THRUST: 'PERILOUS_THRUST',
  PERILOUS_SWEEP: 'PERILOUS_SWEEP',
  ENEMY_SLASH_1: 'ENEMY_SLASH_1',
  ENEMY_SLASH_2: 'ENEMY_SLASH_2',
  ENEMY_OVERHEAD: 'ENEMY_OVERHEAD',
  STEALTH_DEATHBLOW: 'STEALTH_DEATHBLOW',
  PLUNGE_DEATHBLOW: 'PLUNGE_DEATHBLOW',
});

export const PERILOUS_TYPES = Object.freeze({
  NONE: 'NONE',
  THRUST: 'THRUST',
  SWEEP: 'SWEEP',
  GRAB: 'GRAB',
});

export const HITSTOP_FRAMES = Object.freeze({
  LIGHT_HIT: 3,
  BLOCK: 2,
  DEFLECT: 4,
  MIKIRI: 5,
  HEAD_STOMP: 5,
  DEATHBLOW: 8,
});

// Frame counts at 60Hz: startup, active, recovery, cancel windows & lungeSpeed (m/s)
export const FRAME_DATA = Object.freeze({
  ATTACK_1: Object.freeze({
    startup: 10, active: 5, recovery: 16,
    deflectCancelStartupEnd: 6, deflectCancelRecoveryStart: 15,
    comboChainStart: 14, lungeSpeed: 5.2, lungeStart: 6, lungeEnd: 14,
  }),
  ATTACK_2: Object.freeze({
    startup: 9, active: 5, recovery: 18,
    deflectCancelStartupEnd: 5, deflectCancelRecoveryStart: 14,
    comboChainStart: 13, lungeSpeed: 5.8, lungeStart: 5, lungeEnd: 13,
  }),
  ATTACK_3: Object.freeze({
    startup: 13, active: 6, recovery: 22,
    deflectCancelStartupEnd: 0, deflectCancelRecoveryStart: 21,
    comboChainStart: 999, lungeSpeed: 7.2, lungeStart: 8, lungeEnd: 18,
  }),
  CHARGED_THRUST: Object.freeze({
    startup: 18, active: 6, recovery: 24,
    deflectCancelStartupEnd: 0, deflectCancelRecoveryStart: 26,
    comboChainStart: 999, lungeSpeed: 10.2, lungeStart: 14, lungeEnd: 23,
  }),
  DODGE: Object.freeze({ startup: 2, active: 11, recovery: 11, lungeSpeed: 11.5 }),
  HEAL: Object.freeze({ startup: 12, active: 8, recovery: 20 }),
  GUARD_BREAK: Object.freeze({ duration: 54, dodgeRecoverStart: 38 }),
  DEATHBLOW: Object.freeze({ startup: 0, active: 65, recovery: 10 }),
  RESURRECTING: Object.freeze({ kneel: 30, rise: 48, recovery: 12 }),
  MIKIRI: Object.freeze({ duration: 36 }),
  HEAD_STOMP: Object.freeze({ duration: 24 }),
  HITSTUN: Object.freeze({ duration: 16 }),
  ENEMY_SLASH_1: Object.freeze({ startup: 16, active: 6, recovery: 20, lungeSpeed: 5.5, lungeStart: 10, lungeEnd: 19 }),
  ENEMY_SLASH_2: Object.freeze({ startup: 14, active: 6, recovery: 22, lungeSpeed: 6.0, lungeStart: 8, lungeEnd: 18 }),
  ENEMY_OVERHEAD: Object.freeze({ startup: 24, active: 6, recovery: 28, lungeSpeed: 6.4, lungeStart: 16, lungeEnd: 26 }),
  PERILOUS_THRUST: Object.freeze({ startup: 38, active: 7, recovery: 28, lungeSpeed: 10.5, lungeStart: 32, lungeEnd: 42 }),
  PERILOUS_SWEEP: Object.freeze({ startup: 40, active: 8, recovery: 30, lungeSpeed: 4.5, lungeStart: 34, lungeEnd: 42 }),
});

export const ATTACK_META = Object.freeze({
  ATTACK_1: Object.freeze({ hpDmg: 14, postureDmg: 16, deflectPostureDmg: 14, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  ATTACK_2: Object.freeze({ hpDmg: 16, postureDmg: 18, deflectPostureDmg: 15, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  ATTACK_3: Object.freeze({ hpDmg: 22, postureDmg: 26, deflectPostureDmg: 22, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  CHARGED_THRUST: Object.freeze({ hpDmg: 28, postureDmg: 30, deflectPostureDmg: 24, hitType: 'THRUST', perilousType: 'NONE', pierceGuardChip: 0.35 }),
  ENEMY_SLASH_1: Object.freeze({ hpDmg: 18, postureDmg: 22, deflectPostureDmg: 24, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  ENEMY_SLASH_2: Object.freeze({ hpDmg: 20, postureDmg: 24, deflectPostureDmg: 26, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  ENEMY_OVERHEAD: Object.freeze({ hpDmg: 26, postureDmg: 32, deflectPostureDmg: 34, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  PERILOUS_THRUST: Object.freeze({ hpDmg: 34, postureDmg: 40, deflectPostureDmg: 38, hitType: 'THRUST', perilousType: 'THRUST', pierceGuardChip: 1.0 }),
  PERILOUS_SWEEP: Object.freeze({ hpDmg: 30, postureDmg: 36, deflectPostureDmg: 0, hitType: 'LOW_SWEEP', perilousType: 'SWEEP', pierceGuardChip: 1.0 }),
});

export const STEALTH_CONFIG = Object.freeze({
  maxVisionRange: 16.0,
  verticalTolerance: 3.5,
  centralFovCos: 0.819,    // ~±35°
  peripheralFovCos: 0.375, // ~±68°
  peripheralMult: 0.35,
  rearSenseRadius: 1.8,
  rearSenseRate: 60,
  grassVisionCap: 2.4,
  concealment: Object.freeze({
    open: 1.0,
    crouch: 0.55,
    shadow: 0.65,
    crouchGrass: 0.12,
  }),
  fillRateBase: 52,
  decayRate: 16,
  investigateDurationSec: 4.0,
  combatLoseLosSec: 10.0,
  alertRadius: 15.0,
  directAlertRadius: 9.0,
  losCheckIntervalTicks: 6,
  backstabDist: 2.3,
  backstabMaxDy: 0.8,
  backstabRearDot: -0.30,
  plungeMinDy: 1.3,
  plungeDist: 2.9,
  soundRadii: Object.freeze({
    crouch: 1.2,
    walk: 4.5,
    sprint: 9.5,
    jumpLand: 7.5,
    clash: 14.0,
    whistle: 16.0,
  }),
});
