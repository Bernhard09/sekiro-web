# Task Brief: `coder-2` — M3 Stealth Detection, Backstab/Plunge, Guard Patrol AI, Death/Resurrection UI & Audio

**Model:** `gemini-helium-high`  
**Workspace:** `C:\Users\User\VibeCode\Game`  
**Mandatory References:** `docs/CONTRACTS.md` (Section 6!), `docs/research/sekiro-threejs-research.md`

## Ownership & Safety Rules
- **ONLY** edit files in your owned paths:
  `src/stealth/**`, `src/ai/**`, `src/combat/**`, `src/ui/**`, `src/audio/**`.
- Do **NOT** touch `src/core/**`, `src/render/**`, `src/physics/**`, `src/rig/**`, `src/level/**`, `src/main.js`, or `tests/**`.
- Keep `src/combat/**`, `src/ai/**`, AND `src/stealth/**` **100% pure JS (ZERO Three.js / ZERO DOM imports)**!
- Preserve **100% backwards compatibility** with all 34 existing M1+M2 tests in `tests/combatLogic.test.html`!
- Do **NOT** spawn subagents.

## Deliverables

1. **`src/stealth/detection.js` (`export class StealthDetection`, pure JS):**
   - Constructor: `{ eventBus = null }`.
   - Implements the full research-backed Sekiro stealth AI:
     - **Dual-Zone Vision Cone:** `maxVisionRange = 16m`, `verticalTolerance = 3.5m`, central cone (`±35°`, `zoneMult = 1.0`), peripheral cone (`±68°`, `zoneMult = 0.35`).
     - **Rear Sixth-Sense Bubble:** Within `1.8m` behind guard if player is **NOT crouched** → `+60/s` awareness!
     - **Throttled BVH LOS:** Run `raycastLOS(eyePos, dir, dist)` every `6` ticks per guard (staggered by enemy index); cache last LOS boolean between checks so 3 guards cost only `0.5` raycasts/tick!
     - **Concealment Multipliers:** `open = 1.0`, `crouch = 0.55`, `shadow = 0.65`, **`crouch + insideGrass = 0.12`** (and effective vision distance clamped to **`2.4m`**!).
     - **Awareness States:** `0` = `'UNAWARE'`, `1..99` = `'SUSPICIOUS'` (stores `lastKnownPos`, resets `investigateTimer = 4.0s`, decays `-16/s` when LOS broken), `100` = `'ALERT'` (emits `EVENTS.STEALTH_ALERT` and cascades radial alert: `<= 9m` → instant `ALERT`, `<= 15m` → at least `70` `SUSPICIOUS`!). If `loseLosTimer >= 10s`, drops back to `'SUSPICIOUS'`.
     - **`onSoundEvent(payload, enemies)`:** Maps sound radius (`crouch 1.2m`, `walk 4.5m`, `sprint 9.5m`, `clash 14m`) → raises nearby `UNAWARE`/`SUSPICIOUS` enemies' awareness and sets `lastKnownPos`.
     - **`bindEvents(eventBus, getEnemiesFn)`:** Subscribes to `STEALTH_SOUND`, `ACTOR_FOOTSTEP`, `COMBAT_DEFLECT`, `COMBAT_BLOCK`, `COMBAT_HIT`.

2. **`src/stealth/backstab.js` (`export class BackstabSystem`, pure JS):**
   - `findStealthDeathblowTarget(player, enemies)`:
     - Only checks living enemies NOT in `'ALERT'` state (Wait: allow `PLUNGE` if enemy is `UNAWARE`, `SUSPICIOUS`, OR `GUARD_BREAK`).
     - **Ground Backstab:** `horizDist <= 2.3m`, `|player.pos.y - enemy.pos.y| <= 0.8m`, `dot(enemyForward, normalize(player - enemy)) <= -0.30` (using convention `enemyForward = (-sin(yaw), 0, -cos(yaw))`) OR `player.crouched && player.insideGrass && horizDist <= 2.3m`.
     - **Aerial Plunging Deathblow:** `!player.grounded && (player.pos.y - enemy.pos.y) >= 1.3m && horizDist <= 2.9m`.
     - Prefer `'PLUNGE'` if eligible while airborne, otherwise `'BACKSTAB'`.
   - `executeStealthDeathblow({ player, target, type = 'BACKSTAB', resolver })`:
     - Calls `resolver.resolveDeathblow({ attacker: player, target, isStealth: true })` and returns `{ executed: true, killed: !target.alive, remainingNodes: target.deathblowNodes }`.

3. **Upgrade `src/ai/guardAI.js` (keep 100% M2 test compat!):**
   - When `enemy.stealthManaged` is **`true`**:
     - If `enemy.awarenessState === 'UNAWARE'`: gently follow `enemy.patrolWaypoints` (speed `1.55 m/s`, pausing `1.4s` at each waypoint and turning smoothly) or hold lookout yaw scan (`±12°` slow head/body sweep). Do NOT attack!
     - If `enemy.awarenessState === 'SUSPICIOUS'`: stop patrolling, turn/walk cautiously (`2.2 m/s`) toward `enemy.lastKnownPos` while `investigateTimer > 0`. Do NOT attack until `ALERT`!
     - If `enemy.awarenessState === 'ALERT'`: engage full Sekiro clash combat tree!
   - When `enemy.stealthManaged` is **`false` / undefined** (existing M2 unit tests!): behave **identically** to M2 so all 34 existing tests keep passing untouched!

4. **Upgrade `src/combat/playerFSM.js` (keep 100% M1+M2 test compat!):**
   - Support `context.stealthTarget` (`{ target, type: 'BACKSTAB' | 'PLUNGE' }`):
     - When pressing `'attack'` while `stealthTarget` is active: enter `ACTIONS.PLUNGE_DEATHBLOW` (if `type === 'PLUNGE'`) or `ACTIONS.STEALTH_DEATHBLOW` (if `type === 'BACKSTAB'`), face target, invulnerable, snap/resolve via `context.resolver?.resolveDeathblow({ attacker: actor, target, isStealth: true })` at active frame `10` (emitting `COMBAT_DEATHBLOW`).
   - Clean `DEAD` → `RESURRECTING` transition on `'heal'` / `'interact'` / `'attack'` when `stats.triggerResurrection(actor)` succeeds (`RESURRECTING` plays `FRAME_DATA.RESURRECTING` duration, restores control smoothly at end, emits `EVENTS.PLAYER_RESURRECT`).

5. **Upgrade `src/ui/worldMarkers.js` & `src/ui/hud.js` & `src/audio/soundEngine.js`:**
   - **`worldMarkers.js`:**
     - Add crisp **3-state awareness chevron** above non-alert/suspicious guards (`UNAWARE` hidden, `SUSPICIOUS` yellow filling diamond/triangle proportional to `awareness/100`, `ALERT` sharp crimson exclamation flash).
     - Show `[LMB] BACKSTAB` or `[LMB] PLUNGE` pulsing crimson Deathblow orb when `stealthTarget?.target?.id === enemy.id`!
   - **`hud.js`:**
     - Add `showDeathOverlay({ visible, canResurrect, locked, nodes })`: iconic dramatic crimson **`死 — DEATH`** banner with `[LMB / R] RESURRECT` (when `canResurrect`) or **`BLACK INK LOCKED — DEFEAT ENEMY TO RECOVER`** badge + `[E] RETURN TO IDOL`.
     - Add `HIDDEN` emerald-silver badge when `playerActor.crouched && info.insideGrass`, and show `Nearest Awareness` in `F1` debug panel.
   - **`soundEngine.js`:**
     - Add `playStealthAlert()` (sharp suspense bowed-string/shamisen sting) bound to `EVENTS.STEALTH_ALERT`.
     - Add `playBackstab()` (crisp muffled steel pierce + tight sub-bass thump).

## Verification & Reporting
- Verify brace/paren balance and **ZERO Three.js / DOM imports** in `src/combat/**`, `src/ai/**`, and `src/stealth/**`.
- Report concise summary via:
  ```sh
  hc send t4 "coder-2 done (M3): <summary of stealth detection, backstab, patrol AI, death/resurrection UI & audio>"
  ```
  If blocked, send `hc send t4 "coder-2 blocked: <reason>"`.
