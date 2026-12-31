import * as THREE from 'three';
import { ACTIONS } from '../core/constants.js';

export const JOINT_NAMES = [
  'pelvis',
  'spine',
  'chest',
  'head',
  'shoulderR',
  'forearmR',
  'handR',
  'weapon',
  'shoulderL',
  'forearmL',
  'thighL',
  'shinL',
  'thighR',
  'shinR',
];

export const LOWER_BODY_JOINTS = ['pelvis', 'thighL', 'shinL', 'thighR', 'shinR'];
export const UPPER_BODY_JOINTS = [
  'spine',
  'chest',
  'head',
  'shoulderR',
  'forearmR',
  'handR',
  'weapon',
  'shoulderL',
  'forearmL',
];

const _euler = new THREE.Euler(0, 0, 0, 'YXZ');

function q(rx = 0, ry = 0, rz = 0) {
  _euler.set(rx, ry, rz, 'YXZ');
  return new THREE.Quaternion().setFromEuler(_euler);
}

function makeFrame(t, pelvisY, rotMap = {}, ease = 'smooth') {
  const joints = {};
  for (const name of JOINT_NAMES) {
    const arr = rotMap[name];
    joints[name] = arr ? q(arr[0], arr[1], arr[2]) : new THREE.Quaternion();
  }
  return { t, pelvisY, ease, joints };
}

function applyEase(u, ease) {
  const x = Math.max(0, Math.min(1, u));
  if (ease === 'inCubic') return x * x * x;
  if (ease === 'outCubic') return 1 - Math.pow(1 - x, 3);
  if (ease === 'inOutQuad') return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
  if (ease === 'whip') {
    // Fast explosive acceleration with crisp settle
    return 1 - Math.pow(1 - x, 4);
  }
  if (ease === 'outBack') {
    const c1 = 1.55;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }
  return x * x * (3 - 2 * x);
}

// Coordinate & Rotation Convention:
// Local -Z = Front, +X = Right, +Y = Up.
// Torso lean forward: negative rx.
// Downward limb (-Y) swing forward (-Z): positive rx.
// Right arm (+X): +rz outward, -rz inward. Left arm (-X): -rz outward, +rz inward.
// Knee bend backward (+Z): negative rx. Elbow bend forward (-Z): positive rx.

const CHUDAN_IDLE_A = {
  pelvis: [0, -0.22, 0],
  spine: [-0.07, 0.14, 0],
  chest: [-0.05, 0.09, 0],
  head: [0.06, -0.05, 0],
  shoulderR: [0.36, 0.10, -0.10],
  forearmR: [0.96, 0.16, 0.04],
  handR: [0.04, 0, 0.04],
  weapon: [0.60, 0, 0.06],
  shoulderL: [0.42, -0.14, 0.18],
  forearmL: [0.92, -0.14, 0],
  thighL: [0.17, 0.08, -0.04],
  shinL: [-0.25, 0, 0],
  thighR: [-0.15, -0.08, 0.04],
  shinR: [-0.21, 0, 0],
};

export const POSE_CLIPS = {
  [ACTIONS.IDLE]: {
    twoHandGrip: true,
    transitionTime: 0.095,
    keyframes: [
      makeFrame(0.0, 0.91, CHUDAN_IDLE_A),
      makeFrame(0.5, 0.926, {
        ...CHUDAN_IDLE_A,
        spine: [-0.04, 0.14, 0],
        chest: [-0.03, 0.09, 0],
        shoulderR: [0.39, 0.10, -0.10],
        forearmR: [0.98, 0.16, 0.04],
        weapon: [0.63, 0, 0.06],
        thighL: [0.14, 0.08, -0.04],
        shinL: [-0.21, 0, 0],
        thighR: [-0.12, -0.08, 0.04],
        shinR: [-0.18, 0, 0],
      }),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  [ACTIONS.CROUCH]: {
    twoHandGrip: false,
    transitionTime: 0.09,
    keyframes: [
      makeFrame(0.0, 0.56, {
        pelvis: [-0.14, -0.18, 0],
        spine: [-0.34, 0.12, 0],
        chest: [-0.20, 0.08, 0],
        head: [0.44, -0.06, 0],
        shoulderR: [-0.36, -0.10, 0.14],
        forearmR: [0.58, 0, 0],
        handR: [-0.12, 0, 0],
        weapon: [-0.45, 0.15, 0.05],
        shoulderL: [0.48, 0.12, -0.12],
        forearmL: [1.05, 0, 0],
        thighL: [1.02, 0.10, -0.08],
        shinL: [-1.42, 0, 0],
        thighR: [0.42, -0.10, 0.08],
        shinR: [-1.16, 0, 0],
      }),
    ],
  },

  [ACTIONS.JUMP]: {
    twoHandGrip: false,
    transitionTime: 0.065,
    keyframes: [
      makeFrame(0.0, 0.96, {
        pelvis: [-0.10, 0, 0],
        spine: [-0.18, 0, 0],
        chest: [-0.10, 0, 0],
        head: [0.14, 0, 0],
        shoulderR: [-0.40, -0.10, 0.22],
        forearmR: [0.72, 0, 0],
        weapon: [-0.30, 0, 0],
        shoulderL: [0.45, 0.12, -0.22],
        forearmL: [1.05, 0, 0],
        thighL: [0.85, 0, -0.05],
        shinL: [-1.25, 0, 0],
        thighR: [0.35, 0, 0.05],
        shinR: [-0.95, 0, 0],
      }),
    ],
  },

  [ACTIONS.FALL]: {
    twoHandGrip: false,
    transitionTime: 0.085,
    keyframes: [
      makeFrame(0.0, 0.91, {
        pelvis: [-0.08, 0, 0],
        spine: [-0.16, 0, 0],
        chest: [-0.08, 0, 0],
        head: [0.20, 0, 0],
        shoulderR: [-0.32, -0.12, 0.28],
        forearmR: [0.58, 0, 0],
        weapon: [-0.24, 0, 0],
        shoulderL: [0.36, 0.10, -0.28],
        forearmL: [0.88, 0, 0],
        thighL: [0.50, 0, -0.06],
        shinL: [-0.88, 0, 0],
        thighR: [-0.10, 0, 0.06],
        shinR: [-0.45, 0, 0],
      }),
    ],
  },

  [ACTIONS.DODGE]: {
    twoHandGrip: false,
    transitionTime: 0.042,
    keyframes: [
      makeFrame(0.0, 0.72, {
        pelvis: [-0.22, -0.26, 0],
        spine: [-0.42, 0.20, 0],
        chest: [-0.26, 0.14, 0],
        head: [0.52, -0.08, 0],
        shoulderR: [-0.66, -0.14, 0.18],
        forearmR: [0.56, 0, 0],
        handR: [-0.18, 0, 0],
        weapon: [-0.52, 0, 0],
        shoulderL: [0.74, 0.18, -0.16],
        forearmL: [1.18, 0, 0],
        thighL: [0.94, 0, -0.06],
        shinL: [-1.18, 0, 0],
        thighR: [-0.68, 0, 0.06],
        shinR: [-0.55, 0, 0],
      }, 'whip'),
      makeFrame(0.55, 0.80, {
        pelvis: [-0.14, -0.18, 0],
        spine: [-0.26, 0.12, 0],
        chest: [-0.14, 0.10, 0],
        head: [0.30, -0.04, 0],
        shoulderR: [-0.22, -0.06, 0.10],
        forearmR: [0.74, 0.08, 0],
        weapon: [-0.10, 0, 0],
        shoulderL: [0.52, 0.04, -0.04],
        forearmL: [1.02, 0, 0],
        thighL: [0.54, 0, -0.05],
        shinL: [-0.68, 0, 0],
        thighR: [-0.34, 0, 0.05],
        shinR: [-0.38, 0, 0],
      }),
      makeFrame(1.0, 0.90, CHUDAN_IDLE_A),
    ],
  },

  // Dynamic poised diagonal guard with living combat breathing sway (3 keyframes looping)
  [ACTIONS.GUARD]: {
    twoHandGrip: true,
    transitionTime: 0.030, // Instantaneous 2-frame deflect raise snap!
    keyframes: [
      makeFrame(0.0, 0.85, {
        pelvis: [-0.04, -0.26, 0],
        spine: [-0.14, 0.22, 0],
        chest: [-0.09, 0.16, 0],
        head: [0.16, -0.18, 0],
        shoulderR: [0.88, 0.30, -0.26],
        forearmR: [1.14, 0.24, -0.08],
        handR: [0.12, 0.08, 0.18],
        weapon: [0.34, 0.18, 0.92],
        shoulderL: [0.80, -0.22, 0.26],
        forearmL: [1.12, -0.18, 0],
        thighL: [0.32, 0.10, -0.06],
        shinL: [-0.48, 0, 0],
        thighR: [-0.24, -0.10, 0.06],
        shinR: [-0.36, 0, 0],
      }),
      makeFrame(0.5, 0.865, {
        pelvis: [-0.02, -0.24, 0],
        spine: [-0.11, 0.20, 0],
        chest: [-0.07, 0.15, 0],
        head: [0.14, -0.17, 0],
        shoulderR: [0.92, 0.28, -0.24],
        forearmR: [1.17, 0.22, -0.06],
        handR: [0.15, 0.06, 0.20],
        weapon: [0.37, 0.16, 0.88],
        shoulderL: [0.82, -0.20, 0.24],
        forearmL: [1.14, -0.18, 0],
        thighL: [0.29, 0.10, -0.06],
        shinL: [-0.44, 0, 0],
        thighR: [-0.22, -0.10, 0.06],
        shinR: [-0.33, 0, 0],
      }),
      makeFrame(1.0, 0.85, {
        pelvis: [-0.04, -0.26, 0],
        spine: [-0.14, 0.22, 0],
        chest: [-0.09, 0.16, 0],
        head: [0.16, -0.18, 0],
        shoulderR: [0.88, 0.30, -0.26],
        forearmR: [1.14, 0.24, -0.08],
        handR: [0.12, 0.08, 0.18],
        weapon: [0.34, 0.18, 0.92],
        shoulderL: [0.80, -0.22, 0.26],
        forearmL: [1.12, -0.18, 0],
        thighL: [0.32, 0.10, -0.06],
        shinL: [-0.48, 0, 0],
        thighR: [-0.24, -0.10, 0.06],
        shinR: [-0.36, 0, 0],
      }),
    ],
  },

  // Light Slash 1 (5 dense keyframes): Kesa-giri diagonal right->left cut with hip->spine->wrist whip!
  [ACTIONS.ATTACK_1]: {
    twoHandGrip: true,
    transitionTime: 0.048,
    keyframes: [
      // 1. Coil / Anticipation: hips & shoulders wind right, wrist cocked back
      makeFrame(0.0, 0.85, {
        pelvis: [-0.04, -0.48, 0],
        spine: [-0.08, -0.34, 0],
        chest: [-0.06, -0.28, 0],
        head: [0.10, 0.58, 0],
        shoulderR: [1.56, -0.48, 0.30],
        forearmR: [1.02, 0.08, 0],
        handR: [-0.34, -0.12, -0.24],
        weapon: [-0.30, 0, -0.32],
        thighL: [0.30, 0.08, -0.05],
        shinL: [-0.46, 0, 0],
        thighR: [-0.26, -0.12, 0.05],
        shinR: [-0.36, 0, 0],
      }, 'inCubic'),
      // 2. Hip Drive: pelvis & spine snap left FIRST while arm/wrist lag for whip tension
      makeFrame(0.24, 0.81, {
        pelvis: [-0.08, 0.18, 0],
        spine: [-0.18, 0.12, 0],
        chest: [-0.12, -0.12, 0],
        head: [0.16, -0.18, 0],
        shoulderR: [1.38, -0.18, 0.20],
        forearmR: [0.76, 0.16, 0],
        handR: [-0.46, -0.10, -0.18], // Maximum wrist lag right before snap!
        weapon: [-0.12, 0.08, -0.12],
        thighL: [0.02, 0.04, -0.05],
        shinL: [-0.34, 0, 0],
        thighR: [0.22, -0.08, 0.05],
        shinR: [-0.44, 0, 0],
      }, 'whip'),
      // 3. Peak Impact Cut: forearm & wrist whip explosively across left hip!
      makeFrame(0.42, 0.78, {
        pelvis: [-0.10, 0.56, 0],
        spine: [-0.24, 0.44, 0],
        chest: [-0.18, 0.38, 0],
        head: [0.24, -0.70, 0],
        shoulderR: [0.64, 0.84, -0.44],
        forearmR: [0.22, 0.24, 0],
        handR: [0.42, 0.16, 0.28], // Explosive wrist whip past neutral!
        weapon: [1.02, 0.22, 0.68],
        thighL: [-0.26, 0, -0.05],
        shinL: [-0.30, 0, 0],
        thighR: [0.54, -0.08, 0.05],
        shinR: [-0.62, 0, 0],
      }, 'outBack'),
      // 4. Follow-Through Settle: absorb cut weight low on front leg
      makeFrame(0.64, 0.82, {
        pelvis: [-0.06, 0.46, 0],
        spine: [-0.18, 0.34, 0],
        chest: [-0.12, 0.26, 0],
        head: [0.16, -0.52, 0],
        shoulderR: [0.46, 0.66, -0.34],
        forearmR: [0.44, 0.22, 0],
        handR: [0.24, 0.10, 0.18],
        weapon: [0.84, 0.16, 0.52],
        thighL: [-0.14, 0, -0.05],
        shinL: [-0.26, 0, 0],
        thighR: [0.36, -0.06, 0.05],
        shinR: [-0.46, 0, 0],
      }),
      // 5. Zanshin Return to Chudan
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  // Light Slash 2 (5 dense keyframes): Fluid reverse left->right rising slash (Gyaku-kesa)
  [ACTIONS.ATTACK_2]: {
    twoHandGrip: true,
    transitionTime: 0.048,
    keyframes: [
      // 1. Deep Low Left Coil (flows right out of Slash 1 follow-through!)
      makeFrame(0.0, 0.80, {
        pelvis: [-0.06, 0.58, 0],
        spine: [-0.20, 0.44, 0],
        chest: [-0.14, 0.36, 0],
        head: [0.20, -0.72, 0],
        shoulderR: [0.30, 0.88, -0.48],
        forearmR: [0.64, 0.16, 0],
        handR: [-0.28, 0.12, 0.26],
        weapon: [0.76, 0.20, 0.80],
        thighL: [0.46, 0.08, -0.05],
        shinL: [-0.58, 0, 0],
        thighR: [-0.24, -0.08, 0.05],
        shinR: [-0.34, 0, 0],
      }, 'inCubic'),
      // 2. Hip Uncoil Right (torso drives ahead of blade)
      makeFrame(0.24, 0.84, {
        pelvis: [-0.02, -0.14, 0],
        spine: [-0.14, -0.08, 0],
        chest: [-0.08, 0.14, 0],
        head: [0.12, 0.10, 0],
        shoulderR: [0.62, 0.26, -0.14],
        forearmR: [0.48, 0.04, 0],
        handR: [-0.42, 0.06, 0.16], // Wrist lag
        weapon: [0.62, 0.06, 0.32],
        thighL: [0.12, 0.06, -0.05],
        shinL: [-0.34, 0, 0],
        thighR: [0.16, -0.08, 0.05],
        shinR: [-0.40, 0, 0],
      }, 'whip'),
      // 3. Peak Rising Diagonal Cut!
      makeFrame(0.42, 0.90, {
        pelvis: [0.05, -0.58, 0],
        spine: [-0.06, -0.46, 0],
        chest: [-0.02, -0.36, 0],
        head: [0.06, 0.70, 0],
        shoulderR: [1.54, -0.62, 0.48],
        forearmR: [0.22, -0.12, 0],
        handR: [0.38, -0.18, -0.32], // Crisp upward wrist flick!
        weapon: [0.58, -0.24, -0.68],
        thighL: [-0.24, 0.08, -0.05],
        shinL: [-0.26, 0, 0],
        thighR: [0.50, -0.10, 0.05],
        shinR: [-0.54, 0, 0],
      }, 'outBack'),
      // 4. High Right Follow-Through
      makeFrame(0.66, 0.91, {
        pelvis: [0.02, -0.42, 0],
        spine: [-0.06, -0.28, 0],
        chest: [-0.04, -0.22, 0],
        head: [0.06, 0.44, 0],
        shoulderR: [1.14, -0.38, 0.28],
        forearmR: [0.56, -0.02, 0],
        handR: [0.16, -0.08, -0.16],
        weapon: [0.46, -0.12, -0.36],
        thighL: [-0.06, 0.06, -0.04],
        shinL: [-0.24, 0, 0],
        thighR: [0.26, -0.08, 0.04],
        shinR: [-0.34, 0, 0],
      }),
      // 5. Return to Chudan
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  // Light Slash 3 (6 dense keyframes): Weighty stepping overhead Jodan cleave finisher
  [ACTIONS.ATTACK_3]: {
    twoHandGrip: true,
    transitionTime: 0.052,
    keyframes: [
      // 1. Rising Gather
      makeFrame(0.0, 0.92, {
        pelvis: [0.06, -0.34, 0],
        spine: [0.10, -0.22, 0],
        chest: [0.12, -0.18, 0],
        head: [-0.10, 0.34, 0],
        shoulderR: [2.05, -0.20, 0.16],
        forearmR: [0.84, 0.12, 0],
        handR: [-0.28, 0, -0.08],
        weapon: [-0.26, 0, -0.08],
        thighL: [0.28, 0.08, -0.04],
        shinL: [-0.42, 0, 0],
        thighR: [-0.26, -0.08, 0.04],
        shinR: [-0.36, 0, 0],
      }, 'inCubic'),
      // 2. High Overhead Apex Hold (maximum potential energy!)
      makeFrame(0.22, 0.97, {
        pelvis: [0.12, -0.44, 0],
        spine: [0.20, -0.28, 0],
        chest: [0.22, -0.20, 0],
        head: [-0.20, 0.42, 0],
        shoulderR: [2.58, -0.16, 0.14],
        forearmR: [0.78, 0.14, 0],
        handR: [-0.48, 0, -0.10], // Cocked far back overhead
        weapon: [-0.48, 0, -0.08],
        thighL: [0.42, 0.08, -0.04],
        shinL: [-0.54, 0, 0],
        thighR: [-0.36, -0.08, 0.04],
        shinR: [-0.44, 0, 0],
      }, 'inCubic'),
      // 3. Downward Torso Dive (hips & chest drop first, blade trails high)
      makeFrame(0.35, 0.84, {
        pelvis: [-0.08, 0.10, 0],
        spine: [-0.20, 0.12, 0],
        chest: [-0.14, 0.06, 0],
        head: [0.22, -0.12, 0],
        shoulderR: [1.62, 0.12, -0.04],
        forearmR: [0.42, 0.12, 0],
        handR: [-0.44, 0, 0.06],
        weapon: [0.18, 0, 0.12],
        thighL: [-0.08, 0, -0.05],
        shinL: [-0.32, 0, 0],
        thighR: [0.42, -0.06, 0.05],
        shinR: [-0.56, 0, 0],
      }, 'whip'),
      // 4. Crushing Impact Cleave!
      makeFrame(0.47, 0.72, {
        pelvis: [-0.18, 0.46, 0],
        spine: [-0.38, 0.36, 0],
        chest: [-0.28, 0.28, 0],
        head: [0.48, -0.56, 0],
        shoulderR: [0.36, 0.42, -0.28],
        forearmR: [0.12, 0.10, 0],
        handR: [0.54, 0.12, 0.22], // Whipping downward snap!
        weapon: [1.30, 0.08, 0.28],
        thighL: [-0.38, 0, -0.05],
        shinL: [-0.42, 0, 0],
        thighR: [0.74, -0.08, 0.05],
        shinR: [-0.88, 0, 0],
      }, 'outBack'),
      // 5. Low Recovery Hold (sells heavy finisher weight)
      makeFrame(0.70, 0.78, {
        pelvis: [-0.12, 0.32, 0],
        spine: [-0.26, 0.24, 0],
        chest: [-0.18, 0.18, 0],
        head: [0.32, -0.36, 0],
        shoulderR: [0.38, 0.28, -0.20],
        forearmR: [0.42, 0.14, 0],
        handR: [0.22, 0.06, 0.12],
        weapon: [0.92, 0.04, 0.18],
        thighL: [-0.18, 0, -0.05],
        shinL: [-0.34, 0, 0],
        thighR: [0.48, -0.06, 0.05],
        shinR: [-0.62, 0, 0],
      }),
      // 6. Rise to Chudan
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  // Charged Thrust (6 dense keyframes): Low coil -> explosive full-extension lunge -> crisp pull-back
  [ACTIONS.CHARGED_THRUST]: {
    twoHandGrip: true,
    transitionTime: 0.055,
    keyframes: [
      makeFrame(0.0, 0.80, {
        pelvis: [-0.08, -0.48, 0],
        spine: [-0.18, -0.32, 0],
        chest: [-0.12, -0.22, 0],
        head: [0.20, 0.56, 0],
        shoulderR: [-0.16, -0.20, 0.14],
        forearmR: [1.32, 0.10, 0],
        handR: [-0.16, 0, -0.06],
        weapon: [0.56, 0, -0.04],
        thighL: [0.48, 0.10, -0.06],
        shinL: [-0.68, 0, 0],
        thighR: [-0.32, -0.12, 0.06],
        shinR: [-0.48, 0, 0],
      }, 'inCubic'),
      // Deep taut tension hold right before launch
      makeFrame(0.32, 0.72, {
        pelvis: [-0.14, -0.66, 0],
        spine: [-0.26, -0.44, 0],
        chest: [-0.18, -0.28, 0],
        head: [0.28, 0.76, 0],
        shoulderR: [-0.38, -0.28, 0.18],
        forearmR: [1.56, 0.08, 0],
        handR: [-0.26, 0, -0.06],
        weapon: [0.74, 0, 0],
        thighL: [0.66, 0.12, -0.06],
        shinL: [-0.92, 0, 0],
        thighR: [-0.46, -0.14, 0.06],
        shinR: [-0.64, 0, 0],
      }, 'whip'),
      // Explosive Spear Lunge Extension!
      makeFrame(0.45, 0.74, {
        pelvis: [-0.16, 0.26, 0],
        spine: [-0.34, 0.20, 0],
        chest: [-0.24, 0.14, 0],
        head: [0.42, -0.32, 0],
        shoulderR: [1.52, 0.12, -0.06],
        forearmR: [0.02, 0, 0],
        handR: [0.22, 0, 0], // Straight spear-line wrist lock!
        weapon: [1.52, 0, 0],
        thighL: [-0.62, 0, -0.04],
        shinL: [-0.34, 0, 0],
        thighR: [0.82, -0.08, 0.05],
        shinR: [-0.92, 0, 0],
      }, 'outBack'),
      // Brief Impale Hold
      makeFrame(0.58, 0.76, {
        pelvis: [-0.14, 0.22, 0],
        spine: [-0.30, 0.16, 0],
        chest: [-0.20, 0.12, 0],
        head: [0.36, -0.26, 0],
        shoulderR: [1.42, 0.10, -0.06],
        forearmR: [0.12, 0, 0],
        handR: [0.16, 0, 0],
        weapon: [1.42, 0, 0],
        thighL: [-0.50, 0, -0.04],
        shinL: [-0.34, 0, 0],
        thighR: [0.70, -0.08, 0.05],
        shinR: [-0.82, 0, 0],
      }),
      // Crisp Pull-Back Chamber
      makeFrame(0.76, 0.86, {
        pelvis: [-0.04, -0.10, 0],
        spine: [-0.12, 0.06, 0],
        chest: [-0.08, 0.06, 0],
        head: [0.12, -0.06, 0],
        shoulderR: [0.64, 0.08, -0.08],
        forearmR: [0.88, 0.14, 0],
        handR: [0.06, 0, 0.04],
        weapon: [0.78, 0, 0.04],
        thighL: [-0.08, 0.04, -0.04],
        shinL: [-0.24, 0, 0],
        thighR: [0.22, -0.06, 0.04],
        shinR: [-0.36, 0, 0],
      }),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  // Enemy Standard Attacks (5-6 dense keyframes w/ crisp telegraph -> whip strike)
  [ACTIONS.ENEMY_SLASH_1]: {
    twoHandGrip: true,
    transitionTime: 0.055,
    keyframes: [
      makeFrame(0.0, 0.86, {
        pelvis: [-0.02, -0.50, 0],
        spine: [-0.08, -0.34, 0],
        chest: [-0.06, -0.26, 0],
        head: [0.10, 0.60, 0],
        shoulderR: [1.62, -0.44, 0.30],
        forearmR: [0.94, 0.10, 0],
        handR: [-0.32, -0.10, -0.22],
        weapon: [-0.30, 0, -0.30],
        thighL: [0.30, 0.08, -0.05],
        shinL: [-0.44, 0, 0],
        thighR: [-0.28, -0.12, 0.05],
        shinR: [-0.36, 0, 0],
      }, 'inCubic'),
      makeFrame(0.32, 0.84, {
        pelvis: [-0.04, -0.60, 0],
        spine: [-0.08, -0.42, 0],
        chest: [-0.06, -0.32, 0],
        head: [0.10, 0.70, 0],
        shoulderR: [1.80, -0.50, 0.36],
        forearmR: [0.98, 0.10, 0],
        handR: [-0.46, -0.12, -0.26],
        weapon: [-0.36, 0, -0.36],
        thighL: [0.34, 0.08, -0.05],
        shinL: [-0.48, 0, 0],
        thighR: [-0.32, -0.12, 0.05],
        shinR: [-0.40, 0, 0],
      }, 'whip'),
      makeFrame(0.45, 0.80, {
        pelvis: [-0.08, 0.24, 0],
        spine: [-0.20, 0.18, 0],
        chest: [-0.14, -0.06, 0],
        head: [0.18, -0.24, 0],
        shoulderR: [1.26, 0.06, 0.10],
        forearmR: [0.62, 0.18, 0],
        handR: [-0.36, 0, -0.10],
        weapon: [0.14, 0.12, 0.06],
        thighL: [-0.04, 0, -0.05],
        shinL: [-0.34, 0, 0],
        thighR: [0.28, -0.08, 0.05],
        shinR: [-0.48, 0, 0],
      }, 'whip'),
      makeFrame(0.55, 0.78, {
        pelvis: [-0.10, 0.56, 0],
        spine: [-0.24, 0.46, 0],
        chest: [-0.18, 0.38, 0],
        head: [0.24, -0.70, 0],
        shoulderR: [0.64, 0.84, -0.44],
        forearmR: [0.22, 0.24, 0],
        handR: [0.44, 0.16, 0.28],
        weapon: [1.02, 0.20, 0.70],
        thighL: [-0.26, 0, -0.05],
        shinL: [-0.30, 0, 0],
        thighR: [0.54, -0.08, 0.05],
        shinR: [-0.60, 0, 0],
      }, 'outBack'),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  [ACTIONS.ENEMY_SLASH_2]: {
    twoHandGrip: true,
    transitionTime: 0.052,
    keyframes: [
      makeFrame(0.0, 0.82, {
        pelvis: [-0.06, 0.58, 0],
        spine: [-0.18, 0.44, 0],
        chest: [-0.14, 0.36, 0],
        head: [0.18, -0.70, 0],
        shoulderR: [0.30, 0.86, -0.48],
        forearmR: [0.64, 0.14, 0],
        handR: [-0.26, 0.10, 0.24],
        weapon: [0.76, 0.18, 0.78],
        thighL: [0.44, 0.08, -0.05],
        shinL: [-0.54, 0, 0],
        thighR: [-0.24, -0.08, 0.05],
        shinR: [-0.34, 0, 0],
      }, 'inCubic'),
      makeFrame(0.30, 0.81, {
        pelvis: [-0.06, 0.64, 0],
        spine: [-0.18, 0.48, 0],
        chest: [-0.14, 0.40, 0],
        head: [0.18, -0.76, 0],
        shoulderR: [0.24, 0.94, -0.52],
        forearmR: [0.68, 0.16, 0],
        handR: [-0.38, 0.14, 0.28],
        weapon: [0.84, 0.22, 0.84],
        thighL: [0.48, 0.08, -0.05],
        shinL: [-0.58, 0, 0],
        thighR: [-0.26, -0.08, 0.05],
        shinR: [-0.36, 0, 0],
      }, 'whip'),
      makeFrame(0.49, 0.89, {
        pelvis: [0.05, -0.58, 0],
        spine: [-0.06, -0.46, 0],
        chest: [-0.02, -0.36, 0],
        head: [0.06, 0.68, 0],
        shoulderR: [1.50, -0.60, 0.48],
        forearmR: [0.22, -0.12, 0],
        handR: [0.38, -0.16, -0.30],
        weapon: [0.58, -0.24, -0.68],
        thighL: [-0.24, 0.08, -0.05],
        shinL: [-0.26, 0, 0],
        thighR: [0.50, -0.10, 0.05],
        shinR: [-0.54, 0, 0],
      }, 'outBack'),
      makeFrame(0.72, 0.90, {
        pelvis: [0.02, -0.34, 0],
        spine: [-0.06, -0.20, 0],
        chest: [-0.04, -0.14, 0],
        head: [0.06, 0.30, 0],
        shoulderR: [0.92, -0.26, 0.18],
        forearmR: [0.68, 0.04, 0],
        handR: [0.12, -0.06, -0.10],
        weapon: [0.50, -0.08, -0.22],
        thighL: [0.04, 0.06, -0.04],
        shinL: [-0.24, 0, 0],
        thighR: [0.16, -0.08, 0.04],
        shinR: [-0.28, 0, 0],
      }),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  [ACTIONS.ENEMY_OVERHEAD]: {
    twoHandGrip: true,
    transitionTime: 0.06,
    keyframes: [
      makeFrame(0.0, 0.94, {
        pelvis: [0.08, -0.22, 0],
        spine: [0.16, -0.14, 0],
        chest: [0.16, -0.10, 0],
        head: [-0.16, 0.22, 0],
        shoulderR: [2.42, -0.10, 0.10],
        forearmR: [0.78, 0.12, 0],
        handR: [-0.36, 0, 0],
        weapon: [-0.42, 0, 0],
        thighL: [0.30, 0.06, -0.04],
        shinL: [-0.42, 0, 0],
        thighR: [-0.26, -0.06, 0.04],
        shinR: [-0.34, 0, 0],
      }, 'inCubic'),
      makeFrame(0.38, 0.98, {
        pelvis: [0.14, -0.26, 0],
        spine: [0.24, -0.14, 0],
        chest: [0.22, -0.10, 0],
        head: [-0.22, 0.24, 0],
        shoulderR: [2.66, -0.08, 0.08],
        forearmR: [0.84, 0.12, 0],
        handR: [-0.52, 0, 0],
        weapon: [-0.52, 0, 0],
        thighL: [0.34, 0.06, -0.04],
        shinL: [-0.46, 0, 0],
        thighR: [-0.30, -0.06, 0.04],
        shinR: [-0.38, 0, 0],
      }, 'whip'),
      makeFrame(0.47, 0.82, {
        pelvis: [-0.08, 0.10, 0],
        spine: [-0.22, 0.08, 0],
        chest: [-0.16, 0.06, 0],
        head: [0.24, -0.12, 0],
        shoulderR: [1.56, 0.08, -0.04],
        forearmR: [0.38, 0.08, 0],
        handR: [-0.40, 0, 0],
        weapon: [0.24, 0, 0.06],
        thighL: [-0.10, 0, -0.05],
        shinL: [-0.34, 0, 0],
        thighR: [0.44, -0.06, 0.05],
        shinR: [-0.58, 0, 0],
      }, 'whip'),
      makeFrame(0.55, 0.70, {
        pelvis: [-0.18, 0.26, 0],
        spine: [-0.38, 0.20, 0],
        chest: [-0.30, 0.14, 0],
        head: [0.48, -0.30, 0],
        shoulderR: [0.34, 0.18, -0.14],
        forearmR: [0.10, 0.08, 0],
        handR: [0.56, 0, 0.10],
        weapon: [1.38, 0, 0.10],
        thighL: [-0.38, 0, -0.05],
        shinL: [-0.42, 0, 0],
        thighR: [0.76, -0.06, 0.05],
        shinR: [-0.88, 0, 0],
      }, 'outBack'),
      makeFrame(0.75, 0.78, {
        pelvis: [-0.10, 0.14, 0],
        spine: [-0.22, 0.12, 0],
        chest: [-0.16, 0.08, 0],
        head: [0.28, -0.16, 0],
        shoulderR: [0.42, 0.12, -0.10],
        forearmR: [0.46, 0.12, 0],
        handR: [0.20, 0, 0.06],
        weapon: [0.92, 0, 0.08],
        thighL: [-0.14, 0, -0.04],
        shinL: [-0.30, 0, 0],
        thighR: [0.42, -0.06, 0.04],
        shinR: [-0.54, 0, 0],
      }),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  // Perilous Thrust (6 dense keyframes)
  [ACTIONS.PERILOUS_THRUST]: {
    twoHandGrip: true,
    transitionTime: 0.055,
    keyframes: [
      makeFrame(0.0, 0.74, {
        pelvis: [-0.10, -0.66, 0],
        spine: [-0.22, -0.40, 0],
        chest: [-0.16, -0.26, 0],
        head: [0.26, 0.76, 0],
        shoulderR: [-0.30, -0.26, 0.18],
        forearmR: [1.44, 0.08, 0],
        handR: [-0.20, 0, 0],
        weapon: [0.64, 0, 0],
        thighL: [0.60, 0.12, -0.06],
        shinL: [-0.86, 0, 0],
        thighR: [-0.40, -0.14, 0.06],
        shinR: [-0.56, 0, 0],
      }, 'smooth'),
      makeFrame(0.47, 0.67, {
        pelvis: [-0.14, -0.76, 0],
        spine: [-0.28, -0.48, 0],
        chest: [-0.18, -0.30, 0],
        head: [0.30, 0.86, 0],
        shoulderR: [-0.42, -0.30, 0.20],
        forearmR: [1.58, 0.08, 0],
        handR: [-0.28, 0, 0],
        weapon: [0.76, 0, 0],
        thighL: [0.70, 0.12, -0.06],
        shinL: [-0.96, 0, 0],
        thighR: [-0.48, -0.14, 0.06],
        shinR: [-0.66, 0, 0],
      }, 'whip'),
      makeFrame(0.58, 0.73, {
        pelvis: [-0.16, 0.26, 0],
        spine: [-0.36, 0.22, 0],
        chest: [-0.24, 0.14, 0],
        head: [0.42, -0.32, 0],
        shoulderR: [1.52, 0.12, -0.06],
        forearmR: [0.02, 0, 0],
        handR: [0.24, 0, 0],
        weapon: [1.54, 0, 0],
        thighL: [-0.60, 0, -0.04],
        shinL: [-0.34, 0, 0],
        thighR: [0.82, -0.08, 0.05],
        shinR: [-0.92, 0, 0],
      }, 'outBack'),
      makeFrame(0.70, 0.76, {
        pelvis: [-0.12, 0.20, 0],
        spine: [-0.28, 0.16, 0],
        chest: [-0.18, 0.12, 0],
        head: [0.34, -0.24, 0],
        shoulderR: [1.38, 0.10, -0.06],
        forearmR: [0.16, 0, 0],
        handR: [0.16, 0, 0],
        weapon: [1.40, 0, 0],
        thighL: [-0.46, 0, -0.04],
        shinL: [-0.34, 0, 0],
        thighR: [0.68, -0.08, 0.05],
        shinR: [-0.80, 0, 0],
      }),
      makeFrame(0.84, 0.86, {
        ...CHUDAN_IDLE_A,
        pelvis: [-0.04, -0.10, 0],
        shoulderR: [0.66, 0.08, -0.08],
      }),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  // Perilous Sweep (6 dense keyframes)
  [ACTIONS.PERILOUS_SWEEP]: {
    twoHandGrip: true,
    transitionTime: 0.055,
    keyframes: [
      makeFrame(0.0, 0.54, {
        pelvis: [-0.18, 0.84, 0],
        spine: [-0.36, 0.52, 0],
        chest: [-0.26, 0.42, 0],
        head: [0.46, -0.94, 0],
        shoulderR: [0.36, 0.92, -0.58],
        forearmR: [0.52, 0.12, 0],
        handR: [-0.24, 0.16, 0.28],
        weapon: [1.10, 0.35, 1.32],
        thighL: [1.08, 0.14, -0.10],
        shinL: [-1.46, 0, 0],
        thighR: [0.56, -0.14, 0.10],
        shinR: [-1.24, 0, 0],
      }, 'smooth'),
      makeFrame(0.47, 0.49, {
        pelvis: [-0.24, 0.98, 0],
        spine: [-0.42, 0.60, 0],
        chest: [-0.28, 0.48, 0],
        head: [0.52, -1.08, 0],
        shoulderR: [0.30, 1.00, -0.66],
        forearmR: [0.48, 0.12, 0],
        handR: [-0.36, 0.20, 0.34],
        weapon: [1.18, 0.40, 1.40],
        thighL: [1.16, 0.14, -0.10],
        shinL: [-1.54, 0, 0],
        thighR: [0.62, -0.14, 0.10],
        shinR: [-1.32, 0, 0],
      }, 'whip'),
      makeFrame(0.55, 0.54, {
        pelvis: [-0.18, -0.12, 0],
        spine: [-0.34, -0.06, 0],
        chest: [-0.24, 0.08, 0],
        head: [0.40, 0.08, 0],
        shoulderR: [0.56, 0.04, 0.06],
        forearmR: [0.22, -0.04, 0],
        handR: [0.16, 0, -0.10],
        weapon: [1.34, 0, 0.05],
        thighL: [0.88, 0.12, -0.10],
        shinL: [-1.34, 0, 0],
        thighR: [0.76, -0.12, 0.10],
        shinR: [-1.28, 0, 0],
      }, 'whip'),
      makeFrame(0.63, 0.58, {
        pelvis: [-0.14, -0.96, 0],
        spine: [-0.28, -0.60, 0],
        chest: [-0.20, -0.46, 0],
        head: [0.34, 1.06, 0],
        shoulderR: [0.64, -0.86, 0.68],
        forearmR: [0.16, -0.16, 0],
        handR: [0.34, -0.22, -0.34],
        weapon: [1.28, -0.32, -1.32],
        thighL: [0.64, 0.12, -0.10],
        shinL: [-1.18, 0, 0],
        thighR: [0.94, -0.12, 0.10],
        shinR: [-1.34, 0, 0],
      }, 'outBack'),
      makeFrame(0.80, 0.76, {
        ...CHUDAN_IDLE_A,
        pelvis: [-0.08, -0.52, 0],
        spine: [-0.16, -0.24, 0],
      }),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  // Stealth Backstab Execution (6 dense keyframes): close-in -> deep back pierce -> pull-out -> chiburi flick!
  [ACTIONS.STEALTH_DEATHBLOW]: {
    twoHandGrip: true,
    transitionTime: 0.04,
    keyframes: [
      makeFrame(0.0, 0.66, {
        pelvis: [-0.14, -0.46, 0],
        spine: [-0.30, -0.26, 0],
        chest: [-0.20, -0.18, 0],
        head: [0.34, 0.48, 0],
        shoulderR: [-0.24, -0.22, 0.16],
        forearmR: [1.46, 0.10, 0],
        handR: [-0.24, 0, 0],
        weapon: [0.68, 0, 0],
        thighL: [0.76, 0.08, -0.06],
        shinL: [-1.08, 0, 0],
        thighR: [-0.22, -0.08, 0.06],
        shinR: [-0.68, 0, 0],
      }, 'whip'),
      makeFrame(0.22, 0.74, {
        pelvis: [-0.14, 0.28, 0],
        spine: [-0.34, 0.24, 0],
        chest: [-0.22, 0.16, 0],
        head: [0.38, -0.34, 0],
        shoulderR: [1.54, 0.16, -0.08],
        forearmR: [0.04, 0, 0],
        handR: [0.26, 0, 0],
        weapon: [1.54, 0, 0],
        thighL: [-0.54, 0, -0.05],
        shinL: [-0.38, 0, 0],
        thighR: [0.78, -0.08, 0.05],
        shinR: [-0.90, 0, 0],
      }, 'outBack'),
      // Dramatic impale twist
      makeFrame(0.46, 0.76, {
        pelvis: [-0.12, 0.36, 0],
        spine: [-0.28, 0.30, 0],
        chest: [-0.18, 0.22, 0],
        head: [0.32, -0.40, 0],
        shoulderR: [1.42, 0.26, -0.14],
        forearmR: [0.14, 0.12, 0],
        handR: [0.20, 0.28, 0.22],
        weapon: [1.42, 0.24, 0.24],
        thighL: [-0.46, 0, -0.05],
        shinL: [-0.34, 0, 0],
        thighR: [0.70, -0.08, 0.05],
        shinR: [-0.82, 0, 0],
      }, 'whip'),
      // Clean rip-out & chiburi blood flick to right!
      makeFrame(0.68, 0.88, {
        pelvis: [0.04, -0.48, 0],
        spine: [-0.06, -0.32, 0],
        chest: [-0.04, -0.24, 0],
        head: [0.08, 0.48, 0],
        shoulderR: [0.96, -0.58, 0.44],
        forearmR: [0.28, -0.14, 0],
        handR: [0.38, -0.24, -0.42],
        weapon: [0.44, -0.24, -0.58],
        thighL: [0.24, 0.06, -0.04],
        shinL: [-0.32, 0, 0],
        thighR: [-0.18, -0.06, 0.04],
        shinR: [-0.26, 0, 0],
      }, 'outBack'),
      makeFrame(0.84, 0.90, {
        ...CHUDAN_IDLE_A,
        pelvis: [0, -0.32, 0],
        shoulderR: [0.56, -0.18, 0.12],
      }),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  // Aerial Plunging Deathblow (5 dense keyframes): diving impale -> grounded drive -> rise!
  [ACTIONS.PLUNGE_DEATHBLOW]: {
    twoHandGrip: true,
    transitionTime: 0.04,
    keyframes: [
      makeFrame(0.0, 0.98, {
        pelvis: [-0.16, 0, 0],
        spine: [-0.28, 0, 0],
        chest: [-0.16, 0, 0],
        head: [0.42, 0, 0],
        shoulderR: [2.25, 0.08, -0.06],
        forearmR: [0.68, 0.10, 0],
        handR: [-0.30, 0, 0],
        weapon: [-0.36, 0, 0],
        thighL: [0.96, 0, -0.06],
        shinL: [-1.42, 0, 0],
        thighR: [0.44, 0, 0.06],
        shinR: [-1.12, 0, 0],
      }, 'whip'),
      // Downward Two-Handed Impale!
      makeFrame(0.28, 0.56, {
        pelvis: [-0.26, 0.14, 0],
        spine: [-0.46, 0.10, 0],
        chest: [-0.32, 0.08, 0],
        head: [0.62, -0.12, 0],
        shoulderR: [0.52, 0.16, -0.12],
        forearmR: [0.16, 0.08, 0],
        handR: [0.56, 0, 0.08],
        weapon: [1.56, 0, 0.06],
        thighL: [1.08, 0.10, -0.08],
        shinL: [-1.52, 0, 0],
        thighR: [0.44, -0.10, 0.08],
        shinR: [-1.22, 0, 0],
      }, 'outBack'),
      makeFrame(0.55, 0.58, {
        pelvis: [-0.22, 0.12, 0],
        spine: [-0.40, 0.08, 0],
        chest: [-0.26, 0.06, 0],
        head: [0.54, -0.10, 0],
        shoulderR: [0.48, 0.14, -0.10],
        forearmR: [0.24, 0.08, 0],
        handR: [0.42, 0, 0.06],
        weapon: [1.44, 0, 0.06],
        thighL: [1.02, 0.10, -0.08],
        shinL: [-1.46, 0, 0],
        thighR: [0.40, -0.10, 0.08],
        shinR: [-1.18, 0, 0],
      }),
      makeFrame(0.78, 0.86, {
        pelvis: [0.02, -0.38, 0],
        spine: [-0.08, -0.24, 0],
        chest: [-0.04, -0.18, 0],
        head: [0.08, 0.36, 0],
        shoulderR: [0.92, -0.48, 0.38],
        forearmR: [0.34, -0.10, 0],
        handR: [0.30, -0.18, -0.34],
        weapon: [0.44, -0.18, -0.48],
        thighL: [0.26, 0.06, -0.05],
        shinL: [-0.36, 0, 0],
        thighR: [-0.16, -0.06, 0.05],
        shinR: [-0.28, 0, 0],
      }, 'outBack'),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  [ACTIONS.MIKIRI]: {
    twoHandGrip: false,
    transitionTime: 0.036,
    keyframes: [
      makeFrame(0.0, 0.80, {
        pelvis: [-0.14, -0.22, 0],
        spine: [-0.28, 0.18, 0],
        chest: [-0.18, 0.12, 0],
        head: [0.34, -0.10, 0],
        shoulderR: [-0.42, -0.16, 0.24],
        forearmR: [0.65, 0, 0],
        weapon: [-0.36, 0, 0],
        shoulderL: [0.52, 0.18, -0.22],
        forearmL: [1.10, 0, 0],
        thighL: [-0.44, 0, -0.05],
        shinL: [-0.46, 0, 0],
        thighR: [0.96, -0.08, 0.05],
        shinR: [-0.88, 0, 0],
      }, 'whip'),
      makeFrame(0.45, 0.76, {
        pelvis: [-0.16, -0.24, 0],
        spine: [-0.30, 0.20, 0],
        chest: [-0.20, 0.14, 0],
        head: [0.38, -0.12, 0],
        shoulderR: [-0.48, -0.18, 0.26],
        forearmR: [0.72, 0, 0],
        weapon: [-0.42, 0, 0],
        shoulderL: [0.58, 0.22, -0.24],
        forearmL: [1.16, 0, 0],
        thighL: [-0.52, 0, -0.05],
        shinL: [-0.52, 0, 0],
        thighR: [0.84, -0.06, 0.05],
        shinR: [-0.62, 0, 0],
      }),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  [ACTIONS.HEAD_STOMP]: {
    twoHandGrip: false,
    transitionTime: 0.04,
    keyframes: [
      makeFrame(0.0, 0.98, {
        pelvis: [-0.18, 0, 0],
        spine: [-0.26, 0, 0],
        chest: [-0.14, 0, 0],
        head: [0.28, 0, 0],
        shoulderR: [-0.50, -0.14, 0.30],
        forearmR: [0.68, 0, 0],
        weapon: [-0.36, 0, 0],
        shoulderL: [0.58, 0.14, -0.30],
        forearmL: [1.08, 0, 0],
        thighL: [1.08, 0, -0.06],
        shinL: [-1.45, 0, 0],
        thighR: [0.42, 0, 0.06],
        shinR: [-0.28, 0, 0],
      }, 'outBack'),
      makeFrame(1.0, 0.92, {
        pelvis: [-0.08, 0, 0],
        spine: [-0.14, 0, 0],
        chest: [-0.08, 0, 0],
        head: [0.16, 0, 0],
        shoulderR: [-0.32, -0.12, 0.24],
        forearmR: [0.62, 0, 0],
        weapon: [-0.25, 0, 0],
        shoulderL: [0.38, 0.12, -0.24],
        forearmL: [0.92, 0, 0],
        thighL: [0.52, 0, -0.05],
        shinL: [-0.88, 0, 0],
        thighR: [-0.10, 0, 0.05],
        shinR: [-0.45, 0, 0],
      }),
    ],
  },

  [ACTIONS.DEATHBLOW]: {
    twoHandGrip: true,
    transitionTime: 0.04,
    keyframes: [
      makeFrame(0.0, 0.78, {
        pelvis: [-0.10, -0.52, 0],
        spine: [-0.24, -0.34, 0],
        chest: [-0.16, -0.24, 0],
        head: [0.24, 0.58, 0],
        shoulderR: [-0.22, -0.24, 0.16],
        forearmR: [1.44, 0.10, 0],
        handR: [-0.24, 0, 0],
        weapon: [0.68, 0, 0],
        thighL: [0.52, 0.08, -0.05],
        shinL: [-0.74, 0, 0],
        thighR: [-0.36, -0.10, 0.05],
        shinR: [-0.52, 0, 0],
      }, 'whip'),
      makeFrame(0.24, 0.73, {
        pelvis: [-0.14, 0.28, 0],
        spine: [-0.34, 0.22, 0],
        chest: [-0.24, 0.14, 0],
        head: [0.40, -0.32, 0],
        shoulderR: [1.50, 0.14, -0.06],
        forearmR: [0.04, 0, 0],
        handR: [0.24, 0, 0],
        weapon: [1.52, 0, 0],
        thighL: [-0.58, 0, -0.05],
        shinL: [-0.36, 0, 0],
        thighR: [0.80, -0.08, 0.05],
        shinR: [-0.90, 0, 0],
      }, 'outBack'),
      makeFrame(0.55, 0.76, {
        pelvis: [-0.12, 0.30, 0],
        spine: [-0.28, 0.24, 0],
        chest: [-0.20, 0.16, 0],
        head: [0.34, -0.34, 0],
        shoulderR: [1.42, 0.20, -0.10],
        forearmR: [0.10, 0.08, 0],
        handR: [0.18, 0.16, 0.12],
        weapon: [1.44, 0.12, 0.12],
        thighL: [-0.50, 0, -0.05],
        shinL: [-0.34, 0, 0],
        thighR: [0.72, -0.08, 0.05],
        shinR: [-0.82, 0, 0],
      }, 'whip'),
      makeFrame(0.75, 0.87, {
        pelvis: [0.02, -0.44, 0],
        spine: [-0.08, -0.30, 0],
        chest: [-0.04, -0.22, 0],
        head: [0.08, 0.44, 0],
        shoulderR: [0.92, -0.52, 0.40],
        forearmR: [0.32, -0.12, 0],
        handR: [0.34, -0.20, -0.36],
        weapon: [0.42, -0.22, -0.52],
        thighL: [0.22, 0.06, -0.04],
        shinL: [-0.30, 0, 0],
        thighR: [-0.16, -0.06, 0.04],
        shinR: [-0.24, 0, 0],
      }, 'outBack'),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },

  [ACTIONS.HEAL]: {
    twoHandGrip: false,
    transitionTime: 0.09,
    keyframes: [
      makeFrame(0.0, 0.91, {
        pelvis: [0, -0.06, 0],
        spine: [0.06, 0, 0],
        chest: [0.10, 0, 0],
        head: [0.26, 0, 0],
        shoulderR: [-0.10, -0.06, 0.10],
        forearmR: [0.48, 0, 0],
        weapon: [-0.18, 0, 0],
        shoulderL: [1.22, -0.35, 0.24],
        forearmL: [1.62, -0.18, 0],
        thighL: [0.08, 0, -0.04],
        shinL: [-0.14, 0, 0],
        thighR: [-0.06, 0, 0.04],
        shinR: [-0.12, 0, 0],
      }),
    ],
  },

  [ACTIONS.GUARD_BREAK]: {
    twoHandGrip: false,
    transitionTime: 0.045,
    keyframes: [
      makeFrame(0.0, 0.78, {
        pelvis: [0.18, 0.16, 0],
        spine: [0.32, -0.12, 0],
        chest: [0.26, -0.14, 0],
        head: [0.32, 0.12, 0],
        shoulderR: [0.38, -0.45, 0.58],
        forearmR: [0.35, 0, 0],
        weapon: [0.25, 0, 0.32],
        shoulderL: [0.44, 0.45, -0.56],
        forearmL: [0.44, 0, 0],
        thighL: [0.42, 0.10, -0.08],
        shinL: [-0.70, 0, 0],
        thighR: [0.24, -0.10, 0.08],
        shinR: [-0.60, 0, 0],
      }, 'outCubic'),
      makeFrame(1.0, 0.84, {
        pelvis: [0.06, 0.04, 0],
        spine: [-0.06, 0, 0],
        chest: [-0.06, 0, 0],
        head: [0.12, 0, 0],
        shoulderR: [0.26, -0.18, 0.24],
        forearmR: [0.58, 0, 0],
        weapon: [0.12, 0, 0],
        shoulderL: [0.28, 0.18, -0.24],
        forearmL: [0.64, 0, 0],
        thighL: [0.24, 0, -0.05],
        shinL: [-0.36, 0, 0],
        thighR: [0.12, 0, 0.05],
        shinR: [-0.30, 0, 0],
      }),
    ],
  },

  [ACTIONS.HITSTUN]: {
    twoHandGrip: false,
    transitionTime: 0.035,
    keyframes: [
      makeFrame(0.0, 0.84, {
        pelvis: [0.14, -0.16, 0],
        spine: [0.24, 0.12, 0],
        chest: [0.20, 0.10, 0],
        head: [0.24, -0.10, 0],
        shoulderR: [0.22, -0.35, 0.42],
        forearmR: [0.58, 0, 0],
        shoulderL: [0.34, 0.35, -0.40],
        forearmL: [0.65, 0, 0],
        thighL: [0.26, 0, -0.05],
        shinL: [-0.44, 0, 0],
        thighR: [-0.14, 0, 0.05],
        shinR: [-0.34, 0, 0],
      }),
    ],
  },

  [ACTIONS.DEAD]: {
    twoHandGrip: false,
    transitionTime: 0.14,
    keyframes: [
      makeFrame(0.0, 0.44, {
        pelvis: [-0.32, 0, 0],
        spine: [-0.52, 0, 0],
        chest: [-0.36, 0, 0],
        head: [-0.30, 0, 0],
        shoulderR: [0.32, -0.10, 0.16],
        forearmR: [0.46, 0, 0],
        weapon: [0.85, 0, 0],
        shoulderL: [0.58, 0.14, -0.16],
        forearmL: [0.56, 0, 0],
        thighL: [1.32, 0.08, -0.08],
        shinL: [-2.02, 0, 0],
        thighR: [0.22, -0.08, 0.08],
        shinR: [-1.62, 0, 0],
      }),
    ],
  },

  // Resurrection ("Shadows Die Twice"): kneel -> head lift -> explosive crimson-petal surge -> ready stance
  [ACTIONS.RESURRECTING]: {
    twoHandGrip: false,
    transitionTime: 0.08,
    keyframes: [
      makeFrame(0.0, 0.46, {
        pelvis: [-0.28, 0, 0],
        spine: [-0.46, 0, 0],
        chest: [-0.30, 0, 0],
        head: [-0.28, 0, 0],
        shoulderR: [0.34, -0.10, 0.14],
        forearmR: [0.58, 0, 0],
        weapon: [0.68, 0, 0],
        shoulderL: [0.58, 0.14, -0.16],
        forearmL: [0.64, 0, 0],
        thighL: [1.28, 0.08, -0.08],
        shinL: [-1.96, 0, 0],
        thighR: [0.26, -0.08, 0.08],
        shinR: [-1.54, 0, 0],
      }, 'smooth'),
      // Gather crimson breath on one knee
      makeFrame(0.32, 0.56, {
        pelvis: [-0.18, -0.08, 0],
        spine: [-0.22, 0.06, 0],
        chest: [-0.10, 0.04, 0],
        head: [0.18, 0, 0],
        shoulderR: [0.22, -0.12, 0.18],
        forearmR: [0.84, 0.12, 0],
        weapon: [0.36, 0, 0],
        shoulderL: [0.44, 0.12, -0.18],
        forearmL: [0.92, 0, 0],
        thighL: [1.08, 0.08, -0.08],
        shinL: [-1.62, 0, 0],
        thighR: [0.18, -0.08, 0.08],
        shinR: [-1.20, 0, 0],
      }, 'whip'),
      // Explosive upward surge with wide shockwave sweep!
      makeFrame(0.58, 0.96, {
        pelvis: [0.10, -0.14, 0],
        spine: [0.16, 0.10, 0],
        chest: [0.18, 0.08, 0],
        head: [-0.16, 0, 0],
        shoulderR: [0.64, -0.42, 0.52],
        forearmR: [0.44, 0.10, 0],
        handR: [0.22, 0, -0.22],
        weapon: [0.24, 0, -0.34],
        shoulderL: [0.58, 0.36, -0.48],
        forearmL: [0.56, 0, 0],
        thighL: [0.18, 0, -0.05],
        shinL: [-0.24, 0, 0],
        thighR: [-0.12, 0, 0.05],
        shinR: [-0.20, 0, 0],
      }, 'outBack'),
      // Settle into battle-ready Chudan
      makeFrame(0.84, 0.91, CHUDAN_IDLE_A),
      makeFrame(1.0, 0.91, CHUDAN_IDLE_A),
    ],
  },
};

export function createEmptyPose() {
  const joints = {};
  for (const name of JOINT_NAMES) {
    joints[name] = new THREE.Quaternion();
  }
  return {
    pelvisY: 0.91,
    twoHandGrip: false,
    transitionTime: 0.085,
    joints,
  };
}

export function copyPose(src, dst) {
  dst.pelvisY = src.pelvisY;
  dst.twoHandGrip = src.twoHandGrip;
  dst.transitionTime = src.transitionTime;
  for (let i = 0; i < JOINT_NAMES.length; i += 1) {
    const name = JOINT_NAMES[i];
    dst.joints[name].copy(src.joints[name]);
  }
}

export function evaluatePoseClip(actionState, progress01, outPose) {
  const clip = POSE_CLIPS[actionState] || POSE_CLIPS[ACTIONS.IDLE];
  const frames = clip.keyframes;

  outPose.twoHandGrip = Boolean(clip.twoHandGrip);
  outPose.transitionTime = clip.transitionTime ?? 0.085;

  if (frames.length === 1) {
    const f = frames[0];
    outPose.pelvisY = f.pelvisY;
    for (let i = 0; i < JOINT_NAMES.length; i += 1) {
      const name = JOINT_NAMES[i];
      outPose.joints[name].copy(f.joints[name]);
    }
    return;
  }

  const t = Math.max(0, Math.min(1, progress01));
  let idx = 0;
  while (idx < frames.length - 2 && t > frames[idx + 1].t) {
    idx += 1;
  }

  const fA = frames[idx];
  const fB = frames[idx + 1];
  const span = Math.max(1e-4, fB.t - fA.t);
  const alpha = applyEase((t - fA.t) / span, fA.ease);

  outPose.pelvisY = fA.pelvisY + (fB.pelvisY - fA.pelvisY) * alpha;
  for (let i = 0; i < JOINT_NAMES.length; i += 1) {
    const name = JOINT_NAMES[i];
    outPose.joints[name].copy(fA.joints[name]).slerp(fB.joints[name], alpha);
  }
}

/**
 * Procedural stride cycle for Walk, Sprint, Guard-Walk (lower body), and Crouch-Walk.
 */
export function evaluateLocomotionPose(actor, stridePhase, outPose) {
  const speed = Math.hypot(actor.vel.x, actor.vel.z);
  const isCrouched = Boolean(actor.crouched);
  const isGuarding = Boolean(actor.isGuarding);
  const isSprint = !isCrouched && !isGuarding && speed > 5.4;

  const s = Math.sin(stridePhase);
  const c = Math.cos(stridePhase);
  const bob = Math.abs(c);

  const strideAmp = isCrouched ? 0.50 : isSprint ? 0.90 : isGuarding ? 0.40 : 0.66;
  const leanFwd = isCrouched ? -0.42 : isSprint ? -0.32 : isGuarding ? -0.12 : -0.14;

  outPose.twoHandGrip = isGuarding;
  outPose.transitionTime = isGuarding ? 0.032 : 0.085;
  outPose.pelvisY =
    (isCrouched ? 0.56 : isSprint ? 0.84 : isGuarding ? 0.85 : 0.90) +
    bob * (isSprint ? 0.06 : 0.032);

  const setQ = (name, rx, ry, rz) => {
    _euler.set(rx, ry, rz, 'YXZ');
    outPose.joints[name].setFromEuler(_euler);
  };

  setQ('pelvis', isCrouched ? -0.12 : -0.04, s * 0.14, 0);
  setQ('spine', leanFwd * 0.6, -s * 0.10, 0);
  setQ('chest', leanFwd * 0.4, -s * 0.08, 0);
  setQ('head', -leanFwd * 0.72, s * 0.06, 0);

  if (isGuarding) {
    setQ('shoulderR', 0.88, 0.30, -0.26);
    setQ('forearmR', 1.14, 0.24, -0.08);
    setQ('handR', 0.12, 0.08, 0.18);
    setQ('weapon', 0.34, 0.18, 0.92);
    setQ('shoulderL', 0.80, -0.22, 0.26);
    setQ('forearmL', 1.12, -0.18, 0);
  } else {
    const swordSweep = isSprint ? -0.68 : isCrouched ? -0.40 : -0.30;
    setQ('shoulderR', swordSweep + s * 0.16, -0.08, 0.14);
    setQ('forearmR', isSprint ? 0.48 : 0.66, 0.04, 0);
    setQ('handR', -0.08, 0, 0);
    setQ('weapon', isSprint ? -0.52 : -0.26, 0.10, 0.06);

    setQ('shoulderL', -s * strideAmp * 0.82 + 0.14, 0.08, -0.14);
    setQ('forearmL', 0.82 + Math.max(0, -s) * 0.48, 0, 0);
  }

  const lHip = s * strideAmp + (isCrouched ? 0.50 : 0.06);
  const rHip = -s * strideAmp + (isCrouched ? 0.50 : 0.06);
  const lKnee = -(isCrouched ? 1.08 : 0.22) - Math.max(0, -c) * (isSprint ? 1.06 : 0.66);
  const rKnee = -(isCrouched ? 1.08 : 0.22) - Math.max(0, c) * (isSprint ? 1.06 : 0.66);

  setQ('thighL', lHip, 0.04, -0.03);
  setQ('shinL', lKnee, 0, 0);
  setQ('thighR', rHip, -0.04, 0.03);
  setQ('shinR', rKnee, 0, 0);
}
