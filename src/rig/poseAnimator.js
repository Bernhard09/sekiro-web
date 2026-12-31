import * as THREE from 'three';
import { ACTIONS } from '../core/constants.js';
import {
  JOINT_NAMES,
  LOWER_BODY_JOINTS,
  UPPER_BODY_JOINTS,
  createEmptyPose,
  copyPose,
  evaluatePoseClip,
  evaluateLocomotionPose,
} from './poseLibrary.js';

const SCARF_NODES = 6;
const SCARF_SEG_LEN = 0.145;
const SCARF_HALF_WIDTH = 0.068;

function makeSpring(stiffness = 220, damping = 22) {
  return { val: 0, vel: 0, k: stiffness, c: damping };
}

function stepSpring(s, dt) {
  if (Math.abs(s.val) < 1e-4 && Math.abs(s.vel) < 1e-4) {
    s.val = 0;
    s.vel = 0;
    return;
  }
  const acc = -s.k * s.val - s.c * s.vel;
  s.vel += acc * dt;
  s.val += s.vel * dt;
}

export class PoseAnimator {
  constructor(rig) {
    this.rig = rig;

    // State-transition cross-fade state (zero continuous lag during active swings!)
    this._fromPose = createEmptyPose();
    this._targetPose = createEmptyPose();
    this._renderPose = createEmptyPose();
    this._upperPose = createEmptyPose();
    this._lowerPose = createEmptyPose();
    this._lastStateKey = null;
    this._fadeElapsed = 1.0;
    this._fadeDuration = 0.08;
    this._initialized = false;

    this._stridePhase = 0;
    this._idleTime = 0;
    this._ikWeight = 0;

    // Additive secondary impulse springs (parry raise, elastic deflect recoil, heavy block recoil)
    this._springs = {
      pelvisY: makeSpring(190, 22),
      spineRx: makeSpring(200, 22),
      spineRy: makeSpring(210, 20),
      chestRx: makeSpring(220, 22),
      chestRy: makeSpring(230, 20),
      shoulderRx: makeSpring(240, 20),
      shoulderRy: makeSpring(240, 20),
      shoulderRz: makeSpring(240, 20),
      forearmRx: makeSpring(240, 22),
      handRx: makeSpring(280, 18),
      handRz: makeSpring(280, 18),
      weaponRx: makeSpring(300, 18),
      weaponRy: makeSpring(300, 18),
      weaponRz: makeSpring(300, 17),
    };

    // 6-node Verlet scarf state in world space
    this._scarfPos = [];
    this._scarfPrev = [];
    this._scarfInitialized = false;
    for (let i = 0; i < SCARF_NODES; i += 1) {
      this._scarfPos.push(new THREE.Vector3());
      this._scarfPrev.push(new THREE.Vector3());
    }

    // Scratch math objects (zero GC allocations)
    this._springEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    this._springQuat = new THREE.Quaternion();
    this._shoulderW = new THREE.Vector3();
    this._targetW = new THREE.Vector3();
    this._toTarget = new THREE.Vector3();
    this._poleDir = new THREE.Vector3();
    this._elbowW = new THREE.Vector3();
    this._bendNormal = new THREE.Vector3();
    this._dirUpper = new THREE.Vector3();
    this._dirLower = new THREE.Vector3();
    this._parentWorldQ = new THREE.Quaternion();
    this._invParentQ = new THREE.Quaternion();
    this._localDir = new THREE.Vector3();
    this._downAxis = new THREE.Vector3(0, -1, 0);
    this._ikQuat = new THREE.Quaternion();

    this._anchorW = new THREE.Vector3();
    this._windVec = new THREE.Vector3();
    this._segDelta = new THREE.Vector3();
    this._scarfSide = new THREE.Vector3();
    this._scarfTan = new THREE.Vector3();
  }

  /**
   * Crisp 3-frame diagonal katana raise impulse when entering GUARD / deflect window.
   */
  triggerParryRaise(side = 1) {
    const s = side >= 0 ? 1 : -1;
    const sp = this._springs;
    sp.pelvisY.vel -= 0.18;
    sp.chestRy.vel += s * 2.2;
    sp.shoulderRx.vel += 3.6;
    sp.shoulderRz.vel -= s * 1.4;
    sp.forearmRx.vel += 2.2;
    sp.handRx.vel += 4.2;
    sp.handRz.vel += s * 3.8;
    sp.weaponRx.val -= 0.18;
    sp.weaponRx.vel -= 3.2;
    sp.weaponRz.val += s * 0.22;
    sp.weaponRz.vel += s * 5.2;
  }

  /**
   * Elastic steel clash recoil alternating left/right deflection angle on true DEFLECT.
   */
  triggerDeflectRecoil(side = 1) {
    const s = side >= 0 ? 1 : -1;
    const sp = this._springs;
    sp.pelvisY.val -= 0.032;
    sp.pelvisY.vel -= 0.32;
    sp.spineRx.val += 0.12;
    sp.spineRx.vel += 1.8;
    sp.chestRy.val += s * 0.20;
    sp.chestRy.vel += s * 3.8;
    sp.shoulderRx.vel += 2.4;
    sp.shoulderRy.val += s * 0.24;
    sp.shoulderRy.vel += s * 4.2;
    sp.handRz.val += s * 0.34;
    sp.handRz.vel += s * 6.5;
    sp.weaponRx.val -= 0.30;
    sp.weaponRx.vel -= 5.0;
    sp.weaponRz.val += s * 0.56;
    sp.weaponRz.vel += s * 8.4;
  }

  /**
   * Heavy absorbed heel/shoulder pushback on normal BLOCK (visibly distinct from Deflect).
   */
  triggerBlockRecoil() {
    const sp = this._springs;
    sp.pelvisY.val -= 0.068;
    sp.pelvisY.vel -= 0.55;
    sp.spineRx.val += 0.24;
    sp.spineRx.vel += 2.6;
    sp.chestRx.val += 0.18;
    sp.chestRx.vel += 2.1;
    sp.shoulderRx.val -= 0.22;
    sp.shoulderRx.vel -= 3.2;
    sp.forearmRx.val += 0.32;
    sp.forearmRx.vel += 3.8;
    sp.handRx.val -= 0.24;
    sp.weaponRx.val -= 0.42;
    sp.weaponRx.vel -= 4.2;
    sp.weaponRz.val += 0.16;
  }

  _applySpringOffset(joint, rx, ry, rz) {
    if (!joint) return;
    if (Math.abs(rx) < 1e-4 && Math.abs(ry) < 1e-4 && Math.abs(rz) < 1e-4) return;
    this._springEuler.set(rx, ry, rz, 'YXZ');
    this._springQuat.setFromEuler(this._springEuler);
    joint.quaternion.multiply(this._springQuat);
  }

  update(actor, animState, dt, worldWind = null) {
    const safeDt = Math.max(0.0001, Math.min(dt, 0.05));
    this._idleTime += safeDt;

    const action = (animState && animState.actionState) || actor.actionState || ACTIONS.IDLE;
    const speed = Math.hypot(actor.vel.x, actor.vel.z);

    if (actor.grounded && speed > 0.25) {
      const freq = actor.crouched ? 2.4 : speed > 5.4 ? 1.75 : 2.05;
      this._stridePhase += speed * freq * safeDt;
    }

    const isMoving =
      (action === ACTIONS.MOVE || action === ACTIONS.CROUCH || action === ACTIONS.GUARD) &&
      speed > 0.35 &&
      actor.grounded;

    // 1. Evaluate target pose (including Upper/Lower-body split while Guard-Walking!)
    if (action === ACTIONS.GUARD && isMoving) {
      const guardBreath = (this._idleTime * 0.55) % 1.0;
      evaluatePoseClip(ACTIONS.GUARD, guardBreath, this._upperPose);
      evaluateLocomotionPose(actor, this._stridePhase, this._lowerPose);

      this._targetPose.twoHandGrip = true;
      this._targetPose.transitionTime = 0.032;
      this._targetPose.pelvisY = this._lowerPose.pelvisY;

      for (let i = 0; i < LOWER_BODY_JOINTS.length; i += 1) {
        const name = LOWER_BODY_JOINTS[i];
        this._targetPose.joints[name].copy(this._lowerPose.joints[name]);
      }
      for (let i = 0; i < UPPER_BODY_JOINTS.length; i += 1) {
        const name = UPPER_BODY_JOINTS[i];
        this._targetPose.joints[name].copy(this._upperPose.joints[name]);
      }
    } else if (isMoving) {
      evaluateLocomotionPose(actor, this._stridePhase, this._targetPose);
    } else if (action === ACTIONS.IDLE) {
      const breathPhase = (this._idleTime * 0.42) % 1.0;
      evaluatePoseClip(ACTIONS.IDLE, breathPhase, this._targetPose);
    } else if (action === ACTIONS.GUARD) {
      const guardBreath = (this._idleTime * 0.55) % 1.0;
      evaluatePoseClip(ACTIONS.GUARD, guardBreath, this._targetPose);
    } else {
      const duration = Math.max(1, actor.actionDuration || 30);
      const progress = Math.min(1, (actor.actionFrame || 0) / duration);
      evaluatePoseClip(action, progress, this._targetPose);
    }

    // 2. State-transition cross-fade (capture snapshot ONLY on state change -> 100% direct 1:1 playback after!)
    const stateKey = `${action}:${isMoving ? 1 : 0}:${actor.attackInstanceId || 0}`;
    if (!this._initialized) {
      copyPose(this._targetPose, this._fromPose);
      copyPose(this._targetPose, this._renderPose);
      this._lastStateKey = stateKey;
      this._fadeDuration = 0.001;
      this._fadeElapsed = 1.0;
      this._initialized = true;
    } else if (stateKey !== this._lastStateKey) {
      copyPose(this._renderPose, this._fromPose);
      this._lastStateKey = stateKey;
      this._fadeDuration = Math.max(0.02, this._targetPose.transitionTime || 0.075);
      this._fadeElapsed = 0;
    }

    if (this._fadeElapsed < this._fadeDuration) {
      this._fadeElapsed = Math.min(this._fadeDuration, this._fadeElapsed + safeDt);
      const u = this._fadeElapsed / this._fadeDuration;
      const w = u * u * (3 - 2 * u);

      this._renderPose.pelvisY =
        this._fromPose.pelvisY + (this._targetPose.pelvisY - this._fromPose.pelvisY) * w;
      this._renderPose.twoHandGrip = this._targetPose.twoHandGrip;
      for (let i = 0; i < JOINT_NAMES.length; i += 1) {
        const name = JOINT_NAMES[i];
        this._renderPose.joints[name]
          .copy(this._fromPose.joints[name])
          .slerp(this._targetPose.joints[name], w);
      }
    } else {
      // Zero lag: direct 1:1 clip evaluation for razor-sharp sword whip & impact frames!
      copyPose(this._targetPose, this._renderPose);
    }

    // 3. Step secondary additive spring impulses
    const sp = this._springs;
    stepSpring(sp.pelvisY, safeDt);
    stepSpring(sp.spineRx, safeDt);
    stepSpring(sp.spineRy, safeDt);
    stepSpring(sp.chestRx, safeDt);
    stepSpring(sp.chestRy, safeDt);
    stepSpring(sp.shoulderRx, safeDt);
    stepSpring(sp.shoulderRy, safeDt);
    stepSpring(sp.shoulderRz, safeDt);
    stepSpring(sp.forearmRx, safeDt);
    stepSpring(sp.handRx, safeDt);
    stepSpring(sp.handRz, safeDt);
    stepSpring(sp.weaponRx, safeDt);
    stepSpring(sp.weaponRy, safeDt);
    stepSpring(sp.weaponRz, safeDt);

    // 4. Apply base pose + additive spring offsets to rig joints
    const j = this.rig.joints;
    j.pelvis.position.y = this._renderPose.pelvisY + sp.pelvisY.val;
    for (let i = 0; i < JOINT_NAMES.length; i += 1) {
      const name = JOINT_NAMES[i];
      if (j[name]) {
        j[name].quaternion.copy(this._renderPose.joints[name]);
      }
    }

    this._applySpringOffset(j.spine, sp.spineRx.val, sp.spineRy.val, 0);
    this._applySpringOffset(j.chest, sp.chestRx.val, sp.chestRy.val, 0);
    this._applySpringOffset(j.shoulderR, sp.shoulderRx.val, sp.shoulderRy.val, sp.shoulderRz.val);
    this._applySpringOffset(j.forearmR, sp.forearmRx.val, 0, 0);
    this._applySpringOffset(j.handR, sp.handRx.val, 0, sp.handRz.val);
    this._applySpringOffset(j.weapon, sp.weaponRx.val, sp.weaponRy.val, sp.weaponRz.val);

    // 5. Solve 2-bone left-arm IK onto katana hilt AFTER spring offsets so left hand never detaches!
    const desiredIK = this._renderPose.twoHandGrip ? 1.0 : 0.0;
    this._ikWeight += (desiredIK - this._ikWeight) * (1 - Math.exp(-24 * safeDt));

    this.rig.root.updateMatrixWorld(true);
    if (this._ikWeight > 0.02) {
      this._solveLeftHandTwoBoneIK(this._ikWeight);
      this.rig.root.updateMatrixWorld(true);
    }

    if (this.rig.scarfGeometry) {
      this._updateVerletScarf(actor, safeDt, worldWind);
    }
  }

  _solveLeftHandTwoBoneIK(weight) {
    const j = this.rig.joints;
    const upperLen = this.rig.upperArmLen;
    const lowerLen = this.rig.forearmLen;

    j.shoulderL.getWorldPosition(this._shoulderW);
    this.rig.leftHandGripSocket.getWorldPosition(this._targetW);

    this._toTarget.subVectors(this._targetW, this._shoulderW);
    const rawDist = this._toTarget.length();
    const minDist = Math.abs(upperLen - lowerLen) + 0.04;
    const maxDist = upperLen + lowerLen - 0.015;
    const dist = Math.max(minDist, Math.min(maxDist, rawDist));
    if (rawDist < 1e-5) return;

    this._toTarget.divideScalar(rawDist);

    const cosAngle = Math.max(
      -1,
      Math.min(1, (upperLen * upperLen + dist * dist - lowerLen * lowerLen) / (2 * upperLen * dist))
    );
    const sinAngle = Math.sqrt(Math.max(0, 1 - cosAngle * cosAngle));

    // Low tucked elbow pole hint
    this._poleDir.set(-0.22, -0.92, 0.32).normalize().applyQuaternion(this.rig.root.quaternion);

    const dot = this._poleDir.dot(this._toTarget);
    this._bendNormal
      .copy(this._poleDir)
      .addScaledVector(this._toTarget, -dot);
    if (this._bendNormal.lengthSq() < 1e-5) {
      this._bendNormal.set(0, -1, 0);
    } else {
      this._bendNormal.normalize();
    }

    this._elbowW
      .copy(this._shoulderW)
      .addScaledVector(this._toTarget, cosAngle * upperLen)
      .addScaledVector(this._bendNormal, sinAngle * upperLen);

    this._dirUpper.subVectors(this._elbowW, this._shoulderW).normalize();
    j.shoulderL.parent.getWorldQuaternion(this._parentWorldQ);
    this._invParentQ.copy(this._parentWorldQ).invert();
    this._localDir.copy(this._dirUpper).applyQuaternion(this._invParentQ).normalize();
    this._ikQuat.setFromUnitVectors(this._downAxis, this._localDir);
    j.shoulderL.quaternion.slerp(this._ikQuat, weight);
    j.shoulderL.updateMatrixWorld(true);

    this._dirLower.subVectors(this._targetW, this._elbowW).normalize();
    j.forearmL.parent.getWorldQuaternion(this._parentWorldQ);
    this._invParentQ.copy(this._parentWorldQ).invert();
    this._localDir.copy(this._dirLower).applyQuaternion(this._invParentQ).normalize();
    this._ikQuat.setFromUnitVectors(this._downAxis, this._localDir);
    j.forearmL.quaternion.slerp(this._ikQuat, weight);
  }

  _updateVerletScarf(actor, dt, worldWind) {
    if (!this.rig.scarfAnchor || !this.rig.scarfGeometry) return;

    this.rig.scarfAnchor.getWorldPosition(this._anchorW);

    const backX = Math.sin(this.rig.root.rotation.y);
    const backZ = Math.cos(this.rig.root.rotation.y);

    if (!this._scarfInitialized) {
      for (let i = 0; i < SCARF_NODES; i += 1) {
        this._scarfPos[i].set(
          this._anchorW.x + backX * (0.04 + i * 0.03),
          this._anchorW.y - i * SCARF_SEG_LEN * 0.96,
          this._anchorW.z + backZ * (0.04 + i * 0.03)
        );
        this._scarfPrev[i].copy(this._scarfPos[i]);
      }
      this._scarfInitialized = true;
    }

    const t = this._idleTime;
    const baseWx = worldWind ? worldWind.x * 0.35 : 0.35;
    const baseWz = worldWind ? worldWind.z * 0.35 : 0.22;
    const wx = baseWx + Math.sin(t * 2.2) * 0.38 - (actor.vel.x || 0) * 0.65;
    const wz = baseWz + Math.cos(t * 1.9) * 0.32 - (actor.vel.z || 0) * 0.65;
    this._windVec.set(wx + backX * 1.2, -16.8, wz + backZ * 1.2);

    const damping = 0.88;
    const dtSq = dt * dt;

    this._scarfPos[0].copy(this._anchorW);
    this._scarfPrev[0].copy(this._anchorW);

    for (let i = 1; i < SCARF_NODES; i += 1) {
      const p = this._scarfPos[i];
      const prev = this._scarfPrev[i];
      const vx = (p.x - prev.x) * damping;
      const vy = (p.y - prev.y) * damping;
      const vz = (p.z - prev.z) * damping;

      prev.copy(p);

      const flutter = Math.sin(t * 6.5 - i * 1.05) * 0.22 * i;
      p.x += vx + (this._windVec.x + backZ * flutter) * dtSq;
      p.y += vy + this._windVec.y * dtSq;
      p.z += vz + (this._windVec.z - backX * flutter) * dtSq;
    }

    const floorY = this.rig.root.position.y + 0.16;
    for (let iter = 0; iter < 4; iter += 1) {
      this._scarfPos[0].copy(this._anchorW);
      for (let i = 1; i < SCARF_NODES; i += 1) {
        const a = this._scarfPos[i - 1];
        const b = this._scarfPos[i];
        this._segDelta.subVectors(b, a);
        const len = this._segDelta.length();
        if (len > 1e-5) {
          const diff = (len - SCARF_SEG_LEN) / len;
          if (i === 1) {
            b.addScaledVector(this._segDelta, -diff);
          } else {
            a.addScaledVector(this._segDelta, diff * 0.35);
            b.addScaledVector(this._segDelta, -diff * 0.65);
          }
        }
        if (b.y < floorY) b.y = floorY;
      }
    }

    const rightX = Math.cos(this.rig.root.rotation.y);
    const rightZ = -Math.sin(this.rig.root.rotation.y);

    const posAttr = this.rig.scarfGeometry.attributes.position;
    for (let i = 0; i < SCARF_NODES; i += 1) {
      const curr = this._scarfPos[i];
      const next = this._scarfPos[Math.min(SCARF_NODES - 1, i + 1)];
      const prev = this._scarfPos[Math.max(0, i - 1)];
      this._scarfTan.subVectors(next, prev);
      if (this._scarfTan.lengthSq() < 1e-5) {
        this._scarfTan.set(0, -1, 0);
      } else {
        this._scarfTan.normalize();
      }

      this._scarfSide.set(rightX, 0, rightZ);
      const width = SCARF_HALF_WIDTH * (1.0 - (i / SCARF_NODES) * 0.28);
      const vi = i * 2;
      posAttr.setXYZ(
        vi,
        curr.x - this._scarfSide.x * width,
        curr.y,
        curr.z - this._scarfSide.z * width
      );
      posAttr.setXYZ(
        vi + 1,
        curr.x + this._scarfSide.x * width,
        curr.y,
        curr.z + this._scarfSide.z * width
      );
    }
    posAttr.needsUpdate = true;
    this.rig.scarfGeometry.computeVertexNormals();
  }
}
