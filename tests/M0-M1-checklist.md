# M0–M1 Browser Playtest & Performance Verification Checklist

**Project:** *Ashina — Shadows Die Twice (WebGL2)*  
**Scope:** M0 (Boot, Contracts, Logic Suite, Audio/HUD) & M1 (Courtyard Greybox, BVH Physics, Spring-Arm Camera, Articulated Shinobi Rig)  
**Dev Server:** `powershell -ExecutionPolicy Bypass -File .\server.ps1` (or `python server.py`) → `http://127.0.0.1:8080`  
**Automated Verifier:** `powershell -ExecutionPolicy Bypass -File .\tests\verify_project.ps1`

---

## 1. Boot, MIME Integrity & Automated Logic Suite (M0)

- [ ] **Clean Boot (`http://127.0.0.1:8080`):** Start screen (`ASHINA — SHADOWS DIE TWICE`) renders immediately with **0 console errors**, **0 failed network requests (404s)**, and `.js` ES modules served with `Content-Type: application/javascript`.
- [ ] **Automated Logic Suite (`http://127.0.0.1:8080/tests/combatLogic.test.html`):** All `DeflectSystem`, `CombatStats`, `PlayerFSM`, `FixedLoop`, and `EventBus` tests show green `PASS` badges and `window.__QA_RESULTS__.failed === 0`.
- [ ] **Debug Handle (`window.__GAME__`):** DevTools console exposes `window.__GAME__` (`player`, `stats`, `deflect`, `eventBus`, `cameraRig`, `worldBVH`, `renderer`).

---

## 2. Visual Moonlit Atmosphere & PBR Reflections

- [ ] **Moonlit Dusk Sky & Fog:** Sky dome displays deep indigo zenith (`#070d1a`) blending into dusty twilight horizon, crisp glowing moon disc in the north (`-Z`), and smooth `FogExp2` atmospheric depth across the `70m × 45m` courtyard.
- [ ] **IBL & PBR Specular Response:** Procedural moonlit `PMREMGenerator` environment map produces cool silver-blue specular highlights along the Shinobi's curved katana steel and wet courtyard floor stones.
- [ ] **Texel-Snapped Directional Shadows:** Single `2048×2048` moonlight shadow frustum (`±22m`) follows the player cleanly with **zero shadow-edge shimmering/crawling** while panning the camera or walking slowly, and zero shadow acne on pillars/walls.
- [ ] **Flickering Lanterns & Selective HDR Bloom:** Warm braziers and stone lanterns (`<= 6` active `PointLight`s) flicker organically; half-res `UnrealBloomPass` (`threshold ~0.98`) blooms only HDR emissive lantern cores, Sculptor's Idol embers, and kanji/sparks without washing out stone walls.

---

## 3. Performance Budget (`F1` Debug Telemetry HUD)

- [ ] **60 FPS Steady Frame Rate:** Press `F1` to open the Debug Telemetry Panel; confirm steady **60 FPS** (`<= 16.6 ms` frame time) across spawn, pampas grass patches, elevated ledge, and Boss Arena.
- [ ] **Draw Call Budget (`<= 120` Draw Calls):** Confirm `drawCalls <= 120` in the `F1` overlay (instanced pampas grass, ambient ash/petals, and merged static colliders).
- [ ] **Deterministic 60 Hz Simulation:** Verify `F1` FSM `actionFrame` advances cleanly at 60 ticks/sec regardless of monitor refresh rate (`60 Hz` / `120 Hz` / `144 Hz`).

---

## 4. Pointer-Lock Mouse Look & Camera `prevent-clip`

- [ ] **Pointer Lock & Audio Gesture:** Clicking the start overlay dismisses it, locks the mouse cursor (`document.pointerLockElement`), and unlocks Web Audio playback.
- [ ] **Smooth Orbit & Pitch Clamp:** Moving the mouse orbits camera yaw smoothly (`360°`) and clamps vertical pitch cleanly (`~ -32°` to `+55°`) without gimbal flips; camera pivot lowers smoothly when crouching (`C` / `Ctrl`).
- [ ] **BVH `prevent-clip` Occlusion:** Back the camera directly against perimeter temple walls, waist-high stone cover, and the vermilion Torii Gate pillars:
  - Camera pulls inward rapidly (`k = 32`) with **zero near-plane wall clipping or void flashes**.
  - Stepping back into open space eases the boom outward smoothly (`k = 7.5`) without abrupt camera pumping.

---

## 5. Locomotion, Wall Sliding, Coyote Time & `+2.2m` Ledge Climb

- [ ] **Camera-Relative Movement & Stances:**
  - `WASD` walks (`4.2 m/s`) relative to camera yaw; Shinobi rig leans and blends stride smoothly with trailing crimson Verlet scarf.
  - `Shift` triggers Step Dodge (`11` i-frames verified in `F1` panel) and transitions into Sprint (`7.4 m/s`) while held.
  - `C` / `Ctrl` toggles Crouch (`1.80m → 1.30m` capsule height, speed capped `<= 2.4 m/s`).
- [ ] **Frictionless Wall Sliding:** Sprint diagonally (`45°` and `15°`) into courtyard walls, ruined cover blocks, and bridge edges; confirm smooth lateral wall sliding with zero snagging, jitter, or wall tunneling during high-speed dodges/lunges.
- [ ] **`+2.2m` West Flanking Ledge Climb:** Ascend the west-side stairs/ramp or jump onto the **`+2.2m` elevated stone ledge**; verify clean footing overlooking the courtyard and pampas grass below.
- [ ] **Coyote Time (`6` Frames / `100 ms`):** Run off the `+2.2m` flanking ledge edge and tap `Space` immediately (`<= 6` frames after leaving ground); confirm mid-air coyote jump triggers reliably, while late taps after falling (`>= 7` frames) do not jump.

---

## 6. Courtyard Layout, Sightlines & Sculptor's Idol

- [ ] **Torii Gate Sightline to Boss Arena:** From player spawn at the Sculptor's Idol (`Z = +16m`) facing north (`-Z`), confirm an unobstructed framing sightline across the waist-high cover (`Z = +6m`), swaying pampas grass, broken stone bridge (`>= 4.5m` wide), vermilion Torii Gate (`Z = -24m`), and moonlit `24m × 24m` Boss Arena beyond (`Z = -24m` to `-48m`).
- [ ] **Obstacle-Free Boss Arena:** Enter the Boss Arena past the Torii Gate and strafe/dodge full-circle; confirm `24m × 24m` interior is 100% obstacle-free with tall perimeter walls so combat camera movement never snags.
- [ ] **Sculptor's Idol Interaction (`[E] REST`):** Approach the Sculptor's Idol (`Z = +16m`), verify `[E] REST` HUD prompt appears, press `E`, and confirm Vitality (`100`), Posture (`0`), Healing Gourd (`3`), and Resurrection Node reset alongside the restoration banner.

---

## 7. Stealth Concealment & Combat / Web Audio Cues

- [ ] **Crouch / Pampas Grass Stealth Indicator:** Walk into the swaying Tall Pampas Grass patches and press `C` to crouch; confirm HUD stealth badge displays `HIDDEN` and `F1` telemetry reports `insideGrass: true` and `surface: grass`.
- [ ] **Combat FSM & Deflect-Cancel Responsiveness:**
  - Tap `LMB` × 3 to verify fluid `ATTACK_1 → ATTACK_2 → ATTACK_3` katana combo poses and forward root-motion lunges.
  - Hold `LMB` (`>= 350 ms`) to execute `CHARGED_THRUST`.
  - Tap `LMB` then immediately tap `RMB` within startup frames `1..6`; confirm instant **Deflect-Cancel** into `GUARD` (`12f` deflect window active in `F1` HUD).
  - Rapidly mash `RMB` 5 times and confirm `F1` HUD shows anti-spam window narrowing (`12 → 6 → 4 → 2 → 0`), resetting to `0` spam count after `0.5s` untouched.
- [ ] **Procedural Web Audio Cues:**
  - **Footsteps:** Distinct crisp stone taps on courtyard ashlar vs soft rustling inside pampas grass, with volume scaling cleanly across crouch, walk, and sprint.
  - **Sword Swings:** Crisp filtered air-whoosh on `ATTACK_1..3` and deeper heavy whoosh on `CHARGED_THRUST`.
  - **Healing Gourd (`R`):** Consumes 1 gourd charge at active frame and plays procedural resonant heal chime without audio pops or clipping.
