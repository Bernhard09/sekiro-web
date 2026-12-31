# M3 Browser Playtest Checklist — Fluid Sword/Parry Overhaul, Stealth Courtyard & Resurrection

**Project:** *Ashina — Shadows Die Twice (WebGL2)*  
**Scope:** M3 (Fluid Sword/Parry Kinetic Animation Overhaul, 3-Guard Stealth Courtyard, Backstab & Plunging Deathblow, Resurrection `"Shadows Die Twice"`)  
**Dev Server:** `powershell -ExecutionPolicy Bypass -File .\server.ps1` → `http://127.0.0.1:8080`  
**Automated Verifier:** `powershell -ExecutionPolicy Bypass -File .\tests\verify_project.ps1`

---

## 1. Automated Logic & Console Hygiene Gate (M3)

- [ ] **PowerShell Verifier (`.\tests\verify_project.ps1`):** `5/5 PASS` (`exit 0`), verifying all 37 M0–M3 files exist, all ES module relative imports resolve cleanly, and `src/core/`, `src/combat/`, `src/ai/`, and `src/stealth/` have **zero Three.js dependencies**.
- [ ] **46-Test Logic Suite (`http://127.0.0.1:8080/tests/combatLogic.test.html`):** All **46/46** tests (`34` M1+M2 + `12` M3 covering `StealthDetection`, `BackstabSystem`, `GuardAI` patrol/investigate, and `PlayerFSM` stealth deathblow & resurrection) pass (`window.__QA_RESULTS__.failed === 0`).
- [ ] **Zero Console Warnings / Errors:** Open DevTools Console on `http://127.0.0.1:8080/` and confirm **0 errors and 0 warnings** (including verification that the `PMREMGenerator` `sigmaRadians` sample-limit warning is gone at `sigma = 0.04`).
- [ ] **No Camera-Lens Ash-Petal Flashes:** Orbit and back the camera around courtyard lanterns/walls; confirm drifting ash/sakura particles fade/shrink cleanly within `1.4 m` of the camera lens with **zero bright white squares flashing across the near plane**.

---

## 2. Fluid Sword Swings & Parry / Clash Recoil Overhaul

- [ ] **Fluid Kinetic-Chain Sword Swings (Zero Stiff Lag):**
  - Tap `LMB` (`ATTACK_1 → ATTACK_2 → ATTACK_3`) and hold `LMB` (`CHARGED_THRUST`).
  - Confirm **1:1 state-transition cross-fade** (no smeared exponential lag damping mid-swing): visible **anticipation coil**, **hip → spine → chest → shoulder → wrist drag & whip** kinetic chain, wide sweeping blade arc, and **overshoot follow-through**.
- [ ] **Snappy Parry Raise & Distinct Clash Recoils:**
  - **Parry Raise (`triggerParryRaise`):** Tapping `RMB` snaps the katana into diagonal chest guard with a crisp **3-frame upward raise whip** and shoulder turn (`~32 ms` cross-fade).
  - **True Deflect Recoil (`triggerDeflectRecoil`):** Deflecting consecutive enemy strikes produces a crisp **elastic steel bounce alternating left/right blade angles** (`+1 / -1`) with wrist whip and micro torso recoil.
  - **Standard Block Recoil (`triggerBlockRecoil`):** Absorbing an attack outside the deflect window produces a visibly **heavier downward/backward shoulder & pelvis sink** (`~ -0.06 m`), making Deflect vs Block immediately distinguishable by silhouette as well as spark/sound.
- [ ] **Upper / Lower-Body Split While Guard-Walking:**
  - Hold `RMB` while moving with `WASD`; confirm legs and hips animate a natural grounded walk stride while torso, arms, and katana remain locked in a poised, breathing guard stance.

---

## 3. 3-Guard Ashina Stealth Courtyard, Awareness & Assassinations

- [ ] **Beat 1 — Tall Pampas Grass Concealment & Lookout Backstab (`Z = +7.2m`):**
  - Crouch (`C`) into the swaying silver-tipped Tall Pampas Grass; confirm emerald-silver **`HIDDEN`** badge appears on HUD and lookout (`1` Deathblow orb, facing NE) does not spot you beyond `2.4 m`.
  - Sneak within `<= 2.3 m` behind the `lookout` guard; confirm pulsing crimson **`[LMB] BACKSTAB`** Deathblow orb appears and pressing `LMB` executes fluid **`STEALTH_DEATHBLOW`** (muffled pierce SFX + crimson stealth slash VFX + instant kill).
- [ ] **Beat 2 — `+2.2 m` Ledge & Aerial Plunging Deathblow (`Z = -2.0m`):**
  - Observe the `patrol` guard walking smoothly between waypoints (`1.55 m/s`, pausing & turning at endpoints) without attacking while `UNAWARE`.
  - Climb the west **`+2.2 m` flanking stone ledge**, leap off above the `patrol` guard (`height delta >= 1.3 m`, horizontal `<= 2.9 m`), verify **`[LMB] PLUNGE`** crimson orb appears mid-air, and press `LMB` to execute **`PLUNGE_DEATHBLOW`**.
- [ ] **Awareness Chevrons, Sound Radii & Radial Alert Cascade:**
  - Sprint or step briefly into peripheral vision (`SUSPICIOUS`, `1..99`): confirm **yellow awareness chevron** fills proportionally above the guard's head while the guard halts patrol and walks cautiously (`2.2 m/s`) to investigate `lastKnownPos` before decaying back when LOS breaks.
  - Stand in central vision until `100` (`ALERT`): confirm **crimson exclamation chevron** flashes, sharp **bowed-string/shamisen alert sting** plays, nearby guards cascade (`<= 9 m` to `ALERT`, `<= 15 m` to `SUSPICIOUS >= 70`), and `[LMB] BACKSTAB` is disabled on `ALERT` enemies.
- [ ] **Beat 3 — 2-Node Elite Bridge Sentry (`Z = -13.0m`):**
  - Sneak behind or flanking-plunge the horned `sentry` guarding the broken bridge to strip **1 of 2 Deathblow orbs**, then finish the remaining orb in a fair 1v1 sword-and-deflect duel!

---

## 4. Resurrection (*"Shadows Die Twice"*) & Sculptor's Idol Reset

- [ ] **First Death & Crimson `死 — DEATH` Overlay:**
  - Let an enemy deplete player HP to `0`; confirm player collapses into `DEAD` and the dramatic **`死 — DEATH`** overlay appears offering **`[LMB / R] RESURRECT`**.
- [ ] **Resurrection Burst & Black-Ink Lockout:**
  - Press `LMB` or `R` to revive: confirm player rises through `RESURRECTING` (`kneel → crimson-petal vortex burst`), nearby enemies (`< 3.5 m`) stagger briefly, HP restores to **`50%`**, posture resets to `0`, and a **black-ink lockout strikethrough bar** crosses remaining Resurrection Nodes on the top-left HUD.
- [ ] **Lockout Enforcement & Deathblow Unlock:**
  - Confirm dying while `resurrectionLocked === true` shows **`BLACK INK LOCKED`** (preventing back-to-back revives) with `[E] RETURN TO IDOL`; confirm landing any **Deathblow** clears the black-ink bar immediately so a second Resurrection node becomes usable.
- [ ] **Sculptor's Idol Reset (`[E] REST` / Return to Idol):**
  - Resting or respawning at the Sculptor's Idol restores `100%` HP, `0` posture, `3` Healing Gourd charges, primary Resurrection Node (clearing lockout), and **resets all 3 courtyard guards** back to `UNAWARE` at their initial posts.
