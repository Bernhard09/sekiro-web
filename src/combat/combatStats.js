import { POSTURE_CONFIG, PLAYER_CONFIG } from '../core/constants.js';

/**
 * Pure Sekiro vitality, posture, healing gourd, and resurrection math.
 * Zero Three.js / zero DOM imports.
 */
export class CombatStats {
  /**
   * Vitality-coupled posture recovery multiplier:
   * - > 75% HP: 1.00x
   * - > 50% HP: 0.66x
   * - > 25% HP: 0.33x
   * - <= 25% HP: 0.01x (player) / 0.00x (enemy)
   */
  getVitalityRecoveryMult(actor, isPlayer = true) {
    if (!actor) return 0;
    const maxHp = actor.maxHp > 0 ? actor.maxHp : PLAYER_CONFIG.maxHp;
    const ratio = actor.hp / maxHp;
    const tiers = POSTURE_CONFIG.vitalityTiers;

    if (ratio > 0.75) return tiers.high;
    if (ratio > 0.50) return tiers.midHigh;
    if (ratio > 0.25) return tiers.midLow;
    return isPlayer ? tiers.lowPlayer : tiers.lowEnemy;
  }

  /**
   * Applies vitality damage, clamping HP >= 0 and marking alive = false at 0.
   */
  applyVitalityDamage(actor, dmg) {
    if (!actor) return 0;
    const amount = Math.max(0, Number(dmg) || 0);
    actor.hp = Math.max(0, actor.hp - amount);
    if (actor.hp === 0) {
      actor.alive = false;
    }
    return actor.hp;
  }

  /**
   * Applies posture damage and always resets postureDelayFrames to 96 (1.6s at 60Hz).
   *
   * 99% no-break invariant:
   * If isTrueDeflect && isPlayer, self posture damage is scaled by 0.5 and strictly
   * clamped to maxPosture - 1 so a true deflect can NEVER guard-break the player.
   */
  applyPostureDamage(actor, dmg, { isTrueDeflect = false, isPlayer = true } = {}) {
    if (!actor) {
      return { postureBroken: false, posture: 0 };
    }

    const amount = Math.max(0, Number(dmg) || 0);
    const maxPosture = actor.maxPosture > 0 ? actor.maxPosture : PLAYER_CONFIG.maxPosture;

    actor.postureDelayFrames = POSTURE_CONFIG.recoveryDelayFrames;

    if (isTrueDeflect && isPlayer) {
      const scaled = amount * POSTURE_CONFIG.deflectSelfPostureRatio;
      const cap = Math.max(0, maxPosture - 1);
      actor.posture = Math.min(cap, Math.max(0, actor.posture + scaled));
      return {
        postureBroken: false,
        posture: actor.posture,
      };
    }

    actor.posture = Math.min(maxPosture, Math.max(0, actor.posture + amount));
    return {
      postureBroken: actor.posture >= maxPosture,
      posture: actor.posture,
    };
  }

  /**
   * Ticks posture recovery delay and decays posture according to vitality tier
   * and player guard-recovery bonus (2.2x while guarding).
   */
  tickPostureRecovery(actor, dt, { isPlayer = true } = {}) {
    if (!actor || !actor.alive) {
      return actor ? actor.posture : 0;
    }

    if (actor.postureDelayFrames > 0) {
      actor.postureDelayFrames = Math.max(0, actor.postureDelayFrames - 1);
      return actor.posture;
    }

    if (actor.posture <= 0) {
      return 0;
    }

    const vitMult = this.getVitalityRecoveryMult(actor, isPlayer);
    const guardMult = actor.isGuarding && isPlayer ? POSTURE_CONFIG.guardRecoveryMult : 1.0;
    const stepDt = Math.max(0, Number(dt) || 0);
    const recovery = POSTURE_CONFIG.baseRecoveryPerSec * vitMult * guardMult * stepDt;

    actor.posture = Math.max(0, actor.posture - recovery);
    return actor.posture;
  }

  /**
   * Consumes one Healing Gourd charge and restores gourdHealAmount up to maxHp.
   */
  useHealingGourd(actor) {
    if (!actor || !actor.alive || actor.gourdCharges <= 0) {
      return false;
    }
    actor.gourdCharges -= 1;
    const maxHp = actor.maxHp > 0 ? actor.maxHp : PLAYER_CONFIG.maxHp;
    actor.hp = Math.min(maxHp, actor.hp + PLAYER_CONFIG.gourdHealAmount);
    return true;
  }

  /**
   * "Shadows Die Twice" resurrection:
   * Requires !alive, at least 1 resurrection node, and no active black-ink lockout.
   * Restores 50% HP, clears posture, and locks further resurrection until a Deathblow.
   */
  triggerResurrection(actor) {
    if (!actor || actor.alive || actor.resurrectionNodes <= 0 || actor.resurrectionLocked) {
      return false;
    }
    const maxHp = actor.maxHp > 0 ? actor.maxHp : PLAYER_CONFIG.maxHp;
    actor.resurrectionNodes -= 1;
    actor.alive = true;
    actor.hp = Math.round(maxHp * 0.5);
    actor.posture = 0;
    actor.postureDelayFrames = 0;
    actor.resurrectionLocked = true;
    return true;
  }

  /**
   * Clears the black-ink resurrection lockout (typically on Deathblow).
   */
  clearResurrectionLock(actor) {
    if (!actor) return;
    actor.resurrectionLocked = false;
  }

  /**
   * Grants a bonus resurrection node up to maxResurrectionNodes.
   */
  grantResurrectionCharge(actor) {
    if (!actor) return false;
    const maxNodes = actor.maxResurrectionNodes > 0 ? actor.maxResurrectionNodes : 2;
    if (actor.resurrectionNodes >= maxNodes) {
      return false;
    }
    actor.resurrectionNodes += 1;
    return true;
  }

  /**
   * Rests at a Sculptor's Idol: full HP, zero posture, refills gourd & primary
   * resurrection node, and clears resurrection lockout.
   */
  restAtIdol(actor) {
    if (!actor) return;
    const maxHp = actor.maxHp > 0 ? actor.maxHp : PLAYER_CONFIG.maxHp;
    actor.alive = true;
    actor.hp = maxHp;
    actor.posture = 0;
    actor.postureDelayFrames = 0;
    actor.gourdCharges = PLAYER_CONFIG.gourdMaxCharges;
    actor.resurrectionNodes = Math.max(actor.resurrectionNodes || 0, 1);
    actor.resurrectionLocked = false;
  }
}
