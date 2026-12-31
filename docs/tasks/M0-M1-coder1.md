# Task Brief: `coder-1` — M0 & M1 Core Engine, Vendor, Rendering, Physics, Level & Shinobi Rig

**Model:** `gemini-4-neon-high`  
**Workspace:** `C:\Users\User\VibeCode\Game`  
**Mandatory References:** `docs/CONTRACTS.md`, `docs/research/sekiro-threejs-research.md`

## Ownership & Safety Rules
- **ONLY** create/edit files inside `C:\Users\User\VibeCode\Game` in your owned paths:
  `server.py`, `scripts/fetch_vendor.py`, `vendor/**`, `index.html`, `src/main.js`, `src/core/**`, `src/render/**`, `src/physics/**`, `src/rig/**`, `src/level/**`.
- Do **NOT** touch `src/combat/**`, `src/audio/**`, `src/ui/**`, or `tests/**` (owned by `coder-2` and `qa-1`).
- Do **NOT** spawn subagents.

## Deliverables (Build in Order)

1. **Core Contracts (`src/core/`):**
   - `constants.js`, `eventBus.js`, `actorState.js`, `fixedLoop.js`, `input.js` matching `docs/CONTRACTS.md` **verbatim** (export names, enum values, coordinate convention `yaw=0` facing `-Z`).
   - Make `src/core/*` **zero Three.js imports** so `qa-1` can import them in headless/standalone tests cleanly.

2. **Vendored Dependencies (`scripts/fetch_vendor.py` → `vendor/`):**
   - Write and run `scripts/fetch_vendor.py` using Python stdlib (`urllib.request`) to vendor pinned **Three.js (`0.172.0`)** and **`three-mesh-bvh` (`0.8.3`)** from `https://cdn.jsdelivr.net/npm/...` into `vendor/three/` and `vendor/three-mesh-bvh/`.
   - **Critical:** Three.js `r172` `three.module.js` imports `./three.core.js`! Download `three.core.js` alongside `three.module.js`, plus all needed addons (`EffectComposer.js`, `RenderPass.js`, `UnrealBloomPass.js`, `ShaderPass.js`, `OutputPass.js`, `LuminosityHighPassShader.js`, `CopyShader.js`, `Pass.js`, `FullScreenQuad.js`, `BufferGeometryUtils.js`). Parse every downloaded `.js` file for relative `from './...'` / `from '../...'` imports and automatically fetch missing dependencies so zero 404s happen!
   - Also check `three-mesh-bvh` ES module build and ensure its `three` import maps via the importmap.

3. **Dev Server (`server.py`) & `index.html`:**
   - `server.py`: binds `127.0.0.1:8080` (configurable port arg), explicitly maps `.js` and `.mjs` to `application/javascript; charset=utf-8` (fixes Windows Registry `text/plain` bug), sets `Cache-Control: no-store`.
   - `index.html`: clean dark-feudal full-viewport layout, `<script type="importmap">` mapping `"three"`, `"three/addons/"`, and `"three-mesh-bvh"` to local `./vendor/...`, `<canvas id="game-canvas">`, `<div id="hud-root">`, sleek minimal "ASHINA — SHADOWS DIE TWICE (WebGL2)" start overlay prompting click to lock pointer & enable audio, `<script type="module" src="./src/main.js">`.

4. **Rendering & Lighting (`src/render/`):**
   - `renderer.js`: `WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false })`, `pixelRatio = Math.min(devicePixelRatio, 1.5)`, `ACESFilmicToneMapping`, `toneMappingExposure = 1.12`, `SRGBColorSpace`, `PCFSoftShadowMap`, `HalfFloatType` MSAA (`samples: 4`) `EffectComposer` with `RenderPass`, half-res `UnrealBloomPass` (`threshold: 0.98, strength: 0.50, radius: 0.35`), custom Vignette + cool-shadow/warm-highlight split-tone + subtle film grain `ShaderPass`, and `OutputPass`. Provide `resize()` and `getStats()` (`drawCalls`, `triangles`).
   - `environment.js`: procedural moonlit-dusk sky dome baked via `PMREMGenerator.fromScene()` for crisp steel/stone reflections, visible sky dome + moon disc mesh, `FogExp2(0x0b1220, 0.0175)`, `HemisphereLight`, **texel-snapped `2048×2048` moonlight `DirectionalLight`** (`±22m` frustum, `bias: -0.0004`, `normalBias: 0.03`), and flickering warm lantern `PointLight` helper (max 6 active).
   - `cameraRig.js`: 3rd-person over-the-shoulder spring-arm camera (`pivot` lowers on crouch), `prevent-clip` BVH occlusion raycasts with asymmetric exponential damping (`k=32` pull-in, `k=7.5` pull-out), squared-trauma micro-shake & FOV kick listener.

5. **Physics (`src/physics/worldBVH.js`):**
   - Uses `three-mesh-bvh` (`MeshBVH`, `computeBoundsTree`, `acceleratedRaycast`) on a merged static collider geometry (`mergeGeometries`).
   - 4-substep capsule `shapecast` resolution (`radius = 0.38`, height toggles standing `1.80` / crouched `1.30`), walkable slope check (`n.y >= 0.707`), wall sliding, step/ramp handling, zero tunneling.
   - Implements `raycastStatic(origin, dir, maxDist)`, `isInsideGrassZone(pos)`, `getSurfaceType(pos)`.

6. **Mini-Level Courtyard Greybox (`src/level/courtyardLevel.js`):**
   - Compact `70m × 45m` **Ashina Outskirts — Moonlit Ruined Courtyard** per research blueprint:
     - Sculptor's Idol + warm brazier at `(0, 0, +16)` (Player spawns facing `-Z` north toward the Torii Gate & glowing moon).
     - Waist-high ruined stone cover walls (`Z = +6m`).
     - Swaying **Tall Pampas Grass** instanced patches (registered as grass concealment zones).
     - Climbable **`+2.2m` elevated flanking stone ledge** on west side with smooth invisible collision ramp/stairs so the player can run/jump up and overlook the courtyard.
     - Broken stone bridge walkway (`>= 4.5m` wide) leading to an iconic **vermilion Torii Gate** at `Z = -24m`.
     - Obstacle-free **`24m × 24m` Boss Arena** beyond the Torii (`Z = -24` to `-48`) lined with perimeter temple walls & flickering stone lanterns (HDR emissive flame cores so they bloom naturally).
     - Ambient drifting ash/sakura petal `InstancedMesh` particles.
     - Provide subtle material variation even in M1 greybox (wet stone floor roughness, dark cedar wood beams, vermilion lacquered torii, muted moss soil) and register all static collider meshes + surface tags (`stone`, `wood`, `grass`).

7. **Articulated Shinobi Player Rig (`src/rig/`):**
   - `humanoidRig.js`: Hierarchical `THREE.Group` joint tree (`root → pelvis → spine/chest → neck/head, L/R arms, L/R legs, weaponSocket` with curved steel katana + tsuba + base/tip trail markers). Layered dark indigo shinobi silhouette with hood, shoulder pads, shin guards, **Verlet crimson scarf chain** (6 nodes), and fast **2-bone left-hand grip IK** targeting katana hilt when guarding/attacking!
   - `poseLibrary.js` & `poseAnimator.js`: Quaternion SLERP pose blending for `IDLE`, `MOVE` (walk/sprint/crouch stride), `CROUCH`, `JUMP`, `FALL`, `DODGE`, `GUARD`, `ATTACK_1`, `ATTACK_2`, `ATTACK_3`, `CHARGED_THRUST`, `HEAL`, `GUARD_BREAK`, `DEAD`, `RESURRECTING`. Export `getBladeWorldSegment()` returning `{ base, tip }`.

8. **Bootstrap (`src/main.js`):**
   - Imports `CombatStats`, `DeflectSystem`, `PlayerFSM` from `./combat/*`, `SoundEngine` from `./audio/soundEngine.js`, and `HUD` from `./ui/hud.js` matching `docs/CONTRACTS.md`.
   - Connects `InputManager` → `FixedLoop` → `PlayerFSM` → `WorldBVH.resolveCapsule` → `HumanoidRig` → `CameraRig` → `Renderer` → `HUD`.
   - Listens to `EVENTS.COMBAT_DEFLECT` / `COMBAT_BLOCK` / `COMBAT_HIT` / `COMBAT_DEATHBLOW` / `HITSTOP_REQUEST` / `CAMERA_SHAKE` to trigger hitstop & shake.
   - Supports Idol rest interaction (`E` near Sculptor's Idol emits `EVENTS.IDOL_REST` and calls `stats.restAtIdol(player)` + `hud.showBanner('SCULPTOR\'S IDOL — RESTORED')`).
   - Also expose a clean `window.__GAME__` debug handle (`player`, `stats`, `deflect`, `eventBus`, `cameraRig`, `worldBVH`, `renderer`) for QA browser checks.

## Verification Before Reporting
1. Confirm `vendor/three/` and `vendor/three-mesh-bvh/` exist and every relative JS import inside `src/` and `vendor/` resolves to an existing file on disk (write/run a quick inline Python check).
2. Confirm `server.py` starts cleanly without errors (test on an ephemeral port and stop it right after, do NOT leave a stray server blocking port 8080).
3. Send a concise completion report to Orchestrator:
   ```sh
   hc send t4 "coder-1 done: <files built, vendor versions, import check result>"
   ```
   If blocked on anything, send `hc send t4 "coder-1 blocked: <reason>"`.
