# Task Brief: `coder-2` — M2 Combat Resolver, Guard AI, World Markers, Audio & HUD Duel Upgrade

**Model:** `gemini-helium-high`  
**Workspace:** `C:\Users\User\VibeCode\Game`  
**Mandatory References:** `docs/CONTRACTS.md` (Section 5!), `docs/research/sekiro-threejs-research.md`

## Ownership & Safety Rules
- **ONLY** edit files in your owned paths:
  `src/combat/**`, `src/ai/**`, `src/ui/**`, `src/audio/**`.
- Do **NOT** touch `src/core/**`, `src/render/**`, `src/physics/**`, `src/rig/**`, `src/level/**`, `src/main.js`, or `tests/**`.
- Keep `src/combat/**` and `src/ai/**` **100% pure JS (ZERO Three.js / ZERO DOM imports)**!
- Preserve **100% backwards compatibility** with all 20 existing M1 unit tests in `tests/combatLogic.test.html`!
- Do **NOT** spawn subagents.

## Deliverables

1. **`src/combat/combatResolver.js` (`export class CombatResolver`, pure JS):**
   - Constructor: `{ stats, eventBus = null }`.
   - **`resolveWeaponHit({ attacker, defender, defenderDeflect = null, defenderAI = null, attackMeta, hitPos = null, hitNormal = null })`:**
     - If `!attacker.alive || !defender.alive`: return `{ outcome: 'INVULN', hpDamage: 0, postureDamage: 0, attackerPostureBroken: false, defenderPostureBroken: false }`.
     - If `defender.iFrames > 0`: return `'IFRAME'`.
     - If `defender.actionState` is in `DEATHBLOW | MIKIRI | HEAD_STOMP | RESURRECTING`: return `'INVULN'`.
     - If `attackMeta.hitType === 'LOW_SWEEP'` and `(defender.pos.y - attacker.pos.y) >= 0.65`: return `'JUMPED_SWEEP'`.
     - **Deflect Check:**
       - For Player defending (`defender.faction === 'player'`): `defenderDeflect?.isDeflectActive() && attackMeta.perilousType !== 'SWEEP' && attackMeta.perilousType !== 'GRAB'`.
       - For Enemy defending (`defender.faction !== 'player'`): `defenderAI?.isDeflectReady?.(defender) && attackMeta.perilousType === 'NONE'`.
       - On **True Deflect**: 0 HP dmg; call `defenderDeflect?.onDeflectSuccess()` (player) or `defenderAI?.onPlayerAttackBlockedOrDeflected(defender, true)` (enemy). Defender takes `attackMeta.deflectPostureDmg * 0.5` posture (`isTrueDeflect: true` → **99% no-break invariant!**). Attacker takes `attackMeta.deflectPostureDmg` posture (if attacker breaks → set `attacker.deathblowEligible = true`, `deathblowWindowFrames = 180`). Emit `EVENTS.COMBAT_DEFLECT`, `EVENTS.HITSTOP_REQUEST` (4), `EVENTS.CAMERA_SHAKE` (0.28).
     - **Block Check:**
       - Allowed if `defender.isGuarding && attackMeta.perilousType === 'NONE'` (or `pierceGuardChip < 1.0`).
       - Apply chip HP dmg (`Math.round(attackMeta.hpDmg * (attackMeta.pierceGuardChip || 0))`) and full `attackMeta.postureDmg`.
       - If enemy blocked: call `defenderAI?.onPlayerAttackBlockedOrDeflected(defender, false)`.
       - If defender posture broken: set `defender.deathblowEligible = true`, `deathblowWindowFrames = 180`, emit `EVENTS.COMBAT_GUARD_BREAK` + `EVENTS.CAMERA_SHAKE` (0.36), return `'GUARD_BREAK'`. Else emit `EVENTS.COMBAT_BLOCK` + `EVENTS.HITSTOP_REQUEST` (2) + `EVENTS.CAMERA_SHAKE` (0.14), return `'BLOCK'`.
     - **Unblocked Hit:**
       - Apply full `attackMeta.hpDmg` and `attackMeta.postureDmg`.
       - If `defender.hp === 0` or posture broken: mark `defender.deathblowEligible = (defender.alive && postureBroken)`, emit `EVENTS.COMBAT_HIT` (+ `COMBAT_GUARD_BREAK` if broken), `HITSTOP_REQUEST` (3), `CAMERA_SHAKE` (0.22). Return `'HIT'` (or `'GUARD_BREAK'` if posture broke while alive).
   - **`resolveMikiriCounter({ player, enemy, pos = null })`:**
     - Deals `Math.round(enemy.maxPosture * 0.38)` posture dmg to enemy (`isPlayer: false`); if broken sets `enemy.deathblowEligible = true`, `deathblowWindowFrames = 180`, `enemy.actionState = ACTIONS.GUARD_BREAK`. Emits `EVENTS.COMBAT_MIKIRI`, `HITSTOP_REQUEST` (5), `CAMERA_SHAKE` (0.45).
   - **`resolveHeadStomp({ player, enemy, pos = null })`:**
     - Deals `Math.round(enemy.maxPosture * 0.32)` posture dmg to enemy (`isPlayer: false`); if broken sets `enemy.deathblowEligible = true`, `deathblowWindowFrames = 180`, `enemy.actionState = ACTIONS.GUARD_BREAK`. Emits `EVENTS.COMBAT_HEAD_STOMP`, `HITSTOP_REQUEST` (5), `CAMERA_SHAKE` (0.45).
   - **`resolveDeathblow({ attacker, target, isStealth = false })`:**
     - Decrements `target.deathblowNodes = Math.max(0, (target.deathblowNodes || 1) - 1)`, sets `target.posture = 0`, `target.deathblowEligible = false`, `target.deathblowWindowFrames = 0`.
     - If `target.deathblowNodes === 0`: `target.hp = 0`, `target.alive = false`, `target.actionState = ACTIONS.DEAD`.
     - Calls `stats.clearResurrectionLock(attacker)` if `attacker.faction === 'player'`.
     - Emits `EVENTS.COMBAT_DEATHBLOW`, `HITSTOP_REQUEST` (8), `CAMERA_SHAKE` (0.65).

2. **`src/ai/guardAI.js` (`export class GuardAI`, pure JS):**
   - Constructor: `{ stats, eventBus = null, variant = 'guard' }`.
   - Authentic Sekiro **push-and-pull clash AI**:
     - `isDeflectReady(enemy)`: returns `true` when enemy is alive, in `GUARD` / `IDLE` / `MOVE`, and `_blockedHits >= 1` (`_blockedHits >= 2` for basic `'guard'` variant so player gets 1–2 hits before deflect clash!).
     - `onPlayerAttackBlockedOrDeflected(enemy, wasDeflect)`:
       - Increments `_blockedHits`. When `wasDeflect` is `true`, resets `_blockedHits = 0`, immediately interrupts into a snappy counter-slash (`ENEMY_SLASH_1`) so the player hears the metallic clang and gets to deflect right back!
     - `tick(enemy, player, dt = FIXED_DT, context = {})`:
       - Handles `DEAD`, `GUARD_BREAK` (staggers `90f` or `180f` while `deathblowEligible` counts down), `HITSTUN`, and combat decision tree inside engagement range (`14m`).
       - Distance bands: `< 2.6m` (2-hit slash combo, occasional `ENEMY_OVERHEAD`, `PERILOUS_THRUST` for mikiri practice, or `PERILOUS_SWEEP` for jump-stomp practice!), `2.6–6.5m` (closing walk/strafe or dash slash), `> 6.5m` (advance toward player).
       - Emits `EVENTS.COMBAT_PERILOUS` (`{ attackerId: enemy.id, type: enemy.perilousType }`) on frame `1` of entering `PERILOUS_THRUST` or `PERILOUS_SWEEP`.
       - Increments `enemy.attackInstanceId` on every new attack so swept blade detector registers each swing once.
       - Ticks enemy posture recovery (`stats.tickPostureRecovery(enemy, dt, { isPlayer: false })`) when not attacking/staggered.
     - Helpers: `enterGuardBreak(enemy)`, `enterHitstun(enemy, frames = 16)`, `enterDeathblowVictim(enemy)`.

3. **Upgrade `src/combat/playerFSM.js` (keep 100% M1 test compatibility!):**
   - Extend signature to `tick(actor, inputState, cameraYaw, dt = FIXED_DT, context = {})`.
   - `context`: `{ lockedTarget = null, deathblowTarget = null, mikiriTarget = null, stompTarget = null, resolver = null }`.
   - When `context.lockedTarget?.alive`, orient `actor.yaw` smoothly toward `lockedTarget` during locomotion/guard/attack (Sekiro lock-on strafing!).
   - **Deathblow Execution:** When pressing `'attack'` while `context.deathblowTarget` is provided, enter `ACTIONS.DEATHBLOW` (`FRAME_DATA.DEATHBLOW`), invulnerable, snap/face target, call `context.resolver?.resolveDeathblow(...)` at active frame `12`.
   - **Mikiri Counter:** When pressing `'dodge'` while `context.mikiriTarget` is provided (and grounded, not dodging backwards), enter `ACTIONS.MIKIRI` (`36f`), invulnerable, call `context.resolver?.resolveMikiriCounter(...)`.
   - **Jump Head Stomp:** When pressing `'jump'` while airborne (`!actor.grounded`) and `context.stompTarget` is provided, enter `ACTIONS.HEAD_STOMP` (`24f`), bounce upward (`actor.vel.y = 7.4`), call `context.resolver?.resolveHeadStomp(...)`.
   - Increment `actor.attackInstanceId` on every new attack state (`ATTACK_1/2/3`, `CHARGED_THRUST`).
   - Add methods `applyHitstun(actor, frames = 16)` and `applyGuardBreak(actor)`.

4. **`src/ui/worldMarkers.js` (`export class WorldMarkers`):**
   - Projects 3D enemy anchor positions (`pos.y + 1.15` for chest/deathblow orb, `pos.y + 1.95` for overhead bars, `pos.y + 1.35` for lock-on dot) to screen CSS transforms using `camera.matrixWorldInverse` & `camera.projectionMatrix` (**no Three.js import needed** — pass `enemy.pos` and multiply by `camera`'s `projectionMatrix` / `matrixWorldInverse` elements OR accept an optional `projectFn(worldPos)` callback from `main.js`! Accepting `projectFn(x,y,z) -> { x, y, visible }` is even cleaner and zero-Three.js!).
   - Renders:
     - Crisp glowing **white Lock-On dot** on locked target.
     - Pulsing **HDR-feeling crimson Deathblow orb** + `[LMB] DEATHBLOW` on eligible enemies.
     - Floating **Enemy Vitality + Posture mini-bar** above damaged/posture-pressured/locked enemies.
   - `dispose()` removes all marker DOM nodes cleanly.

5. **Upgrade `src/ui/hud.js` & `src/audio/soundEngine.js`:**
   - In `hud.js`: accept optional `info.lockedEnemy` to render a sleek top-center/upper-left **Enemy Duel Vitality + Posture + Deathblow Orbs bar**, add `Tab/Q Lock-On` to the bottom-right control legend, and add locked enemy state/HP/posture lines to the `F1` Debug panel.
   - In `soundEngine.js`: add `playMikiri()` (heavy metallic stomp lock + resonant steel ring) and `playHeadStomp()` (crisp boot impact + air vault whoosh), bound to `EVENTS.COMBAT_MIKIRI` and `EVENTS.COMBAT_HEAD_STOMP`.

## Verification & Reporting
- Verify bracket/brace balance and **ZERO Three.js / DOM imports** in `src/combat/**` and `src/ai/**`.
- Report back concisely via:
  ```sh
  hc send t4 "coder-2 done (M2): <summary of modules built & exports>"
  ```
  If blocked, send `hc send t4 "coder-2 blocked: <reason>"`.
