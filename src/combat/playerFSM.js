import {
  FIXED_DT,
  COYOTE_FRAMES,
  PLAYER_CONFIG,
  ACTIONS,
  FRAME_DATA,
} from '../core/constants.js';
import { EVENTS } from '../core/eventBus.js';

const STEP_DISTANCES = Object.freeze({
  crouch: 1.5,
  walk: 2.1,
  sprint: 2.8,
});

const ATTACK_STATES = new Set([
  ACTIONS.ATTACK_1,
  ACTIONS.ATTACK_2,
  ACTIONS.ATTACK_3,
  ACTIONS.CHARGED_THRUST,
]);

function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current, target, alpha) {
  const diff = normalizeAngle(target - current);
  return current + diff * Math.min(1, Math.max(0, alpha));
}

function getForward(yaw) {
  // Convention: yaw = 0 faces -Z; +yaw rotates counter-clockwise around +Y.
  return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

function getRight(yaw) {
  return { x: Math.cos(yaw), z: -Math.sin(yaw) };
}

function getMoveVector(inputState, cameraYaw) {
  const mx = Number(inputState?.moveX) || 0;
  const mz = Number(inputState?.moveZ) || 0;
  const len = Math.hypot(mx, mz);
  if (len < 1e-4) {
    return { x: 0, z: 0, mag: 0 };
  }

  const nx = mx / Math.max(1, len);
  const nz = mz / Math.max(1, len);
  const fwd = getForward(cameraYaw);
  const right = getRight(cameraYaw);
  const wx = fwd.x * nz + right.x * nx;
  const wz = fwd.z * nz + right.z * nx;
  const wLen = Math.hypot(wx, wz);

  if (wLen < 1e-4) {
    return { x: 0, z: 0, mag: 0 };
  }

  return {
    x: wx / wLen,
    z: wz / wLen,
    mag: Math.min(1, len),
  };
}

function hasBuffered(inputState, name) {
  return typeof inputState?.hasBuffered === 'function' && Boolean(inputState.hasBuffered(name));
}

function consumeBuffer(inputState, name) {
  if (typeof inputState?.consumeBuffer === 'function') {
    return Boolean(inputState.consumeBuffer(name));
  }
  return false;
}

function getAttackTotalFrames(action) {
  const fd = FRAME_DATA[action];
  if (!fd) return 0;
  return (fd.startup || 0) + (fd.active || 0) + (fd.recovery || 0);
}

/**
 * Pure 60Hz Player Action State Machine (zero Three.js / zero DOM imports).
 */
export class PlayerFSM {
  constructor({ stats, deflect, eventBus = null } = {}) {
    this.stats = stats || null;
    this.deflect = deflect || null;
    this.eventBus = eventBus || null;

    this._prevGuardHeld = false;
    this._stepDistance = 0;
    this._healApplied = false;
    this._dodgeDirX = 0;
    this._dodgeDirZ = -1;
    this._deathblowTarget = null;
    this._deathblowApplied = false;
    this._deathblowIsStealth = false;
    this._deathblowStealthType = 'BACKSTAB';
    this._activeResolver = null;
    this._lockedTarget = null;
  }

  applyHitstun(actor, frames = FRAME_DATA.HITSTUN?.duration || 16) {
    if (!actor || !actor.alive) return;
    if (
      actor.actionState === ACTIONS.DEATHBLOW ||
      actor.actionState === ACTIONS.STEALTH_DEATHBLOW ||
      actor.actionState === ACTIONS.PLUNGE_DEATHBLOW ||
      actor.actionState === ACTIONS.MIKIRI ||
      actor.actionState === ACTIONS.HEAD_STOMP ||
      actor.actionState === ACTIONS.RESURRECTING
    ) {
      return;
    }
    this._enterState(actor, ACTIONS.HITSTUN, Math.max(1, frames));
    actor.isGuarding = false;
    actor.lungeSpeed = 0;
  }

  applyGuardBreak(actor) {
    if (!actor || !actor.alive) return;
    this._enterState(actor, ACTIONS.GUARD_BREAK, FRAME_DATA.GUARD_BREAK.duration);
    actor.isGuarding = false;
    actor.lungeSpeed = 0;
  }

  tick(actor, inputState, cameraYaw = 0, dt = FIXED_DT, context = {}) {
    if (!actor) return;

    const ctx = context || {};
    this._lockedTarget = ctx.lockedTarget && ctx.lockedTarget.alive ? ctx.lockedTarget : null;

    const stepDt = dt > 0 ? dt : FIXED_DT;
    const guardHeld = Boolean(inputState?.guardHeld);
    const guardRising = guardHeld && !this._prevGuardHeld;
    const guardFalling = !guardHeld && this._prevGuardHeld;
    const attackHeld = Boolean(inputState?.attackHeld);
    const attackHoldFrames = Number(inputState?.attackHoldFrames) || 0;
    const sprintHeld = Boolean(inputState?.sprint);

    // 1. Tick deflect system & handle guard release edge
    if (this.deflect) {
      if (guardFalling) {
        this.deflect.onGuardReleased();
      }
      this.deflect.tick();
    }

    // 2. Tick i-frames
    if (actor.iFrames > 0) {
      actor.iFrames = Math.max(0, actor.iFrames - 1);
    }

    // 3. Refresh coyote time while grounded (airborne decrement happens after dispatch
    //    so all frames 1..COYOTE_FRAMES remain eligible for a coyote jump).
    if (actor.grounded) {
      actor.coyoteFrames = COYOTE_FRAMES;
    }

    // 4. Sync crouch toggle if driven by InputManager
    const crouchBuf = hasBuffered(inputState, 'crouch');
    if (typeof inputState?.crouchToggled === 'boolean') {
      if (
        actor.actionState === ACTIONS.IDLE ||
        actor.actionState === ACTIONS.MOVE ||
        actor.actionState === ACTIONS.CROUCH ||
        actor.actionState === ACTIONS.GUARD
      ) {
        actor.crouched = inputState.crouchToggled;
        if (crouchBuf) consumeBuffer(inputState, 'crouch');
      }
    } else if (crouchBuf) {
      if (
        actor.actionState === ACTIONS.IDLE ||
        actor.actionState === ACTIONS.MOVE ||
        actor.actionState === ACTIONS.CROUCH ||
        actor.actionState === ACTIONS.GUARD
      ) {
        actor.crouched = !actor.crouched;
        consumeBuffer(inputState, 'crouch');
      }
    }

    // 5. Force DEAD state if vitality reached zero
    if (!actor.alive && actor.actionState !== ACTIONS.DEAD && actor.actionState !== ACTIONS.RESURRECTING) {
      this._enterState(actor, ACTIONS.DEAD, 0);
      actor.vel.x = 0;
      actor.vel.z = 0;
      actor.lungeSpeed = 0;
      actor.isGuarding = false;
      actor.iFrames = 0;
      actor.crouched = false;
      actor.height = PLAYER_CONFIG.standHeight;
      this._emit(EVENTS.PLAYER_DIED, {
        actorId: actor.id,
        pos: { x: actor.pos.x, y: actor.pos.y, z: actor.pos.z },
        canResurrect: Boolean(actor.resurrectionNodes > 0 && !actor.resurrectionLocked),
        resurrectionLocked: Boolean(actor.resurrectionLocked),
        resurrectionNodes: actor.resurrectionNodes || 0,
      });
    }

    const move = getMoveVector(inputState, cameraYaw);
    const guardRequested = hasBuffered(inputState, 'deflect') || guardRising;
    const chargedRequested =
      hasBuffered(inputState, 'chargedThrust') ||
      (attackHeld && attackHoldFrames >= PLAYER_CONFIG.chargedThrustHoldFrames);

    // 6. State-specific dispatch
    switch (actor.actionState) {
      case ACTIONS.DEAD:
        this._tickDead(actor, inputState);
        break;

      case ACTIONS.RESURRECTING:
        this._tickResurrecting(actor);
        break;

      case ACTIONS.DEATHBLOW:
      case ACTIONS.STEALTH_DEATHBLOW:
      case ACTIONS.PLUNGE_DEATHBLOW:
        this._tickDeathblow(actor, ctx);
        break;

      case ACTIONS.MIKIRI:
        this._tickMikiri(actor);
        break;

      case ACTIONS.HEAD_STOMP:
        this._tickHeadStomp(actor, move, stepDt);
        break;

      case ACTIONS.HITSTUN:
        this._tickHitstun(actor, move);
        break;

      case ACTIONS.GUARD_BREAK:
        this._tickGuardBreak(actor, inputState, move, cameraYaw);
        break;

      case ACTIONS.HEAL:
        this._tickHeal(actor, move, cameraYaw, stepDt);
        break;

      case ACTIONS.DODGE:
        this._tickDodge(actor, inputState, move, cameraYaw);
        break;

      case ACTIONS.ATTACK_1:
      case ACTIONS.ATTACK_2:
      case ACTIONS.ATTACK_3:
      case ACTIONS.CHARGED_THRUST:
        this._tickAttack(actor, inputState, move, cameraYaw, guardRequested, guardHeld, ctx);
        break;

      case ACTIONS.GUARD:
        this._tickGuard(actor, inputState, move, cameraYaw, guardHeld, guardRequested, chargedRequested, stepDt, ctx);
        break;

      case ACTIONS.JUMP:
      case ACTIONS.FALL:
        this._tickAirborne(actor, inputState, move, cameraYaw, sprintHeld, stepDt, ctx);
        break;

      case ACTIONS.IDLE:
      case ACTIONS.MOVE:
      case ACTIONS.CROUCH:
      default:
        this._tickGroundedLocomotion(
          actor,
          inputState,
          move,
          cameraYaw,
          sprintHeld,
          guardHeld,
          guardRequested,
          chargedRequested,
          stepDt,
          ctx,
        );
        break;
    }

    // 7. Decrement coyote time after dispatch & apply gravity when airborne
    if (!actor.grounded) {
      if (actor.coyoteFrames > 0) {
        actor.coyoteFrames = Math.max(0, actor.coyoteFrames - 1);
      }
      actor.vel.y -= PLAYER_CONFIG.gravity * stepDt;
      if (actor.actionState === ACTIONS.IDLE || actor.actionState === ACTIONS.MOVE || actor.actionState === ACTIONS.CROUCH) {
        this._enterState(actor, ACTIONS.FALL, 0);
        actor.isGuarding = false;
      }
    } else if (actor.vel.y < 0) {
      actor.vel.y = 0;
    }

    // 8. Maintain capsule height synced with crouch state
    actor.height = actor.crouched ? PLAYER_CONFIG.crouchHeight : PLAYER_CONFIG.standHeight;

    // 9. Sync deflect window onto ActorState
    actor.deflectWindowFrames = this.deflect ? this.deflect.getActiveWindowFrames() : 0;

    // 10. Tick posture recovery
    if (this.stats && actor.alive) {
      this.stats.tickPostureRecovery(actor, stepDt, { isPlayer: true });
    }

    // 11. Footstep accumulation while grounded and moving
    this._tickFootsteps(actor, sprintHeld, stepDt);

    this._prevGuardHeld = guardHeld;
  }

  _enterState(actor, nextState, duration = 0) {
    actor.actionState = nextState;
    actor.actionFrame = 0;
    actor.actionDuration = duration;
    actor.lungeSpeed = 0;
    if (nextState !== ACTIONS.GUARD) {
      actor.isGuarding = false;
    }
    if (!ATTACK_STATES.has(nextState)) {
      actor.comboStep = 0;
    }
    if (nextState === ACTIONS.HEAL) {
      this._healApplied = false;
    }
  }

  _enterAttack(actor, attackState, cameraYaw, inputState, isCharged = false) {
    const duration = getAttackTotalFrames(attackState);
    if (isCharged) {
      consumeBuffer(inputState, 'chargedThrust');
    } else {
      consumeBuffer(inputState, 'attack');
    }

    actor.crouched = false;
    actor.height = PLAYER_CONFIG.standHeight;
    actor.isGuarding = false;
    this._enterState(actor, attackState, duration);

    if (attackState === ACTIONS.ATTACK_1) actor.comboStep = 1;
    else if (attackState === ACTIONS.ATTACK_2) actor.comboStep = 2;
    else if (attackState === ACTIONS.ATTACK_3) actor.comboStep = 3;
    else actor.comboStep = 0;

    if (actor.hitIds && typeof actor.hitIds.clear === 'function') {
      actor.hitIds.clear();
    }
    actor.attackInstanceId = (actor.attackInstanceId || 0) + 1;

    const targetYaw = this._getLockYaw(actor, cameraYaw);
    actor.yaw = lerpAngle(actor.yaw, targetYaw, 0.72);

    this._emit(EVENTS.ACTOR_SWING, {
      actorId: actor.id,
      action: attackState,
      heavy: attackState === ACTIONS.CHARGED_THRUST || attackState === ACTIONS.ATTACK_3,
      counterBonus: this.deflect ? this.deflect.hasCounterSlashBonus() : false,
      pos: { x: actor.pos.x, y: actor.pos.y, z: actor.pos.z },
    });
  }

  _enterDodge(actor, move, cameraYaw, inputState) {
    consumeBuffer(inputState, 'dodge');
    actor.crouched = false;
    actor.height = PLAYER_CONFIG.standHeight;
    actor.isGuarding = false;

    const total = getAttackTotalFrames(ACTIONS.DODGE);
    this._enterState(actor, ACTIONS.DODGE, total);
    actor.iFrames = PLAYER_CONFIG.dodgeIFrames;

    if (move.mag > 0.05) {
      this._dodgeDirX = move.x;
      this._dodgeDirZ = move.z;
      actor.yaw = Math.atan2(-move.x, -move.z);
    } else {
      const fwd = getForward(cameraYaw);
      this._dodgeDirX = fwd.x;
      this._dodgeDirZ = fwd.z;
      actor.yaw = cameraYaw;
    }

    actor.lungeSpeed = FRAME_DATA.DODGE.lungeSpeed;
    actor.vel.x = this._dodgeDirX * actor.lungeSpeed;
    actor.vel.z = this._dodgeDirZ * actor.lungeSpeed;
  }

  _enterJump(actor, inputState) {
    consumeBuffer(inputState, 'jump');
    actor.crouched = false;
    actor.height = PLAYER_CONFIG.standHeight;
    actor.isGuarding = false;
    actor.grounded = false;
    actor.coyoteFrames = 0;
    actor.vel.y = PLAYER_CONFIG.jumpVelocity;
    this._enterState(actor, ACTIONS.JUMP, 0);
  }

  _enterHeal(actor, inputState) {
    consumeBuffer(inputState, 'heal');
    actor.crouched = false;
    actor.height = PLAYER_CONFIG.standHeight;
    actor.isGuarding = false;
    this._enterState(actor, ACTIONS.HEAL, getAttackTotalFrames(ACTIONS.HEAL));
  }

  _enterDeathblow(actor, target, inputState, resolver, { isStealth = false, stealthType = 'BACKSTAB' } = {}) {
    consumeBuffer(inputState, 'attack');
    actor.crouched = false;
    actor.height = PLAYER_CONFIG.standHeight;
    actor.isGuarding = false;
    const state = isStealth
      ? (stealthType === 'PLUNGE' ? ACTIONS.PLUNGE_DEATHBLOW : ACTIONS.STEALTH_DEATHBLOW)
      : ACTIONS.DEATHBLOW;
    const total = (FRAME_DATA.DEATHBLOW?.active || 65) + (FRAME_DATA.DEATHBLOW?.recovery || 10);
    this._enterState(actor, state, total);
    actor.iFrames = total;
    actor.vel.x = 0;
    actor.vel.z = 0;
    actor.vel.y = 0;
    this._deathblowTarget = target;
    this._deathblowApplied = false;
    this._deathblowIsStealth = Boolean(isStealth);
    this._deathblowStealthType = stealthType;
    this._activeResolver = resolver || null;
    if (target?.pos) {
      actor.yaw = Math.atan2(-(target.pos.x - actor.pos.x), -(target.pos.z - actor.pos.z));
    }
  }

  _enterMikiri(actor, target, inputState, resolver) {
    consumeBuffer(inputState, 'dodge');
    actor.crouched = false;
    actor.height = PLAYER_CONFIG.standHeight;
    actor.isGuarding = false;
    const total = FRAME_DATA.MIKIRI?.duration || 36;
    this._enterState(actor, ACTIONS.MIKIRI, total);
    actor.iFrames = total;
    actor.vel.x = 0;
    actor.vel.z = 0;
    if (target?.pos) {
      actor.yaw = Math.atan2(-(target.pos.x - actor.pos.x), -(target.pos.z - actor.pos.z));
    }
    if (resolver?.resolveMikiriCounter && target) {
      resolver.resolveMikiriCounter({ player: actor, enemy: target });
    }
  }

  _enterHeadStomp(actor, target, inputState, resolver) {
    consumeBuffer(inputState, 'jump');
    actor.crouched = false;
    actor.height = PLAYER_CONFIG.standHeight;
    actor.isGuarding = false;
    const total = FRAME_DATA.HEAD_STOMP?.duration || 24;
    this._enterState(actor, ACTIONS.HEAD_STOMP, total);
    actor.iFrames = total;
    actor.grounded = false;
    actor.coyoteFrames = 0;
    actor.vel.y = 7.4;
    if (target?.pos) {
      const dx = actor.pos.x - target.pos.x;
      const dz = actor.pos.z - target.pos.z;
      const d = Math.hypot(dx, dz) || 1;
      actor.vel.x = (dx / d) * 3.2;
      actor.vel.z = (dz / d) * 3.2;
      actor.yaw = Math.atan2(dx, dz);
    }
    if (resolver?.resolveHeadStomp && target) {
      resolver.resolveHeadStomp({ player: actor, enemy: target });
    }
  }

  _getLockYaw(actor, fallbackYaw) {
    if (!this._lockedTarget?.pos) return fallbackYaw;
    const dx = this._lockedTarget.pos.x - actor.pos.x;
    const dz = this._lockedTarget.pos.z - actor.pos.z;
    if (Math.hypot(dx, dz) < 1e-4) return fallbackYaw;
    return Math.atan2(-dx, -dz);
  }

  _canMikiri(inputState, ctx) {
    if (!ctx?.mikiriTarget?.alive) return false;
    const mz = Number(inputState?.moveZ) || 0;
    // Allow neutral or forward dodge into Perilous Thrust; reject strict back-dodge.
    return mz >= -0.5;
  }

  _tickGroundedLocomotion(
    actor,
    inputState,
    move,
    cameraYaw,
    sprintHeld,
    guardHeld,
    guardRequested,
    chargedRequested,
    stepDt,
    ctx = {},
  ) {
    // Highest priority: Guard/Deflect (1f instant startup feel)
    if (guardRequested || guardHeld) {
      consumeBuffer(inputState, 'deflect');
      this._enterState(actor, ACTIONS.GUARD, 0);
      actor.isGuarding = true;
      if (guardRequested && this.deflect) {
        this.deflect.onGuardPressed();
        actor.deflectWindowFrames = this.deflect.getActiveWindowFrames();
      }
      this._applyHorizontalMove(actor, move, PLAYER_CONFIG.guardWalkSpeed, cameraYaw, stepDt, true);
      return;
    }

    // Jump (grounded or coyote)
    if (hasBuffered(inputState, 'jump') && (actor.grounded || actor.coyoteFrames > 0)) {
      this._enterJump(actor, inputState);
      return;
    }

    // Mikiri Counter or Step Dodge
    if (hasBuffered(inputState, 'dodge')) {
      if (actor.grounded && this._canMikiri(inputState, ctx)) {
        this._enterMikiri(actor, ctx.mikiriTarget, inputState, ctx.resolver);
        return;
      }
      this._enterDodge(actor, move, cameraYaw, inputState);
      return;
    }

    // Healing Gourd
    if (hasBuffered(inputState, 'heal') && actor.grounded && actor.gourdCharges > 0) {
      this._enterHeal(actor, inputState);
      return;
    }

    // Deathblow execution takes priority over normal attack
    // Stealth Backstab / Plunge or Combat Deathblow takes priority over normal attack
    if (hasBuffered(inputState, 'attack') && ctx.stealthTarget?.target?.alive) {
      this._enterDeathblow(actor, ctx.stealthTarget.target, inputState, ctx.resolver, {
        isStealth: true,
        stealthType: ctx.stealthTarget.type || 'BACKSTAB',
      });
      return;
    }
    if (hasBuffered(inputState, 'attack') && ctx.deathblowTarget?.alive) {
      this._enterDeathblow(actor, ctx.deathblowTarget, inputState, ctx.resolver);
      return;
    }

    // Charged Thrust
    if (chargedRequested) {
      this._enterAttack(actor, ACTIONS.CHARGED_THRUST, cameraYaw, inputState, true);
      return;
    }

    // Light Attack 1
    if (hasBuffered(inputState, 'attack')) {
      this._enterAttack(actor, ACTIONS.ATTACK_1, cameraYaw, inputState, false);
      return;
    }

    // Locomotion velocity
    let speed = PLAYER_CONFIG.walkSpeed;
    if (actor.crouched) {
      if (sprintHeld && move.mag > 0.1) {
        actor.crouched = false;
        speed = PLAYER_CONFIG.sprintSpeed;
      } else {
        speed = PLAYER_CONFIG.crouchSpeed;
      }
    } else if (sprintHeld && move.mag > 0.1) {
      speed = PLAYER_CONFIG.sprintSpeed;
    }

    const faceLock = Boolean(this._lockedTarget && !(sprintHeld && move.mag > 0.1));
    this._applyHorizontalMove(actor, move, speed, cameraYaw, stepDt, faceLock);

    if (actor.crouched) {
      if (actor.actionState !== ACTIONS.CROUCH) this._enterState(actor, ACTIONS.CROUCH, 0);
      else actor.actionFrame += 1;
    } else if (move.mag > 0.05) {
      if (actor.actionState !== ACTIONS.MOVE) this._enterState(actor, ACTIONS.MOVE, 0);
      else actor.actionFrame += 1;
    } else {
      if (actor.actionState !== ACTIONS.IDLE) this._enterState(actor, ACTIONS.IDLE, 0);
      else actor.actionFrame += 1;
    }
  }

  _tickGuard(actor, inputState, move, cameraYaw, guardHeld, guardRequested, chargedRequested, stepDt, ctx = {}) {
    actor.actionFrame += 1;
    actor.isGuarding = true;

    // Consume lingering deflect buffer while holding guard
    if (hasBuffered(inputState, 'deflect')) {
      consumeBuffer(inputState, 'deflect');
    }

    // Cancel guard immediately into Jump / Mikiri / Dodge / Heal / Deathblow / Attack
    if (hasBuffered(inputState, 'jump') && (actor.grounded || actor.coyoteFrames > 0)) {
      this._enterJump(actor, inputState);
      return;
    }
    if (hasBuffered(inputState, 'dodge')) {
      if (actor.grounded && this._canMikiri(inputState, ctx)) {
        this._enterMikiri(actor, ctx.mikiriTarget, inputState, ctx.resolver);
        return;
      }
      this._enterDodge(actor, move, cameraYaw, inputState);
      return;
    }
    if (hasBuffered(inputState, 'heal') && actor.grounded && actor.gourdCharges > 0) {
      this._enterHeal(actor, inputState);
      return;
    }
    // Stealth Backstab / Plunge or Combat Deathblow takes priority over normal attack
    if (hasBuffered(inputState, 'attack') && ctx.stealthTarget?.target?.alive) {
      this._enterDeathblow(actor, ctx.stealthTarget.target, inputState, ctx.resolver, {
        isStealth: true,
        stealthType: ctx.stealthTarget.type || 'BACKSTAB',
      });
      return;
    }
    if (hasBuffered(inputState, 'attack') && ctx.deathblowTarget?.alive) {
      this._enterDeathblow(actor, ctx.deathblowTarget, inputState, ctx.resolver);
      return;
    }
    if (chargedRequested) {
      this._enterAttack(actor, ACTIONS.CHARGED_THRUST, cameraYaw, inputState, true);
      return;
    }
    if (hasBuffered(inputState, 'attack')) {
      this._enterAttack(actor, ACTIONS.ATTACK_1, cameraYaw, inputState, false);
      return;
    }

    // Release guard if button no longer held
    if (!guardHeld) {
      actor.isGuarding = false;
      this._enterState(actor, actor.crouched ? ACTIONS.CROUCH : move.mag > 0.05 ? ACTIONS.MOVE : ACTIONS.IDLE, 0);
      return;
    }

    this._applyHorizontalMove(actor, move, PLAYER_CONFIG.guardWalkSpeed, cameraYaw, stepDt, true);
  }

  _tickAttack(actor, inputState, move, cameraYaw, guardRequested, guardHeld, ctx = {}) {
    const fd = FRAME_DATA[actor.actionState];
    actor.actionFrame += 1;

    // Deflect-Cancel: allowed during early startup (Attack 1: f1..6, Attack 2: f1..5)
    // and during late recovery (>= deflectCancelRecoveryStart).
    const canDeflectCancel =
      fd &&
      ((fd.deflectCancelStartupEnd > 0 && actor.actionFrame <= fd.deflectCancelStartupEnd) ||
        actor.actionFrame >= fd.deflectCancelRecoveryStart);

    if (canDeflectCancel && (guardRequested || (guardHeld && actor.actionFrame >= fd.deflectCancelRecoveryStart))) {
      consumeBuffer(inputState, 'deflect');
      this._enterState(actor, ACTIONS.GUARD, 0);
      actor.isGuarding = true;
      if (guardRequested && this.deflect) {
        this.deflect.onGuardPressed();
      }
      actor.yaw = lerpAngle(actor.yaw, this._getLockYaw(actor, cameraYaw), 0.5);
      return;
    }

    // Combo chain: ATTACK_1 -> ATTACK_2 -> ATTACK_3
    if (fd && actor.actionFrame >= fd.comboChainStart && hasBuffered(inputState, 'attack')) {
      if (ctx.deathblowTarget?.alive) {
        this._enterDeathblow(actor, ctx.deathblowTarget, inputState, ctx.resolver);
        return;
      }
      if (actor.actionState === ACTIONS.ATTACK_1) {
        this._enterAttack(actor, ACTIONS.ATTACK_2, cameraYaw, inputState, false);
        return;
      }
      if (actor.actionState === ACTIONS.ATTACK_2) {
        this._enterAttack(actor, ACTIONS.ATTACK_3, cameraYaw, inputState, false);
        return;
      }
    }

    // Dodge-cancel during late recovery
    if (fd && actor.actionFrame >= fd.deflectCancelRecoveryStart && hasBuffered(inputState, 'dodge')) {
      this._enterDodge(actor, move, cameraYaw, inputState);
      return;
    }

    // Lunge velocity curve during [lungeStart, lungeEnd]
    if (fd && actor.actionFrame >= fd.lungeStart && actor.actionFrame <= fd.lungeEnd) {
      const span = Math.max(1, fd.lungeEnd - fd.lungeStart);
      const t = (actor.actionFrame - fd.lungeStart) / span;
      const curve = 1.0 - t * 0.45;
      actor.lungeSpeed = fd.lungeSpeed * curve;
    } else {
      actor.lungeSpeed *= 0.65;
      if (actor.lungeSpeed < 0.05) actor.lungeSpeed = 0;
    }

    const fwd = getForward(actor.yaw);
    actor.vel.x = fwd.x * actor.lungeSpeed;
    actor.vel.z = fwd.z * actor.lungeSpeed;

    // Attack finished
    if (actor.actionFrame >= actor.actionDuration) {
      if (guardHeld) {
        this._enterState(actor, ACTIONS.GUARD, 0);
        actor.isGuarding = true;
      } else if (hasBuffered(inputState, 'attack')) {
        this._enterAttack(actor, ACTIONS.ATTACK_1, cameraYaw, inputState, false);
      } else {
        this._enterState(actor, move.mag > 0.05 ? ACTIONS.MOVE : ACTIONS.IDLE, 0);
      }
    }
  }

  _tickDodge(actor, inputState, move, cameraYaw) {
    const fd = FRAME_DATA.DODGE;
    actor.actionFrame += 1;

    const activeEnd = fd.startup + fd.active;
    if (actor.actionFrame <= activeEnd) {
      actor.lungeSpeed = fd.lungeSpeed;
    } else {
      // Smooth deceleration during recovery frames
      const recFrac = (actor.actionFrame - activeEnd) / Math.max(1, fd.recovery);
      actor.lungeSpeed = fd.lungeSpeed * Math.max(0, 1 - recFrac * 1.15);
    }

    actor.vel.x = this._dodgeDirX * actor.lungeSpeed;
    actor.vel.z = this._dodgeDirZ * actor.lungeSpeed;

    // Cancel late dodge recovery into Guard or Attack
    if (actor.actionFrame >= activeEnd + 3) {
      if (hasBuffered(inputState, 'deflect')) {
        consumeBuffer(inputState, 'deflect');
        this._enterState(actor, ACTIONS.GUARD, 0);
        actor.isGuarding = true;
        if (this.deflect) this.deflect.onGuardPressed();
        return;
      }
      if (hasBuffered(inputState, 'attack')) {
        this._enterAttack(actor, ACTIONS.ATTACK_1, cameraYaw, inputState, false);
        return;
      }
    }

    if (actor.actionFrame >= actor.actionDuration) {
      actor.lungeSpeed = 0;
      this._enterState(
        actor,
        actor.grounded ? (move.mag > 0.05 ? ACTIONS.MOVE : ACTIONS.IDLE) : ACTIONS.FALL,
        0,
      );
    }
  }

  _tickAirborne(actor, inputState, move, cameraYaw, sprintHeld, stepDt, ctx = {}) {
    actor.actionFrame += 1;

    // Air deathblow plunge if eligible
    // Stealth Backstab / Plunge or Combat Deathblow takes priority over normal attack
    if (hasBuffered(inputState, 'attack') && ctx.stealthTarget?.target?.alive) {
      this._enterDeathblow(actor, ctx.stealthTarget.target, inputState, ctx.resolver, {
        isStealth: true,
        stealthType: ctx.stealthTarget.type || 'BACKSTAB',
      });
      return;
    }
    if (hasBuffered(inputState, 'attack') && ctx.deathblowTarget?.alive) {
      this._enterDeathblow(actor, ctx.deathblowTarget, inputState, ctx.resolver);
      return;
    }

    // Mid-air Head Stomp vault over enemy (especially perilous sweep!)
    if (!actor.grounded && hasBuffered(inputState, 'jump') && ctx.stompTarget?.alive) {
      this._enterHeadStomp(actor, ctx.stompTarget, inputState, ctx.resolver);
      return;
    }

    // Coyote jump allowed off ledges while falling
    if (hasBuffered(inputState, 'jump') && actor.coyoteFrames > 0) {
      this._enterJump(actor, inputState);
      return;
    }

    // Air control (gentle speed preservation)
    const airSpeed = sprintHeld ? PLAYER_CONFIG.sprintSpeed * 0.92 : PLAYER_CONFIG.walkSpeed * 0.95;
    if (move.mag > 0.05) {
      const targetVx = move.x * airSpeed;
      const targetVz = move.z * airSpeed;
      const blend = Math.min(1, stepDt * 6.0);
      actor.vel.x += (targetVx - actor.vel.x) * blend;
      actor.vel.z += (targetVz - actor.vel.z) * blend;
      const targetYaw = Math.atan2(-move.x, -move.z);
      actor.yaw = lerpAngle(actor.yaw, targetYaw, stepDt * 8.0);
    } else {
      actor.vel.x *= 0.98;
      actor.vel.z *= 0.98;
    }

    if (actor.grounded) {
      this._enterState(actor, actor.crouched ? ACTIONS.CROUCH : move.mag > 0.05 ? ACTIONS.MOVE : ACTIONS.IDLE, 0);
      return;
    }

    if (actor.actionState === ACTIONS.JUMP && actor.vel.y <= 0) {
      actor.actionState = ACTIONS.FALL;
      actor.actionFrame = 0;
    }
  }

  _tickHeal(actor, move, cameraYaw, stepDt) {
    const fd = FRAME_DATA.HEAL;
    actor.actionFrame += 1;

    // Slow walk while drinking from the gourd
    this._applyHorizontalMove(actor, move, 1.4, cameraYaw, stepDt, false);

    if (!this._healApplied && actor.actionFrame >= fd.startup) {
      this._healApplied = true;
      const healed = this.stats ? this.stats.useHealingGourd(actor) : false;
      if (healed) {
        this._emit(EVENTS.PLAYER_HEAL, {
          actorId: actor.id,
          hp: actor.hp,
          maxHp: actor.maxHp,
          gourdCharges: actor.gourdCharges,
          pos: { x: actor.pos.x, y: actor.pos.y, z: actor.pos.z },
        });
      }
    }

    if (actor.actionFrame >= actor.actionDuration) {
      this._enterState(actor, move.mag > 0.05 ? ACTIONS.MOVE : ACTIONS.IDLE, 0);
    }
  }

  _tickGuardBreak(actor, inputState, move, cameraYaw) {
    const fd = FRAME_DATA.GUARD_BREAK;
    actor.actionFrame += 1;
    actor.isGuarding = false;
    actor.vel.x *= 0.8;
    actor.vel.z *= 0.8;

    // Dodge-roll recovery allowed at frame >= 38
    if (actor.actionFrame >= fd.dodgeRecoverStart && hasBuffered(inputState, 'dodge')) {
      this._enterDodge(actor, move, cameraYaw, inputState);
      return;
    }

    if (actor.actionFrame >= fd.duration) {
      this._enterState(actor, ACTIONS.IDLE, 0);
    }
  }

  _tickDead(actor, inputState) {
    actor.actionFrame += 1;
    actor.vel.x *= 0.7;
    actor.vel.z *= 0.7;
    actor.isGuarding = false;

    const reviveRequested =
      hasBuffered(inputState, 'heal') ||
      hasBuffered(inputState, 'interact') ||
      hasBuffered(inputState, 'attack');
    if (reviveRequested && this.stats && actor.resurrectionNodes > 0 && !actor.resurrectionLocked) {
      consumeBuffer(inputState, 'heal');
      consumeBuffer(inputState, 'interact');
      consumeBuffer(inputState, 'attack');
      const ok = this.stats.triggerResurrection(actor);
      if (ok) {
        const res = FRAME_DATA.RESURRECTING;
        const duration = res.kneel + res.rise + res.recovery;
        this._enterState(actor, ACTIONS.RESURRECTING, duration);
        actor.iFrames = duration;
        this._emit(EVENTS.PLAYER_RESURRECT, {
          actorId: actor.id,
          pos: { x: actor.pos.x, y: actor.pos.y, z: actor.pos.z },
          hp: actor.hp,
          resurrectionNodes: actor.resurrectionNodes,
        });
      }
    }
  }

  _tickResurrecting(actor) {
    actor.actionFrame += 1;
    actor.vel.x = 0;
    actor.vel.z = 0;
    if (actor.actionFrame >= actor.actionDuration) {
      this._enterState(actor, ACTIONS.IDLE, 0);
    }
  }

  _tickDeathblow(actor, ctx) {
    actor.actionFrame += 1;
    actor.vel.x *= 0.65;
    actor.vel.z *= 0.65;
    actor.isGuarding = false;

    const resolveFrame = this._deathblowIsStealth ? 10 : 12;
    if (!this._deathblowApplied && actor.actionFrame >= resolveFrame && this._deathblowTarget) {
      this._deathblowApplied = true;
      const resolver = ctx?.resolver || this._activeResolver;
      if (resolver?.resolveDeathblow) {
        resolver.resolveDeathblow({
          attacker: actor,
          target: this._deathblowTarget,
          isStealth: this._deathblowIsStealth,
          stealthType: this._deathblowIsStealth ? this._deathblowStealthType : undefined,
        });
      }
    }

    if (actor.actionFrame >= actor.actionDuration) {
      this._deathblowTarget = null;
      this._deathblowApplied = false;
      this._deathblowIsStealth = false;
      this._activeResolver = null;
      this._enterState(actor, ACTIONS.IDLE, 0);
    }
  }

  _tickMikiri(actor) {
    actor.actionFrame += 1;
    actor.vel.x *= 0.72;
    actor.vel.z *= 0.72;
    actor.isGuarding = false;
    if (actor.actionFrame >= actor.actionDuration) {
      this._enterState(actor, ACTIONS.IDLE, 0);
    }
  }

  _tickHeadStomp(actor, move, stepDt) {
    actor.actionFrame += 1;
    if (move.mag > 0.05) {
      actor.vel.x += (move.x * PLAYER_CONFIG.walkSpeed - actor.vel.x) * Math.min(1, stepDt * 4.5);
      actor.vel.z += (move.z * PLAYER_CONFIG.walkSpeed - actor.vel.z) * Math.min(1, stepDt * 4.5);
    }
    if (actor.grounded && actor.actionFrame > 6) {
      this._enterState(actor, ACTIONS.IDLE, 0);
      return;
    }
    if (actor.actionFrame >= actor.actionDuration) {
      this._enterState(actor, actor.grounded ? ACTIONS.IDLE : ACTIONS.FALL, 0);
    }
  }

  _tickHitstun(actor, move) {
    actor.actionFrame += 1;
    actor.vel.x *= 0.78;
    actor.vel.z *= 0.78;
    actor.isGuarding = false;
    if (actor.actionFrame >= actor.actionDuration) {
      this._enterState(actor, move.mag > 0.05 ? ACTIONS.MOVE : ACTIONS.IDLE, 0);
    }
  }

  _applyHorizontalMove(actor, move, speed, cameraYaw, stepDt, faceCamera) {
    const faceYaw = this._getLockYaw(actor, cameraYaw);
    if (move.mag > 0.01) {
      const targetVx = move.x * speed * move.mag;
      const targetVz = move.z * speed * move.mag;
      const accel = Math.min(1, stepDt * 18.0);
      actor.vel.x += (targetVx - actor.vel.x) * accel;
      actor.vel.z += (targetVz - actor.vel.z) * accel;

      if (faceCamera) {
        actor.yaw = lerpAngle(actor.yaw, faceYaw, stepDt * 14.0);
      } else {
        const moveYaw = Math.atan2(-move.x, -move.z);
        actor.yaw = lerpAngle(actor.yaw, moveYaw, stepDt * 14.0);
      }
    } else {
      const decel = Math.min(1, stepDt * 16.0);
      actor.vel.x += (0 - actor.vel.x) * decel;
      actor.vel.z += (0 - actor.vel.z) * decel;
      if (Math.hypot(actor.vel.x, actor.vel.z) < 0.02) {
        actor.vel.x = 0;
        actor.vel.z = 0;
      }
      if (faceCamera) {
        actor.yaw = lerpAngle(actor.yaw, faceYaw, stepDt * 12.0);
      }
    }
  }

  _tickFootsteps(actor, sprintHeld, stepDt) {
    const canStep =
      actor.grounded &&
      (actor.actionState === ACTIONS.MOVE ||
        actor.actionState === ACTIONS.CROUCH ||
        actor.actionState === ACTIONS.GUARD);

    if (!canStep) {
      this._stepDistance = 0;
      return;
    }

    const horizSpeed = Math.hypot(actor.vel.x, actor.vel.z);
    if (horizSpeed < 0.4) {
      return;
    }

    let stance = 'walk';
    if (actor.crouched) stance = 'crouch';
    else if (sprintHeld && actor.actionState === ACTIONS.MOVE) stance = 'sprint';

    const stride = STEP_DISTANCES[stance];
    this._stepDistance += horizSpeed * stepDt;

    if (this._stepDistance >= stride) {
      this._stepDistance -= stride;
      this._emit(EVENTS.ACTOR_FOOTSTEP, {
        actorId: actor.id,
        pos: { x: actor.pos.x, y: actor.pos.y, z: actor.pos.z },
        surface: actor.surface || 'stone',
        stance,
      });
    }
  }

  _emit(eventName, payload) {
    if (this.eventBus && typeof this.eventBus.emit === 'function') {
      this.eventBus.emit(eventName, payload);
    }
  }
}
