# Task Brief: `coder-1` — M1 Visual/Perf Polish + M2 Combat Physics, VFX, Lock-On & Duel Wiring

**Model:** `gemini-4-neon-high`  
**Workspace:** `C:\Users\User\VibeCode\Game`  
**Mandatory References:** `docs/CONTRACTS.md` (Section 5!), `docs/research/sekiro-threejs-research.md`

## Ownership & Safety Rules
- **ONLY** edit files in your owned paths:
  `src/core/{constants,eventBus,actorState,input}.js` (append M2 only — never remove M1 exports!), `src/render/**`, `src/physics/**`, `src/rig/**`, `src/level/**`, `src/main.js`.
- Do **NOT** touch `src/combat/**`, `src/ai/**`, `src/audio/**`, `src/ui/**`, or `tests/**`.
- Do **NOT** spawn subagents.

## Step 0 (Do FIRST so `coder-2` and `qa-1` are unblocked!)
1. Update `src/core/eventBus.js`: append `COMBAT_MIKIRI`, `COMBAT_HEAD_STOMP` to `EVENTS`.
2. Update `src/core/constants.js`: append M2 `ACTIONS`, `ATTACK_META`, and M2 `FRAME_DATA` entries per `docs/CONTRACTS.md` Section 5.3.
3. Update `src/core/actorState.js`: append `attackInstanceId: 0`, `deathblowEligible: false`, `deathblowWindowFrames: 0`.
4. Ensure `src/core/input.js` accepts **`Tab` OR `KeyQ` OR `MMB`** for `'lockOn'` buffering (calling `e.preventDefault()` on `Tab`).

## Part A — Fix ALL 6 M1 Playtest Polish Findings
1. **Create `src/render/proceduralPBR.js`:** Synthesize 6 crisp tileable procedural PBR texture sets using offscreen `<canvas>` / `DataTexture` (periodic 3×3 Sobel normal map + packed ORM `DataTexture`, `THREE.NoColorSpace` for non-color maps, `THREE.SRGBColorSpace` for albedo, copy `uv` → `uv1` where `aoMap` is used):
   - Wet Slate / Ashlar Stone (roughness `0.55–0.82` stone, `0.26–0.38` damp seams — eliminates flat blinding floor mirror!)
   - Aged Weathered Cedar Wood
   - Hammered Tamahagane Steel (katana)
   - Lacquered Samurai Armor (`Urushi`)
   - Temple Plaster (`Shikkui`)
   - Moss / Packed Soil
2. **Fix `src/render/environment.js` blinding white floor glare:**
   - In `_bakePMREM()`, drop `uMoonIntensity` to `0.42`, widen/soften the halo so the PMREM environment gives cool moody indigo reflections WITHOUT baking a blown-out HDR mirror strip across the floor. Keep the visible sky dome moon crisp & dramatic!
3. **Upgrade `src/level/courtyardLevel.js` (Draw calls `323 → <= 120` + visual upgrades):**
   - Switch materials to `proceduralPBR.js`.
   - **Merge static meshes by material** using `BufferGeometryUtils.mergeGeometries` and instance lanterns/posts so total `drawCalls <= 120` (remember to normalize attributes & ensure `uv1` if `aoMap` is enabled!).
   - Replace the solid half-sphere brazier dome with a **charcoal bed + layered flickering flame cones/cards**.
   - Upgrade **Tall Pampas Grass** to tapered curved blades with **silver moonlight-tipped color gradient** so stealth patches read unmistakably!
   - Add `getEnemySpawns()` returning 2 enemies:
     - `{ id: 'duelist', variant: 'guard', pos: { x: 0, y: 0, z: 3.5 }, yaw: Math.PI }` (faces south toward player spawn for immediate 1v1 duel!) — wait, double-check yaw convention: `yaw = 0` faces `-Z` (north), so `yaw = Math.PI` faces `+Z` (south toward player at `z = 18.2`)!
     - `{ id: 'sentry', variant: 'elite', pos: { x: 4.5, y: 0, z: -10.5 }, yaw: Math.PI }` (near bridge/Torii).
4. **Fix `src/rig/humanoidRig.js`, `src/rig/poseLibrary.js`, `src/rig/poseAnimator.js`:**
   - **Fix the M1 "wings/high-elbows" arm bug!** In `poseLibrary.js`, remember local arms hang along `-Y`; with `YXZ` Euler, positive `rx` swings `-Y` toward **`-Z`** (Wait: check right-hand rule! Rotating `(0, -1, 0)` around `+X` by `+θ`: `y' = -cos(θ), z' = -sin(θ)` → forward `-Z`! Rotating around `+Z` by **`+rz`**: `x' = +sin(θ)`! So on `shoulderR` at `+0.22`, **negative `rz` moves right arm OUTWARD**, positive `rz` moves INWARD!). Inspect `shoulderR` / `shoulderL` rotations AND `_solveLeftHandTwoBoneIK` pole vector & parent-relative quaternion math so arms hang naturally low & forward in a crisp **chudan-no-kamae** martial stance, NOT flared upward/back!
   - Make `sode` shoulder pauldrons sleek and angled downward hugging the deltoids (not flared high corners).
   - Refine shinobi hood/head silhouette (slightly rounder cowl, less blocky box) and soften the crimson Verlet scarf drape down the back from the collar (increase gravity/damping slightly so it drapes instead of jutting diagonally).
   - Add `variant: 'shinobi' | 'guard' | 'elite'` constructor option in `HumanoidRig` (guards wear conical iron *jingasa* hat + dark lacquered *do* + brass trim; elites wear taller horned *kabuto*-lite crest & crimson armor accent).
   - Add M2 pose clips to `poseLibrary.js`: `ENEMY_SLASH_1`, `ENEMY_SLASH_2`, `ENEMY_OVERHEAD`, `PERILOUS_THRUST` (low hip aim straight ahead), `PERILOUS_SWEEP` (deep crouch flat horizontal windup), `MIKIRI`, `HEAD_STOMP`, `HITSTUN`, `DEATHBLOW`.
5. **Fix `src/main.js` pointer-lock rejection:**
   - Wrap `canvas.requestPointerLock()` as `Promise.resolve(canvas.requestPointerLock?.()).catch(() => {})` so Chromium never emits an unhandled `NotAllowedError` promise rejection.

## Part B — M2 New Combat Engine Modules
1. **`src/physics/combatCollision.js`:**
   - `resolveActorSeparation(actors)`: horizontal soft capsule separation (`sepWeight` heavier for enemies/elites; skips pairs in `DEATHBLOW`, `MIKIRI`, or `HEAD_STOMP`).
   - `SweptBladeDetector`: stores previous & current world `{ base, tip }` per `actorId`, runs `substeps = 3` interpolated **segment-to-segment minimum distance** against target's upright hurtbox capsule (`radius + bladeRadius`), respects `attacker.hitIds` so each `attackInstanceId` hits at most once per target. Returns `{ hit, hitPos, hitNormal }`.
2. **`src/render/vfx.js` (`CombatVFX`):**
   - **Spark Pool:** `InstancedMesh` of 160 elongated HDR quads (`toneMapped: false` so bloom catches them!).
     - `'deflect'`: 30 bright orange-white sparks `[4.5, 2.3, 0.6]` aligned to clash velocity.
     - `'block'`: 10 muted yellow sparks `[1.4, 0.9, 0.3]`.
     - `'hit'`: 16 crimson-ember burst `[3.2, 0.45, 0.2]`.
     - `'mikiri'`: 34 golden-crimson flash burst.
     - `'deathblow'`: 42 dramatic crimson-white arc burst.
   - **Shockwave Ring:** Pooled additive billboard ring expanding `0.15 → 1.55m` in `150ms` on deflect/mikiri.
   - **Swept Katana Ribbon Trail:** Pre-allocated `BufferGeometry` ring buffer (`24` segments) per actor, additive fade, silver-white normal slash vs bright crimson-orange perilous slash!
   - Listen cleanly to `EVENTS.COMBAT_DEFLECT`, `COMBAT_BLOCK`, `COMBAT_HIT`, `COMBAT_MIKIRI`, `COMBAT_HEAD_STOMP`, `COMBAT_DEATHBLOW`.
3. **Upgrade `src/render/cameraRig.js`:**
   - Add `setLockedTarget(targetActorOrPos | null)`, auto-adjusting yaw/pitch to frame both player and locked enemy smoothly (slightly pulled back `4.3m` when locked!). Add `getLockedTargetId()` if helpful.
4. **Wire Full M2 1v1 Duel Loop in `src/main.js`:**
   - Instantiate enemies from `level.getEnemySpawns()`, each with `createActorState`, `HumanoidRig({ variant })`, and `GuardAI({ stats, eventBus, variant })`.
   - Instantiate `CombatResolver`, `SweptBladeDetector`, `CombatVFX`, `WorldMarkers`.
   - Implement Lock-On toggling (`Tab` / `Q` / `MMB`), auto-clearing on target death or distance `> 22m`.
   - Compute `deathblowTarget` (enemy `alive && deathblowEligible && dist <= 2.6m`), `mikiriTarget` (enemy in `PERILOUS_THRUST` frames `22..44 && dist <= 3.6m`), `stompTarget` (enemy in `PERILOUS_SWEEP` or airborne over head `dist <= 2.4m`).
   - Run fixed tick: `playerFSM.tick(player, inputState, cameraRig.getYaw(), dt, context)` → `guardAI.tick(enemy, player, dt)` → `worldBVH.resolveCapsule()` on player & living enemies → `resolveActorSeparation()` → update blade history from rigs → `SweptBladeDetector.checkSweepHit()` for active attack frames → `resolver.resolveWeaponHit()` (apply hitstun/guardbreak via `playerFSM` / `guardAI`).
   - Update `CombatVFX`, `WorldMarkers`, and `HUD` (pass `lockedEnemy` to `hud.update()`).
   - Idol rest (`E`) heals/resets player AND resets courtyard guards to spawn!
   - Expose `enemies`, `guardAIs`, `resolver`, `vfx`, `worldMarkers` on `window.__GAME__`.

## Verification & Reporting
1. Confirm every static ES import resolves and check `src/core/` remains zero Three.js.
2. Run a quick verification check via PowerShell (`tests/verify_project.ps1` if ready) and report concise summary to Orchestrator:
   ```sh
   hc send t4 "coder-1 done (M2+Polish): <summary of PBR, drawCalls, rig fix, VFX, duel wiring>"
   ```
   If blocked, send `hc send t4 "coder-1 blocked: <reason>"`.
