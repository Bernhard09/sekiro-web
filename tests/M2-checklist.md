# M2 Browser Playtest & Combat Duel Verification Checklist

**Project:** *Ashina — Shadows Die Twice (WebGL2)*  
**Scope:** M2 (1v1 Sekiro Combat Loop, Swept Blade Physics, Clash VFX/Audio, Lock-On & World Markers) + M1 Visual/Perf Polish  
**Dev Server:** `powershell -ExecutionPolicy Bypass -File .\server.ps1` → `http://127.0.0.1:8080`  
**Automated Verifier:** `powershell -ExecutionPolicy Bypass -File .\tests\verify_project.ps1`

---

## 1. Automated Logic & Integrity Gate (M2)

- [ ] **PowerShell Verifier (`.\tests\verify_project.ps1`):** `5/5 PASS` (`exit 0`), confirming all 34 required M0–M2 files exist, all ES module relative imports resolve cleanly, `src/core/`, `src/combat/`, and `src/ai/` have **zero Three.js dependencies**, and `server.ps1` serves `.js` modules with `application/javascript`.
- [ ] **34-Test Logic Runner (`http://127.0.0.1:8080/tests/combatLogic.test.html`):** All **34/34** unit tests (`20` M1 + `14` M2 covering `CombatResolver`, `GuardAI`, and `PlayerFSM` M2 context) pass (`window.__QA_RESULTS__.failed === 0`).
- [ ] **Zero Unhandled Pointer-Lock Rejection:** Clicking the start overlay or canvas repeatedly (or pressing `Esc` then clicking rapidly) logs **0 unhandled `NotAllowedError` promise rejections** in the browser console.

---

## 2. M1 Visual & Performance Polish Verification

- [ ] **No Blinding White Floor Glare:** Procedural Wet Slate / Ashlar Stone PBR (`proceduralPBR.js` Sobel normal + packed ORM) paired with softened PMREM moon intensity (`0.42`) displays moody indigo wet-seam reflections across the courtyard with **zero blown-out white mirror strip** on the floor.
- [ ] **Natural Shinobi `chudan-no-kamae` Stance & Drape:**
  - Shinobi arms hang naturally low and forward in a grounded two-handed *chudan-no-kamae* sword stance (**no flared/winged high elbows**).
  - *Sode* shoulder pauldrons hug the deltoids downward cleanly; shinobi cowl hood has a refined rounded silhouette.
  - Crimson Verlet scarf drapes naturally down the back from the collar at rest and trails fluidly during dashes/jumps.
- [ ] **Draw Calls `<= 120` @ 60 FPS (`F1` Debug HUD):** Press `F1` and confirm steady **60 FPS** with **`drawCalls <= 120`** across the courtyard (static PBR meshes merged by material + instanced props).
- [ ] **Layered Brazier Flame & Silver-Tipped Pampas Grass:**
  - Courtyard brazier renders a dark charcoal ember bed topped by **flickering layered flame cones/cards** (no solid hemisphere dome).
  - Stealth pampas grass patches feature **tapered curved blades with silver moonlight-tipped gradients** clearly readable at night.

---

## 3. Lock-On Camera, World Markers & Duel HUD

- [ ] **Lock-On Toggle (`Tab` / `Q` / `MMB`):**
  - Pressing `Tab`, `Q`, or `MMB` locks onto the courtyard duelist (`Z = +3.5m`, conical *jingasa* guard) or bridge sentry (`Z = -10.5m`, horned *kabuto*-crest elite).
  - Crisp glowing **white Lock-On dot** (`WorldMarkers`) tracks the locked enemy's chest in screen space.
  - Camera smoothly frames both combatants (`~4.3m` duel distance) and player movement switches to locked-on strafing facing the opponent.
  - Lock-on clears cleanly when toggled off, when the enemy dies, or when distance exceeds `22m`.
- [ ] **Enemy Vitality, Posture & Deathblow HUD:**
  - Locked enemy's Vitality bar, Posture bar, and remaining Deathblow Orbs appear cleanly on the top duel HUD (plus floating 3D mini-bars on damaged/pressured enemies).

---

## 4. 1v1 Sekiro Clash Rhythm, VFX & Audio

- [ ] **Swept Katana Ribbon Trails & Hit Registration:**
  - Player and enemy slashes render smooth additive **katana ribbon trails** (`silver-white` for standard slashes, `crimson-orange` for Perilous attacks).
  - Sub-stepped swept blade capsule (`SweptBladeDetector`) lands reliable hits without fast-swing tunneling and registers at most once per swing (`attackInstanceId`).
  - Soft capsule separation prevents player and guard rigs from clipping inside one another during lunges.
- [ ] **True Deflect vs Standard Block Readability:**
  - **True Deflect (`12f` active window):** Produces **30 bright white-orange HDR bloom sparks**, expanding **shockwave ring**, `4f` hitstop freeze, camera trauma/FOV snap, and resonant **modal steel clang**; deals heavy posture damage to attacker while player posture clamps at `<= 99` (**never breaks on true deflect**).
  - **Standard Block (held guard):** Produces **10 muted yellow sparks**, `2f` hitstop, and damped **low block thud**; builds defender posture (breaking at `100%` into `GUARD_BREAK`), while `CHARGED_THRUST` deals chip HP damage through guard.
- [ ] **Enemy Push-and-Pull Clash AI (`GuardAI`):**
  - Attacking a guarding enemy causes them to block `1–2` hits, then **True Deflect** with a bright spark + high metallic clang and immediately counter-attack (`ENEMY_SLASH_1`), creating Sekiro's signature back-and-forth sword dialogue.

---

## 5. Perilous Attacks (`危`), Counters, Deathblow & Idol Reset

- [ ] **Perilous Warning (`危` Kanji & Chime):** When an enemy winds up `PERILOUS_THRUST` (low hip aim) or `PERILOUS_SWEEP` (deep horizontal crouch), the crimson **`危` Kanji** flashes center-screen accompanied by the dissonant temple warning chime.
- [ ] **Mikiri Counter (`PERILOUS_THRUST`):** Pressing neutral or forward `Shift` (Dodge) into an incoming `PERILOUS_THRUST` locks into **`MIKIRI`**, spawns a golden-crimson spark burst + heavy metallic blade-stomp SFX + `5f` hitstop, and deals `~38%` max posture damage.
- [ ] **Jump Evade & Mid-Air Head Stomp (`PERILOUS_SWEEP`):**
  - `PERILOUS_SWEEP` cannot be blocked or deflected on the ground.
  - Jumping (`Space`, height delta `>= 0.65m`) cleanly clears the low sweep (`JUMPED_SWEEP`, `0` damage).
  - Pressing `Space` a second time mid-air over the enemy executes **`HEAD_STOMP`**, booting off the enemy (`vel.y > 0` upward vault, `5f` hitstop, `~32%` max posture damage).
- [ ] **Deathblow Orb & Synchronized Execution:**
  - Breaking an enemy's posture (`100%`) staggers them into `GUARD_BREAK` and illuminates a pulsing **crimson Deathblow orb** + `[LMB] DEATHBLOW` prompt.
  - Pressing `LMB` within range locks both fighters into invulnerable **`DEATHBLOW`** (`8f` hitstop, 42-spark crimson-white burst, sub-bass deathblow SFX), stripping 1 Deathblow node (killing 1-orb guards / depleting elite orbs) and clearing any player resurrection black-ink lockout.
- [ ] **Sculptor's Idol Reset (`[E] REST`):** Pressing `E` at the Sculptor's Idol (`Z = +16m`) restores full player HP, clears posture, refills Healing Gourd (`3`), and **respawns courtyard enemies** back at their initial stations.
