import { ACTIONS, STEALTH_CONFIG } from '../core/constants.js';

/**
 * Pure Sekiro ground backstab & aerial plunging deathblow detector.
 * Zero Three.js / zero DOM imports.
 */
export class BackstabSystem {
  /**
   * Returns { target, type: 'BACKSTAB' | 'PLUNGE' } | null.
   * Prefers 'PLUNGE' when airborne and eligible.
   */
  findStealthDeathblowTarget(player, enemies) {
    if (!player || !player.alive || !Array.isArray(enemies)) {
      return null;
    }

    const px = player.pos?.x ?? 0;
    const py = player.pos?.y ?? 0;
    const pz = player.pos?.z ?? 0;

    let bestPlunge = null;
    let bestPlungeDist = Infinity;
    let bestBackstab = null;
    let bestBackstabDist = Infinity;

    for (const enemy of enemies) {
      if (!enemy || !enemy.alive || enemy.actionState === ACTIONS.DEAD) continue;

      const ex = enemy.pos?.x ?? 0;
      const ey = enemy.pos?.y ?? 0;
      const ez = enemy.pos?.z ?? 0;
      const dx = px - ex;
      const dz = pz - ez;
      const horizDist = Math.hypot(dx, dz);
      const dy = py - ey;
      const awarenessState = enemy.awarenessState || 'UNAWARE';

      // Aerial Plunging Deathblow: airborne above UNAWARE / SUSPICIOUS / GUARD_BREAK enemy
      if (
        !player.grounded &&
        dy >= STEALTH_CONFIG.plungeMinDy &&
        horizDist <= STEALTH_CONFIG.plungeDist &&
        (awarenessState !== 'ALERT' || enemy.actionState === ACTIONS.GUARD_BREAK)
      ) {
        if (horizDist < bestPlungeDist) {
          bestPlungeDist = horizDist;
          bestPlunge = enemy;
        }
      }

      // Ground Backstab: behind non-ALERT enemy OR crouched in tall grass within range
      if (
        awarenessState !== 'ALERT' &&
        horizDist <= STEALTH_CONFIG.backstabDist &&
        Math.abs(dy) <= STEALTH_CONFIG.backstabMaxDy
      ) {
        // enemyForward: yaw = 0 faces -Z
        const efx = -Math.sin(enemy.yaw || 0);
        const efz = -Math.cos(enemy.yaw || 0);
        const nx = horizDist > 1e-4 ? dx / horizDist : -efx;
        const nz = horizDist > 1e-4 ? dz / horizDist : -efz;
        const rearDot = efx * nx + efz * nz;

        const isBehind = rearDot <= STEALTH_CONFIG.backstabRearDot;
        const isGrassAmbush = Boolean(player.crouched && player.insideGrass);

        if ((isBehind || isGrassAmbush) && horizDist < bestBackstabDist) {
          bestBackstabDist = horizDist;
          bestBackstab = enemy;
        }
      }
    }

    if (bestPlunge) {
      return { target: bestPlunge, type: 'PLUNGE' };
    }
    if (bestBackstab) {
      return { target: bestBackstab, type: 'BACKSTAB' };
    }
    return null;
  }

  /**
   * Executes a stealth backstab or plunging deathblow through CombatResolver.
   */
  executeStealthDeathblow({ player, target, type = 'BACKSTAB', resolver } = {}) {
    if (!player || !target || !resolver || typeof resolver.resolveDeathblow !== 'function') {
      return {
        executed: false,
        killed: false,
        remainingNodes: target?.deathblowNodes ?? 0,
      };
    }

    const res = resolver.resolveDeathblow({
      attacker: player,
      target,
      isStealth: true,
      stealthType: type,
    });

    return {
      executed: true,
      killed: Boolean(res?.killed ?? !target.alive),
      remainingNodes: res?.remainingNodes ?? target.deathblowNodes ?? 0,
    };
  }
}
