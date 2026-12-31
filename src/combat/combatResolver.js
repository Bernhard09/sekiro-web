import { ACTIONS, HITSTOP_FRAMES, PERILOUS_TYPES } from '../core/constants.js';
import { EVENTS } from '../core/eventBus.js';

const INVULN_STATES = new Set([
  ACTIONS.DEATHBLOW,
  ACTIONS.MIKIRI,
  ACTIONS.HEAD_STOMP,
  ACTIONS.RESURRECTING,
]);

function makeResult(outcome, hpDamage = 0, postureDamage = 0, attackerPostureBroken = false, defenderPostureBroken = false) {
  return {
    outcome,
    hpDamage,
    postureDamage,
    attackerPostureBroken,
    defenderPostureBroken,
  };
}

function getMidPos(attacker, defender, explicitPos) {
  if (explicitPos) {
    return { x: explicitPos.x, y: explicitPos.y, z: explicitPos.z };
  }
  const ax = attacker?.pos?.x ?? 0;
  const ay = attacker?.pos?.y ?? 0;
  const az = attacker?.pos?.z ?? 0;
  const dx = defender?.pos?.x ?? ax;
  const dy = defender?.pos?.y ?? ay;
  const dz = defender?.pos?.z ?? az;
  return {
    x: (ax + dx) * 0.5,
    y: Math.max(ay, dy) + 1.15,
    z: (az + dz) * 0.5,
  };
}

function getNormal(explicitNormal) {
  if (explicitNormal) {
    return { x: explicitNormal.x, y: explicitNormal.y, z: explicitNormal.z };
  }
  return { x: 0, y: 0, z: 1 };
}

/**
 * Pure Sekiro combat outcome resolver (Deflect, Block, Guard Break, Hit,
 * Mikiri Counter, Head Stomp, Deathblow).
 * Zero Three.js / zero DOM imports.
 */
export class CombatResolver {
  constructor({ stats, eventBus = null } = {}) {
    this.stats = stats || null;
    this.eventBus = eventBus || null;
  }

  resolveWeaponHit({
    attacker,
    defender,
    defenderDeflect = null,
    defenderAI = null,
    attackMeta,
    hitPos = null,
    hitNormal = null,
  } = {}) {
    if (!attacker || !defender || !attackMeta || !attacker.alive || !defender.alive) {
      return makeResult('INVULN');
    }

    if (defender.iFrames > 0) {
      return makeResult('IFRAME');
    }

    if (INVULN_STATES.has(defender.actionState)) {
      return makeResult('INVULN');
    }

    const attackerY = attacker.pos?.y ?? 0;
    const defenderY = defender.pos?.y ?? 0;
    if (attackMeta.hitType === 'LOW_SWEEP' && defenderY - attackerY >= 0.65) {
      return makeResult('JUMPED_SWEEP');
    }

    const pos = getMidPos(attacker, defender, hitPos);
    const normal = getNormal(hitNormal);
    const isDefenderPlayer = defender.faction === 'player';
    const isAttackerPlayer = attacker.faction === 'player';
    const perilous = attackMeta.perilousType || PERILOUS_TYPES.NONE;
    const chipRatio = Math.max(0, Math.min(1, Number(attackMeta.pierceGuardChip) || 0));

    // 1. Deflect check
    const playerCanDeflect =
      isDefenderPlayer &&
      Boolean(defenderDeflect?.isDeflectActive?.()) &&
      perilous !== PERILOUS_TYPES.SWEEP &&
      perilous !== PERILOUS_TYPES.GRAB;

    const enemyCanDeflect =
      !isDefenderPlayer &&
      Boolean(defenderAI?.isDeflectReady?.(defender)) &&
      perilous === PERILOUS_TYPES.NONE;

    if (playerCanDeflect || enemyCanDeflect) {
      if (playerCanDeflect) {
        defenderDeflect.onDeflectSuccess();
      } else if (defenderAI?.onPlayerAttackBlockedOrDeflected) {
        defenderAI.onPlayerAttackBlockedOrDeflected(defender, true);
      }

      const deflectDmg = Math.max(0, Number(attackMeta.deflectPostureDmg) || 0);

      // Defender receives 0.5x deflect posture and can NEVER break on a true deflect.
      if (this.stats) {
        if (isDefenderPlayer) {
          this.stats.applyPostureDamage(defender, deflectDmg, {
            isTrueDeflect: true,
            isPlayer: true,
          });
        } else {
          const maxSafe = Math.max(0, (defender.maxPosture || 100) - 1);
          this.stats.applyPostureDamage(defender, deflectDmg * 0.5, {
            isTrueDeflect: true,
            isPlayer: false,
          });
          defender.posture = Math.min(defender.posture, maxSafe);
        }
      }

      // Attacker absorbs full deflect posture damage.
      const atkRes = this.stats
        ? this.stats.applyPostureDamage(attacker, deflectDmg, {
            isTrueDeflect: false,
            isPlayer: isAttackerPlayer,
          })
        : { postureBroken: false };

      if (atkRes.postureBroken) {
        attacker.deathblowEligible = true;
        attacker.deathblowWindowFrames = 180;
        attacker.isGuarding = false;
        attacker.actionState = ACTIONS.GUARD_BREAK;
        attacker.actionFrame = 0;
        attacker.actionDuration = isAttackerPlayer ? 54 : 180;
        attacker.lungeSpeed = 0;
        this._emit(EVENTS.COMBAT_GUARD_BREAK, {
          pos,
          normal,
          targetId: attacker.id,
          attackerId: defender.id,
        });
      }

      this._emit(EVENTS.COMBAT_DEFLECT, {
        pos,
        normal,
        defenderId: defender.id,
        attackerId: attacker.id,
        isPerfect: true,
      });
      this._emit(EVENTS.HITSTOP_REQUEST, { frames: HITSTOP_FRAMES.DEFLECT });
      this._emit(EVENTS.CAMERA_SHAKE, { trauma: 0.28 });

      return makeResult('DEFLECT', 0, deflectDmg * 0.5, atkRes.postureBroken, false);
    }

    // 2. Standard guard block check
    const canBlock =
      Boolean(defender.isGuarding) &&
      (perilous === PERILOUS_TYPES.NONE || chipRatio < 1.0);

    if (canBlock) {
      const hpDamage = chipRatio > 0 ? Math.round((Number(attackMeta.hpDmg) || 0) * chipRatio) : 0;
      const postureDamage = Math.max(0, Number(attackMeta.postureDmg) || 0);

      if (hpDamage > 0 && this.stats) {
        this.stats.applyVitalityDamage(defender, hpDamage);
      }

      const defRes = this.stats
        ? this.stats.applyPostureDamage(defender, postureDamage, {
            isTrueDeflect: false,
            isPlayer: isDefenderPlayer,
          })
        : { postureBroken: false };

      if (!isDefenderPlayer && defenderAI?.onPlayerAttackBlockedOrDeflected) {
        defenderAI.onPlayerAttackBlockedOrDeflected(defender, false);
      }

      if (!defender.alive) {
        defender.deathblowEligible = false;
        defender.deathblowWindowFrames = 0;
        defender.actionState = ACTIONS.DEAD;
        defender.actionFrame = 0;
        defender.isGuarding = false;
        this._emit(EVENTS.COMBAT_HIT, {
          pos,
          normal,
          targetId: defender.id,
          attackerId: attacker.id,
          damage: hpDamage,
        });
        this._emit(EVENTS.HITSTOP_REQUEST, { frames: HITSTOP_FRAMES.LIGHT_HIT });
        this._emit(EVENTS.CAMERA_SHAKE, { trauma: 0.22 });
        return makeResult('HIT', hpDamage, postureDamage, false, defRes.postureBroken);
      }

      if (defRes.postureBroken) {
        this._triggerGuardBreak(defender, defenderAI, isDefenderPlayer);
        this._emit(EVENTS.COMBAT_GUARD_BREAK, {
          pos,
          normal,
          targetId: defender.id,
          attackerId: attacker.id,
        });
        this._emit(EVENTS.HITSTOP_REQUEST, { frames: HITSTOP_FRAMES.BLOCK });
        this._emit(EVENTS.CAMERA_SHAKE, { trauma: 0.36 });
        return makeResult('GUARD_BREAK', hpDamage, postureDamage, false, true);
      }

      this._emit(EVENTS.COMBAT_BLOCK, {
        pos,
        normal,
        defenderId: defender.id,
        attackerId: attacker.id,
      });
      this._emit(EVENTS.HITSTOP_REQUEST, { frames: HITSTOP_FRAMES.BLOCK });
      this._emit(EVENTS.CAMERA_SHAKE, { trauma: 0.14 });
      return makeResult('BLOCK', hpDamage, postureDamage, false, false);
    }

    // 3. Unblocked direct hit
    const hpDamage = Math.max(0, Number(attackMeta.hpDmg) || 0);
    const postureDamage = Math.max(0, Number(attackMeta.postureDmg) || 0);

    if (this.stats) {
      this.stats.applyVitalityDamage(defender, hpDamage);
    }
    const defRes = this.stats
      ? this.stats.applyPostureDamage(defender, postureDamage, {
          isTrueDeflect: false,
          isPlayer: isDefenderPlayer,
        })
      : { postureBroken: false };

    this._emit(EVENTS.COMBAT_HIT, {
      pos,
      normal,
      targetId: defender.id,
      attackerId: attacker.id,
      damage: hpDamage,
    });
    this._emit(EVENTS.HITSTOP_REQUEST, { frames: HITSTOP_FRAMES.LIGHT_HIT });
    this._emit(EVENTS.CAMERA_SHAKE, { trauma: 0.22 });

    if (!defender.alive) {
      defender.deathblowEligible = false;
      defender.deathblowWindowFrames = 0;
      defender.actionState = ACTIONS.DEAD;
      defender.actionFrame = 0;
      defender.isGuarding = false;
      defender.lungeSpeed = 0;
      return makeResult('HIT', hpDamage, postureDamage, false, defRes.postureBroken);
    }

    if (defRes.postureBroken) {
      this._triggerGuardBreak(defender, defenderAI, isDefenderPlayer);
      this._emit(EVENTS.COMBAT_GUARD_BREAK, {
        pos,
        normal,
        targetId: defender.id,
        attackerId: attacker.id,
      });
      return makeResult('GUARD_BREAK', hpDamage, postureDamage, false, true);
    }

    if (defenderAI?.enterHitstun) {
      defenderAI.enterHitstun(defender, 16);
    } else if (!isDefenderPlayer) {
      defender.actionState = ACTIONS.HITSTUN;
      defender.actionFrame = 0;
      defender.actionDuration = 16;
      defender.isGuarding = false;
      defender.lungeSpeed = 0;
    }

    return makeResult('HIT', hpDamage, postureDamage, false, false);
  }

  resolveMikiriCounter({ player, enemy, pos = null } = {}) {
    if (!enemy || !enemy.alive) {
      return { postureDamage: 0, postureBroken: false };
    }

    const hitPos = getMidPos(player, enemy, pos);
    const postureDamage = Math.round((enemy.maxPosture || 100) * 0.38);
    const res = this.stats
      ? this.stats.applyPostureDamage(enemy, postureDamage, {
          isTrueDeflect: false,
          isPlayer: false,
        })
      : { postureBroken: false };

    enemy.perilousType = PERILOUS_TYPES.NONE;
    enemy.isGuarding = false;
    enemy.lungeSpeed = 0;

    if (res.postureBroken) {
      enemy.deathblowEligible = true;
      enemy.deathblowWindowFrames = 180;
      enemy.actionState = ACTIONS.GUARD_BREAK;
      enemy.actionFrame = 0;
      enemy.actionDuration = 180;
      this._emit(EVENTS.COMBAT_GUARD_BREAK, {
        pos: hitPos,
        normal: { x: 0, y: 1, z: 0 },
        targetId: enemy.id,
        attackerId: player?.id ?? 'player',
      });
    } else {
      enemy.actionState = ACTIONS.HITSTUN;
      enemy.actionFrame = 0;
      enemy.actionDuration = 28;
    }

    this._emit(EVENTS.COMBAT_MIKIRI, {
      pos: hitPos,
      playerId: player?.id ?? 'player',
      enemyId: enemy.id,
      postureDamage,
      postureBroken: res.postureBroken,
    });
    this._emit(EVENTS.HITSTOP_REQUEST, { frames: HITSTOP_FRAMES.MIKIRI });
    this._emit(EVENTS.CAMERA_SHAKE, { trauma: 0.45 });

    return { postureDamage, postureBroken: res.postureBroken };
  }

  resolveHeadStomp({ player, enemy, pos = null } = {}) {
    if (!enemy || !enemy.alive) {
      return { postureDamage: 0, postureBroken: false };
    }

    const hitPos = pos
      ? { x: pos.x, y: pos.y, z: pos.z }
      : { x: enemy.pos.x, y: enemy.pos.y + (enemy.height || 1.8), z: enemy.pos.z };
    const postureDamage = Math.round((enemy.maxPosture || 100) * 0.32);
    const res = this.stats
      ? this.stats.applyPostureDamage(enemy, postureDamage, {
          isTrueDeflect: false,
          isPlayer: false,
        })
      : { postureBroken: false };

    enemy.perilousType = PERILOUS_TYPES.NONE;
    enemy.isGuarding = false;
    enemy.lungeSpeed = 0;

    if (res.postureBroken) {
      enemy.deathblowEligible = true;
      enemy.deathblowWindowFrames = 180;
      enemy.actionState = ACTIONS.GUARD_BREAK;
      enemy.actionFrame = 0;
      enemy.actionDuration = 180;
      this._emit(EVENTS.COMBAT_GUARD_BREAK, {
        pos: hitPos,
        normal: { x: 0, y: 1, z: 0 },
        targetId: enemy.id,
        attackerId: player?.id ?? 'player',
      });
    } else {
      enemy.actionState = ACTIONS.HITSTUN;
      enemy.actionFrame = 0;
      enemy.actionDuration = 24;
    }

    this._emit(EVENTS.COMBAT_HEAD_STOMP, {
      pos: hitPos,
      playerId: player?.id ?? 'player',
      enemyId: enemy.id,
      postureDamage,
      postureBroken: res.postureBroken,
    });
    this._emit(EVENTS.HITSTOP_REQUEST, { frames: HITSTOP_FRAMES.HEAD_STOMP });
    this._emit(EVENTS.CAMERA_SHAKE, { trauma: 0.45 });

    return { postureDamage, postureBroken: res.postureBroken };
  }

  resolveDeathblow({ attacker, target, isStealth = false } = {}) {
    if (!target) {
      return { killed: false, remainingNodes: 0 };
    }

    const pos = {
      x: target.pos?.x ?? 0,
      y: (target.pos?.y ?? 0) + 1.15,
      z: target.pos?.z ?? 0,
    };

    target.deathblowNodes = Math.max(0, (target.deathblowNodes || 1) - 1);
    target.posture = 0;
    target.postureDelayFrames = 0;
    target.deathblowEligible = false;
    target.deathblowWindowFrames = 0;
    target.perilousType = PERILOUS_TYPES.NONE;
    target.isGuarding = false;
    target.lungeSpeed = 0;

    const killed = target.deathblowNodes === 0;
    if (killed) {
      target.hp = 0;
      target.alive = false;
      target.actionState = ACTIONS.DEAD;
      target.actionFrame = 0;
    } else {
      target.actionState = ACTIONS.HITSTUN;
      target.actionFrame = 0;
      target.actionDuration = 40;
    }

    if (attacker?.faction === 'player' && this.stats) {
      this.stats.clearResurrectionLock(attacker);
    }

    this._emit(EVENTS.COMBAT_DEATHBLOW, {
      attackerId: attacker?.id ?? 'player',
      targetId: target.id,
      isStealth: Boolean(isStealth),
      killed,
      pos,
    });
    this._emit(EVENTS.HITSTOP_REQUEST, { frames: HITSTOP_FRAMES.DEATHBLOW });
    this._emit(EVENTS.CAMERA_SHAKE, { trauma: 0.65 });

    return { killed, remainingNodes: target.deathblowNodes };
  }

  _triggerGuardBreak(defender, defenderAI, isDefenderPlayer) {
    defender.deathblowEligible = true;
    defender.deathblowWindowFrames = 180;
    if (defenderAI?.enterGuardBreak) {
      defenderAI.enterGuardBreak(defender);
    } else {
      defender.actionState = ACTIONS.GUARD_BREAK;
      defender.actionFrame = 0;
      defender.actionDuration = isDefenderPlayer ? 54 : 180;
      defender.isGuarding = false;
      defender.lungeSpeed = 0;
    }
  }

  _emit(eventName, payload) {
    if (this.eventBus && typeof this.eventBus.emit === 'function') {
      this.eventBus.emit(eventName, payload);
    }
  }
}
