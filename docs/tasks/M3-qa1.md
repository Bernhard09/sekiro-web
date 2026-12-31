# Task Brief: `qa-1` — M3 Stealth, Backstab, Resurrection Tests & Fluid Animation Checklist

**Model:** `gemini-4-carbon-high`  
**Workspace:** `C:\Users\User\VibeCode\Game`  
**Mandatory References:** `docs/CONTRACTS.md` (Section 6!), `docs/tasks/M3-coder1.md`, `docs/tasks/M3-coder2.md`

## Ownership & Safety Rules
- **ONLY** create/edit files inside `C:\Users\User\VibeCode\Game\tests\`.
- Do **NOT** modify `src/`, `vendor/`, `index.html`, `server.ps1`, or `docs/`.
- Do **NOT** spawn subagents.

## Deliverables

1. **Extend `tests/combatLogic.test.html` (keep all 34 M1+M2 tests + add 12 M3 tests → 46 total!):**
   - Import `StealthDetection` from `../src/stealth/detection.js` and `BackstabSystem` from `../src/stealth/backstab.js`.
   - New M3 test assertions:
     1. Vision cone central FOV fills awareness rapidly; behind enemy outside rear sense stays `UNAWARE (0)`.
     2. Occluded BVH LOS (`raycastLOS` returns `{ hit: true }`) blocks vision gain completely.
     3. Crouching inside tall grass (`crouched: true, insideGrass: true`) dramatically reduces gain rate & caps range to `2.4m`.
     4. Non-crouched player within `1.8m` behind guard triggers sixth-sense awareness spike.
     5. Sound event (`sprint` radius `9.5m`) raises nearby guard to `SUSPICIOUS` with `lastKnownPos`.
     6. Entering `ALERT (100)` cascades alert to nearby guard within `9m` (`ALERT`) and `15m` (`SUSPICIOUS >= 70`) & emits `EVENTS.STEALTH_ALERT`.
     7. `BackstabSystem` detects `'BACKSTAB'` behind an `UNAWARE` guard (`dist <= 2.3m`), returns `null` when guard is `ALERT`.
     8. `BackstabSystem` detects `'PLUNGE'` when airborne `>= 1.3m` above enemy (`dist <= 2.9m`).
     9. `executeStealthDeathblow()` kills 1-node guard instantly & strips 1 node from 2-node elite guard.
     10. `GuardAI` with `stealthManaged: true` does NOT attack while `UNAWARE` (patrols waypoints) or `SUSPICIOUS` (investigates `lastKnownPos`), attacks once `ALERT`.
     11. `PlayerFSM` pressing `'attack'` with `stealthTarget` enters `STEALTH_DEATHBLOW` / `PLUNGE_DEATHBLOW`.
     12. `PlayerFSM` `DEAD → RESURRECTING` restores `50%` HP, locks subsequent revive (`resurrectionLocked === true`), and clears lockout upon landing Deathblow.

2. **Update `tests/verify_project.ps1` and `tests/verify_project.py`:**
   - Add `src/stealth/detection.js` and `src/stealth/backstab.js` to the required file list.
   - Extend zero-Three.js purity verification to enforce **`src/stealth/`** alongside `src/core/`, `src/combat/`, and `src/ai/`.

3. **Create `tests/M3-checklist.md`:**
   - Playtest checklist verifying:
     - **Fluid sword swings** (anticipation coil, wide arc, wrist whip, overshoot follow-through — no stiff lag!)
     - **Fluid parry & clash recoil** (snappy 3-frame raise whip, alternating left/right elastic deflect bounce vs heavy absorbed block pushback, upper/lower-body split when guard-walking)
     - **Zero console warnings/errors** (`PMREMGenerator` sigma fix verified!)
     - **No white ash-petal flashes** close to camera lens
     - **3-Guard Stealth Courtyard:** Lookout backstab (`HIDDEN` in pampas grass), Patrol Guard plunge deathblow from `+2.2m` ledge, Elite Sentry 2-node duel
     - **Yellow → Red awareness chevrons** + audio alert sting
     - **Resurrection (`死 — DEATH`) flow** + black-ink lockout + Sculptor's Idol respawn reset

## Reporting
- Write/update all files inside `tests/` right away.
- Report concisely via:
  ```sh
  hc send t4 "qa-1 done (M3 tests ready): <count of tests, updated verifier & checklist>"
  ```
  If blocked, send `hc send t4 "qa-1 blocked: <reason>"`.
