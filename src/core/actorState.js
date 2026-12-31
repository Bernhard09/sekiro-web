import { ACTIONS, PERILOUS_TYPES, PLAYER_CONFIG } from './constants.js';

export function createActorState(overrides = {}) {
  const basePos = { x: 0, y: 0, z: 0, ...(overrides.pos || {}) };
  const basePrevPos = { x: basePos.x, y: basePos.y, z: basePos.z, ...(overrides.prevPos || {}) };
  const baseVel = { x: 0, y: 0, z: 0, ...(overrides.vel || {}) };

  const state = {
    id: 'player',
    faction: 'player',
    pos: basePos,
    prevPos: basePrevPos,
    vel: baseVel,
    yaw: 0,
    prevYaw: 0,
    grounded: true,
    coyoteFrames: 0,
    crouched: false,
    radius: PLAYER_CONFIG.radius,
    height: PLAYER_CONFIG.standHeight,
    actionState: ACTIONS.IDLE,
    actionFrame: 0,
    actionDuration: 0,
    comboStep: 0,
    hitIds: new Set(),
    attackInstanceId: 0,
    deathblowEligible: false,
    deathblowWindowFrames: 0,
    lungeSpeed: 0,
    hp: PLAYER_CONFIG.maxHp,
    maxHp: PLAYER_CONFIG.maxHp,
    posture: 0,
    maxPosture: PLAYER_CONFIG.maxPosture,
    postureDelayFrames: 0,
    deathblowNodes: 1,
    maxDeathblowNodes: 1,
    resurrectionNodes: 1,
    maxResurrectionNodes: 2,
    resurrectionLocked: false,
    gourdCharges: PLAYER_CONFIG.gourdMaxCharges,
    isGuarding: false,
    deflectWindowFrames: 0,
    guardJustPressed: false,
    iFrames: 0,
    perilousType: PERILOUS_TYPES.NONE,
    awareness: 0,
    awarenessState: 'UNAWARE',
    lockedTargetId: null,
    alive: true,
    surface: 'stone',
    insideGrass: false,
    lastKnownPos: null,
    investigateTimer: 0,
    loseLosTimer: 0,
    patrolWaypoints: null,
    patrolIndex: 0,
    insideShadow: false,
    stealthManaged: false,
  };

  for (const [key, value] of Object.entries(overrides)) {
    if (key === 'pos' || key === 'prevPos' || key === 'vel') continue;
    if (key === 'hitIds') {
      state.hitIds = value instanceof Set ? new Set(value) : new Set(value || []);
      continue;
    }
    state[key] = value;
  }

  return state;
}
