import { FIXED_DT, STEALTH_CONFIG } from '../core/constants.js';
import { EVENTS } from '../core/eventBus.js';

function copyPos(p) {
  return { x: p?.x ?? 0, y: p?.y ?? 0, z: p?.z ?? 0 };
}

/**
 * Pure Sekiro stealth detection system:
 * - Dual-zone FOV cone (±35° central, ±68° peripheral)
 * - Rear sixth-sense bubble (1.8m when standing)
 * - Throttled BVH LOS raycasts (every 6 ticks per guard, staggered)
 * - Concealment multipliers (crouch + grass caps range to 2.4m & 0.12x rate)
 * - Sound event propagation & radial alert cascade (9m direct, 15m suspicious)
 *
 * Zero Three.js / zero DOM imports.
 */
export class StealthDetection {
  constructor({ eventBus = null } = {}) {
    this.eventBus = eventBus || null;
    this._losCache = new Map();
    this._unsubscribers = [];
  }

  bindEvents(eventBus, getEnemiesFn = null) {
    this._clearBindings();
    const bus = eventBus || this.eventBus;
    if (!bus || typeof bus.on !== 'function') {
      return () => {};
    }

    const getEnemies = () => (typeof getEnemiesFn === 'function' ? getEnemiesFn() : []);

    const add = (event, handler) => {
      const unsub = bus.on(event, handler);
      if (typeof unsub === 'function') {
        this._unsubscribers.push(unsub);
      }
    };

    add(EVENTS.STEALTH_SOUND, (payload) => {
      this.onSoundEvent(payload, getEnemies());
    });

    add(EVENTS.ACTOR_FOOTSTEP, (payload) => {
      if (!payload?.pos) return;
      const radii = STEALTH_CONFIG.soundRadii;
      const stance = payload.stance || 'walk';
      const radius =
        stance === 'crouch'
          ? radii.crouch
          : stance === 'sprint'
            ? radii.sprint
            : radii.walk;
      this.onSoundEvent({ pos: payload.pos, radius, sourceId: payload.actorId }, getEnemies());
    });

    const clashHandler = (payload) => {
      if (!payload?.pos) return;
      this.onSoundEvent(
        {
          pos: payload.pos,
          radius: STEALTH_CONFIG.soundRadii.clash,
          sourceId: payload.attackerId || payload.defenderId,
        },
        getEnemies(),
      );
    };

    add(EVENTS.COMBAT_DEFLECT, clashHandler);
    add(EVENTS.COMBAT_BLOCK, clashHandler);
    add(EVENTS.COMBAT_HIT, clashHandler);

    return () => this._clearBindings();
  }

  onSoundEvent(payload, enemies) {
    if (!payload?.pos || !Array.isArray(enemies)) return;
    const radius = Math.max(0, Number(payload.radius) || 0);
    if (radius <= 0) return;

    const sx = payload.pos.x ?? 0;
    const sy = payload.pos.y ?? 0;
    const sz = payload.pos.z ?? 0;
    const clashThreshold = STEALTH_CONFIG.soundRadii.clash;

    for (const enemy of enemies) {
      if (!enemy || !enemy.alive) continue;
      if (payload.sourceId && payload.sourceId === enemy.id) continue;

      const dx = sx - (enemy.pos?.x ?? 0);
      const dz = sz - (enemy.pos?.z ?? 0);
      const dy = Math.abs(sy - (enemy.pos?.y ?? 0));
      const dist = Math.hypot(dx, dz);

      if (dist > radius || dy > STEALTH_CONFIG.verticalTolerance * 1.5) continue;

      const prevState = enemy.awarenessState || 'UNAWARE';
      const strength = Math.max(0.25, 1.0 - dist / Math.max(0.1, radius));
      const bump = radius >= clashThreshold ? 85 * strength : 55 * strength;

      enemy.lastKnownPos = copyPos(payload.pos);
      enemy.investigateTimer = STEALTH_CONFIG.investigateDurationSec;
      enemy.awareness = Math.min(100, (enemy.awareness || 0) + bump);

      if (enemy.awareness >= 100) {
        enemy.awarenessState = 'ALERT';
        enemy.loseLosTimer = 0;
        if (prevState !== 'ALERT') {
          this._emitAlertAndCascade(enemy, payload.pos, enemies);
        }
      } else {
        enemy.awarenessState = 'SUSPICIOUS';
        if (prevState !== enemy.awarenessState) {
          this._emit(EVENTS.STEALTH_AWARENESS, {
            enemyId: enemy.id,
            awareness: enemy.awareness,
            awarenessState: enemy.awarenessState,
          });
        }
      }
    }
  }

  tick(enemies, player, { raycastLOS = null, dt = FIXED_DT, tickIndex = 0 } = {}) {
    if (!Array.isArray(enemies) || !player) return;

    const cfg = STEALTH_CONFIG;
    const stepDt = dt > 0 ? dt : FIXED_DT;
    const px = player.pos?.x ?? 0;
    const py = player.pos?.y ?? 0;
    const pz = player.pos?.z ?? 0;
    const crouched = Boolean(player.crouched);
    const insideGrass = Boolean(player.insideGrass);
    const insideShadow = Boolean(player.insideShadow);

    let stealthFactor = cfg.concealment.open;
    let effectiveRange = cfg.maxVisionRange;
    if (crouched && insideGrass) {
      stealthFactor = cfg.concealment.crouchGrass;
      effectiveRange = cfg.grassVisionCap;
    } else if (crouched) {
      stealthFactor = cfg.concealment.crouch;
    } else if (insideShadow) {
      stealthFactor = cfg.concealment.shadow;
    }

    for (let i = 0; i < enemies.length; i += 1) {
      const enemy = enemies[i];
      if (!enemy || !enemy.alive) continue;

      if (typeof enemy.awareness !== 'number') enemy.awareness = 0;
      const prevState = enemy.awarenessState || 'UNAWARE';
      enemy.awarenessState = prevState;

      const ex = enemy.pos?.x ?? 0;
      const ey = enemy.pos?.y ?? 0;
      const ez = enemy.pos?.z ?? 0;

      const dx = px - ex;
      const dy = py - ey;
      const dz = pz - ez;
      const horizDist = Math.hypot(dx, dz);

      // Enemy forward vector: yaw = 0 faces -Z
      const fx = -Math.sin(enemy.yaw || 0);
      const fz = -Math.cos(enemy.yaw || 0);
      const nx = horizDist > 1e-4 ? dx / horizDist : fx;
      const nz = horizDist > 1e-4 ? dz / horizDist : fz;
      const dot = fx * nx + fz * nz;

      let zoneMult = 0;
      if (dot >= cfg.centralFovCos) {
        zoneMult = 1.0;
      } else if (dot >= cfg.peripheralFovCos) {
        zoneMult = cfg.peripheralMult;
      }

      const rearSense =
        player.alive &&
        !crouched &&
        horizDist <= cfg.rearSenseRadius &&
        Math.abs(dy) <= 1.8;

      const canSense =
        player.alive &&
        Math.abs(dy) <= cfg.verticalTolerance &&
        ((zoneMult > 0 && horizDist <= effectiveRange) || rearSense);

      let hasLOS = false;
      if (canSense) {
        if (typeof raycastLOS === 'function') {
          const shouldCast =
            ((tickIndex + i) % cfg.losCheckIntervalTicks) === 0 ||
            !this._losCache.has(enemy.id);

          if (shouldCast) {
            const origin = { x: ex, y: ey + 1.62, z: ez };
            const targetY = py + (crouched ? 0.9 : 1.25);
            const rdx = px - origin.x;
            const rdy = targetY - origin.y;
            const rdz = pz - origin.z;
            const dist3d = Math.hypot(rdx, rdy, rdz);
            if (dist3d < 1e-4) {
              this._losCache.set(enemy.id, true);
            } else {
              const dir = { x: rdx / dist3d, y: rdy / dist3d, z: rdz / dist3d };
              const res = raycastLOS(origin, dir, dist3d);
              const blocked = Boolean(res && res.hit && res.distance < dist3d - 0.15);
              this._losCache.set(enemy.id, !blocked);
            }
          }
          hasLOS = Boolean(this._losCache.get(enemy.id));
        } else {
          hasLOS = true;
        }
      }

      if (hasLOS) {
        enemy.loseLosTimer = 0;
        enemy.lastKnownPos = copyPos(player.pos);
        enemy.investigateTimer = cfg.investigateDurationSec;

        let gain = 0;
        if (zoneMult > 0 && horizDist <= effectiveRange) {
          const distFactor = Math.max(0.1, 1.15 - horizDist / Math.max(0.5, effectiveRange));
          gain += cfg.fillRateBase * distFactor * zoneMult * stealthFactor * stepDt;
        }
        if (rearSense) {
          gain += cfg.rearSenseRate * stepDt;
        }

        enemy.awareness = Math.min(100, enemy.awareness + gain);
      } else if (prevState === 'ALERT') {
        enemy.loseLosTimer = (enemy.loseLosTimer || 0) + stepDt;
        if (enemy.loseLosTimer >= cfg.combatLoseLosSec) {
          enemy.awarenessState = 'SUSPICIOUS';
          enemy.awareness = 80;
          enemy.investigateTimer = cfg.investigateDurationSec;
          enemy.loseLosTimer = 0;
        }
      } else {
        if (enemy.investigateTimer > 0) {
          enemy.investigateTimer = Math.max(0, enemy.investigateTimer - stepDt);
        }
        if (enemy.awareness > 0) {
          enemy.awareness = Math.max(0, enemy.awareness - cfg.decayRate * stepDt);
        }
      }

      if (enemy.awareness >= 100) {
        enemy.awarenessState = 'ALERT';
      } else if (enemy.awareness > 0) {
        enemy.awarenessState = 'SUSPICIOUS';
      } else {
        enemy.awarenessState = 'UNAWARE';
      }

      if (prevState !== 'ALERT' && enemy.awarenessState === 'ALERT') {
        this._emitAlertAndCascade(enemy, player.pos, enemies);
      } else if (prevState !== enemy.awarenessState) {
        this._emit(EVENTS.STEALTH_AWARENESS, {
          enemyId: enemy.id,
          awareness: enemy.awareness,
          awarenessState: enemy.awarenessState,
        });
      }
    }
  }

  _emitAlertAndCascade(sourceEnemy, playerPos, enemies) {
    const cfg = STEALTH_CONFIG;
    const pCopy = copyPos(playerPos);

    this._emit(EVENTS.STEALTH_ALERT, {
      enemyId: sourceEnemy.id,
      pos: copyPos(sourceEnemy.pos),
      playerPos: pCopy,
    });

    if (!Array.isArray(enemies)) return;

    const sx = sourceEnemy.pos?.x ?? 0;
    const sz = sourceEnemy.pos?.z ?? 0;

    for (const other of enemies) {
      if (!other || !other.alive || other.id === sourceEnemy.id) continue;
      const dist = Math.hypot((other.pos?.x ?? 0) - sx, (other.pos?.z ?? 0) - sz);
      if (dist > cfg.alertRadius) continue;

      other.lastKnownPos = copyPos(pCopy);
      if (dist <= cfg.directAlertRadius) {
        other.awareness = 100;
        other.awarenessState = 'ALERT';
        other.loseLosTimer = 0;
      } else if (other.awarenessState !== 'ALERT') {
        other.awareness = Math.max(other.awareness || 0, 70);
        other.awarenessState = 'SUSPICIOUS';
        other.investigateTimer = cfg.investigateDurationSec;
      }
    }
  }

  _emit(eventName, payload) {
    if (this.eventBus && typeof this.eventBus.emit === 'function') {
      this.eventBus.emit(eventName, payload);
    }
  }

  _clearBindings() {
    while (this._unsubscribers.length > 0) {
      const fn = this._unsubscribers.pop();
      try {
        fn();
      } catch {
        // Ignore teardown issues.
      }
    }
  }
}
