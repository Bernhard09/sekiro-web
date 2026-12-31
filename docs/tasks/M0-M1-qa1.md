# Task Brief: `qa-1` — M0 & M1 Automated Verification, Logic Test Suite & Playtest Checklist

**Model:** `gemini-4-carbon-high`  
**Workspace:** `C:\Users\User\VibeCode\Game`  
**Mandatory References:** `docs/CONTRACTS.md`, `docs/research/sekiro-threejs-research.md`

## Ownership & Safety Rules
- **ONLY** create/edit files inside `C:\Users\User\VibeCode\Game\tests\`.
- Do **NOT** modify `src/`, `vendor/`, `index.html`, `server.py`, or `docs/`.
- Do **NOT** spawn subagents.

## Deliverables

1. **`tests/combatLogic.test.html`:**
   - Self-contained browser ES Module test runner (served at `http://127.0.0.1:8080/tests/combatLogic.test.html`) with dark-themed pass/fail table UI, total count summary, and `window.__QA_RESULTS__ = { passed, failed, total, failures: [] }`.
   - Imports directly from `../src/core/*` and `../src/combat/*` per `docs/CONTRACTS.md` (zero Three.js dependency).
   - Required test suites:
     - **`DeflectSystem`:**
       - First press yields 12-frame active window.
       - Anti-spam narrowing sequence on rapid re-taps: `12 → 6 → 4 → 2 → 0`.
       - Leaving guard untapped for 30 frames resets spam count back to 0 (next press = 12f).
       - `onDeflectSuccess()` immediately resets spam count to 0 and activates 12-frame counter-slash bonus.
     - **`CombatStats`:**
       - Vitality recovery tier multipliers: `>75% = 1.0`, `50-75% = 0.66`, `25-50% = 0.33`, `<=25% = 0.01` (player) / `0.0` (enemy).
       - Posture recovery pauses for exactly `96` frames (`1.6s`) after taking posture damage.
       - Holding guard accelerates player posture recovery by `2.2×`.
       - **99% No-Break Invariant:** True deflect on player at `98/100` posture clamps at `99` and returns `postureBroken: false`.
       - Standard block / hit at `100` posture returns `postureBroken: true`.
       - Healing Gourd respects `3` max charges and caps HP at `maxHp`.
       - Resurrection restores `50%` HP, resets posture to `0`, locks subsequent revives (`resurrectionLocked = true`), and `clearResurrectionLock()` unlocks it.
       - `restAtIdol()` restores full HP, clears posture, refills gourd, restores primary revive node, clears lockout.
     - **`PlayerFSM`:**
       - Idle → Move → Crouch toggles height (`1.80 → 1.30`) and limits speed (`<= 2.4 m/s`).
       - Jump triggers inside `6`-frame coyote time after walking off a ledge, fails at frame `7`.
       - Dodge sets `11` i-frames (`actor.iFrames === 11` on start and counts down).
       - 3-hit light attack combo chains cleanly `ATTACK_1 → ATTACK_2 → ATTACK_3`.
       - **Deflect-Cancel:** Pressing Deflect during `ATTACK_1` startup frames `1..6` cancels immediately into `GUARD`.
       - Charged thrust triggers from `'chargedThrust'` buffer.
     - **`FixedLoop`:**
       - `requestHitstop(4)` causes `stepOnce()` to call `onPollInput` 4 times while skipping `onFixedTick` 4 times, then resuming on tick 5.
     - **`EventBus`:**
       - `on`/`emit`/`off` and unsubscribe callback work properly.

2. **`tests/verify_project.py`:**
   - Python 3 automated project integrity verifier (runnable via `python tests/verify_project.py`):
     - Checks required M0/M1 file tree exists (`server.py`, `index.html`, `src/main.js`, `src/core/*`, `src/combat/*`, `src/audio/soundEngine.js`, `src/ui/hud.js`, `src/render/*`, `src/physics/worldBVH.js`, `src/rig/*`, `src/level/courtyardLevel.js`).
     - Checks `index.html` `<script type="importmap">` JSON parses cleanly and every local target file exists on disk.
     - Scans EVERY `.js` file in `src/` and `vendor/` for static ES `import`/`export ... from` relative paths (`./` or `../`) and verifies every target file exists on disk!
     - Asserts `src/combat/*.js` and `src/core/*.js` do NOT import `three` or reference `window.THREE`.
     - Starts `server.py` (or imports `JSModuleHandler` from `server.py` on an ephemeral free port `127.0.0.1:0` in a daemon thread), fetches `/`, `/src/main.js`, `/vendor/three/three.module.js`, and `/tests/combatLogic.test.html`, and asserts HTTP `200` + `javascript` in `Content-Type` for `.js` files (ensuring the Windows Registry `text/plain` bug is defeated!).
     - Prints a crisp pass/fail report and exits `0` on success, `1` on failures.

3. **`tests/M0-M1-checklist.md`:**
   - Concise structured browser playtest checklist for M0/M1 (visual moonlit atmosphere & PBR reflections, 60 FPS / `<= 120` draw calls target via `F1` debug HUD, pointer-lock mouse look, wall sliding, `+2.2m` flanking ledge climb, camera `prevent-clip` behind walls/pillars, Torii gate sightline to Boss Arena, crunch/grass stealth indicator, audio footstep/swing/heal cues).

## Execution & Reporting
- Write all 3 files in `tests/` first.
- Run `python tests/verify_project.py` once to verify your script works (note: `coder-1` and `coder-2` are running in parallel right now, so if some `src/` files aren't created yet, simply report what exists and what's still pending — do NOT treat in-progress peer files as fatal errors in your script design!).
- Send a concise report to Orchestrator:
  ```sh
  hc send t4 "qa-1 done: Created combatLogic.test.html, verify_project.py, and M0-M1-checklist.md. Initial verify_project status: <short summary>"
  ```
  If blocked, send `hc send t4 "qa-1 blocked: <reason>"`.
