import {
  FIXED_DT,
  ACTIONS,
  FRAME_DATA,
  PERILOUS_TYPES,
  PLAYER_CONFIG,
} from '../core/constants.js';
import { EVENTS } from '../core/eventBus.js';

const ENEMY_ATTACK_STATES = new Set([
  ACTIONS.ENEMY_SLASH_1,
  ACTIONS.ENEMY_SLASH_2,
  ACTIONS.ENEMY_OVERHEAD,
  ACTIONS.PERILOUS_THRUST,
  ACTIONS.PERILOUS_SWEEP,
]);

const DEFLECT_ELIGIBLE_STATES = new Set([
  ACTIONS.IDLE,
  ACTIONS.MOVE,
  ACTIONS.GUARD,
]);

function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current, target, alpha) {
  return current + normalizeAngle(target - current) * Math.min(1, Math.max(0, alpha));
}

function getAttackTotalFrames(action) {
  const fd = FRAME_DATA[action];
  if (!fd) return 30;
  return (fd.startup || 0) + (fd.active || 0) + (fd.recovery || 0);
}

/**
 * Pure Sekiro push-and-pull clash AI for Ashigaru / Elite duel guards.
 * Zero Three.js / zero DOM imports.
 */
export class GuardAI {
  constructor({ stats, eventBus = null, variant = 'guard' } = {}) {
    this.stats = stats || null;
    this.eventBus = eventBus || null;
    this.variant = variant;

    this._blockedHits = 0;
    this._decisionCooldown = 28;
    this._comboChainRemaining = 0;
    this._strafeDir = 1;
    this._strafeTimer = 90;
    this._perilousEmitted = false;
    this._patternIndex = 0;
    this._patrolPauseTimer = 0;
    this._lookoutBaseYaw = null;
    this._lookoutPhase = 0;
  }

  isDeflectReady(enemy) {
    if (!enemy || !enemy.alive) return false;
    if (!DEFLECT_ELIGIBLE_STATES.has(enemy.actionState)) return false;
    const threshold = this.variant === 'guard' ? 2 : 1;
    return this._blockedHits >= threshold;
  }

  onPlayerAttackBlockedOrDeflected(enemy, wasDeflect) {
    if (!enemy || !enemy.alive) return;

    if (wasDeflect) {
      this._blockedHits = 0;
      if (
        enemy.actionState !== ACTIONS.GUARD_BREAK &&
        enemy.actionState !== ACTIONS.DEAD &&
        enemy.actionState !== ACTIONS.HITSTUN
      ) {
        this._comboChainRemaining = 1;
        this._startAttack(enemy, ACTIONS.ENEMY_SLASH_1);
      }
      return;
    }

    this._blockedHits += 1;
    if (DEFLECT_ELIGIBLE_STATES.has(enemy.actionState)) {
      enemy.isGuarding = true;
      enemy.actionState = ACTIONS.GUARD;
      this._decisionCooldown = Math.min(this._decisionCooldown, 24);
    }
  }

  enterGuardBreak(enemy) {
    if (!enemy) return;
    enemy.actionState = ACTIONS.GUARD_BREAK;
    enemy.actionFrame = 0;
    enemy.actionDuration = 180;
    enemy.isGuarding = false;
    enemy.perilousType = PERILOUS_TYPES.NONE;
    enemy.lungeSpeed = 0;
    enemy.vel.x = 0;
    enemy.vel.z = 0;
    enemy.deathblowEligible = true;
    enemy.deathblowWindowFrames = 180;
    this._comboChainRemaining = 0;
    this._perilousEmitted = false;
  }

  enterHitstun(enemy, frames = 16) {
    if (!enemy || !enemy.alive) return;
    enemy.actionState = ACTIONS.HITSTUN;
    enemy.actionFrame = 0;
    enemy.actionDuration = Math.max(1, frames);
    enemy.isGuarding = false;
    enemy.perilousType = PERILOUS_TYPES.NONE;
    enemy.lungeSpeed = 0;
    this._comboChainRemaining = 0;
    this._perilousEmitted = false;
  }

  enterDeathblowVictim(enemy) {
    if (!enemy) return;
    const total = (FRAME_DATA.DEATHBLOW?.active || 65) + (FRAME_DATA.DEATHBLOW?.recovery || 10);
    enemy.actionState = ACTIONS.HITSTUN;
    enemy.actionFrame = 0;
    enemy.actionDuration = total;
    enemy.isGuarding = false;
    enemy.perilousType = PERILOUS_TYPES.NONE;
    enemy.lungeSpeed = 0;
    enemy.vel.x = 0;
    enemy.vel.z = 0;
    enemy.deathblowEligible = false;
    enemy.deathblowWindowFrames = 0;
    this._comboChainRemaining = 0;
    this._perilousEmitted = false;
  }

  tick(enemy, player, dt = FIXED_DT, context = {}) {
    if (!enemy) return;
    const stepDt = dt > 0 ? dt : FIXED_DT;

    // Count down Deathblow opportunity window
    if (enemy.deathblowWindowFrames > 0) {
      enemy.deathblowWindowFrames = Math.max(0, enemy.deathblowWindowFrames - 1);
      if (enemy.deathblowWindowFrames === 0 && enemy.actionState !== ACTIONS.GUARD_BREAK) {
        enemy.deathblowEligible = false;
      }
    }

    if (!enemy.alive || enemy.actionState === ACTIONS.DEAD) {
      enemy.vel.x = 0;
      enemy.vel.z = 0;
      enemy.isGuarding = false;
      enemy.perilousType = PERILOUS_TYPES.NONE;
      enemy.deathblowEligible = false;
      return;
    }

    // Distance & direction to player
    const dx = player ? player.pos.x - enemy.pos.x : 0;
    const dz = player ? player.pos.z - enemy.pos.z : -1;
    const dist = Math.hypot(dx, dz);
    const toPlayerYaw = dist > 1e-4 ? Math.atan2(-dx, -dz) : enemy.yaw;
    const engageRange = context.engageRange ?? 14.0;

    // Guard Break stagger state
    if (enemy.actionState === ACTIONS.GUARD_BREAK) {
      enemy.actionFrame += 1;
      enemy.vel.x *= 0.8;
      enemy.vel.z *= 0.8;
      enemy.isGuarding = false;
      enemy.perilousType = PERILOUS_TYPES.NONE;

      if (enemy.actionFrame >= enemy.actionDuration && enemy.deathblowWindowFrames <= 0) {
        enemy.deathblowEligible = false;
        enemy.posture = Math.round((enemy.maxPosture || 100) * 0.45);
        enemy.actionState = ACTIONS.IDLE;
        enemy.actionFrame = 0;
        enemy.actionDuration = 0;
        this._decisionCooldown = 26;
      }
      this._applyGravity(enemy, stepDt);
      return;
    }

    // Hitstun state
    if (enemy.actionState === ACTIONS.HITSTUN) {
      enemy.actionFrame += 1;
      enemy.vel.x *= 0.82;
      enemy.vel.z *= 0.82;
      enemy.isGuarding = false;

      if (enemy.actionFrame >= enemy.actionDuration) {
        enemy.actionState = ACTIONS.GUARD;
        enemy.actionFrame = 0;
        enemy.actionDuration = 0;
        enemy.isGuarding = true;
        this._decisionCooldown = 22;
      }
      this._applyGravity(enemy, stepDt);
      return;
    }

    // Active attack execution
    if (ENEMY_ATTACK_STATES.has(enemy.actionState)) {
      this._tickAttack(enemy, player, toPlayerYaw, stepDt);
      this._applyGravity(enemy, stepDt);
      return;
    }

    // M3 Stealth-managed patrol / investigate behavior (M2 tests stay untouched when false/undefined)
    if (enemy.stealthManaged && enemy.awarenessState !== 'ALERT') {
      this._tickStealthBehavior(enemy, stepDt);
      if (this.stats) {
        this.stats.tickPostureRecovery(enemy, stepDt, { isPlayer: false });
      }
      this._applyGravity(enemy, stepDt);
      return;
    }

    // Outside engagement range or player dead -> hold idle & recover posture
    if (!player || !player.alive || dist > engageRange) {
      enemy.actionState = ACTIONS.IDLE;
      enemy.isGuarding = false;
      enemy.vel.x *= 0.8;
      enemy.vel.z *= 0.8;
      enemy.perilousType = PERILOUS_TYPES.NONE;
      if (this.stats) {
        this.stats.tickPostureRecovery(enemy, stepDt, { isPlayer: false });
      }
      this._applyGravity(enemy, stepDt);
      return;
    }

    // Strafe oscillation & decision timer
    this._strafeTimer -= 1;
    if (this._strafeTimer <= 0) {
      this._strafeDir = -this._strafeDir;
      this._strafeTimer = 75 + Math.floor(Math.random() * 60);
    }
    if (this._decisionCooldown > 0) {
      this._decisionCooldown -= 1;
    }

    enemy.yaw = lerpAngle(enemy.yaw, toPlayerYaw, stepDt * 8.5);
    const fwdX = -Math.sin(toPlayerYaw);
    const fwdZ = -Math.cos(toPlayerYaw);
    const rightX = Math.cos(toPlayerYaw);
    const rightZ = -Math.sin(toPlayerYaw);

    // Distance bands: close (< 2.6m), mid (2.6-6.5m), far (> 6.5m)
    if (dist > 6.5) {
      const speed = this.variant === 'guard' ? 3.3 : 3.9;
      enemy.vel.x = fwdX * speed;
      enemy.vel.z = fwdZ * speed;
      enemy.actionState = ACTIONS.MOVE;
      enemy.isGuarding = false;
    } else if (dist >= 2.6) {
      if (this._decisionCooldown <= 0) {
        this._chooseMidAttack(enemy);
        this._applyGravity(enemy, stepDt);
        return;
      }
      const approachSpeed = 2.4;
      const strafeSpeed = 1.25 * this._strafeDir;
      enemy.vel.x = fwdX * approachSpeed + rightX * strafeSpeed;
      enemy.vel.z = fwdZ * approachSpeed + rightZ * strafeSpeed;
      enemy.actionState = dist < 4.0 ? ACTIONS.GUARD : ACTIONS.MOVE;
      enemy.isGuarding = dist < 4.0;
    } else {
      if (this._decisionCooldown <= 0) {
        this._chooseCloseAttack(enemy);
        this._applyGravity(enemy, stepDt);
        return;
      }
      // Circle cautiously in guard stance so player attacks trigger crisp blocks/deflects
      const strafeSpeed = 0.85 * this._strafeDir;
      const backStep = dist < 1.35 ? -0.9 : 0;
      enemy.vel.x = fwdX * backStep + rightX * strafeSpeed;
      enemy.vel.z = fwdZ * backStep + rightZ * strafeSpeed;
      enemy.actionState = ACTIONS.GUARD;
      enemy.isGuarding = true;
    }

    // Recover enemy posture when not attacking or staggered
    if (this.stats) {
      this.stats.tickPostureRecovery(enemy, stepDt, { isPlayer: false });
    }

    this._applyGravity(enemy, stepDt);
  }

  _tickAttack(enemy, player, toPlayerYaw, stepDt) {
    const fd = FRAME_DATA[enemy.actionState];
    enemy.actionFrame += 1;
    enemy.isGuarding = false;

    // Emit perilous warning exactly on frame 1 of perilous attack
    if (
      !this._perilousEmitted &&
      enemy.actionFrame === 1 &&
      (enemy.actionState === ACTIONS.PERILOUS_THRUST || enemy.actionState === ACTIONS.PERILOUS_SWEEP)
    ) {
      this._perilousEmitted = true;
      this._emit(EVENTS.COMBAT_PERILOUS, {
        attackerId: enemy.id,
        type: enemy.perilousType,
        pos: { x: enemy.pos.x, y: enemy.pos.y, z: enemy.pos.z },
      });
    }

    // Track player during early telegraph only so dodging/jumping feels fair
    if (fd && player && enemy.actionFrame <= Math.floor(fd.startup * 0.65)) {
      enemy.yaw = lerpAngle(enemy.yaw, toPlayerYaw, stepDt * 7.5);
    }

    // Lunge curve during [lungeStart, lungeEnd]
    if (fd && enemy.actionFrame >= fd.lungeStart && enemy.actionFrame <= fd.lungeEnd) {
      const span = Math.max(1, fd.lungeEnd - fd.lungeStart);
      const t = (enemy.actionFrame - fd.lungeStart) / span;
      enemy.lungeSpeed = fd.lungeSpeed * (1.0 - t * 0.4);
    } else {
      enemy.lungeSpeed *= 0.65;
      if (enemy.lungeSpeed < 0.05) enemy.lungeSpeed = 0;
    }

    const fwdX = -Math.sin(enemy.yaw);
    const fwdZ = -Math.cos(enemy.yaw);
    enemy.vel.x = fwdX * enemy.lungeSpeed;
    enemy.vel.z = fwdZ * enemy.lungeSpeed;

    // 2-hit slash chain: ENEMY_SLASH_1 -> ENEMY_SLASH_2
    if (
      enemy.actionState === ACTIONS.ENEMY_SLASH_1 &&
      this._comboChainRemaining > 0 &&
      fd &&
      enemy.actionFrame >= fd.startup + fd.active + 6
    ) {
      this._comboChainRemaining -= 1;
      this._startAttack(enemy, ACTIONS.ENEMY_SLASH_2);
      return;
    }

    if (enemy.actionFrame >= enemy.actionDuration) {
      enemy.perilousType = PERILOUS_TYPES.NONE;
      enemy.lungeSpeed = 0;
      enemy.actionState = ACTIONS.GUARD;
      enemy.actionFrame = 0;
      enemy.actionDuration = 0;
      enemy.isGuarding = true;
      this._perilousEmitted = false;
      this._decisionCooldown = this.variant === 'guard' ? 46 : 34;
    }
  }

  _chooseMidAttack(enemy) {
    this._patternIndex = (this._patternIndex + 1) % 3;
    if (this._patternIndex === 0) {
      this._startAttack(enemy, ACTIONS.PERILOUS_THRUST);
    } else {
      this._comboChainRemaining = 1;
      this._startAttack(enemy, ACTIONS.ENEMY_SLASH_1);
    }
  }

  _chooseCloseAttack(enemy) {
    // Deterministic cycle ensures players quickly experience regular combos,
    // overhead clashes, Mikiri-able thrusts, and jump-stomp-able sweeps.
    this._patternIndex = (this._patternIndex + 1) % 5;
    switch (this._patternIndex) {
      case 0:
      case 2:
        this._comboChainRemaining = 1;
        this._startAttack(enemy, ACTIONS.ENEMY_SLASH_1);
        break;
      case 1:
        this._startAttack(enemy, ACTIONS.PERILOUS_THRUST);
        break;
      case 3:
        this._startAttack(enemy, ACTIONS.ENEMY_OVERHEAD);
        break;
      case 4:
      default:
        this._startAttack(enemy, ACTIONS.PERILOUS_SWEEP);
        break;
    }
  }

  _startAttack(enemy, attackState) {
    enemy.actionState = attackState;
    enemy.actionFrame = 0;
    enemy.actionDuration = getAttackTotalFrames(attackState);
    enemy.isGuarding = false;
    enemy.lungeSpeed = 0;
    enemy.attackInstanceId = (enemy.attackInstanceId || 0) + 1;
    if (enemy.hitIds && typeof enemy.hitIds.clear === 'function') {
      enemy.hitIds.clear();
    }

    if (attackState === ACTIONS.PERILOUS_THRUST) {
      enemy.perilousType = PERILOUS_TYPES.THRUST;
      this._perilousEmitted = false;
    } else if (attackState === ACTIONS.PERILOUS_SWEEP) {
      enemy.perilousType = PERILOUS_TYPES.SWEEP;
      this._perilousEmitted = false;
    } else {
      enemy.perilousType = PERILOUS_TYPES.NONE;
    }

    this._emit(EVENTS.ACTOR_SWING, {
      actorId: enemy.id,
      action: attackState,
      heavy: attackState !== ACTIONS.ENEMY_SLASH_1 && attackState !== ACTIONS.ENEMY_SLASH_2,
      pos: { x: enemy.pos.x, y: enemy.pos.y, z: enemy.pos.z },
    });
  }

  _tickStealthBehavior(enemy, stepDt) {
    enemy.isGuarding = false;
    enemy.perilousType = PERILOUS_TYPES.NONE;
    enemy.lungeSpeed = 0;

    if (enemy.awarenessState === 'SUSPICIOUS') {
      const target = enemy.lastKnownPos;
      if (target && (enemy.investigateTimer ?? 0) > 0) {
        const dx = target.x - enemy.pos.x;
        const dz = target.z - enemy.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.65) {
          const targetYaw = Math.atan2(-dx, -dz);
          enemy.yaw = lerpAngle(enemy.yaw, targetYaw, stepDt * 6.0);
          enemy.vel.x = (-Math.sin(targetYaw)) * 2.2;
          enemy.vel.z = (-Math.cos(targetYaw)) * 2.2;
          enemy.actionState = ACTIONS.MOVE;
          enemy.actionFrame += 1;
          return;
        }
      }
      // Pause & scan nervously at last known position
      enemy.vel.x *= 0.8;
      enemy.vel.z *= 0.8;
      enemy.actionState = ACTIONS.IDLE;
      enemy.actionFrame += 1;
      this._lookoutPhase += stepDt * 1.4;
      enemy.yaw += Math.sin(this._lookoutPhase) * stepDt * 0.6;
      return;
    }

    // UNAWARE: follow patrolWaypoints or perform subtle lookout yaw scan
    const waypoints = Array.isArray(enemy.patrolWaypoints) ? enemy.patrolWaypoints : null;
    if (waypoints && waypoints.length > 0) {
      if (this._patrolPauseTimer > 0) {
        this._patrolPauseTimer = Math.max(0, this._patrolPauseTimer - stepDt);
        enemy.vel.x *= 0.8;
        enemy.vel.z *= 0.8;
        enemy.actionState = ACTIONS.IDLE;
        enemy.actionFrame += 1;
        this._lookoutPhase += stepDt * 0.9;
        enemy.yaw += Math.sin(this._lookoutPhase) * stepDt * 0.18;
        return;
      }

      const idx = (enemy.patrolIndex || 0) % waypoints.length;
      const wp = waypoints[idx];
      const dx = wp.x - enemy.pos.x;
      const dz = wp.z - enemy.pos.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= 0.45) {
        enemy.patrolIndex = (idx + 1) % waypoints.length;
        this._patrolPauseTimer = 1.4;
        enemy.vel.x = 0;
        enemy.vel.z = 0;
        enemy.actionState = ACTIONS.IDLE;
        enemy.actionFrame += 1;
        return;
      }

      const targetYaw = Math.atan2(-dx, -dz);
      enemy.yaw = lerpAngle(enemy.yaw, targetYaw, stepDt * 5.0);
      enemy.vel.x = (-Math.sin(targetYaw)) * 1.55;
      enemy.vel.z = (-Math.cos(targetYaw)) * 1.55;
      enemy.actionState = ACTIONS.MOVE;
      enemy.actionFrame += 1;
      return;
    }

    // Stationary lookout: slow ±12° yaw sweep around initial facing
    if (this._lookoutBaseYaw === null) {
      this._lookoutBaseYaw = enemy.yaw || 0;
    }
    enemy.vel.x = 0;
    enemy.vel.z = 0;
    enemy.actionState = ACTIONS.IDLE;
    enemy.actionFrame += 1;
    this._lookoutPhase += stepDt * 0.55;
    const sweepOffset = Math.sin(this._lookoutPhase) * (12 * Math.PI / 180);
    enemy.yaw = lerpAngle(enemy.yaw, this._lookoutBaseYaw + sweepOffset, stepDt * 3.0);
  }

  _applyGravity(enemy, stepDt) {
    if (!enemy.grounded) {
      enemy.vel.y -= PLAYER_CONFIG.gravity * stepDt;
    } else if (enemy.vel.y < 0) {
      enemy.vel.y = 0;
    }
  }

  _emit(eventName, payload) {
    if (this.eventBus && typeof this.eventBus.emit === 'function') {
      this.eventBus.emit(eventName, payload);
    }
  }
}
