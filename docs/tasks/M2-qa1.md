# Task Brief: `qa-1` — M2 Combat Test Suite, Project Verifier Upgrade & Playtest Checklist

**Model:** `gemini-4-carbon-high`  
**Workspace:** `C:\Users\User\VibeCode\Game`  
**Mandatory References:** `docs/CONTRACTS.md` (Section 5!), `docs/tasks/M2-coder1.md`, `docs/tasks/M2-coder2.md`

## Ownership & Safety Rules
- **ONLY** create/edit files inside `C:\Users\User\VibeCode\Game\tests\`.
- Do **NOT** modify `src/`, `vendor/`, `index.html`, `server.ps1`, or `docs/`.
- Do **NOT** spawn subagents.

## Deliverables

1. **Extend `tests/combatLogic.test.html` (keep all 20 M1 tests + add 12+ M2 tests → 32+ total!):**
   - Import `CombatResolver` from `../src/combat/combatResolver.js` and `GuardAI` from `../src/ai/guardAI.js`.
   - New M2 assertions:
     - **`CombatResolver`:**
       1. Player deflects `ENEMY_SLASH_1` → `outcome === 'DEFLECT'`, `hpDamage === 0`, enemy takes `deflectPostureDmg`, player deflect at `98/100` posture clamps at `99` (`postureBroken === false`).
       2. Player deflects `PERILOUS_SWEEP` → NOT deflectable (takes hit!).
       3. Player jumps (`y >= 0.65`) over `PERILOUS_SWEEP` → `outcome === 'JUMPED_SWEEP'`, `hpDamage === 0`.
       4. Player dodge i-frames (`iFrames > 0`) → `outcome === 'IFRAME'`, `hpDamage === 0`.
       5. Player blocks `CHARGED_THRUST` → takes chip HP damage (`pierceGuardChip > 0`).
       6. Standard block at `100` posture → `outcome === 'GUARD_BREAK'`, `deathblowEligible === true`.
       7. `resolveMikiriCounter()` deals `>= 35%` enemy max posture & emits `COMBAT_MIKIRI`.
       8. `resolveHeadStomp()` deals `>= 30%` enemy max posture & emits `COMBAT_HEAD_STOMP`.
       9. `resolveDeathblow()` strips 1 `deathblowNodes`, resets posture to `0`, kills target at `0` nodes, and clears player `resurrectionLocked`.
     - **`GuardAI`:**
       10. Blocks hit 1, then `isDeflectReady()` becomes `true` / deflect triggers counter-slash (`ENEMY_SLASH_1`).
       11. Entering `PERILOUS_THRUST` or `PERILOUS_SWEEP` emits `EVENTS.COMBAT_PERILOUS`.
     - **`PlayerFSM` (M2 Context):**
       12. Pressing `'dodge'` with `mikiriTarget` enters `ACTIONS.MIKIRI` and calls `resolver.resolveMikiriCounter`.
       13. Pressing `'jump'` mid-air with `stompTarget` enters `ACTIONS.HEAD_STOMP` and vaults upward (`vel.y > 0`).
       14. Pressing `'attack'` with `deathblowTarget` enters `ACTIONS.DEATHBLOW`.

2. **Update `tests/verify_project.ps1` (and `tests/verify_project.py`):**
   - Add all new M2 files to the required file list:
     - `src/render/proceduralPBR.js`
     - `src/render/vfx.js`
     - `src/physics/combatCollision.js`
     - `src/combat/combatResolver.js`
     - `src/ai/guardAI.js`
     - `src/ui/worldMarkers.js`
   - Extend the zero-Three.js purity check to include **`src/ai/`** alongside `src/core/` and `src/combat/`.

3. **Create `tests/M2-checklist.md`:**
   - Structured M2 + M1-polish playtest checklist (no blinding floor glare, natural shinobi `chudan-no-kamae` arms & draped scarf, draw calls `<= 120`, layered brazier flame, tapered silver-tipped pampas grass, zero unhandled pointer-lock rejection, Lock-On `Tab`/`Q`, 1v1 deflect sparks & clang vs block thud, katana ribbon trails, Mikiri Counter, Jump Head Stomp, Deathblow orb & execution, Idol rest respawns guard).

## Reporting
- Write/update all files inside `tests/` right away.
- Note that `coder-1` and `coder-2` are editing in parallel; run a quick syntax check on your test files and wait to report until ready:
  ```sh
  hc send t4 "qa-1 done (M2 tests ready): <count of tests, updated verifier & checklist>"
  ```
  If blocked, send `hc send t4 "qa-1 blocked: <reason>"`.
