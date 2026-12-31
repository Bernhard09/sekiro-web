# Task Brief: `coder-2` — M0 & M1 Combat Core, Deflect, Player FSM, Web Audio & HUD

**Model:** `gemini-helium-high`  
**Workspace:** `C:\Users\User\VibeCode\Game`  
**Mandatory References:** `docs/CONTRACTS.md`, `docs/research/sekiro-threejs-research.md`

## Ownership & Safety Rules
- **ONLY** create/edit files inside `C:\Users\User\VibeCode\Game` in your owned paths:
  `src/combat/**`, `src/audio/**`, `src/ui/**`.
- Do **NOT** touch `src/core/**`, `src/render/**`, `src/physics/**`, `src/rig/**`, `src/level/**`, `src/main.js`, `index.html`, `server.py`, or `tests/**`.
- Import shared constants/events from `../core/constants.js` and `../core/eventBus.js` strictly as specified in `docs/CONTRACTS.md`.
- Keep `src/combat/**` **100% pure JS (zero Three.js / zero DOM imports)** so it runs cleanly in headless/browser unit tests!
- Do **NOT** spawn subagents.

## Deliverables

1. **`src/combat/combatStats.js` (`export class CombatStats`):**
   - `getVitalityRecoveryMult(actor, isPlayer = true)`:
     - `hpRatio > 0.75` → `1.0`
     - `hpRatio > 0.50` → `0.66`
     - `hpRatio > 0.25` → `0.33`
     - `<= 0.25` → `0.01` (player) / `0.0` (enemy)
   - `applyVitalityDamage(actor, dmg)`: clamps `hp >= 0`, sets `alive = false` if `hp === 0`.
   - `applyPostureDamage(actor, dmg, { isTrueDeflect = false, isPlayer = true } = {})`:
     - Always sets `actor.postureDelayFrames = POSTURE_CONFIG.recoveryDelayFrames` (`96`).
     - If `isTrueDeflect && isPlayer`: add `dmg * POSTURE_CONFIG.deflectSelfPostureRatio` (`0.5`), clamp strictly to `Math.min(..., actor.maxPosture - 1)` — **99% no-break invariant!** Returns `{ postureBroken: false, posture: actor.posture }`.
     - Otherwise add `dmg`, clamp to `actor.maxPosture`, return `{ postureBroken: actor.posture >= actor.maxPosture, posture: actor.posture }`.
   - `tickPostureRecovery(actor, dt, { isPlayer = true } = {})`:
     - Decrement `actor.postureDelayFrames` if `> 0` and return without recovering.
     - Otherwise reduce `actor.posture` by `baseRecoveryPerSec * vitalityMult * (actor.isGuarding && isPlayer ? 2.2 : 1.0) * dt`, clamped `>= 0`.
   - `useHealingGourd(actor)`: decrements `gourdCharges`, heals `PLAYER_CONFIG.gourdHealAmount`, clamps `<= maxHp`, returns `boolean`.
   - `triggerResurrection(actor)`: requires `!actor.alive && actor.resurrectionNodes > 0 && !actor.resurrectionLocked`; decrements `resurrectionNodes`, sets `alive = true`, `hp = Math.round(maxHp * 0.5)`, `posture = 0`, `resurrectionLocked = true`. Returns `boolean`.
   - `clearResurrectionLock(actor)` & `grantResurrectionCharge(actor)` & `restAtIdol(actor)`.

2. **`src/combat/deflectSystem.js` (`export class DeflectSystem`):**
   - Authentic Sekiro 60Hz deflect window & anti-spam narrowing:
     - `onGuardPressed()`: selects `DEFLECT_CONFIG.antiSpamWindows[Math.min(this._spamCount, 4)]` (`[12, 6, 4, 2, 0]`), increments `_spamCount` (max `4`), resets `_spamDecayTimer = 30`.
     - `onGuardReleased()`: sets `_deflectWindow = 0` (leaves `_spamCount` & `_spamDecayTimer` running so rapid re-taps narrow the window!).
     - `onDeflectSuccess()`: resets `_spamCount = 0`, `_spamDecayTimer = 0`, sets `_counterSlashTimer = 12`.
     - `tick()`: decrements `_deflectWindow`, `_counterSlashTimer`, and `_spamDecayTimer` (when `_spamDecayTimer` reaches `0`, resets `_spamCount = 0`).
     - Expose `isDeflectActive()`, `getActiveWindowFrames()`, `getSpamCount()`, `hasCounterSlashBonus()`, `reset()`.

3. **`src/combat/playerFSM.js` (`export class PlayerFSM`):**
   - Constructor: `{ stats, deflect, eventBus = null }`.
   - `tick(actor, inputState, cameraYaw, dt = FIXED_DT)`:
     - Follow coordinate convention from `docs/CONTRACTS.md`: `yaw = 0` faces `-Z`, `forward = (-sin(yaw), 0, -cos(yaw))`, `right = (cos(yaw), 0, -sin(yaw))`.
     - Implement smooth camera-relative movement, sprint (`Shift` held while moving), crouch toggle (`C`/`Ctrl` lowers `actor.height` to `1.30`, speed `2.4`), Jump (`Space`, with **`6f` coyote time** off ledges), Fall, Gravity (`26.0`).
     - **Guard / Deflect:** `1f` startup; calls `deflect.onGuardPressed()` on edge, ticks `deflect`, syncs `actor.isGuarding` and `actor.deflectWindowFrames`, slows walk to `guardWalkSpeed`.
     - **Deflect-Cancel:** Pressing Deflect during `ATTACK_1` frames `1..6` or `ATTACK_2` frames `1..5` (startup cancel) or during attack recovery (`>= deflectCancelRecoveryStart`) IMMEDIATELY cancels into `GUARD`!
     - **3-Hit Light Attack Combo + Charged Thrust:** `ATTACK_1` → `ATTACK_2` → `ATTACK_3` via buffered `'attack'` input after `comboChainStart`, plus `CHARGED_THRUST` via `'chargedThrust'` buffer (or holding attack >= 21f). Apply `lungeSpeed` curve during `[lungeStart, lungeEnd]` frames along `forward(actor.yaw)` and emit `EVENTS.ACTOR_SWING`.
     - **Step Dodge:** `DODGE` state with `11` active i-frames (`actor.iFrames > 0`), burst velocity along move direction (or forward if neutral).
     - **Healing Gourd:** `HEAL` state (`'heal'` buffer when `gourdCharges > 0` and grounded); applies `stats.useHealingGourd(actor)` at active frame `12`, emits `EVENTS.PLAYER_HEAL`.
     - **Guard Break / Dead / Resurrecting:** `GUARD_BREAK` (`54f`, dodge-roll recovery allowed at `>= 38f`); `DEAD` waits for `'interact'` or `'attack'`/`'jump'`? Keep `'attack'`/`'interact'` to trigger `stats.triggerResurrection(actor)` → `RESURRECTING` (`90f`) and emit `EVENTS.PLAYER_RESURRECT`.
     - **Footstep Audio Events:** Accumulate distance moved while grounded and emit `EVENTS.ACTOR_FOOTSTEP` (`{ pos: actor.pos, surface: actor.surface, stance }`) at natural stride intervals (`crouch: 1.5m`, `walk: 2.1m`, `sprint: 2.8m`).
     - **Input Buffer:** Consume buffered actions strictly on valid transition ticks so inputs pressed during hitstop or late recovery fire immediately!

4. **`src/audio/soundEngine.js` (`export class SoundEngine`):**
   - Zero-asset procedural Web Audio API synthesizer matching the research spec:
     - Master `DynamicsCompressorNode` (`threshold: -12, ratio: 8`).
     - Safe no-op if `typeof AudioContext === 'undefined'` (won't crash headless checks).
     - **Deflect Clang:** `35 ms` HP noise transient + low sine thump + **4 modal steel sine carriers `[1.0, 2.76, 5.40, 8.92]`** × `580–660 Hz (±5% jitter)` with triangle FM shimmer (`1.414×`) & high-Q bandpass (`Q = 28`).
     - **Block Thud:** Lower `240 Hz`, LP `1400 Hz`, `Q = 6`, damped `110→40 Hz` thump.
     - **Flesh Hit:** Swept BP noise (`2800→650 Hz`) + `140→45 Hz` sine impact.
     - **Perilous (`危`) Chime:** Dissonant D3 (`146.8 Hz`) + Eb3 (`155.5 Hz`) swell + metallic gong transient (`880 Hz + 1245 Hz`).
     - **Deathblow:** Sub-bass drop (`95→24 Hz`) + delayed tearing steel HP sweep + low gong tail.
     - **Footsteps:** Stone crisp tap (`900–1400 Hz`) vs Grass soft rustle (`2200 Hz`), gain scaled by crouch/walk/sprint.
     - **Sword Swing Whoosh:** Fast filtered noise sweep (heavier pitch/duration for charged thrust).
     - **Heal Chime & Resurrect Pulse.**
     - `bindEvents(eventBus)` hooking all relevant `EVENTS.*` constants cleanly.

5. **`src/ui/hud.js` (`export class HUD`):**
   - Authentic minimal dark-feudal Sekiro DOM/CSS HUD (self-injected `<style>` tag so `index.html` needs no extra CSS files):
     - **Bottom-left:** Player **Vitality bar** (crimson-rust gradient with subtle trailing damage ghost bar), **Healing Gourd** icon + charge count, **Stealth/Crouch badge** (shows `HIDDEN` when crouched in grass).
     - **Bottom-center:** Player **Posture bar** (fills symmetrically outward from center, shifting color smoothly from golden-amber → orange → crimson as vitality drops or posture climbs!).
     - **Top-left:** **Resurrection Nodes** (glowing crimson lotus/diamond orbs + visible **black-ink lockout strikethrough bar** when `resurrectionLocked === true`).
     - **Center:** Dramatic **`危` Perilous Kanji** flash overlay (`showPerilousKanji(ms)`), temporary atmospheric banner (`showBanner(text, ms)`), and subtle `[E] REST` prompt when `info.nearIdol === true`.
     - **Bottom-right:** Compact translucent control legend (`WASD` Move · `LMB` Slash/Hold Thrust · `RMB` Deflect/Guard · `Space` Jump · `Shift` Dodge/Sprint · `C` Crouch · `R` Gourd · `E` Idol · `F1` Debug).
     - **`F1` Debug Telemetry Panel** (toggled by `info.showDebug`): FPS, draw calls, FSM state/frame, HP/Posture/VitalityTier, Deflect window, Anti-Spam count, Counter-Slash bonus, grounded/coyote/iFrames, grass zone, surface type.

## Verification Before Reporting
- Verify zero syntax errors and zero Three.js imports in `src/combat/**` (`node` is absent, so you can verify bracket/import hygiene with Python or note `qa-1` will run `tests/combatLogic.test.html`).
- Send concise completion report to Orchestrator:
  ```sh
  hc send t4 "coder-2 done: <summary of files built and key mechanics verified>"
  ```
  If blocked on anything, send `hc send t4 "coder-2 blocked: <reason>"`.
