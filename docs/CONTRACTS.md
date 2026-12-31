# Frozen Interface Contracts — Sekiro Three.js Game (M0–M1)

**Workspace:** `C:\Users\User\VibeCode\Game`  
**Reference:** `docs/research/sekiro-threejs-research.md`

> [!IMPORTANT]
> **Workspace Safety Rule:** Every worker may ONLY create or edit files inside `C:\Users\User\VibeCode\Game` and ONLY within their owned directories below. Do NOT spawn subagents.

---

## 1. Disjoint File Ownership

| Owner | Allowed Paths |
|---|---|
| **`coder-1`** (`gemini-4-neon-high`) | `server.py`, `scripts/fetch_vendor.py`, `vendor/**`, `index.html`, `src/main.js`, `src/core/**`, `src/render/**`, `src/physics/**`, `src/rig/**`, `src/level/**` |
| **`coder-2`** (`gemini-helium-high`) | `src/combat/**`, `src/audio/**`, `src/ui/**` *(and `src/ai/**`, `src/stealth/**` in M2/M3)* |
| **`qa-1`** (`gemini-4-carbon-high`) | `tests/**` |

---

## 2. Shared Core Contracts (Implemented by `coder-1`, Consumed by All)

### `src/core/constants.js`
Named exports:
```js
export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05;
export const INPUT_BUFFER_FRAMES = 9; // ~150 ms
export const COYOTE_FRAMES = 6;       // ~100 ms

export const DEFLECT_CONFIG = Object.freeze({
  baseWindowFrames: 12,
  antiSpamWindows: Object.freeze([12, 6, 4, 2, 0]),
  spamDecayFrames: 30,
  counterSlashWindowFrames: 12,
  counterSlashPostureMult: 1.15,
});

export const POSTURE_CONFIG = Object.freeze({
  recoveryDelayFrames: 96, // 1.6s at 60Hz
  baseRecoveryPerSec: 18,
  guardRecoveryMult: 2.2,
  deflectSelfPostureRatio: 0.5,
  vitalityTiers: Object.freeze({
    high: 1.0,       // 100% - 75% HP
    midHigh: 0.66,   // 75% - 50% HP
    midLow: 0.33,    // 50% - 25% HP
    lowPlayer: 0.01, // < 25% HP (player)
    lowEnemy: 0.0,   // < 25% HP (enemy)
  }),
});

export const PLAYER_CONFIG = Object.freeze({
  radius: 0.38,
  standHeight: 1.80,
  crouchHeight: 1.30,
  walkSpeed: 4.2,
  sprintSpeed: 7.4,
  crouchSpeed: 2.4,
  guardWalkSpeed: 2.2,
  gravity: 26.0,
  jumpVelocity: 8.6,
  dodgeSpeed: 11.5,
  dodgeIFrames: 11,
  maxHp: 100,
  maxPosture: 100,
  gourdMaxCharges: 3,
  gourdHealAmount: 55,
  chargedThrustHoldFrames: 21, // 350ms at 60Hz
});

export const ACTIONS = Object.freeze({
  IDLE: 'IDLE',
  MOVE: 'MOVE',
  CROUCH: 'CROUCH',
  JUMP: 'JUMP',
  FALL: 'FALL',
  DODGE: 'DODGE',
  GUARD: 'GUARD',
  ATTACK_1: 'ATTACK_1',
  ATTACK_2: 'ATTACK_2',
  ATTACK_3: 'ATTACK_3',
  CHARGED_THRUST: 'CHARGED_THRUST',
  HITSTUN: 'HITSTUN',
  GUARD_BREAK: 'GUARD_BREAK',
  DEATHBLOW: 'DEATHBLOW',
  MIKIRI: 'MIKIRI',
  HEAD_STOMP: 'HEAD_STOMP',
  HEAL: 'HEAL',
  DEAD: 'DEAD',
  RESURRECTING: 'RESURRECTING',
});

export const PERILOUS_TYPES = Object.freeze({
  NONE: 'NONE',
  THRUST: 'THRUST',
  SWEEP: 'SWEEP',
  GRAB: 'GRAB',
});

export const HITSTOP_FRAMES = Object.freeze({
  LIGHT_HIT: 3,
  BLOCK: 2,
  DEFLECT: 4,
  MIKIRI: 5,
  HEAD_STOMP: 5,
  DEATHBLOW: 8,
});

// Frame counts at 60Hz: startup, active, recovery, cancel windows & lungeSpeed (m/s)
export const FRAME_DATA = Object.freeze({
  ATTACK_1: Object.freeze({
    startup: 10, active: 5, recovery: 16,
    deflectCancelStartupEnd: 6, deflectCancelRecoveryStart: 15,
    comboChainStart: 14, lungeSpeed: 5.2, lungeStart: 6, lungeEnd: 14,
  }),
  ATTACK_2: Object.freeze({
    startup: 9, active: 5, recovery: 18,
    deflectCancelStartupEnd: 5, deflectCancelRecoveryStart: 14,
    comboChainStart: 13, lungeSpeed: 5.8, lungeStart: 5, lungeEnd: 13,
  }),
  ATTACK_3: Object.freeze({
    startup: 13, active: 6, recovery: 22,
    deflectCancelStartupEnd: 0, deflectCancelRecoveryStart: 21,
    comboChainStart: 999, lungeSpeed: 7.2, lungeStart: 8, lungeEnd: 18,
  }),
  CHARGED_THRUST: Object.freeze({
    startup: 18, active: 6, recovery: 24,
    deflectCancelStartupEnd: 0, deflectCancelRecoveryStart: 26,
    comboChainStart: 999, lungeSpeed: 10.2, lungeStart: 14, lungeEnd: 23,
  }),
  DODGE: Object.freeze({ startup: 2, active: 11, recovery: 11, lungeSpeed: 11.5 }),
  HEAL: Object.freeze({ startup: 12, active: 8, recovery: 20 }),
  GUARD_BREAK: Object.freeze({ duration: 54, dodgeRecoverStart: 38 }),
  DEATHBLOW: Object.freeze({ startup: 0, active: 65, recovery: 10 }),
  RESURRECTING: Object.freeze({ kneel: 30, rise: 48, recovery: 12 }),
});
```

### `src/core/eventBus.js`
```js
export const EVENTS = Object.freeze({
  COMBAT_DEFLECT: 'combat:deflect',
  COMBAT_BLOCK: 'combat:block',
  COMBAT_HIT: 'combat:hit',
  COMBAT_GUARD_BREAK: 'combat:guard_break',
  COMBAT_PERILOUS: 'combat:perilous',
  COMBAT_DEATHBLOW: 'combat:deathblow',
  PLAYER_RESURRECT: 'player:resurrect',
  PLAYER_HEAL: 'player:heal',
  STEALTH_SOUND: 'stealth:sound',
  ACTOR_FOOTSTEP: 'actor:footstep',
  ACTOR_SWING: 'actor:swing',
  HITSTOP_REQUEST: 'hitstop:request',
  CAMERA_SHAKE: 'camera:shake',
  IDOL_REST: 'idol:rest',
});

export class EventBus {
  constructor() { ... }
  on(event, handler) { ... }   // returns unsubscribe fn
  off(event, handler) { ... }
  emit(event, payload) { ... }
  clear() { ... }
}

export const eventBus = new EventBus();
```

### `src/core/actorState.js`
```js
export function createActorState(overrides = {}) {
  // Returns plain mutable object with defaults:
  // id: 'player', faction: 'player',
  // pos: { x: 0, y: 0, z: 0 }, prevPos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 },
  // yaw: 0, prevYaw: 0,
  // grounded: true, coyoteFrames: 0, crouched: false,
  // radius: PLAYER_CONFIG.radius, height: PLAYER_CONFIG.standHeight,
  // actionState: ACTIONS.IDLE, actionFrame: 0, actionDuration: 0,
  // comboStep: 0, hitIds: new Set(), lungeSpeed: 0,
  // hp: PLAYER_CONFIG.maxHp, maxHp: PLAYER_CONFIG.maxHp,
  // posture: 0, maxPosture: PLAYER_CONFIG.maxPosture, postureDelayFrames: 0,
  // deathblowNodes: 1, maxDeathblowNodes: 1,
  // resurrectionNodes: 1, maxResurrectionNodes: 2, resurrectionLocked: false,
  // gourdCharges: PLAYER_CONFIG.gourdMaxCharges,
  // isGuarding: false, deflectWindowFrames: 0, guardJustPressed: false,
  // iFrames: 0, perilousType: PERILOUS_TYPES.NONE,
  // awareness: 0, awarenessState: 'UNAWARE',
  // lockedTargetId: null, alive: true,
  // surface: 'stone', insideGrass: false,
}
```

### `src/core/fixedLoop.js`
```js
export class FixedLoop {
  constructor({ onPollInput, onFixedTick, onRender, fixedDt = FIXED_DT, maxFrameDt = MAX_FRAME_DT } = {}) {}
  requestHitstop(frames) {}
  getHitstopFrames() {}
  start() {}
  stop() {}
  stepOnce(dt = FIXED_DT) {} // Deterministic single step for QA unit tests; polls input BEFORE hitstop gate
  getFps() {}
  isRunning() {}
}
```
*Invariant:* `onPollInput()` ALWAYS runs before checking/decrementing `hitstopFrames`. When `hitstopFrames > 0`, `onFixedTick(fixedDt)` is skipped for that tick while `onPollInput()` still captures buffered actions and `onRender(alpha, rawDt)` still runs.

### `src/core/input.js`
```js
// Buffered actions: 'attack', 'chargedThrust', 'deflect', 'dodge', 'jump', 'crouch', 'heal', 'lockOn', 'interact'
export class InputManager {
  constructor({ bufferFrames = INPUT_BUFFER_FRAMES } = {}) {}
  attach(canvas) {}
  detach() {}
  pollTick() {}
  isDebugTogglePressed() {} // F1 edge toggle
  getState() {
    // returns:
    // {
    //   moveX, moveZ, sprint,
    //   guardHeld, attackHeld, attackHoldFrames,
    //   crouchToggled,
    //   cameraYawDelta, cameraPitchDelta,
    //   pointerLocked,
    //   hasBuffered(name),
    //   consumeBuffer(name),
    // }
  }
}
```
Default bindings:
- Move: `WASD` / Arrow keys
- Sprint: `Shift` (hold while moving) — *Note: also allow `Q`/`F`? Keep clean: `Shift` = Sprint, `RMB` / `K` = Guard/Deflect*
- Light Attack / Charged Thrust (hold 350ms): `LMB` / `J`
- Guard / Deflect: `RMB` / `K`
- Step Dodge: `Space`? Wait — **Sekiro standard PC layout:** `Shift` = Dodge/Step, `Space` = Jump, `C` / `Ctrl` = Crouch/Stealth, `R` = Healing Gourd, `E` = Interact (Idol), `Tab` / `MMB` = Lock-on, `F1` = Debug overlay. (Also accept `Shift` release/tap = Dodge, `Shift` hold after dodge = Sprint! Document cleanly on HUD legend.)

---

## 3. Combat / Audio / UI Contracts (Implemented by `coder-2`, Zero Three.js Dependency)

### `src/combat/combatStats.js`
```js
export class CombatStats {
  getVitalityRecoveryMult(actor, isPlayer = true) {} // 1.0 | 0.66 | 0.33 | 0.01 (player) / 0.0 (enemy)
  applyVitalityDamage(actor, dmg) {}                // clamps >= 0, sets alive=false if hp===0
  applyPostureDamage(actor, dmg, { isTrueDeflect = false, isPlayer = true } = {}) {}
  // Returns { postureBroken: boolean, posture: number }
  // Invariant: if isTrueDeflect && isPlayer -> clamp posture <= maxPosture - 1, NEVER breaks!
  // Sets actor.postureDelayFrames = POSTURE_CONFIG.recoveryDelayFrames
  tickPostureRecovery(actor, dt, { isPlayer = true } = {}) {}
  // Decrements delay frames; once 0, recovers using baseRecoveryPerSec * vitalityMult * (isGuarding && isPlayer ? 2.2 : 1)
  useHealingGourd(actor) {}        // returns boolean; decrements gourdCharges, heals up to maxHp
  triggerResurrection(actor) {}    // returns boolean; requires !alive, resurrectionNodes > 0, !resurrectionLocked; restores 50% HP, posture=0, locks further revive until Deathblow
  clearResurrectionLock(actor) {}  // sets resurrectionLocked = false (called on Deathblow)
  grantResurrectionCharge(actor) {} // increments resurrectionNodes up to maxResurrectionNodes
  restAtIdol(actor) {}             // full HP, posture=0, refills gourd & primary resurrection node, clears lockout
}
```

### `src/combat/deflectSystem.js`
```js
export class DeflectSystem {
  onGuardPressed() {}         // Computes active window from antiSpamWindows[min(spamCount, 4)], increments spamCount (up to 4), resets spamDecayTimer=30
  onGuardReleased() {}        // Clears active deflect window (spamCount decays naturally via tick())
  onDeflectSuccess() {}       // Resets spamCount = 0, spamDecayTimer = 0, sets counterSlashTimer = 12
  tick() {}                   // Decrements deflectWindowRemaining, counterSlashTimer, and spamDecayTimer (resets spamCount when decay hits 0)
  isDeflectActive() {}        // returns boolean (deflectWindowRemaining > 0)
  getActiveWindowFrames() {}  // returns number of frames remaining
  getSpamCount() {}           // returns integer 0..4
  hasCounterSlashBonus() {}   // returns boolean (counterSlashTimer > 0)
  reset() {}
}
```

### `src/combat/playerFSM.js`
```js
export class PlayerFSM {
  constructor({ stats, deflect, eventBus = null } = {}) {}
  tick(actor, inputState, cameraYaw, dt = FIXED_DT) {}
  // Pure 60Hz state machine (NO Three.js imports):
  // - Handles IDLE, MOVE, CROUCH, JUMP (with 6f coyote time), FALL, DODGE (11 i-frames),
  //   GUARD/DEFLECT (1f startup, deflect-cancel out of Attack 1/2 startup & recovery),
  //   ATTACK_1 -> ATTACK_2 -> ATTACK_3 combo chain, CHARGED_THRUST, HEAL, GUARD_BREAK, DEAD, RESURRECTING.
  // - Updates actor.actionState, actor.actionFrame, actor.actionDuration, actor.vel.{x,y,z},
  //   actor.yaw, actor.crouched, actor.height, actor.isGuarding, actor.deflectWindowFrames,
  //   actor.iFrames, actor.lungeSpeed, actor.comboStep, actor.coyoteFrames.
  // - Uses cameraYaw to orient movement relative to camera (forward = -sin(yaw), -cos(yaw) OR consistent convention;
  //   CONVENTION: yaw = 0 faces -Z (North toward Boss Arena), +yaw rotates counter-clockwise:
  //   forward = (-Math.sin(yaw), 0, -Math.cos(yaw)), right = (Math.cos(yaw), 0, -Math.sin(yaw))).
  // - Emits EVENTS.ACTOR_FOOTSTEP, EVENTS.ACTOR_SWING, EVENTS.PLAYER_HEAL, EVENTS.PLAYER_RESURRECT on eventBus if provided.
}
```

> **Coordinate Convention (All Modules):**
> - `+Y` is Up.
> - `-Z` is North (from Sculptor's Idol toward Torii Gate & Boss Arena).
> - `yaw = 0` faces `-Z`: `forward = (-sin(yaw), 0, -cos(yaw))`, `right = (cos(yaw), 0, -sin(yaw))`.
> - Match Three.js `Object3D.rotation.y = yaw` where local `-Z` is character front!

### `src/audio/soundEngine.js`
```js
export class SoundEngine {
  init() {}                  // Safe no-op if window/AudioContext missing
  resume() {}                // Resumes AudioContext on user gesture
  bindEvents(eventBus) {}    // Subscribes to COMBAT_DEFLECT, COMBAT_BLOCK, COMBAT_HIT, COMBAT_PERILOUS, COMBAT_DEATHBLOW, ACTOR_FOOTSTEP, ACTOR_SWING, PLAYER_HEAL, PLAYER_RESURRECT
  playDeflect(intensity = 1) {}
  playBlock(intensity = 1) {}
  playHit(intensity = 1) {}
  playPerilous() {}
  playDeathblow() {}
  playFootstep(surface = 'stone', stance = 'walk') {}
  playSwing(heavy = false) {}
  playHeal() {}
  playResurrect() {}
  setMuted(muted) {}
  isMuted() {}
}
```

### `src/ui/hud.js`
```js
export class HUD {
  constructor(mountEl) {}
  update(playerActor, info = {}) {}
  // info: { fps, drawCalls, cameraMode, showDebug, spamCount, counterBonus, nearIdol, insideGrass }
  showPerilousKanji(durationMs = 750) {}
  showBanner(text, durationMs = 1800) {}
  dispose() {}
}
```

---

## 4. `coder-1` World Query Contract (Provided to `main.js` & Future AI/Stealth)
- `WorldBVH`: `resolveCapsule(actor, dt)`, `raycastStatic(origin, dir, maxDist)`, `isInsideGrassZone(pos)`, `getSurfaceType(pos)`.
- `HumanoidRig`: `update(actor, animState, dt, worldWind)`, `getBladeWorldSegment()` returning `{ base: Vector3, tip: Vector3 }`.

---

## 5. Milestone M2 Frozen Interface Contracts (Combat 1v1 Duel + M1 Visual Polish)

> [!IMPORTANT]
> **Backwards Compatibility:** Do NOT remove or rename any M0–M1 exports in `src/core/*`, `src/combat/*`, `src/audio/*`, or `src/ui/*`. Only **append** the additions below.

### 5.1 Disjoint M2 File Ownership
| Owner | Allowed Paths |
|---|---|
| **`coder-1`** (`gemini-4-neon-high`) | `src/core/{constants,eventBus,actorState,input}.js` (append M2 only), `src/render/{proceduralPBR,environment,vfx,cameraRig,renderer}.js`, `src/physics/combatCollision.js`, `src/level/courtyardLevel.js`, `src/rig/{humanoidRig,poseLibrary,poseAnimator}.js`, `src/main.js` |
| **`coder-2`** (`gemini-helium-high`) | `src/combat/{playerFSM,combatResolver}.js`, `src/ai/guardAI.js`, `src/ui/{worldMarkers,hud}.js`, `src/audio/soundEngine.js` |
| **`qa-1`** (`gemini-4-carbon-high`) | `tests/**` |

### 5.2 Additions to `src/core/eventBus.js`
Append to `EVENTS`:
```js
COMBAT_MIKIRI: 'combat:mikiri',
COMBAT_HEAD_STOMP: 'combat:head_stomp',
```

### 5.3 Additions to `src/core/constants.js`
Append to `ACTIONS`:
```js
PERILOUS_THRUST: 'PERILOUS_THRUST',
PERILOUS_SWEEP: 'PERILOUS_SWEEP',
ENEMY_SLASH_1: 'ENEMY_SLASH_1',
ENEMY_SLASH_2: 'ENEMY_SLASH_2',
ENEMY_OVERHEAD: 'ENEMY_OVERHEAD',
```

Add `ATTACK_META`:
```js
export const ATTACK_META = Object.freeze({
  ATTACK_1: Object.freeze({ hpDmg: 14, postureDmg: 16, deflectPostureDmg: 14, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  ATTACK_2: Object.freeze({ hpDmg: 16, postureDmg: 18, deflectPostureDmg: 15, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  ATTACK_3: Object.freeze({ hpDmg: 22, postureDmg: 26, deflectPostureDmg: 22, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  CHARGED_THRUST: Object.freeze({ hpDmg: 28, postureDmg: 30, deflectPostureDmg: 24, hitType: 'THRUST', perilousType: 'NONE', pierceGuardChip: 0.35 }),
  ENEMY_SLASH_1: Object.freeze({ hpDmg: 18, postureDmg: 22, deflectPostureDmg: 24, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  ENEMY_SLASH_2: Object.freeze({ hpDmg: 20, postureDmg: 24, deflectPostureDmg: 26, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  ENEMY_OVERHEAD: Object.freeze({ hpDmg: 26, postureDmg: 32, deflectPostureDmg: 34, hitType: 'HIGH_SLASH', perilousType: 'NONE', pierceGuardChip: 0 }),
  PERILOUS_THRUST: Object.freeze({ hpDmg: 34, postureDmg: 40, deflectPostureDmg: 38, hitType: 'THRUST', perilousType: 'THRUST', pierceGuardChip: 1.0 }),
  PERILOUS_SWEEP: Object.freeze({ hpDmg: 30, postureDmg: 36, deflectPostureDmg: 0, hitType: 'LOW_SWEEP', perilousType: 'SWEEP', pierceGuardChip: 1.0 }),
});
```

Append to `FRAME_DATA`:
```js
MIKIRI: Object.freeze({ duration: 36 }),
HEAD_STOMP: Object.freeze({ duration: 24 }),
HITSTUN: Object.freeze({ duration: 16 }),
ENEMY_SLASH_1: Object.freeze({ startup: 16, active: 6, recovery: 20, lungeSpeed: 5.5, lungeStart: 10, lungeEnd: 19 }),
ENEMY_SLASH_2: Object.freeze({ startup: 14, active: 6, recovery: 22, lungeSpeed: 6.0, lungeStart: 8, lungeEnd: 18 }),
ENEMY_OVERHEAD: Object.freeze({ startup: 24, active: 6, recovery: 28, lungeSpeed: 6.4, lungeStart: 16, lungeEnd: 26 }),
PERILOUS_THRUST: Object.freeze({ startup: 38, active: 7, recovery: 28, lungeSpeed: 10.5, lungeStart: 32, lungeEnd: 42 }),
PERILOUS_SWEEP: Object.freeze({ startup: 40, active: 8, recovery: 30, lungeSpeed: 4.5, lungeStart: 34, lungeEnd: 42 }),
```

### 5.4 Additions to `src/core/actorState.js`
Add defaults:
```js
attackInstanceId: 0,
deathblowEligible: false,
deathblowWindowFrames: 0,
```

### 5.5 `src/combat/combatResolver.js` (Implemented by `coder-2`, Zero Three.js)
```js
export class CombatResolver {
  constructor({ stats, eventBus = null } = {}) {}
  resolveWeaponHit({ attacker, defender, defenderDeflect = null, defenderAI = null, attackMeta, hitPos = null, hitNormal = null }) {}
  // Returns { outcome: 'IFRAME'|'INVULN'|'JUMPED_SWEEP'|'DEFLECT'|'BLOCK'|'GUARD_BREAK'|'HIT', hpDamage, postureDamage, attackerPostureBroken, defenderPostureBroken }
  // Rules:
  // - If defender.iFrames > 0 -> 'IFRAME'
  // - If defender is in DEATHBLOW / MIKIRI / HEAD_STOMP / RESURRECTING -> 'INVULN'
  // - If attackMeta.hitType === 'LOW_SWEEP' && (defender.pos.y - attacker.pos.y >= 0.65) -> 'JUMPED_SWEEP'
  // - Deflect check:
  //   - Player defending: defenderDeflect?.isDeflectActive() (only if attackMeta.perilousType !== 'SWEEP' && !== 'GRAB'; Thrust IS deflectable with tight timing!)
  //   - Enemy defending: defenderAI?.isDeflectReady?.(defender) && attackMeta.perilousType === 'NONE'
  //   - True deflect deals 0 HP dmg, defender takes 0.5x deflectPostureDmg clamped <= maxPosture-1 (NEVER breaks!), attacker takes deflectPostureDmg, emits COMBAT_DEFLECT + HITSTOP_REQUEST(4) + CAMERA_SHAKE
  // - Guard block check (only when attackMeta.perilousType === 'NONE' or pierceGuardChip < 1):
  //   - Applies chip HP dmg if pierceGuardChip > 0; applies postureDmg; triggers GUARD_BREAK + deathblowEligible if postureBroken; emits COMBAT_BLOCK or COMBAT_GUARD_BREAK
  // - Unblocked HIT: applies hpDmg + postureDmg; triggers GUARD_BREAK/deathblowEligible if broken or DEAD if hp===0; emits COMBAT_HIT
  resolveMikiriCounter({ player, enemy, pos = null }) {}
  // Deals Math.round(enemy.maxPosture * 0.38) posture damage to enemy; can trigger GUARD_BREAK & deathblowEligible; emits COMBAT_MIKIRI + HITSTOP_REQUEST(5) + CAMERA_SHAKE
  resolveHeadStomp({ player, enemy, pos = null }) {}
  // Deals Math.round(enemy.maxPosture * 0.32) posture damage to enemy; can trigger GUARD_BREAK & deathblowEligible; emits COMBAT_HEAD_STOMP + HITSTOP_REQUEST(5) + CAMERA_SHAKE
  resolveDeathblow({ attacker, target, isStealth = false }) {}
  // Strips 1 deathblowNodes, resets posture=0, clears deathblowEligible; if nodes===0 sets hp=0, alive=false, DEAD; clears player's resurrectionLocked; emits COMBAT_DEATHBLOW + HITSTOP_REQUEST(8) + CAMERA_SHAKE
}
```

### 5.6 `src/ai/guardAI.js` (Implemented by `coder-2`, Zero Three.js)
```js
export class GuardAI {
  constructor({ stats, eventBus = null, variant = 'guard' } = {}) {}
  tick(enemy, player, dt = FIXED_DT, context = {}) {}
  // Updates vel, yaw, actionState, actionFrame, actionDuration, isGuarding, perilousType, lungeSpeed, deathblowEligible, deathblowWindowFrames
  // Emits EVENTS.COMBAT_PERILOUS when entering PERILOUS_THRUST or PERILOUS_SWEEP
  onPlayerAttackBlockedOrDeflected(enemy, wasDeflect) {}
  isDeflectReady(enemy) {}
  enterGuardBreak(enemy) {}
  enterHitstun(enemy, frames = 16) {}
  enterDeathblowVictim(enemy) {}
}
```

### 5.7 `src/combat/playerFSM.js` M2 Extension (`coder-2`)
`tick(actor, inputState, cameraYaw, dt = FIXED_DT, context = {})` — strictly backwards compatible with 4-arg M1 calls!
- `context`: `{ lockedTarget, deathblowTarget, mikiriTarget, stompTarget, resolver }`
- Additional methods: `applyHitstun(actor, frames = 16)`, `applyGuardBreak(actor)`.

### 5.8 `src/ui/worldMarkers.js` (`coder-2`)
```js
export class WorldMarkers {
  constructor(mountEl) {}
  update(enemies, { camera, lockedTargetId = null, deathblowTargetId = null, viewportWidth = window.innerWidth, viewportHeight = window.innerHeight } = {}) {}
  dispose() {}
}
```

### 5.9 `src/physics/combatCollision.js` (`coder-1`)
```js
export function resolveActorSeparation(actors) {}
export class SweptBladeDetector {
  updateActorBlade(actorId, baseVec, tipVec) {}
  getActorBladeHistory(actorId) {} // returns { prevBase, prevTip, currBase, currTip, valid }
  checkSweepHit(attacker, target, attackMeta, substeps = 3) {} // returns { hit, hitPos, hitNormal }
}
```

### 5.10 `src/render/vfx.js` (`coder-1`)
```js
export class CombatVFX {
  constructor(scene) {}
  bindEvents(eventBus) {}
  updateBladeTrail(actorId, base, tip, active, isPerilous = false) {}
  spawnSparks(pos, normal, type = 'deflect') {} // 'deflect' | 'block' | 'hit' | 'mikiri' | 'deathblow'
  spawnShockwave(pos, colorHex = 0xffb86c) {}
  update(dt) {}
  dispose() {}
}
```

---

## 6. Milestone M3 Frozen Interface Contracts (Fluid Sword/Parry Overhaul + Stealth Backstab + 3-Guard Courtyard + Resurrection)

> [!IMPORTANT]
> **Backwards Compatibility:** Do NOT remove or rename any M0–M2 exports or break the existing 34 unit tests in `tests/combatLogic.test.html`. Keep `src/core/**`, `src/combat/**`, `src/ai/**`, and `src/stealth/**` **100% pure JS (zero Three.js / zero DOM imports)**.

### 6.1 Disjoint M3 File Ownership
| Owner | Allowed Paths |
|---|---|
| **`coder-1`** (`gemini-4-neon-high`) | `src/core/{constants,eventBus,actorState}.js` (append M3 only), `src/rig/{poseLibrary,poseAnimator,humanoidRig}.js` (fluid sword & parry overhaul), `src/render/{environment,vfx}.js`, `src/level/courtyardLevel.js`, `src/main.js` |
| **`coder-2`** (`gemini-helium-high`) | `src/stealth/{detection,backstab}.js`, `src/ai/guardAI.js`, `src/combat/playerFSM.js`, `src/ui/{worldMarkers,hud}.js`, `src/audio/soundEngine.js` |
| **`qa-1`** (`gemini-4-carbon-high`) | `tests/**` |

### 6.2 Additions to `src/core/eventBus.js`
Append to `EVENTS`:
```js
STEALTH_AWARENESS: 'stealth:awareness',
STEALTH_ALERT: 'stealth:alert',
PLAYER_DIED: 'player:died',
```

### 6.3 Additions to `src/core/constants.js`
Append to `ACTIONS`:
```js
STEALTH_DEATHBLOW: 'STEALTH_DEATHBLOW',
PLUNGE_DEATHBLOW: 'PLUNGE_DEATHBLOW',
```

Add `STEALTH_CONFIG`:
```js
export const STEALTH_CONFIG = Object.freeze({
  maxVisionRange: 16.0,
  verticalTolerance: 3.5,
  centralFovCos: 0.819,    // ~±35°
  peripheralFovCos: 0.375, // ~±68°
  peripheralMult: 0.35,
  rearSenseRadius: 1.8,
  rearSenseRate: 60,
  grassVisionCap: 2.4,
  concealment: Object.freeze({
    open: 1.0,
    crouch: 0.55,
    shadow: 0.65,
    crouchGrass: 0.12,
  }),
  fillRateBase: 52,
  decayRate: 16,
  investigateDurationSec: 4.0,
  combatLoseLosSec: 10.0,
  alertRadius: 15.0,
  directAlertRadius: 9.0,
  losCheckIntervalTicks: 6,
  backstabDist: 2.3,
  backstabMaxDy: 0.8,
  backstabRearDot: -0.30,
  plungeMinDy: 1.3,
  plungeDist: 2.9,
  soundRadii: Object.freeze({
    crouch: 1.2,
    walk: 4.5,
    sprint: 9.5,
    jumpLand: 7.5,
    clash: 14.0,
    whistle: 16.0,
  }),
});
```

### 6.4 Additions to `src/core/actorState.js`
Add defaults:
```js
lastKnownPos: null,
investigateTimer: 0,
loseLosTimer: 0,
patrolWaypoints: null,
patrolIndex: 0,
insideShadow: false,
stealthManaged: false,
```

### 6.5 `src/stealth/detection.js` (`coder-2`, zero Three.js)
```js
export class StealthDetection {
  constructor({ eventBus = null } = {}) {}
  bindEvents(eventBus, getEnemiesFn = null) {}
  onSoundEvent(payload, enemies) {} // payload: { pos, radius, sourceId }
  tick(enemies, player, { raycastLOS = null, dt = FIXED_DT, tickIndex = 0 } = {}) {}
  // raycastLOS(originVec, dirVec, maxDist) -> { hit: boolean, distance: number }
  // Updates enemy.awareness (0..100), enemy.awarenessState ('UNAWARE'|'SUSPICIOUS'|'ALERT'),
  // enemy.lastKnownPos, enemy.investigateTimer, enemy.loseLosTimer.
  // Emits EVENTS.STEALTH_ALERT when transitioning to ALERT and cascades radial alert (15m / direct 9m).
}
```

### 6.6 `src/stealth/backstab.js` (`coder-2`, zero Three.js)
```js
export class BackstabSystem {
  findStealthDeathblowTarget(player, enemies) {}
  // Returns { target, type: 'BACKSTAB' | 'PLUNGE' } | null
  // Checks UNAWARE/SUSPICIOUS enemies (or non-ALERT).
  // BACKSTAB: horiz dist <= 2.3m, |dy| <= 0.8m, dot(enemyForward, dirToPlayer) <= -0.30 (or crouched inside grass within 2.3m).
  // PLUNGE: !player.grounded, player.pos.y - enemy.pos.y >= 1.3m, horiz dist <= 2.9m.
  executeStealthDeathblow({ player, target, type = 'BACKSTAB', resolver }) {}
  // Returns { executed: boolean, killed: boolean, remainingNodes: number }
}
```

### 6.7 `PoseAnimator` Fluid Impulse API (`coder-1`)
```js
triggerParryRaise(side = 1) {}    // Crisp 3-frame diagonal katana raise impulse on entering GUARD
triggerDeflectRecoil(side = 1) {} // Elastic steel deflection recoil (alternating left/right angle)
triggerBlockRecoil() {}           // Heavy absorbed heel/shoulder pushback on normal BLOCK
```

### 6.8 `CombatVFX` M3 Additions (`coder-1`)
```js
spawnResurrectBurst(pos) {}
spawnStealthSlash(pos) {}
```

### 6.9 `HUD` Death/Resurrection API & `WorldMarkers` M3 Update (`coder-2`)
- `hud.showDeathOverlay({ visible, canResurrect, locked, nodes })`
- `worldMarkers.update(enemies, { camera, projectFn, lockedTargetId, deathblowTargetId, stealthTarget, viewportWidth, viewportHeight })`
  - `stealthTarget`: `{ target, type: 'BACKSTAB' | 'PLUNGE' } | null`
- `soundEngine.playStealthAlert()` & `soundEngine.playBackstab()`
