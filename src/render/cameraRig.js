import * as THREE from 'three';
import { EVENTS } from '../core/eventBus.js';

const MIN_PITCH = -0.52;
const MAX_PITCH = 0.96;
const STAND_PIVOT_Y = 1.48;
const CROUCH_PIVOT_Y = 1.04;
const SHOULDER_RIGHT_OFFSET = 0.26;
const EXPLORE_DIST = 3.85;
const LOCKON_DIST = 4.30;
const WALL_PULLBACK = 0.28;
const MIN_CAM_DIST = 0.60;
const PULL_IN_K = 32.0;
const PULL_OUT_K = 7.5;
const BASE_FOV = 56;

function lerpAngle(a, b, t) {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export class CameraRig {
  constructor(camera, { yaw = 0, pitch = 0.24 } = {}) {
    this.camera = camera;
    this.camera.fov = BASE_FOV;
    this.camera.near = 0.12;
    this.camera.far = 260;
    this.camera.updateProjectionMatrix();

    this.yaw = yaw;
    this.pitch = pitch;
    this.mode = 'FREE';
    this._lockedTarget = null;
    this._lockedTargetId = null;
    this._currentDist = EXPLORE_DIST;
    this._currentPivotY = STAND_PIVOT_Y;
    this._initialized = false;

    this._trauma = 0;
    this._fovOffset = 0;
    this._shakeTime = 0;

    // Scratch vectors (zero per-frame allocations)
    this._pivot = new THREE.Vector3();
    this._smoothedPivot = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._rayOrigin = new THREE.Vector3();
    this._rayDir = new THREE.Vector3();
    this._desiredCamPos = new THREE.Vector3();
    this._lookTarget = new THREE.Vector3();
    this._enemyFocus = new THREE.Vector3();
    this._shakeOffset = new THREE.Vector3();
  }

  bindEvents(eventBus) {
    if (!eventBus) return [];
    return [
      eventBus.on(EVENTS.CAMERA_SHAKE, (payload) => {
        if (!payload) return;
        if (typeof payload.trauma === 'number') this.addTrauma(payload.trauma);
        if (typeof payload.fovKick === 'number') this.addFovKick(payload.fovKick);
      }),
      eventBus.on(EVENTS.COMBAT_DEFLECT, () => {
        this.addTrauma(0.28);
        this.addFovKick(-2.5);
      }),
      eventBus.on(EVENTS.COMBAT_BLOCK, () => {
        this.addTrauma(0.16);
      }),
      eventBus.on(EVENTS.COMBAT_HIT, () => {
        this.addTrauma(0.22);
      }),
      eventBus.on(EVENTS.COMBAT_MIKIRI, () => {
        this.addTrauma(0.45);
        this.addFovKick(-4.5);
      }),
      eventBus.on(EVENTS.COMBAT_HEAD_STOMP, () => {
        this.addTrauma(0.42);
        this.addFovKick(-4.0);
      }),
      eventBus.on(EVENTS.COMBAT_DEATHBLOW, () => {
        this.addTrauma(0.65);
        this.addFovKick(-7.0);
      }),
    ];
  }

  setLockedTarget(targetActorOrPos) {
    if (!targetActorOrPos) {
      this._lockedTarget = null;
      this._lockedTargetId = null;
      this.mode = 'FREE';
      return;
    }
    this._lockedTarget = targetActorOrPos;
    this._lockedTargetId = targetActorOrPos.id ?? null;
    this.mode = 'LOCK_ON';
  }

  getLockedTargetId() {
    return this._lockedTargetId;
  }

  applyInput(yawDelta, pitchDelta) {
    if (this.mode === 'LOCK_ON') {
      // Allow subtle manual pitch adjustment during lock-on, keep yaw focused on enemy
      if (pitchDelta) {
        this.pitch = Math.max(0.05, Math.min(0.68, this.pitch - pitchDelta * 0.45));
      }
      return;
    }
    if (yawDelta) {
      this.yaw += yawDelta;
    }
    if (pitchDelta) {
      this.pitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.pitch - pitchDelta));
    }
  }

  addTrauma(amount) {
    this._trauma = Math.min(1.0, Math.max(this._trauma, amount || 0));
  }

  addFovKick(degDelta) {
    this._fovOffset = Math.max(-10, Math.min(8, this._fovOffset + (degDelta || 0)));
  }

  getYaw() {
    return this.yaw;
  }

  getMode() {
    return this.mode;
  }

  snapTo(targetPos, yaw = this.yaw) {
    this.yaw = yaw;
    this._smoothedPivot.set(targetPos.x, targetPos.y + STAND_PIVOT_Y, targetPos.z);
    this._currentPivotY = STAND_PIVOT_Y;
    this._currentDist = this.mode === 'LOCK_ON' ? LOCKON_DIST : EXPLORE_DIST;
    this._initialized = true;
  }

  update(targetPos, isCrouched, worldBVH, dt) {
    const safeDt = Math.max(0.0001, Math.min(dt, 0.05));

    // Auto-orient camera yaw & pitch smoothly toward locked target
    let hasLockPos = false;
    if (this._lockedTarget) {
      const lp = this._lockedTarget.pos || this._lockedTarget;
      const alive = this._lockedTarget.alive !== false;
      if (lp && alive) {
        hasLockPos = true;
        const dx = lp.x - targetPos.x;
        const dz = lp.z - targetPos.z;
        const hDist = Math.hypot(dx, dz);
        if (hDist > 0.25) {
          // Convention: forward(yaw) = (-sin(yaw), 0, -cos(yaw))
          const desiredYaw = Math.atan2(-dx, -dz);
          const lockAlpha = 1 - Math.exp(-9.5 * safeDt);
          this.yaw = lerpAngle(this.yaw, desiredYaw, lockAlpha);

          // Gentle pitch framing based on distance & height delta
          const dy = (lp.y + 1.25) - (targetPos.y + 1.48);
          const desiredPitch = Math.max(0.14, Math.min(0.46, 0.25 - dy * 0.04));
          this.pitch += (desiredPitch - this.pitch) * (1 - Math.exp(-6.5 * safeDt));
        }
        this._enemyFocus.set(lp.x, lp.y + 1.28, lp.z);
      } else {
        this.setLockedTarget(null);
      }
    }

    const desiredPivotY = isCrouched ? CROUCH_PIVOT_Y : STAND_PIVOT_Y;
    const pivotAlpha = 1 - Math.exp(-14 * safeDt);
    this._currentPivotY += (desiredPivotY - this._currentPivotY) * pivotAlpha;

    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    this._right.set(cosY, 0, -sinY);

    const shoulderOffset = hasLockPos ? 0.34 : SHOULDER_RIGHT_OFFSET;
    this._pivot.set(
      targetPos.x + this._right.x * shoulderOffset,
      targetPos.y + this._currentPivotY,
      targetPos.z + this._right.z * shoulderOffset
    );

    if (!this._initialized) {
      this._smoothedPivot.copy(this._pivot);
      this._initialized = true;
    } else {
      const followAlpha = 1 - Math.exp(-22 * safeDt);
      this._smoothedPivot.lerp(this._pivot, followAlpha);
    }

    const cosP = Math.cos(this.pitch);
    const sinP = Math.sin(this.pitch);
    this._rayDir.set(sinY * cosP, sinP, cosY * cosP).normalize();

    const targetDist = hasLockPos ? LOCKON_DIST : EXPLORE_DIST;
    let allowedDist = targetDist;

    // 3-ray BVH prevent-clip occlusion probe
    if (worldBVH && typeof worldBVH.raycastStatic === 'function') {
      const probeOffsets = [0, -0.22, 0.22];
      for (let i = 0; i < probeOffsets.length; i += 1) {
        const lat = probeOffsets[i];
        this._rayOrigin
          .copy(this._smoothedPivot)
          .addScaledVector(this._right, lat);
        const hit = worldBVH.raycastStatic(this._rayOrigin, this._rayDir, targetDist);
        if (hit && hit.hit) {
          const safeDist = Math.max(MIN_CAM_DIST, hit.distance - WALL_PULLBACK);
          if (safeDist < allowedDist) {
            allowedDist = safeDist;
          }
        }
      }
    }

    const k = allowedDist < this._currentDist ? PULL_IN_K : PULL_OUT_K;
    const distAlpha = 1 - Math.exp(-k * safeDt);
    this._currentDist += (allowedDist - this._currentDist) * distAlpha;

    // Squared-trauma micro-shake
    this._shakeTime += safeDt;
    if (this._trauma > 0) {
      this._trauma = Math.max(0, this._trauma - safeDt * 2.2);
    }
    const shake = this._trauma * this._trauma;
    const maxShakeOffset = 0.24;
    this._shakeOffset.set(
      (Math.sin(this._shakeTime * 37.0) * 0.6 + Math.cos(this._shakeTime * 71.0) * 0.4) *
        shake *
        maxShakeOffset,
      (Math.cos(this._shakeTime * 43.0) * 0.6 + Math.sin(this._shakeTime * 83.0) * 0.4) *
        shake *
        maxShakeOffset,
      0
    );

    if (Math.abs(this._fovOffset) > 0.01) {
      this._fovOffset *= Math.exp(-10.5 * safeDt);
      const nextFov = BASE_FOV + this._fovOffset;
      if (Math.abs(this.camera.fov - nextFov) > 0.02) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
    } else if (this.camera.fov !== BASE_FOV) {
      this._fovOffset = 0;
      this.camera.fov = BASE_FOV;
      this.camera.updateProjectionMatrix();
    }

    this._desiredCamPos
      .copy(this._smoothedPivot)
      .addScaledVector(this._rayDir, this._currentDist)
      .addScaledVector(this._right, this._shakeOffset.x);
    this._desiredCamPos.y += this._shakeOffset.y;

    this.camera.position.copy(this._desiredCamPos);

    if (hasLockPos) {
      // Frame both shinobi and locked enemy cleanly
      this._lookTarget.copy(this._smoothedPivot).lerp(this._enemyFocus, 0.58);
    } else {
      this._lookTarget.copy(this._smoothedPivot).addScaledVector(this._rayDir, -1.8);
      this._lookTarget.y += 0.08;
    }
    this.camera.lookAt(this._lookTarget);
  }
}
