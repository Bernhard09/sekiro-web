import { ACTIONS } from '../core/constants.js';

const SYNC_PAIR_ACTIONS = new Set([
  ACTIONS.DEATHBLOW,
  ACTIONS.MIKIRI,
  ACTIONS.HEAD_STOMP,
]);

function getSepWeight(actor) {
  if (actor.faction === 'player') return 0.65;
  if (actor.variant === 'boss') return 0.22;
  if (actor.variant === 'elite') return 0.32;
  return 0.45;
}

/**
 * Horizontal soft capsule separation between all living actors.
 * Skips pairs when either actor is in a synchronized counter/execution state.
 */
export function resolveActorSeparation(actors) {
  if (!Array.isArray(actors) || actors.length < 2) return;

  for (let i = 0; i < actors.length; i += 1) {
    const a = actors[i];
    if (!a || !a.alive || SYNC_PAIR_ACTIONS.has(a.actionState)) continue;

    for (let j = i + 1; j < actors.length; j += 1) {
      const b = actors[j];
      if (!b || !b.alive || SYNC_PAIR_ACTIONS.has(b.actionState)) continue;

      // Skip separation when one actor is jumping cleanly over the other's head
      if (Math.abs(a.pos.y - b.pos.y) >= 1.55) continue;

      const minDist = (a.radius || 0.38) + (b.radius || 0.38) + 0.14;
      const dx = a.pos.x - b.pos.x;
      const dz = a.pos.z - b.pos.z;
      const distSq = dx * dx + dz * dz;

      if (distSq < minDist * minDist) {
        let nx = 1;
        let nz = 0;
        let dist = 0;
        if (distSq > 1e-8) {
          dist = Math.sqrt(distSq);
          nx = dx / dist;
          nz = dz / dist;
        }
        const overlap = (minDist - dist) * 0.65;
        const wA = getSepWeight(a);
        const wB = getSepWeight(b);
        const invSum = 1 / Math.max(1e-4, wA + wB);

        a.pos.x += nx * overlap * (wA * invSum);
        a.pos.z += nz * overlap * (wA * invSum);
        b.pos.x -= nx * overlap * (wB * invSum);
        b.pos.z -= nz * overlap * (wB * invSum);
      }
    }
  }
}

/**
 * Computes exact closest points and squared distance between 3D line segments P1-Q1 and P2-Q2
 * (Christer Ericson, Real-Time Collision Detection).
 */
function closestPointsSegmentSegment(p1, q1, p2, q2, outC1, outC2) {
  const d1x = q1.x - p1.x;
  const d1y = q1.y - p1.y;
  const d1z = q1.z - p1.z;

  const d2x = q2.x - p2.x;
  const d2y = q2.y - p2.y;
  const d2z = q2.z - p2.z;

  const rx = p1.x - p2.x;
  const ry = p1.y - p2.y;
  const rz = p1.z - p2.z;

  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;

  const EPS = 1e-8;
  let s = 0;
  let t = 0;

  if (a <= EPS && e <= EPS) {
    s = 0;
    t = 0;
  } else if (a <= EPS) {
    s = 0;
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= EPS) {
      t = 0;
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;

      if (denom !== 0) {
        s = Math.max(0, Math.min(1, (b * f - c * e) / denom));
      } else {
        s = 0;
      }

      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }

  outC1.x = p1.x + d1x * s;
  outC1.y = p1.y + d1y * s;
  outC1.z = p1.z + d1z * s;

  outC2.x = p2.x + d2x * t;
  outC2.y = p2.y + d2y * t;
  outC2.z = p2.z + d2z * t;

  const dx = outC1.x - outC2.x;
  const dy = outC1.y - outC2.y;
  const dz = outC1.z - outC2.z;
  return dx * dx + dy * dy + dz * dz;
}

export class SweptBladeDetector {
  constructor() {
    this._history = new Map();

    // Scratch structs for zero-GC 60Hz sweeps
    this._subBase = { x: 0, y: 0, z: 0 };
    this._subTip = { x: 0, y: 0, z: 0 };
    this._hurtBase = { x: 0, y: 0, z: 0 };
    this._hurtTop = { x: 0, y: 0, z: 0 };
    this._c1 = { x: 0, y: 0, z: 0 };
    this._c2 = { x: 0, y: 0, z: 0 };
  }

  updateActorBlade(actorId, baseVec, tipVec) {
    if (!actorId || !baseVec || !tipVec) return;

    let entry = this._history.get(actorId);
    if (!entry) {
      entry = {
        prevBase: { x: baseVec.x, y: baseVec.y, z: baseVec.z },
        prevTip: { x: tipVec.x, y: tipVec.y, z: tipVec.z },
        currBase: { x: baseVec.x, y: baseVec.y, z: baseVec.z },
        currTip: { x: tipVec.x, y: tipVec.y, z: tipVec.z },
        valid: true,
      };
      this._history.set(actorId, entry);
      return;
    }

    entry.prevBase.x = entry.currBase.x;
    entry.prevBase.y = entry.currBase.y;
    entry.prevBase.z = entry.currBase.z;
    entry.prevTip.x = entry.currTip.x;
    entry.prevTip.y = entry.currTip.y;
    entry.prevTip.z = entry.currTip.z;

    entry.currBase.x = baseVec.x;
    entry.currBase.y = baseVec.y;
    entry.currBase.z = baseVec.z;
    entry.currTip.x = tipVec.x;
    entry.currTip.y = tipVec.y;
    entry.currTip.z = tipVec.z;
    entry.valid = true;
  }

  getActorBladeHistory(actorId) {
    const entry = this._history.get(actorId);
    if (!entry) {
      return {
        prevBase: { x: 0, y: 0, z: 0 },
        prevTip: { x: 0, y: 0, z: 0 },
        currBase: { x: 0, y: 0, z: 0 },
        currTip: { x: 0, y: 0, z: 0 },
        valid: false,
      };
    }
    return entry;
  }

  /**
   * Sub-stepped swept blade segment vs upright target hurtbox capsule check.
   * Respects attacker.hitIds keyed by attackInstanceId so each swing hits at most once per target.
   */
  checkSweepHit(attacker, target, attackMeta, substeps = 3) {
    if (!attacker || !target || !attacker.alive || !target.alive || attacker.id === target.id) {
      return { hit: false, hitPos: null, hitNormal: null };
    }

    const hitKey = `${attacker.attackInstanceId ?? 0}:${target.id}`;
    if (attacker.hitIds && (attacker.hitIds.has(hitKey) || attacker.hitIds.has(target.id))) {
      return { hit: false, hitPos: null, hitNormal: null };
    }

    const hist = this._history.get(attacker.id);
    if (!hist || !hist.valid) {
      return { hit: false, hitPos: null, hitNormal: null };
    }

    const targetRadius = target.radius || 0.38;
    const targetHeight = target.height || (target.crouched ? 1.30 : 1.80);
    const bladeRadius = attackMeta && attackMeta.hitType === 'THRUST' ? 0.22 : 0.18;
    const combinedRadius = targetRadius + bladeRadius;
    const combinedRadiusSq = combinedRadius * combinedRadius;

    this._hurtBase.x = target.pos.x;
    this._hurtBase.y = target.pos.y + targetRadius;
    this._hurtBase.z = target.pos.z;

    this._hurtTop.x = target.pos.x;
    this._hurtTop.y = target.pos.y + Math.max(targetRadius + 0.1, targetHeight - targetRadius);
    this._hurtTop.z = target.pos.z;

    const steps = Math.max(1, Math.floor(substeps));
    for (let s = 1; s <= steps; s += 1) {
      const u = s / steps;
      this._subBase.x = hist.prevBase.x + (hist.currBase.x - hist.prevBase.x) * u;
      this._subBase.y = hist.prevBase.y + (hist.currBase.y - hist.prevBase.y) * u;
      this._subBase.z = hist.prevBase.z + (hist.currBase.z - hist.prevBase.z) * u;

      this._subTip.x = hist.prevTip.x + (hist.currTip.x - hist.prevTip.x) * u;
      this._subTip.y = hist.prevTip.y + (hist.currTip.y - hist.prevTip.y) * u;
      this._subTip.z = hist.prevTip.z + (hist.currTip.z - hist.prevTip.z) * u;

      const distSq = closestPointsSegmentSegment(
        this._subBase,
        this._subTip,
        this._hurtBase,
        this._hurtTop,
        this._c1,
        this._c2
      );

      if (distSq <= combinedRadiusSq) {
        if (attacker.hitIds) {
          attacker.hitIds.add(hitKey);
        }

        const hitPos = {
          x: (this._c1.x + this._c2.x) * 0.5,
          y: (this._c1.y + this._c2.y) * 0.5,
          z: (this._c1.z + this._c2.z) * 0.5,
        };

        let nx = this._c1.x - this._c2.x;
        let ny = this._c1.y - this._c2.y;
        let nz = this._c1.z - this._c2.z;
        const nLen = Math.hypot(nx, ny, nz);
        if (nLen > 1e-5) {
          nx /= nLen;
          ny /= nLen;
          nz /= nLen;
        } else {
          nx = attacker.pos.x - target.pos.x;
          ny = 0.25;
          nz = attacker.pos.z - target.pos.z;
          const fallbackLen = Math.hypot(nx, ny, nz) || 1;
          nx /= fallbackLen;
          ny /= fallbackLen;
          nz /= fallbackLen;
        }

        return {
          hit: true,
          hitPos,
          hitNormal: { x: nx, y: ny, z: nz },
        };
      }
    }

    return { hit: false, hitPos: null, hitNormal: null };
  }
}
