# Task Brief: `coder-1` — M3 Fluid Sword & Parry Animation Overhaul, Stealth Courtyard & Resurrection Wiring

**Model:** `gemini-4-neon-high`  
**Workspace:** `C:\Users\User\VibeCode\Game`  
**Mandatory References:** `docs/CONTRACTS.md` (Section 6!), `docs/research/sekiro-threejs-research.md`

## Ownership & Safety Rules
- **ONLY** edit files in your owned paths:
  `src/core/{constants,eventBus,actorState}.js` (append M3 only), `src/rig/{poseLibrary,poseAnimator,humanoidRig}.js`, `src/render/{environment,vfx}.js`, `src/level/courtyardLevel.js`, `src/main.js`.
- Do **NOT** touch `src/combat/**`, `src/ai/**`, `src/stealth/**`, `src/audio/**`, `src/ui/**`, or `tests/**`.
- Do **NOT** spawn subagents.

## Step 0 (Do FIRST so `coder-2` and `qa-1` are unblocked!)
1. Append `STEALTH_AWARENESS`, `STEALTH_ALERT`, `PLAYER_DIED` to `EVENTS` in `src/core/eventBus.js`.
2. Append `STEALTH_DEATHBLOW`, `PLUNGE_DEATHBLOW` to `ACTIONS` and add `STEALTH_CONFIG` to `src/core/constants.js` per `docs/CONTRACTS.md` Section 6.3.
3. Append `lastKnownPos: null`, `investigateTimer: 0`, `loseLosTimer: 0`, `patrolWaypoints: null`, `patrolIndex: 0`, `insideShadow: false`, `stealthManaged: false` to `createActorState()` in `src/core/actorState.js`.

## Part A — Fluid Sword & Parry Animation Overhaul (`src/rig/`)
The user playtested M2 and noted: *"animasi pedang dan parry masih kaku — buat agar lebih fluid"*. Fix the root causes at the engine level so combat feels **whip-sharp, organic, and responsive like Sekiro**:

1. **Replace laggy continuous exponential damping in `poseAnimator.js`:**
   - Currently `alpha = 1 - Math.exp(-safeDt / blendTime)` runs EVERY frame even inside active attacks, smearing out fast swings and killing overshoot/impact!
   - **New Architecture:** Use a **state-transition cross-fade** (`_prevPose` snapshot captured when `action` changes, cross-faded cleanly over `transitionDuration` — `0.032s` for deflect/guard snap, `0.055s` for combo chains, `0.085s` for locomotion — then **100% direct 1:1 evaluation** of the clip curve!).
2. **Add Secondary Impulse Spring Layer in `poseAnimator.js`:**
   - Critically damped spring offsets (`pos`, `vel`) layered additively on top of `pelvisY`, `spine`, `chest`, `shoulderR`, `forearmR`, `handR`, and `weapon`!
   - Implement exact contract methods:
     - `triggerParryRaise(side = 1)`: snappy 3-frame upward katana whip + slight shoulder twist when entering `GUARD` (instant visual parry anticipation!).
     - `triggerDeflectRecoil(side = 1)`: crisp elastic steel clash bounce alternating left/right blade tilt (`side` alternates `+1/-1` on consecutive deflects!) with subtle torso recoil and wrist whip.
     - `triggerBlockRecoil()`: heavier low absorbed shoulder/elbow/pelvis sink (`-0.06 m` drop, damped recovery) so **Deflect vs Block** feels unmistakably distinct!
3. **Upper/Lower-Body Split while Guarding & Moving:**
   - When `action === ACTIONS.GUARD` and `speed > 0.35`, animate `thighL/shinL/thighR/shinR` + hip sway with `evaluateLocomotionPose()` while keeping `spine/chest/arms/weapon` locked onto the fluid Guard pose!
4. **Upgrade `poseLibrary.js` Sword Curves to 5–6 Dense Keyframes:**
   - Add **`handR` wrist drag & whip** (wrist lags behind forearm during acceleration, then snaps past neutral on follow-through!) and **full hip→spine→chest→shoulder kinetic chain timing** (hips rotate first, torso follows, blade whips last!).
   - Upgrade `ATTACK_1` (diagonal right→left draw-cut), `ATTACK_2` (fluid reverse rising slash), `ATTACK_3` (weighty spinning overhead cleave), `CHARGED_THRUST` (deep coil → explosive spear lunge → crisp recovery pull-back), `ENEMY_SLASH_1/2`, `ENEMY_OVERHEAD`, `PERILOUS_THRUST`, `PERILOUS_SWEEP`, `GUARD` (dynamic poised blade angle angled across chest with breathing sway).
   - Add fluid **`STEALTH_DEATHBLOW`**, **`PLUNGE_DEATHBLOW`**, and **`RESURRECTING`** (kneel → petal rise surge) clips!

## Part B — M3 Polish & Stealth Courtyard
1. **`src/render/environment.js`:** Fix the `PMREMGenerator` console warning (`sigmaRadians: 0.055` exceeded 20 samples) by reducing sigma from `0.055` to **`0.04`** so the browser console has **0 warnings and 0 errors**!
2. **`src/level/courtyardLevel.js`:**
   - Hide/shrink drifting ash petals within **`1.4 m` of `camera.position`** (pass `cameraPos` to `level.update(dt, elapsedSec, cameraPos)`) so white squares never flash right in front of the player's camera!
   - Update `getEnemySpawns()` to the **3-Guard Ashina Stealth Courtyard**:
     1. `{ id: 'lookout', variant: 'guard', pos: { x: 2.0, y: 0, z: 7.2 }, yaw: 0.4, patrolWaypoints: null, deathblowNodes: 1 }` (facing NE away from tall pampas grass — ideal first Stealth Backstab!)
     2. `{ id: 'patrol', variant: 'guard', pos: { x: -4.2, y: 0, z: -2.0 }, yaw: Math.PI * 0.5, patrolWaypoints: [{ x: -5.2, y: 0, z: -2.0 }, { x: 5.5, y: 0, z: -2.0 }], deathblowNodes: 1 }` (walks past grass & beneath the `+2.2 m` flanking ledge — ideal Plunging Deathblow!)
     3. `{ id: 'sentry', variant: 'elite', pos: { x: 0.0, y: 0, z: -13.0 }, yaw: Math.PI, patrolWaypoints: null, deathblowNodes: 2 }` (guards broken bridge to Torii Gate; 2 Deathblow orbs!)
   - Add `getShadowZones()` returning soft rectangular dark-shadow volumes along courtyard walls/under Torii eaves.
3. **`src/render/vfx.js`:**
   - Add `spawnResurrectBurst(pos)` (blooming crimson-petal ring + upward ember flash) and `spawnStealthSlash(pos)` (tight crimson horizontal tear burst).

## Part C — Wire M3 Stealth, Fluid Parry Impulses & Resurrection in `src/main.js`
1. Instantiate `StealthDetection({ eventBus })` and `BackstabSystem()`. Bind sound events (`stealthDetection.bindEvents(eventBus, () => enemies)`).
2. Set `enemy.stealthManaged = true`, assign `enemy.patrolWaypoints`, `enemy.deathblowNodes`, `enemy.maxDeathblowNodes` from `level.getEnemySpawns()`.
3. Update `player.insideShadow` each tick using `level.getShadowZones()`.
4. Call `stealthDetection.tick(enemies, player, { raycastLOS, dt, tickIndex })`.
5. Compute `stealthTarget = backstab.findStealthDeathblowTarget(player, enemies)` and pass `stealthTarget` in `playerFSM.tick(..., context)` and `worldMarkers.update(...)`.
6. **Fluid Parry/Clash Hooks:**
   - Track alternating `parrySide` (`+1 / -1`).
   - When player enters `GUARD`, call `shinobiRig.animator.triggerParryRaise(parrySide)`.
   - On `EVENTS.COMBAT_DEFLECT`: call `animator.triggerDeflectRecoil(parrySide)` on defender rig and toggle `parrySide = -parrySide`!
   - On `EVENTS.COMBAT_BLOCK`: call `animator.triggerBlockRecoil()` on defender rig!
7. **Resurrection ("Shadows Die Twice") Flow:**
   - When `!player.alive`: show `hud.showDeathOverlay({ visible: true, canResurrect: player.resurrectionNodes > 0 && !player.resurrectionLocked, locked: player.resurrectionLocked, nodes: player.resurrectionNodes })`.
   - Pressing `LMB` / `J` / `R` while dead & `canResurrect`: calls `stats.triggerResurrection(player)` → enters `RESURRECTING`, spawns `vfx.spawnResurrectBurst(player.pos)`, briefly staggers nearby enemies (`< 3.5 m`), hides overlay!
   - Pressing `E` while dead (or clicking respawn after lockout): respawns cleanly at Sculptor's Idol (`stats.restAtIdol(player)` + resets all 3 guards!).
8. Expose `stealthDetection` and `backstab` on `window.__GAME__`.
9. Pass `camera.position` to `level.update(rawDt, elapsedSec, camera.position)`.

## Verification & Reporting
1. Confirm `tests/verify_project.ps1` passes 5/5 (when peers finish) and zero syntax/import errors exist.
2. Report concise summary via:
   ```sh
   hc send t4 "coder-1 done (M3+FluidAnim): <summary of fluid swing/parry overhaul, 0 warnings, 3-guard stealth courtyard & resurrection wiring>"
   ```
   If blocked, send `hc send t4 "coder-1 blocked: <reason>"`.
