# Research Brief: Sekiro-Style 3D Action Game in Three.js (Browser)

**Assigned to:** `researcher-1` (`gemini-4-neon-high`)  
**Workspace:** `C:\Users\User\VibeCode\Game`  
**Output report:** `C:\Users\User\VibeCode\Game\docs\research\sekiro-threejs-research.md`

## Role & Ground Rules
- You are a **technical game-development researcher** supporting an Orchestrator and parallel Coders/QA.
- **Scope:** Read-only research + write **only** the output report at `C:\Users\User\VibeCode\Game\docs\research\sekiro-threejs-research.md`. Do NOT modify or create any other files, and do NOT spawn subagents.
- **Search strategy:** Use authentic English game-developer terminology in web searches (e.g., *frame data*, *hurtbox/hitbox capsule sweep*, *PMREM IBL*, *root motion lunge*, *input buffering*, *coyote time*, *hitstop*, *three-mesh-bvh character controller*, *procedural PBR roughness/normal maps*, *spring-arm camera occlusion*, *Sekiro deflect window frames*, *posture recovery vitality curve*, *stealth awareness cone LOS raycast*, *Web Audio API modal synthesis metallic clang*).
- Be concrete, technical, and implementation-ready: include exact numbers, formulas, Three.js API names (r160+/r170+ verified), trade-offs, URLs/citations, and concrete recommendations suited for a high-craft **60fps browser WebGL2** game.

## Required Research Sections

### 1. Realistic PBR & Lighting Pipeline in Three.js
- Tone mapping & color pipeline: `ACESFilmicToneMapping`, `toneMappingExposure`, `SRGBColorSpace`, renderer flags (`antialias`, `powerPreference`, `pixelRatio` clamp).
- Image-Based Lighting (IBL): `PMREMGenerator` + `RoomEnvironment` vs custom procedural sky dome baked to PMREM envMap for dusk/moonlit feudal Japan reflections on wet stone and brushed steel.
- Shadows & atmosphere: `PCFSoftShadowMap`, directional light shadow camera frustum fitting & texel snapping to prevent swimming, `bias` / `normalBias` tuning, `CascadedShadowMaps` (`CSM`) vs single tight moving shadow frustum for mini-level + boss arena, `FogExp2` depth layering, moonlight + warm flickering lantern/brazier point lights.
- Procedural PBR texture generation (zero external asset failures): offscreen `<canvas>` / `DataTexture` / shader techniques to synthesize **albedo, normal (Sobel height-to-normal), roughness, metalness, and AO** maps for: wet slate/ashlar stone, aged weathered cedar wood, hammered tamahagane steel katana, lacquered samurai armor, plaster wall, and tatami/soil/moss.
- 60fps post-processing budget: `EffectComposer` + `UnrealBloomPass` (selective/thresholded so only deflect sparks, red kanji `危`, embers, and lanterns bloom), vignette, subtle color grading, film grain; performance tips for integrated/mid-range GPUs.

### 2. 3D Physics, Collision & Character Controller
- Head-to-head comparison for browser Three.js:
  1. `three-mesh-bvh` capsule collision against static triangle mesh BVH
  2. `@dimforge/rapier3d-compat` (WASM)
  3. Custom spatial capsule + heightmap/AABB/OBB collider
- Evaluate: bundle size, load time, zero-build CDN ES Module vs Vite compatibility, determinism at fixed 60Hz, slope/step-up handling, wall sliding, tunneling prevention.
- Combat physics specifics: root-motion-like attack lunge velocity without clipping through enemies or walls; soft unit separation capsule so player & boss don't overlap; weapon blade sweep / swept capsule hitbox-hurtbox detection vs discrete frame checks; `prevent-clip` third-person spring-arm camera collision.

### 3. Sekiro Combat Architecture, Frame Data & Game Feel
- Fixed **60Hz simulation timestep** with accumulator (clamped delta) decoupled from `requestAnimationFrame` render rate.
- Exact Sekiro-authentic frame data & mechanics:
  - **Deflect (Parry) window:** ~12 frames (200ms) ideal active window, **anti-spam narrowing** when tapping guard repeatedly without hitting/receiving a deflect, decay/reset timer.
  - **Vitality-coupled Posture recovery curve:** recovery rate tiers (e.g., 100–75%, 75–50%, 50–25%, <25% HP), holding guard accelerates posture recovery, posture never breaks on a true deflect even at 99% posture.
  - **Action State Machine & Combat Feel:** Startup / Active / Recovery / Cancel windows (deflect-cancel out of light attack startup/recovery like Sekiro!), **Input Buffer (~120–180ms)**, dodge step i-frames, jump height/air control, Guard Break stagger, **Deathblow** execution state (locked sync animation, invulnerable), **Resurrection ("Shadows Die Twice")** flow (single revive node refilled on deathblow/idol).
  - **Perilous Attacks (`危` Kanji):**
    - Thrust → **Mikiri Counter** (dodge-forward timing window, massive posture damage)
    - Sweep → **Jump + Mid-air Head Stomp (Vault)** (posture damage)
    - Grab → **Lateral/Back Dodge**
  - **Multi-phase Samurai Boss AI:** Posture-aware aggression, punish windows, distance bands (close/mid/far), combo branching & deflect-triggered counter-slashing (clashes), phase 1 → phase 2 escalation (faster chains, new perilous combos, ember/lightning aura telegraph).
- Game feel & juice:
  - Hitstop (freeze frames): light hit (~35–50ms), deflect (~55–80ms), deathblow (~100–140ms) with subtle camera zoom/shake.
  - VFX: directional velocity-aligned metallic spark bursts (orange-white hot vs dull yellow block), shockwave ring on deflect, swept katana ribbon trail (`BufferGeometry` ring buffer), dust kicks, sakura/ash/ember ambient particles.
  - **Procedural Web Audio API sound design:** modal/FM synthesis + filtered noise bursts to differentiate:
    1. Crisp resonant **Deflect** clang (high metallic ring + harmonic shimmer + transient crack)
    2. Dull **Block / Guard** thud
    3. Flesh **Hit** slash
    4. **Perilous (`危`)** deep resonant warning chime + tension swell
    5. **Deathblow** bass drop + tearing steel
    6. **Footsteps** (stone vs grass/crouch)

### 4. Articulated Character Rigging & Combat Animation
- Compare **hierarchical procedural PBR samurai/shinobi rigs** (joint hierarchy, quaternion/Euler pose-keyframe blending, anticipation/overshoot easing curves, foot grounding/IK hints, Verlet/spring scarf & haori hem secondary motion, weapon socket attachment) vs **external GLTF/Mixamo rigs**.
- Recommend the fastest, most reliable approach for **weighty, readable combat telegraphs** in browser with zero broken external asset dependencies.
- Define required joint hierarchy & key poses/telegraphs for Shinobi player, Patrol Guard, and Samurai Boss (Idle, Crouch/Stealth, Walk/Run, 3-hit Combo, Charged Thrust, Guard/Deflect Clash, Stagger, Thrust Telegraph, Sweep Telegraph, Grab Telegraph, Mikiri Counter, Jump Stomp, Deathblow, Resurrection).

### 5. Stealth Backstab & Mini-Level Exploration
- **Stealth AI detection architecture:**
  - Dual-check vision cone (horizontal FOV + vertical tolerance + distance falloff + raycast line-of-sight occlusion against walls/pillars).
  - Concealment multipliers (standing vs crouching vs inside tall pampas grass / shadow zones).
  - Sound propagation radius (walk vs sprint vs crouch vs combat clash vs guard whistle/distraction).
  - 3-state awareness meter: Unaware → Suspicious (Yellow chevron, last-known-position investigation) → Alert/Combat (Red chevron, aggro alert propagation to nearby guards).
- **Stealth Deathblow / Backstab:**
  - Trigger geometry: dot-product rear cone + max distance + enemy unaware/suspicious (not locked in full combat, or mid-reset).
  - Visual affordance: glowing red Deathblow orb on enemy torso + synchronized lethal execution animation, instant kill on regular guards / strips 1 Deathblow node if sneaking on a mini-boss/boss.
- **Mini-Level Blueprint (Ashina Outskirts / Ruined Temple Courtyard):**
  - Compact, atmospheric, interconnected layout designed to teach mechanics organically in ~3–5 minutes:
    - Starting **Sculptor's Idol** (checkpoint, heals/rests, resets non-boss enemies)
    - Tall pampas grass patch + elevated flanking stone ledge / wall
    - 2–3 patrolling/stationed ashigaru/samurai guards (teaches crouching stealth backstab + optional 1v1 deflect duel)
    - Lantern-lit torii gate / broken bridge archway leading into the **Boss Arena** (2-phase Samurai Boss)
    - Simple collision & sightline guidelines so gameplay stays clear and smooth at 60fps.

### 6. Runtime & Architecture Blueprint
- Compare **Zero-build ES Modules** (`<script type="importmap">` + local/CDN pinned Three.js + Python HTTP server, noting `node`/`npm` is not currently in PATH on this machine) vs **installing Node.js + Vite**.
- Note offline/reliability strategies (e.g., whether vendoring Three.js locally or pinning exact CDN version + fallback is best).
- Propose a clean modular directory structure (e.g., `index.html`, `src/core`, `src/render`, `src/physics`, `src/combat`, `src/ai`, `src/stealth`, `src/level`, `src/audio`, `src/ui`, `tests/`) with **strict interface contracts & file-ownership boundaries** so `coder-1`, `coder-2`, and `qa-1` can build and test in parallel without stepping on each other's files.
- Provide a prioritized **Vertical Slice / Implementation Roadmap** ordered by dependencies.

## Report Completion
When finished writing `C:\Users\User\VibeCode\Game\docs\research\sekiro-threejs-research.md`, notify the Orchestrator with a concise summary (key decisions & recommendations + file path) via:
```sh
hc send t4 "researcher-1 done: <concise summary>. Report at C:\Users\User\VibeCode\Game\docs\research\sekiro-threejs-research.md"
```
If you hit a blocker (e.g., network/search error), immediately notify Orchestrator with:
```sh
hc send t4 "researcher-1 blocked: <reason>"
```
