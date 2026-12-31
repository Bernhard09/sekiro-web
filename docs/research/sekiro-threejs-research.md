# Technical Research Report: Sekiro-Style 3D Action Game in Three.js (Browser / WebGL2)

**Author:** `researcher-1`  
**Target Runtime:** Modern Desktop Browser (WebGL2, 60 FPS target on mid-range & integrated GPUs)  
**Target Stack:** Three.js (`r170+` / `r188` verified ES Modules), `three-mesh-bvh` (`v0.9.x` / `v0.10.x`), Web Audio API, Native ES Modules (`importmap` + local vendor + Python dev server)

---

## Executive Summary & Architectural Decisions

To deliver a responsive, atmospheric, **60 FPS Sekiro-inspired 3D shinobi action game** in the browser with **zero broken external assets** and **zero Node/npm toolchain friction**, the research converges on six core technical decisions:

1. **Rendering & PBR:** Use Three.js `WebGLRenderer` with `ACESFilmicToneMapping`, `SRGBColorSpace`, and a **custom moonlit-dusk procedural sky dome baked via `PMREMGenerator.fromScene()`** for realistic reflections on wet stone and brushed steel. Use a **single tight, texel-snapped `PCFSoftShadowMap` (`2048×2048`)** instead of Cascaded Shadow Maps (`CSM`) to avoid 3–4× shadow draw-call overhead. Drive bloom via `EffectComposer` + `HalfFloatType` MSAA render target + thresholded `UnrealBloomPass` (`threshold: 1.0`) + `OutputPass`. Synthesize all 6 surface material sets (albedo, Sobel normal, roughness, metalness, AO) procedurally via offscreen `<canvas>` and `THREE.DataTexture`.
2. **Physics & Collision:** Use **`three-mesh-bvh` (`~35–50 KB gz`)** over a merged static level collider mesh for capsule `shapecast` movement, wall sliding, slopes, camera spring-arm occlusion, and stealth Line-of-Sight (LOS) raycasts—paired with **pure-JS analytic capsule-capsule separation** and **sub-stepped swept blade segment-vs-capsule hit detection** for combat. Avoid `@dimforge/rapier3d-compat` (~1.6 MB minified base64 WASM, async init, unneeded rigid-body bloat).
3. **Combat & Game Feel:** Run a strict **fixed 60 Hz (`FIXED_DT = 1/60`) Gaffer-on-Games accumulator loop** decoupled from `requestAnimationFrame`. Implement authentic Sekiro mechanics: **12-frame (200 ms) deflect window** with **anti-spam narrowing (`12f → 6f → 4f → 2f → 0f`, 30f reset)**, **vitality-tiered posture recovery (`100% / 66% / 33% / 1%`)** with guard-accelerated venting and 99%-cap no-break on true deflect, **150 ms (9f) input buffer** (active during hitstop), **100 ms (6f) coyote time**, attack-startup **deflect canceling**, Perilous (`危`) **Mikiri / Jump-Stomp / Grab** counters, and **Web Audio API modal + FM metallic sound synthesis**.
4. **Character Rigging & Animation:** Build **hierarchical procedural PBR articulated rigs** (`THREE.Group` joint tree + quaternion SLERP keyframe pose tables + anticipation/overshoot easing + Verlet scarf/haori cloth chains) rather than external GLTF/Mixamo rigs. This guarantees zero asset failures, 100% deterministic sync between combat frame data and blade hitbox sweeps, and hyper-readable boss telegraphs.
5. **Stealth & Level Design:** Combine dual-zone FOV cones (central + peripheral) + BVH eye-to-body raycasts + concealment multipliers (crouch/pampas grass/shadow) + sound radii + 3-state awareness meter (`Unaware → Suspicious → Alert`), feeding into a compact **70m × 45m Moonlit Ruined Courtyard** (Sculptor's Idol → Pampas Grass & Ledge → 3 Guards → Lantern Torii Archway → 2-Phase Samurai Boss Arena).
6. **Runtime & Parallel Delivery:** Because `node`/`npm` is not installed on the host machine while `python` is available, use **Zero-Build Native ES Modules (`<script type="importmap">`)** with **locally vendored Three.js + `three-mesh-bvh`** (plus CDN mirror fallback) served by a tiny **`server.py`** that explicitly forces `.js → application/javascript` (avoiding the Windows Registry `text/plain` MIME bug).

---

## 1. Realistic PBR & Lighting Pipeline in Three.js

### 1.1 Renderer, Color Management & Tone Mapping

Modern Three.js (`r160+` through `r188`) defaults to `THREE.ColorManagement.enabled = true` and `renderer.outputColorSpace = THREE.SRGBColorSpace`. Every non-color texture (normal, roughness, metalness, AO) **must** stay in `THREE.NoColorSpace`, while albedo/emissive maps **must** set `THREE.SRGBColorSpace` so sRGB-to-linear decoding occurs in hardware prior to lighting math.

```js
import * as THREE from 'three';

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: false, // MSAA is handled on the WebGL2 EffectComposer RenderTarget (samples: 4)
  powerPreference: 'high-performance',
  stencil: false,
  depth: true,
});

// Clamp DPR to protect integrated GPUs & Retina laptops from 4x fill-rate blowups
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); // Allow 2.0 on "High" preset
renderer.setSize(window.innerWidth, window.innerHeight);

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12; // Tuned for high-contrast moonlit dusk + warm lantern glow

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
```

**Why `ACESFilmicToneMapping` over `PBRNeutralToneMapping`:** While Khronos `PBRNeutralToneMapping` preserves exact product-catalog hues, `ACESFilmicToneMapping` provides natural highlight roll-off and slight shoulder desaturation that turns HDR sparks (`[4.5, 2.0, 0.5]`) into white-hot cores with rich orange halos—essential for Sekiro's clash readability.

> **WebGL2 MSAA Pitfall:** Setting `antialias: true` on `WebGLRenderer` does **not** antialias offscreen `EffectComposer` render targets. Instead, disable default backbuffer MSAA (`antialias: false`) to save VRAM and create the composer's `WebGLRenderTarget` with `samples: 4` and `type: THREE.HalfFloatType`.

---

### 1.2 Image-Based Lighting (IBL): `RoomEnvironment` vs Procedural Dusk/Moonlit Sky PMREM

PBR metallic surfaces (katana steel, armor rivets) and wet stone look dead or pitch-black without a prefiltered environment map (`scene.environment`).

| Approach | Setup Cost | Visual Fidelity (Feudal Night) | Reflections on Wet Stone & Steel | Recommendation |
| :--- | :--- | :--- | :--- | :--- |
| **`RoomEnvironment` + `PMREMGenerator`** | ~3 lines (`fromScene(new RoomEnvironment(), 0.04)`) | Studio white-box look; washes out night mood with neutral grey reflections | Clean metallic highlights, but wrong color temperature (no indigo sky / amber bounce) | Good for M0 greybox / material debugging only |
| **Custom Procedural Dusk/Moonlit `envScene` + `PMREMGenerator`** | ~45 lines (gradient sky dome + glowing moon disc + low horizon amber embers + dark ground) | Authentic Ashina twilight: cool indigo zenith (`#0d1b36`), dusty blue horizon (`#263b5e`), crisp silver moon specular, faint warm ground bounce (`#1c140e`) | **Dramatic:** brushed katana steel catches cool moon rims & warm lantern streaks; wet stone reflects moonlit sky | **Primary Recommendation** |

#### Procedural Moonlit PMREM Recipe
Bake once at startup (~5–10 ms GPU cost), then dispose the temporary `envScene` and `PMREMGenerator`:

```js
export function buildMoonlitEnvironment(renderer, scene) {
  const envScene = new THREE.Scene();

  // 1. Custom vertical gradient sky dome (BackSide sphere)
  const skyGeo = new THREE.SphereGeometry(50, 32, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith:  { value: new THREE.Color(0x070d1a) },
      uHorizon: { value: new THREE.Color(0x1f324d) },
      uGround:  { value: new THREE.Color(0x0b0a0d) },
      uMoonDir: { value: new THREE.Vector3(-0.45, 0.58, -0.68).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith, uHorizon, uGround, uMoonDir;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(h, 0.6))
          : mix(uHorizon * 0.45, uGround, pow(-h, 0.5));
        // Soft moonlight halo + crisp specular disc for steel IBL highlights
        float mDot = max(dot(normalize(vDir), uMoonDir), 0.0);
        col += vec3(0.55, 0.72, 1.0) * pow(mDot, 16.0) * 0.6;
        col += vec3(3.5, 4.2, 5.5)   * smoothstep(0.996, 0.999, mDot);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  // 2. Two warm low-angle emissive bounce cards simulating distant temple lanterns/braziers
  const warmMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.1, 0.35) });
  const cardA = new THREE.Mesh(new THREE.PlaneGeometry(8, 5), warmMat);
  cardA.position.set(16, 2, 12);
  cardA.lookAt(0, 0, 0);
  envScene.add(cardA);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  const envRT = pmrem.fromScene(envScene, 0.035); // sigma=0.035 prevents specular aliasing
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.85;

  // Cleanup temp resources (keep envRT for scene lifetime)
  skyGeo.dispose();
  skyMat.dispose();
  warmMat.dispose();
  cardA.geometry.dispose();
  pmrem.dispose();
  return envRT;
}
```

---

### 1.3 Shadows, Texel Snapping, CSM Trade-offs & Atmosphere

#### Single Tight Texel-Snapped Shadow Frustum vs Cascaded Shadow Maps (`CSM`)

| Metric | Single Moving Shadow Frustum (`2048×2048`) | Three.js `CSM` (3 Cascades × `1024–2048`) |
| :--- | :--- | :--- |
| **Shadow Render Passes / Frame** | **1** | **3–4** (3–4× CPU draw call multiplier) |
| **Shader Maintenance** | Zero (stock `MeshStandardMaterial`) | Must call `csm.setupMaterial(mat)` on every material; breaks easily with custom `onBeforeCompile` |
| **Texel Density** | At `frustumSize = 44m` (`±22m`), `44 / 2048 = 2.15 cm/texel` (razor sharp for characters & katanas) | ~1 cm near, ~6 cm far |
| **Best Fit** | **Mini-level (`70m × 45m`) + `24m` Boss Arena** | Expansive 500m+ open worlds |

**Recommendation:** Use a **single `DirectionalLight` moonlight shadow caster** (`2048×2048`, `±22m` orthographic frustum) that follows the player with **light-space texel snapping** to completely eliminate shadow edge crawling/shimmering.

#### Exact Texel Snapping & Bias Tuning
- `shadow.bias = -0.0004`
- `shadow.normalBias = 0.03` (eliminates shadow acne on curved armor/pillars without peter-panning feet off the floor)
- `shadow.camera.near = 1`, `shadow.camera.far = 90`

```js
const _lightOffset = new THREE.Vector3(-18, 28, -24); // Fixed moonlight direction vector
const _invLightMat = new THREE.Matrix4();
const _lightSpacePos = new THREE.Vector3();

export function updateSnappedMoonShadow(moonLight, focusPos, frustumHalf = 22, mapSize = 2048) {
  const worldUnitsPerTexel = (frustumHalf * 2) / mapSize;

  // Compute rotation-only light basis (keep light orientation constant)
  moonLight.position.copy(focusPos).add(_lightOffset);
  moonLight.target.position.copy(focusPos);
  moonLight.target.updateMatrixWorld();
  moonLight.updateMatrixWorld();

  _invLightMat.copy(moonLight.matrixWorld).invert();
  _lightSpacePos.copy(focusPos).applyMatrix4(_invLightMat);

  // Snap X/Y in light space to exact texel grid increments
  _lightSpacePos.x = Math.round(_lightSpacePos.x / worldUnitsPerTexel) * worldUnitsPerTexel;
  _lightSpacePos.y = Math.round(_lightSpacePos.y / worldUnitsPerTexel) * worldUnitsPerTexel;

  // Reconstruct snapped world target & light positions
  const snappedTarget = _lightSpacePos.applyMatrix4(moonLight.matrixWorld);
  moonLight.target.position.copy(snappedTarget);
  moonLight.position.copy(snappedTarget).add(_lightOffset);
  moonLight.target.updateMatrixWorld();
}
```

#### Atmospheric Layering & Dynamic Lanterns
- **Exponential Fog:** `scene.fog = new THREE.FogExp2(0x0b1220, 0.0175);` blends distant courtyard silhouettes cleanly into the moonlit backdrop (`scene.background = new THREE.Color(0x090f1b)` plus a real-time sky dome mesh with visible moon).
- **Light Rig Budget (60 FPS safe):**
  1. `DirectionalLight` (Moonlight): `#9bbcff`, intensity `2.1`, `castShadow = true` (`2048×2048`).
  2. `HemisphereLight` (Sky/Ground fill): sky `#294066`, ground `#1a130e`, intensity `0.55`.
  3. **Warm Flickering Lanterns / Braziers:** Maximum **5–6 `PointLight`s** active simultaneously (`color: 0xff8c3a`, `intensity: 3.5–5.0`, `distance: 11–14`, `decay: 2`, **`castShadow = false`**). Modulate intensity each frame using layered low-frequency sine noise (`1.0 + 0.08*sin(t*7.3) + 0.05*sin(t*17.1 + seed)`) to give living firelight without blowing up fragment shader light loops.

---

### 1.4 Procedural PBR Texture Synthesis (Zero External Assets)

All surface maps are generated once on boot in ~30–60 ms total using **seamless tileable 256×256 or 512×512 heightfields** drawn onto offscreen `<canvas>` / `Float32Array`, then transformed into:
- **Albedo (`CanvasTexture` or `DataTexture`)** — `THREE.SRGBColorSpace`, `anisotropy = 4`
- **Normal Map (`DataTexture`, `RGBAFormat`)** — `THREE.NoColorSpace`, computed via **3×3 periodic Sobel operator**:
  - $G_x = (h_{x+1,y-1} + 2 h_{x+1,y} + h_{x+1,y+1}) - (h_{x-1,y-1} + 2 h_{x-1,y} + h_{x-1,y+1})$
  - $G_y = (h_{x-1,y+1} + 2 h_{x,y+1} + h_{x+1,y+1}) - (h_{x-1,y-1} + 2 h_{x,y-1} + h_{x+1,y-1})$
  - $\vec{n} = \text{normalize}(-G_x \cdot s,\; -G_y \cdot s,\; 1.0)$, encoded as $[R,G,B] = \lfloor (\vec{n} \cdot 0.5 + 0.5) \times 255 \rfloor$
- **Roughness & Metalness & AO (`DataTexture`)** — `THREE.NoColorSpace`. *(Tip: Three.js `MeshStandardMaterial` reads `aoMap` from the **R** channel, `roughnessMap` from **G**, and `metalnessMap` from **B**, so you can pack **ORM into a single RGBA `DataTexture`** and bind that one texture to `aoMap`, `roughnessMap`, and `metalnessMap` simultaneously—cutting GPU texture fetches and VRAM by 66%! Note: `aoMap` requires a `uv1` attribute—copy `uv` to `uv1` on procedural box/plane geometries.)*

#### Material Specification Table (6 Core Feudal Japan Surfaces)

| Material | Heightfield Generator | Albedo Palette (sRGB) | Roughness Range | Metalness | Normal Strength $s$ | Special Detail |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **1. Wet Slate / Ashlar Stone** | Staggered ashlar blocks + beveled mortar seams + 3-octave fBm + rain puddle mask (low-freq threshold) | `#2a2f38` to `#3d434e`, dark mortar `#14171c` | `0.18–0.32` (wet puddles), `0.58–0.75` (damp stone) | `0.02` | `3.2` | Puddle mask flattens normals `(128,128,255)` & drops roughness to `0.15` for crisp moonlight reflections |
| **2. Aged Weathered Cedar Wood** | Stretched anisotropic fBm (8:1 aspect ratio along grain) + plank seams + nail-head pits | `#3a291d` to `#563d2c`, silvered wear `#4c4742` | `0.68–0.88` | `0.0` | `2.6` | Vertical plank crevices darken AO to `0.45` |
| **3. Hammered Tamahagane Steel (Katana)** | Fine directional brushed streaks + subtle *hamon* wavy temper line mask near edge | Blade spine `#8e97a3`, polished edge (`ha`) `#d6dee8` | `0.10` (edge) to `0.26` (spine/hammered *tsuchime*) | `0.94` | `1.1` | High `envMapIntensity: 1.4` so moonlight flashes cleanly during attack telegraphs |
| **4. Lacquered Samurai Armor (`Urushi`)** | Horizontal *kozane* lamellar plate ridges + silk *odoshi* lacing cords | Deep crimson `#5c1014` or obsidian `#15171d` + gold trim `#c89d42` | `0.16–0.28` (lacquer), `0.85` (cord), `0.22` (gold) | `0.10` (lacquer), `0.90` (gold trim) | `2.8` | Optional `MeshPhysicalMaterial` with `clearcoat: 0.85, clearcoatRoughness: 0.14` on Boss only |
| **5. Temple Plaster Wall (`Shikkui`)** | Broad trowel noise + hairline crack splines + damp moss/water-stain gradient at bottom | Warm off-white `#9b968a` stained to `#545047` near base | `0.80–0.94` | `0.0` | `1.8` | High contrast against dark timber framing (`hashira`) |
| **6. Tatami / Packed Soil & Moss** | Soil: Worley pebbles + fBm; Moss: high-freq velvety clumps; Tatami: tight woven crosshatch | Soil `#2b241c`, Moss `#233b22`, Tatami `#6b6446` | `0.85–0.96` (soil/moss), `0.78` (tatami) | `0.0` | `2.4` | Vertex color blending on courtyard floor transitions seamlessly from wet ashlar to muddy moss borders |

---

### 1.5 60 FPS Post-Processing Budget

A naive `EffectComposer` chain destroys 60 FPS on integrated GPUs. Use **selective HDR thresholding** (single pass—zero double-rendering of the scene!) paired with a **merged final grading shader**:

1. **`WebGLRenderTarget`:** `{ type: THREE.HalfFloatType, format: THREE.RGBAFormat, samples: 4 }` (preserves linear HDR values `> 1.0` without banding).
2. **`RenderPass(scene, camera)`**
3. **`UnrealBloomPass(new THREE.Vector2(w * 0.5, h * 0.5), strength: 0.55, radius: 0.35, threshold: 0.98)`**
   - Running bloom at **half resolution** cuts bloom fragment cost by **75%** with visually smoother glow.
   - Because standard lit surfaces stay below luminance `0.9`, **only HDR emissive elements** (`emissiveIntensity: 2.5–6.0`, `toneMapped: false` on additive particles/kanji) exceed `threshold = 0.98`: deflect sparks, red kanji `危`, deathblow orb, lantern cores, and floating embers.
4. **Combined Custom `ShaderPass` (1 fullscreen pass):** Vignette (`smoothstep` dark edge) + subtle shadow-blue / highlight-amber split-tone color grading + subtle animated film grain (`0.025` amplitude).
5. **`OutputPass()`** — **Mandatory** last pass in Three.js `r160+`/`r170+` to apply `ACESFilmicToneMapping` and linear→sRGB conversion.

#### Frame Time Budget (16.6 ms = 60 FPS)

| Stage | Target Budget (Mid GPU / iGPU) | Enforcement Rule |
| :--- | :--- | :--- |
| Fixed 60 Hz Sim (Physics + Combat + AI + Audio) | `≤ 2.2 ms` | Pre-allocate `Vector3`/`Matrix4` scratch objects; zero GC churn in tick |
| Shadow Map Pass (`2048×2048`, single light) | `≤ 2.0 ms` | Only static architecture + characters cast shadows (`grass/particles: castShadow = false`) |
| Main PBR Render Pass (`1.5x` max DPR) | `≤ 5.5 ms` | Target **≤ 120 draw calls** via `InstancedMesh` (grass, lanterns, pebbles, sparks) & merged static geometry |
| Half-Res `UnrealBloomPass` + Combined Grade + `OutputPass` | `≤ 2.8 ms` | Provide `"Quality: Low"` toggle that drops bloom & clamps DPR to `1.0` |
| **Headroom / Browser Compositor** | **`~4.1 ms`** | Guarantees rock-solid 60 FPS even during heavy spark bursts |

---

## 2. 3D Physics, Collision & Character Controller

### 2.1 Head-to-Head Comparison for Browser Three.js

| Criterion | 1. `three-mesh-bvh` (Static BVH + Capsule `shapecast`) | 2. `@dimforge/rapier3d-compat` (WASM) | 3. Custom Spatial Capsule + AABB/OBB/Ramp |
| :--- | :--- | :--- | :--- |
| **Bundle Size (Min / Gz)** | **~110 KB / ~35–50 KB** | **~1.6 MB / ~1.0 MB+** (base64 WASM inlined) | **~6 KB / ~2 KB** (zero external dep) |
| **Init / Load Time** | Synchronous, `< 15 ms` BVH build for ~10k tris | Async `await RAPIER.init()`, `150–400 ms` WASM decode/compile | Synchronous, `< 1 ms` |
| **Zero-Build Importmap CDN** | **Excellent** (pure ESM, maps directly to `"three"`) | Works, but heavy network payload & async boot complexity | **Best** (local module, 0 network risk) |
| **60 Hz Determinism** | **Deterministic** (pure JS fixed-dt math) | Deterministic per platform (WASM FP) | **100% Deterministic** (trivial headless unit tests) |
| **Arbitrary Geometry (Arches, Bridges, Ledges, Stairs)** | **Excellent** — `mergeGeometries` builds 1 BVH directly from visual/collider meshes | Good (`TriMesh` collider), requires duplicating mesh buffers to WASM | Tedious for angled bridges, curved courtyard walls, uneven rocks |
| **Slope / Step-Up / Wall Slide** | Smooth natural capsule resolution via `tri.closestPointToSegment()` | Built-in `KinematicCharacterController` | Manual per-primitive normal projection |
| **Tunneling Prevention** | 4–5 physics sub-steps per 60 Hz tick (or max step `0.2m`) | Built-in CCD / swept cast | Sub-stepped swept capsule |
| **Shared Uses (LOS + Camera)** | **Huge win:** `acceleratedRaycast` accelerates Stealth LOS & Camera Spring-Arm by 10–50× | Separate Rapier raycast API + coordinate sync | Separate custom ray-vs-AABB intersection |

### 2.2 Recommendation: `three-mesh-bvh` Static World + Analytic Entity Colliders

Use **`three-mesh-bvh`** (`v0.9.x` / `v0.10.x`, locally vendored) as the **single spatial truth** for all static level collision, stealth vision LOS raycasts, and camera spring-arm collision, paired with **pure-JS analytic Capsule math** for character-vs-character separation and sword-vs-hurtbox combat detection.

- **Why not Rapier3D?** A Sekiro game does not need dynamic rigid-body crate stacking or ragdoll physics; paying a 1.6 MB WASM tax + dual-world synchronization bugs just for kinematic capsule movement is poor ROI.
- **Why `three-mesh-bvh` beats pure AABB/OBB:** Level builders can author sloped stone ramps, broken bridges, curved torii archways, and elevated ledges using standard Three.js geometries, merge their collision meshes once via `mergeGeometries`, and call `colliderGeom.computeBoundsTree()`.
- **Unit-Testability Bonus:** Keep `PhysicsWorld` behind a clean interface (`resolveCapsule(capsule, velocity, dt)`, `raycastStatic(origin, dir, maxDist)`) so `qa-1` can swap in a lightweight mock/AABB world for headless logic tests.

### 2.3 Character Controller Implementation Details (60 Hz)

- **Player Capsule Dimensions:** `radius = 0.38 m`, standing segment `start = (0, 0.38, 0)` to `end = (0, 1.42, 0)` (total height `1.80 m`); crouched `end.y = 0.92 m` (height `1.30 m`).
- **Sub-stepping:** Subdivide each `1/60s` tick into `SUBSTEPS = 4` (`subDt = 1/240s`) during fast dashes/lunges (`> 10 m/s`) so the capsule never travels more than `0.5 * radius` per iteration—completely eliminating tunneling through thin walls.
- **Wall Sliding & Slope Clamping:** During `boundsTree.shapecast`, accumulate penetration push vectors via `tri.closestPointToSegment(segment, triPoint, capPoint)`. Inspect the resolved push normal `n`:
  - Walkable ground: `n.y >= Math.cos(45°)` (`0.707`) → sets `grounded = true`, zeroes downward `vel.y`.
  - Steep slope (`0.25 < n.y < 0.707`): project horizontal velocity onto slope plane without granting grounded jump reset.
  - Vertical wall (`n.y <= 0.25`): remove velocity component into wall (`v.addScaledVector(n, -Math.min(0, v.dot(n)))`) for frictionless wall sliding.
- **Step-Up Handling (Stairs & Stone Curbs up to `0.32 m`):** The rounded bottom hemisphere (`r = 0.38 m`) naturally climbs bevels and steps up to `~0.25 m`; for crisp `0.30 m` stone stairs, place an invisible sloped collision ramp over stair geometry (standard AAA action-game technique—zero camera jitter when running up stairs!).

### 2.4 Combat Physics Specifics

#### A. Root-Motion-Like Attack Lunge Without Clipping
Instead of teleporting or letting animations drift off the physics collider, each attack clip defines a **normalized lunge velocity curve** `lungeSpeed(t)` (e.g., `6.5 m/s` burst during late startup/early active frames, decaying to `0` in recovery).
- Feed `forward * lungeSpeed(t)` directly into the **same capsule `resolveCapsule()` solver** used for locomotion → impossible to lunge through walls.
- **Soft Target Magnetism (Lock-on / Melee Spacing):** When locked onto an enemy within `3.8 m`, orient lunge toward target and clamp forward lunge velocity once horizontal distance drops below `IDEAL_MELEE_RANGE = 1.30 m`, preventing the player from sliding past or clipping inside the boss.

#### B. Soft Unit Separation Capsule
After static BVH resolution, run pairwise horizontal separation between every active actor (`player`, `guards`, `boss`) **unless** either actor is in a synchronized pair state (`DEATHBLOW`, `MIKIRI`, `STOMP`):
```js
const minDist = actorA.radius + actorB.radius; // e.g., 0.42 + 0.48 = 0.90m
const dx = actorA.pos.x - actorB.pos.x;
const dz = actorA.pos.z - actorB.pos.z;
const distSq = dx * dx + dz * dz;
if (distSq < minDist * minDist && distSq > 1e-6) {
  const dist = Math.sqrt(distSq);
  const overlap = (minDist - dist) * 0.5; // Soft push (0.5 factor per tick or full split by invMass)
  const nx = dx / dist, nz = dz / dist;
  actorA.pos.x += nx * overlap * actorA.sepWeight;
  actorA.pos.z += nz * overlap * actorA.sepWeight;
  actorB.pos.x -= nx * overlap * actorB.sepWeight;
  actorB.pos.z -= nz * overlap * actorB.sepWeight;
}
```
Give the Boss higher separation mass (`sepWeight = 0.25` vs player `0.75`) so the boss feels immovable and grounded.

#### C. Swept Blade Hitbox vs Hurtbox Detection
A discrete single-frame sword line check misses fast slashes at 60 Hz (a 120° swing in 5 active frames jumps 24° per tick).
- **Solution — Sub-Stepped Swept Blade Capsule:** Each active combat tick, sample the katana's world-space `base` and `tip` at the previous tick (`P0, T0`) and current tick (`P1, T1`). Sub-interpolate `N = 3` intermediate blade segments (`lerp` base & tip) and compute **exact segment-to-segment minimum distance** against each target's upright hurtbox capsule (`hurtStart, hurtEnd, hurtRadius + bladeRadius`).
- Track `attackInstance.hitIds = new Set()` so each swing registers at most **once** per target.
- **Hit Height Tagging:** Tag every attack with `hitType: 'HIGH_SLASH' | 'THRUST' | 'LOW_SWEEP' | 'GRAB'`. A `LOW_SWEEP` only hits if `target.pos.y - attacker.pos.y < 0.65 m` (guarantees jumping cleanly clears perilous sweeps!).

#### D. Third-Person `prevent-clip` Spring-Arm Camera
- **Pivot:** Shoulder/chest anchor `player.pos + (0, 1.48, 0)` (lowers smoothly to `1.05` when crouching).
- **Desired Boom:** Orbit distance `3.8 m` (exploration) / `4.3 m` (boss lock-on), pitch clamped `[-32°, +55°]`.
- **Occlusion Cast:** Cast **3 rays** (center + `±0.22 m` horizontal camera-right offsets, or 1 BVH raycast with `0.28 m` wall pullback buffer) from pivot to desired camera position against the static BVH (`firstHitOnly = true`).
- **Asymmetric Spring Damping:**
  - **Pull-in (obstructed):** Fast exponential snap (`k = 32`, `currDist = lerp(currDist, hitDist - 0.28, 1 - exp(-32 * dt))`) so geometry never flashes across the near plane (`camera.near = 0.12`).
  - **Pull-out (cleared):** Smooth cinematic return (`k = 7.5`) so walking past narrow pillars doesn't cause sickening camera pumping.
  - If `currDist < 0.85 m`, smoothly fade player mesh opacity or shift pivot slightly laterally so the player never blocks their own sightline.

---

## 3. Sekiro Combat Architecture, Frame Data & Game Feel

### 3.1 Fixed 60 Hz Simulation Loop (Decoupled from Render Rate)

All combat frame counters, deflect windows, input buffers, coyote timers, and physics run exclusively inside a deterministic **60 Hz fixed accumulator** (`FIXED_DT = 1 / 60 = 0.0166667 s`), matching Gaffer on Games' *"Fix Your Timestep"* pattern. Monitors running at 120 Hz, 144 Hz, or 240 Hz interpolate visual transforms (`alpha = accumulator / FIXED_DT`) without altering frame data.

```js
const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05; // Clamp at 50ms (max 3 ticks/frame) to prevent spiral of death
let accumulator = 0;

function onAnimationFrame(nowMs) {
  requestAnimationFrame(onAnimationFrame);
  const rawDt = Math.min((nowMs - lastMs) / 1000, MAX_FRAME_DT);
  lastMs = nowMs;
  accumulator += rawDt;

  while (accumulator >= FIXED_DT) {
    fixedTick(FIXED_DT);
    accumulator -= FIXED_DT;
  }

  const alpha = accumulator / FIXED_DT;
  renderSystem.render(alpha, rawDt); // Interpolates visual positions/quaternions + camera shake
}
```

#### Exact Fixed Tick Execution Order
1. **Input Buffer Poll:** Capture edge-triggered inputs (`attack`, `deflect`, `dodge`, `jump`, `crouch`, `heal`, `lockOn`) into the `9-frame (150 ms)` input buffer. *(Crucial: runs **before** hitstop return so inputs pressed during freeze-frames execute on the exact first unfrozen tick!)*
2. **Hitstop Gate:** If `hitstopFrames > 0`, decrement `hitstopFrames`, keep camera shake/VFX micro-vibrating, and **skip steps 3–8**.
3. **Timers:** Decrement input buffer TTLs, coyote timer (`6f` when grounded), deflect spam decay timer (`30f`), posture recovery delay timers.
4. **Player Action FSM:** Evaluate buffered inputs against current state's cancel/transition rules.
5. **AI & Stealth Tick:** Update guard vision/hearing awareness meters and boss combat decision tree.
6. **Physics & Movement:** Integrate root-motion lunge + locomotion velocity → `three-mesh-bvh` capsule resolve → soft actor separation.
7. **Hitbox / Hurtbox Combat Resolution:** Swept blade checks → resolve Deflect / Block / Mikiri / Stomp / Hit / Guard Break / Deathblow triggers → emit VFX, SFX, and Hitstop events.
8. **Posture & Vitality Update:** Apply vitality-scaled posture recovery and check Deathblow / Resurrection states.

---

### 3.2 Sekiro-Authentic Deflect, Anti-Spam & Posture Formulas

#### Deflect Active Window & Anti-Spam Narrowing (Verified 60 Hz Sekiro Data)
- **Default Deflect Window:** **12 frames (`200 ms`)** immediately upon pressing Guard (`RMB` / `L1` / `Shift`).
  - Frames `1–12`: **True Deflect** (0 HP damage, deals high posture damage to attacker, triggers bright orange-white spark + high resonant clang, **never breaks player's posture**).
  - Frames `13+` (while held): **Standard Block** (0 HP damage on normal attacks, builds high posture damage on defender, dull yellow spark + thud, **can Guard Break** at 100% posture).
- **Anti-Spam Narrowing:** Pressing Guard again before the `30-frame (500 ms)` spam-decay timer clears increments `spamCount` and shrinks the active deflect window:
  - `spamCount = 0` → **12 frames (200 ms)**
  - `spamCount = 1` → **6 frames (100 ms)**
  - `spamCount = 2` → **4 frames (67 ms)**
  - `spamCount = 3` → **2 frames (33 ms)**
  - `spamCount >= 4` → **0 frames** (mashing yields only standard blocks)
- **Reset Rules (Critical for Rhythmic Flurries):**
  - Any **successful Deflect** immediately resets `spamCount = 0` and restores the full 12-frame window (allowing clean rhythmic parrying of a 5-hit boss chain).
  - Leaving Guard untapped for **30 frames (`0.50 s`)** decays `spamCount` back to `0`.

#### Vitality-Coupled Posture Recovery Curve
Both player and enemies obey the exact Sekiro vitality threshold curve:

| Current Vitality (`HP / MaxHP`) | Posture Recovery Multiplier | UI Posture Bar Visual Cue |
| :--- | :---: | :--- |
| **100% – 75%** | **`1.00×`** (Normal) | Crisp golden-amber fill |
| **75% – 50%** | **`0.66×`** | Warm orange tint |
| **50% – 25%** | **`0.33×`** | Deep orange-red glow |
| **25% – 0%** | **`0.01×`** (Player) / **`0.00×`** (Enemies — halted) | Pulsing crimson outline |

- **Recovery Delay:** Posture stops recovering for **`1.6 s` (`96 frames`)** after taking any posture hit or swinging.
- **Holding Guard Bonus (Player):** Holding Guard while idle/walking (not sprinting or attacking) multiplies posture recovery by **`2.2×`**.
- **99% Posture No-Break Invariant:** On a **True Deflect**, clamp player posture to `Math.min(posture + dmg * 0.5, maxPosture - 1)`. The player's posture bar can sit at `99%` indefinitely if they deflect every hit cleanly; only a **missed deflect (standard block or unguarded hit)** at `>= maxPosture` triggers `GUARD_BREAK`.

---

### 3.3 Action State Machine & Frame Data Table (60 Hz)

| Action / State | Startup (f) | Active (f) | Recovery (f) | Cancel Rules & Key Mechanics |
| :--- | :---: | :---: | :---: | :--- |
| **Light Slash 1** | 10 (167ms) | 5 (83ms) | 16 (267ms) | **Deflect-cancel** during Startup `f1–6` & all Recovery; combo-chain to Slash 2 from `f14` |
| **Light Slash 2** | 9 (150ms) | 5 (83ms) | 18 (300ms) | **Deflect-cancel** during Startup `f1–5` & Recovery; combo-chain to Slash 3 from `f13` |
| **Light Slash 3 (Finisher)** | 13 (217ms) | 6 (100ms) | 22 (367ms) | Higher posture damage & forward lunge; **Deflect-cancel** during Recovery `f21+` |
| **Charged Thrust (Hold LMB 350ms)** | 18 (300ms) | 6 (100ms) | 24 (400ms) | Pierces regular guard (deals chip HP + heavy posture); long `2.6 m` lunge |
| **Deflect / Guard** | 1 (17ms) | 12 (Deflect) / ∞ (Block) | 6 (100ms) on release | Instantaneous feel (`1f` startup); **Counter-Slash** bonus (`+15%` posture dmg) if Light Slash pressed within `12f` of deflect |
| **Step Dodge** | 2 (33ms) | **11 i-frames (183ms)** | 11 (183ms) | Quick `2.4 m` burst; triggers **Mikiri Counter** if dodging forward/neutral into a Perilous Thrust |
| **Jump / Mid-Air Head Stomp** | 2 (33ms) | Airborne (`~34f`, peak `1.35 m`) | 6 (100ms) land | `6f (100ms)` **Coyote Time** off ledges; second Jump within `1.6 m` of enemy head triggers **Head Stomp Vault** (`+35%` enemy posture dmg) |
| **Guard Break Stagger** | — | 54 (900ms) | — | Vulnerable; **Dodge-roll recovery** allowed on frame `38+` if buffered |
| **Deathblow Execution** | 0 | 65 (1.08s) | 10 (167ms) | **Fully invulnerable**, position-locked sync animation; kills regular guards or removes 1 Boss Deathblow orb |
| **Resurrection ("Shadows Die Twice")** | 30 (kneel prompt) | 48 (rise burst) | 12 (200ms) | Player has **1 Primary Node** (refilled at Idol) + **1 Bonus Node** (filled by 3 guard kills or 1 Boss Deathblow). Reviving restores `50% HP`, clears posture, emits minor stagger pulse, and places a **Black Ink Lockout** on remaining nodes until the player lands a **Deathblow** (giving 1 revive per boss phase). |

---

### 3.4 Perilous Attacks (`危` Kanji) & Counter Matrix

When an enemy begins a Perilous Attack, flash the crimson **`危` Kanji** above the player/center screen for `750 ms` accompanied by the resonant warning audio cue. **The Kanji signals danger, NOT the attack type**—the player must read the enemy's 3D silhouette/telegraph:

| Perilous Type | Windup Telegraph (60 Hz) | Silhouette Read | Intended Counter | Counter Timing & Reward |
| :--- | :--- | :--- | :--- | :--- |
| **Thrust** | `38f (633 ms)` | Blade pulled low to right hip, point aimed straight at player chest, bright steel glint on tip | **Mikiri Counter** (Neutral or Forward + Dodge) | Generous **`18f (300 ms)`** active overlap window during forward step; locks enemy blade underfoot, deals **35–40% max posture damage**, opens free follow-up slash |
| **Sweep** | `40f (667 ms)` | Deep crouch, blade swept flat/horizontal behind left hip with low dust swirl | **Jump + Mid-Air Head Stomp** | Jump clears low hitbox (`y > 0.65 m`); second Jump over enemy head boots their shoulder for **30–35% posture damage** + aerial bounce |
| **Grab** | `44f (733 ms)` | Weapon sheathed/raised aside, open left palm thrusting forward with smoky ember trail | **Lateral / Back Step Dodge** (or Jump away) | Tracking stops `14f` before active frames; punishing whiffed grab recovery (`36f`) deals guaranteed Vitality damage |

---

### 3.5 Multi-Phase Samurai Boss AI (*"Ashina Swordmaster"*)

Design the Boss AI around Sekiro's **push-and-pull clash dialogue** (Genichiro Ashina archetype) using a utility-scored state machine across 3 distance bands:

- **Distance Bands:**
  - **Close (`< 2.6 m`):** 3-hit rhythmic slash combo, 5-hit flurry (Phase 2), hilt-bash into Thrust/Sweep mixup, Grab.
  - **Mid (`2.6 – 6.0 m`):** Closing dash-slash, leaping overhead slam (Phase 1 always chains to Thrust; Phase 2 50/50 chains to Thrust or Sweep!).
  - **Far (`> 6.0 m`):** Punishes passive backing off or Gourd healing with a high-speed gap-closer lunge thrust.
- **Deflect-Triggered Counter-Slash (The Ping-Pong Rhythm):**
  - When the player attacks the Boss while the Boss is in `IDLE` or `GUARD`, track `blockedPlayerHits`.
  - Hit 1: Boss **blocks** (dull spark, slight pushback, player keeps initiative).
  - Hit 2 (or 3 in Phase 1): Boss **Deflects** (bright spark + high clang), immediately interrupting player pressure and launching a **2-hit counter-slash** (`14f` startup). The player hears the clang, immediately switches to deflecting the Boss's counter-combo, and steals the turn back!
- **Posture-Aware Aggression:** If Boss posture `< 40%`, prefers steady pressure; if Boss posture `> 65%`, occasionally leaps back and holds a brief stance to recover posture—forcing the player to stay aggressive.
- **Phase 1 → Phase 2 Escalation (2 Deathblow Orbs):**
  - Triggered immediately after the 1st Deathblow execution (`30f` dramatic stagger + fiery ember/crimson-steel aura burst).
  - Phase 2 increases combo speed by `~12%`, unlocks a **5-hit rhythmic sword flurry** (`1-2 ... 3-4-5` cadence), mixes **Sweep vs Thrust** after the leaping overhead slam, and adds an ember-trailed Perilous Grab.

---

### 3.6 Game Feel, VFX & Procedural Web Audio Synthesis

#### Hitstop & Camera Juice
| Event | Hitstop Freeze | Camera Shake (Trauma) | Camera FOV Kick |
| :--- | :---: | :---: | :---: |
| Standard Hit / Block | `2–3f (33–50 ms)` | `0.18` (120 ms decay) | `0°` |
| **True Deflect** | **`4f (67 ms)`** | `0.28` (160 ms) | `-2.5°` snap-back (140 ms) |
| **Mikiri Counter / Head Stomp** | **`5f (83 ms)`** | `0.45` (220 ms) | `-4.5°` snap-back (200 ms) |
| **Deathblow Execution** | **`8f (133 ms)`** | `0.65` (300 ms) | `-7.0°` zoom-in + slow reset |

Use squared trauma (`shake = trauma * trauma * maxOffset * perlinNoise(t * 28)`) so camera shake tapers smoothly instead of cutting off linearly.

#### Real-Time VFX (Zero External Sprite Sheets)
- **Metallic Spark Bursts (`InstancedMesh` pool of 160 stretched quads/boxes):**
  - **Deflect:** 28–36 sparks, HDR color `[4.5, 2.2, 0.5]` (white-orange bloom core), radial cone aligned to blade-clash normal, gravity `-14 m/s²`, velocity-aligned scale elongation (`scale.y = speed * 0.04`).
  - **Block:** 8–12 sparks, muted `[1.3, 0.85, 0.25]`, lower velocity & radius.
- **Deflect Shockwave Ring:** Single pooled additive `RingGeometry` plane aligned to camera (`billboard`), scales `0.15 → 1.45 m` in `140 ms` with quadratic alpha fade.
- **Swept Katana Ribbon Trail:** Pre-allocated `BufferGeometry` ring buffer (`28` segments × 2 vertices = `56` vertices, **zero per-frame allocations**). Sample world-space `base` and `tip` via `bladeMesh.localToWorld()`, push 2 sub-steps per 60 Hz tick during active attack frames, fade alpha along `vUv.y`, additive blend, slight cool silver-white tint (`#d8e8ff`) on normal slashes and crimson-ember (`#ff3b1a * 2.5`) on Phase 2 / Perilous attacks.
- **Ambient Courtyard Particles:** Single `InstancedMesh` (or custom `Points` shader) of ~180 drifting pale ash flakes / cherry blossom petals + rising warm lantern embers with sine curl drift.

#### Procedural Web Audio API Sound Engine (Zero Audio Files)
Route all sound nodes through a master `DynamicsCompressorNode` (`threshold: -12 dB, ratio: 8`) so rapid flurry deflects stay punchy without digital clipping. Initialize/resume `AudioContext` on the first user click/keypress.

1. **Crisp Resonant Deflect Clang (Modal + FM Synthesis):**
   - **Impact transient:** `35 ms` white noise burst through `highpass (1800 Hz)` + short `160 → 55 Hz` sine thump (`60 ms`).
   - **Modal Steel Body:** 4 parallel sine carriers at inharmonic steel-bar ratios **`[1.0, 2.76, 5.40, 8.92]`** × `baseFreq` (`580–660 Hz`, randomized `±5%` per clang to prevent machine-gun repetition), each frequency-modulated by a triangle oscillator at `1.414×` carrier freq (FM index decaying exponentially in `180 ms`), routed through high-Q `bandpass` filters (`Q = 28`). Decay times scale inversely by mode index (`0.75s / (i + 1)`) so high shimmer rings briefly while the pure metallic chime lingers.
2. **Dull Block / Guard Thud:**
   - Lower `baseFreq` (`240 Hz`), damped `lowpass` filter (`1400 Hz`), lower `Q = 6`, shorter decay (`180 ms`), boosted `110 → 40 Hz` low-mid wood/arm absorption thump. Instantly distinguishable by ear from a true deflect!
3. **Flesh Hit Slash:**
   - `120 ms` pink/white noise swept through a `bandpass` (`2800 → 650 Hz`, `Q = 2.2`) + `140 → 45 Hz` sine body impact (`90 ms`) + subtle wet crunch waveshaper.
4. **Perilous (`危`) Warning Chime:**
   - Deep dissonant Japanese temple bell / shakuhachi tension swell: 2 detuned triangle/sawtooth oscillators (`146.8 Hz` D3 + `155.5 Hz` Eb3 minor-second tension) through a `bandpass` sweeping `400 → 1600 Hz` over `280 ms`, layered with a crisp metallic gong transient (`880 Hz + 1245 Hz`) for unmistakable urgency.
5. **Deathblow Impact:**
   - Sub-bass drop (`95 → 24 Hz`, `550 ms` sine with soft tanh saturation) + delayed (`80 ms`) tearing-steel highpass noise sweep (`3200 → 900 Hz`, `320 ms`) + low resonant gong tail.
6. **Footsteps (Surface-Aware):**
   - **Wet Stone:** Short `25 ms` bandpass noise tap (`900–1400 Hz`, `Q = 3`) + tiny `180 Hz` click; gain scaled by stance (`0.18` crouch, `0.45` walk, `0.85` sprint).
   - **Pampas Grass / Soil:** Softer `75 ms` rustle noise through `bandpass (2200 Hz, Q = 1.2)` with slower attack (`15 ms`).

---

## 4. Articulated Character Rigging & Combat Animation

### 4.1 Hierarchical Procedural PBR Rig vs External GLTF / Mixamo

| Criterion | Hierarchical Procedural PBR Rig (`THREE.Group` + Pose Keyframes) | External GLTF / Mixamo Rigs |
| :--- | :--- | :--- |
| **Zero-Asset Reliability** | **100% Guaranteed** (pure code + procedural PBR armor/cloth textures) | High failure risk (Mixamo login gates, CORS, broken CDN links, multi-MB `.glb` downloads) |
| **Combat Frame-Data Sync** | **Exact 1:1 sync:** Pose keyframes (`t = 0..1`) are evaluated directly from the Combat FSM's Startup / Active / Recovery progress | Requires manual animation trimming, event-track authoring, and root-motion extraction |
| **Telegraph Readability** | **Superior:** Can hold/exaggerate windup poses, snap blade angles with custom ease-out curves, and tint steel/eyes on perilous frames | Generic Mixamo animations lack Sekiro's crisp windup holds & instant Mikiri/Deathblow syncs |
| **Secondary Motion** | Easy native **Verlet chain** for Shinobi scarf & Boss haori/tassels reacting to dashes & jumps | Static baked cloth unless skinning custom bones |
| **Visual Craft Ceiling** | Stylized-realistic armored feudal silhouettes (layered *kabuto*, *sode* shoulder guards, *kusazuri* tassets, wrapped *hakama*, detailed curved *katana* with *tsuba*) look sharp under moonlit PBR + rim lighting | Higher organic face detail, but overkill for third-person armored shinobi/samurai silhouettes |

**Recommendation:** Use **Hierarchical Procedural PBR Articulated Rigs** with modular armored geometry pieces (beveled lamellar plates, tapered limbs, wrapped shinobi hood/scarf, horned samurai *kabuto* helmet).

### 4.2 Joint Hierarchy & Animation Blending Architecture

```text
root (World position + facing yaw — driven by Physics Capsule)
└── pelvis (Vertical bob, crouch drop, hip twist)
    ├── spine → chest (Lean forward/back, torso twist for sword swings)
    │   ├── neck → head (Look-at target IK bias, kabuto/hood)
    │   ├── scarfAnchor → VerletScarfChain[0..5] (Dynamic ribbon mesh)
    │   ├── shoulderL → upperArmL → forearmL → handL (Off-hand scabbard / two-hand grip IK hint)
    │   └── shoulderR → upperArmR → forearmR → handR
    │       └── weaponSocket (Katana hilt, blade mesh, local base/tip trail markers)
    ├── haoriBack / tassetFL / tassetFR (Spring-damped armor flaps)
    ├── hipL → thighL → shinL → footL
    └── hipR → thighR → shinR → footR
```

- **Pose Blending:** Define each animation clip as an array of sparse keyframes (`{ time, ease, joints: { pelvisPos, spineRot, shoulderRRot, ... } }`). Evaluate joint rotations using **quaternion SLERP** with anticipation/overshoot easing (`easeOutBack` for impact snaps, `easeInCubic` for heavy windups). Blend smoothly between states over `60–110 ms` (`0.06–0.11 s`), dropping to **`25 ms`** when deflect-canceling so parries feel razor-sharp.
- **Two-Handed Katana Grip Trick:** Drive the right arm + katana via explicit pose angles, and orient `leftArm` via a fast **2-bone analytic IK solver** targeting a `leftHandGripSocket` mounted on the katana hilt (`-0.14 m` along grip). This instantly makes two-handed samurai stances, guards, and overhead slams look remarkably authentic!
- **Foot Grounding:** During `IDLE`, `GUARD`, and `CROUCH`, offset `pelvis.y` smoothly and bend knees slightly so feet stay planted firmly on sloped ramps.
- **Verlet Scarf / Haori Cloth:** Simulate 6 world-space nodes pinned at `scarfAnchor` with gravity `(0, -9.8, 0)`, subtle wind `(1.2 * sin(t), 0, 0.8)`, `0.94` damping, and 3 distance-constraint iterations per 60 Hz tick; skin a 2-vertex-wide ribbon `BufferGeometry` along the chain.

### 4.3 Silhouette Differentiation & Required Pose/Telegraph Library

- **Shinobi Player (`1.78 m`):** Compact dark indigo/charcoal shinobi garb, glowing-edge katana, **flowing crimson-amber Verlet scarf** (provides strong player readability in dark moonlit scenes and sells motion velocity).
- **Ashigaru Patrol Guard (`1.80 m`):** Conical iron *jingasa* hat, dark lacquered chest cuirass (*do*), muted brass trim, spear or katana.
- **Samurai Boss (`2.05 m`, `1.15×` scale):** Imposing wide *sode* shoulder pauldrons, **crescent-horned golden *kabuto* helmet**, crimson lacquered armor, billowing haori coat, longer *odachi*-proportioned katana (`1.35 m` blade).

| Animation / Pose | Key Visual Read & Telegraph Design |
| :--- | :--- |
| **Idle** | Low balanced martial stance, gentle chest breathing (`0.4 Hz`), katana held forward-right (`chudan-no-kamae`) |
| **Crouch / Stealth** | Pelvis dropped `-0.48 m`, torso pitched `+32°` forward, katana tucked low behind right hip, scarf trailing low |
| **Walk / Run / Sprint** | Forward lean (`12°` run / `26°` sprint), katana swept back on right side, snappy stride cycle synced to footstep SFX |
| **3-Hit Light Combo** | Hit 1: Diagonal right-to-left cut; Hit 2: Reverse left-to-right upward cut; Hit 3: Stepped spinning overhead diagonal finisher |
| **Charged Thrust** | Katana pulled back to waist with bright steel glint → explosive straight forward lunge |
| **Guard / Deflect Clash** | Blade snapped diagonally across chest (`45°`); on Deflect, micro-recoil + violent rotational snap back to neutral |
| **Guard Break Stagger** | Arms flung wide, torso recoiled back `-25°`, knees buckled, weapon dropped low (clear Deathblow/punish silhouette) |
| **Thrust Telegraph (`危`)** | Enemy drops center of gravity, pulls blade flat at right hip aimed straight ahead, **specular glint flare** on blade tip |
| **Sweep Telegraph (`危`)** | Enemy ducks very low, twists torso `90°` left with blade parallel to ground (`y ≈ 0.35 m`) |
| **Grab Telegraph (`危`)** | Weapon pulled back/side, left armored gauntlet outstretched forward with glowing red-ember haze |
| **Mikiri Counter** | Player dashes forward, stomps enemy blade tip down to the stones with right boot, holds `180 ms` dramatic pause, then kicks off |
| **Jump + Head Stomp** | Tuck jump; mid-air stomp plants boot squarely on enemy's helmet/shoulders, vaulting player `1.4 m` up & back |
| **Deathblow (Front & Stealth Backstab)** | Locked sync: Shinobi steps in tight, drives katana cleanly through chest/back with `133 ms` hitstop, crimson flash burst, then flicks blade clean (*chiburi*) |
| **Resurrection** | Player drops to one knee with floating cherry-petal/crimson energy vortex → snaps upright with outward shockwave pulse |

---

## 5. Stealth Backstab & Mini-Level Exploration

### 5.1 Stealth AI Detection Architecture

Each non-boss guard runs an awareness update inside the 60 Hz tick (LOS raycasts throttled to **10 Hz / every 6 ticks** per guard with staggered offsets so 3 guards cost only `0.5 raycasts/tick`!):

1. **Dual-Zone Vision Cone:**
   - **Max Vision Range:** `16.0 m` (vertical tolerance `|Δy| <= 3.5 m`).
   - **Central Cone:** `±35°` (`dot >= 0.819`) → `zoneMult = 1.0`.
   - **Peripheral Cone:** `±68°` (`dot >= 0.375`) → `zoneMult = 0.35`.
   - **Close Sixth-Sense Rear Bubble:** Within `1.8 m` behind guard if player is **not crouching** → immediate suspicion spike (`+60/s`).
2. **Line-of-Sight Occlusion:**
   - Cast BVH ray from `guard.eyePos` (`y + 1.62`) to `player.chestPos` and `player.headPos`. If **both** rays hit static world geometry before reaching the player, visibility = `0`.
3. **Concealment Multipliers (`stealthFactor`):**
   - Standing in moonlight: `1.00`
   - Crouching in open: `0.55`
   - Standing in Shadow Zone: `0.65`
   - **Crouching inside Tall Pampas Grass Volume:** **`0.12`** (and effective vision distance clamped to **`2.4 m`**—gives unmistakable Sekiro tall-grass stealth empowerment!).
4. **Awareness Fill & Decay (`0..100`):**
   $$\text{fillRate} = 52 \times \left(1.15 - \frac{d}{R_{\text{eff}}}\right) \times \text{zoneMult} \times \text{stealthFactor} \quad (\text{units/sec})$$
   - **Unaware (`0`):** Follows patrol waypoints or holds lookout idle.
   - **Suspicious (`1..99`, Yellow Chevron above head):** Guard halts, plays alert turn toward player, walks to `lastKnownPosition` (`LKP`) when meter `> 35`, searches for `4.0 s`. If LOS broken, decays at `-16 / s` back to `0`.
   - **Alert / Combat (`100`, Red Chevron + Sharp Alert SFX):** Enters combat FSM, broadcasts a **`15 m` radial alert pulse** that pushes nearby guards to at least `70% Suspicious` (or `Alert` if within `9 m`). Returns to `Suspicious` if player breaks LOS for `10 s`.
5. **Sound Propagation Radii (Emitted as discrete events):**
   - Crouch-walk: `1.2 m` | Normal walk: `4.5 m` | Sprint: `9.5 m` | Hard jump landing: `7.5 m` | Sword clash / combat: `14.0 m` | Guard alert whistle: `16.0 m`.

### 5.2 Stealth Deathblow / Backstab & Plunging Deathblow

- **Ground Backstab Eligibility:**
  1. Enemy state is `UNAWARE` or `SUSPICIOUS` (not `ALERT`).
  2. Horizontal distance `<= 2.2 m` and `|Δy| <= 0.8 m`.
  3. Player is behind enemy: `dot(enemyForward, normalize(playerPos - enemyPos)) <= -0.30` (roughly `145°` generous rear arc) **OR** player is emerging directly from tall pampas grass within `2.2 m` while enemy is unaware.
- **Aerial Plunging Deathblow Eligibility (from Flanking Ledge):**
  - Player is airborne (`!grounded`), `player.pos.y - enemy.pos.y >= 1.4 m`, horizontal distance `<= 2.8 m`, and enemy is unaware/suspicious (or staggered).
- **Visual Affordance:** Project a **pulsing HDR crimson Deathblow orb** (`#ff1e1e`, scaled to bloom brightly) at the enemy's center torso in 3D/screen space plus a clean `[LMB] DEATHBLOW` prompt. Pressing Attack immediately locks both actors into the synchronized Deathblow execution (instant kill on Ashigaru Guards; strips **1 full Deathblow orb** if sneaking behind an elite guard/mini-boss).

### 5.3 Mini-Level Blueprint: *Ashina Outskirts — Moonlit Ruined Courtyard*

Compact **`70 m × 45 m`** interconnected courtyard designed to teach every core mechanic organically in **3–5 minutes** without text-wall tutorials:

```text
  N (Z-)
  ▲
  │   +-----------------------------------------------------------+
  │   |                 BOSS ARENA (24m x 24m)                    |
  │   |   [Lantern]        Moonlit Stone Court        [Lantern]   |
  │   |                      (Samurai Boss)                       |
  │   |                       2 Deathblows                        |
  │   |   [Lantern]                                   [Lantern]   |
  │   +---------------------=== TORII GATE ===--------------------+  Z = -24m
  │                             |   |  (Broken Stone Bridge, 5m wide)
  │   +-------------------------+   +-----------------------------+  Z = -14m
  │   | [Elevated Stone Ledge +2.2m]   [Guard C: Elite Sentry]    |
  │   |   (Flank path & Plunge!)       (Optional 1v1 Duel)        |
  │   |                                                           |
  │   |   ~~~~ Tall Pampas Grass ~~~~   [Guard B: Patrol <──>]    |  Z = -4m
  │   |   (Crouch Concealment Zone)                               |
  │   |                                                           |
  │   |   [Stone Wall Cover]      [Guard A: Stationary Lookout]   |  Z = +6m
  │   |                           (Faces Lantern → Free Backstab) |
  │   |                                                           |
  │   |        (Sculptor's Idol)  [Warm Brazier]                  |  Z = +16m
  │   |          Player Spawn                                     |
  │   +-----------------------------------------------------------+  Z = +21m
  X: -22m                                                       +22m
```

#### Organic 4-Beat Teaching Flow
1. **Beat 1 — Sculptor's Idol (`Z = +16m`):** Spawn facing north with an immediate clear sightline framing the lantern-lit courtyard, the distant red Torii Gate, and the giant moon hanging above the Boss Arena. Resting at the Idol restores Vitality, Healing Gourd (`3 charges`), Primary Resurrection Node, and respawns Patrol Guards.
2. **Beat 2 — Stealth Backstab (`Z = +6m` to `-4m`):** Waist-high ruined stone wall + swaying **Tall Pampas Grass** patch leads directly behind **Guard A** (facing a flickering stone lantern). Teaches crouching, grass concealment, red Deathblow orb, and stealth assassination. Beyond sits **Guard B** patrolling past a second grass patch and the climbable **+2.2 m Flanking Stone Ledge** (teaches timing & Plunging Deathblow).
3. **Beat 3 — Combat Warmup (`Z = -10m`):** **Guard C** (armored samurai sentry with 1 Deathblow orb) guards the broken bridge leading to the Torii Gate. Players can either flank from the elevated ledge for a plunge or fight a fair 1v1 duel practicing Deflects & Perilous Thrusts.
4. **Beat 4 — Torii Archway → 2-Phase Samurai Boss (`Z = -24m` to `-48m`):** Crossing the lantern-lit Torii Gate triggers a subtle fog barrier behind the player (preventing accidental retreat mid-boss) and awakens the **Ashina Swordmaster (2 Deathblow Orbs)** in a clean, pillar-free **`24 m × 24 m`** circular/octagonal arena bounded by low temple walls and perimeter braziers so the camera never gets trapped.

#### Collision & Sightline Engineering Rules
- Keep all playable corridors and bridge paths **`>= 4.0 m` wide** so the `3.8 m` spring-arm camera glides cleanly.
- Keep Boss Arena interior **100% obstacle-free** (`24 m` diameter) with perimeter walls `>= 3.2 m` tall so combat lock-on strafing never snags on decorative props.
- Use simple invisible bevel/ramp collider proxies for stairs and ledges (`max step height <= 0.30 m`).

---

## 6. Runtime & Architecture Blueprint

### 6.1 Zero-Build ES Modules vs Installing Node.js + Vite

Host machine verification (`Get-Command python, node, npm`) confirms **`python.exe` is installed**, while **`node` and `npm` are NOT installed** in PATH.

| Factor | Zero-Build Native ES Modules (`importmap` + Local `vendor/` + `server.py`) | Installing Node.js + Vite |
| :--- | :--- | :--- |
| **Setup Friction** | **Zero** — works immediately with existing Python | Requires downloading/installing Node.js, configuring `package.json`, `vite.config.js`, `npm install` |
| **Offline & QA Reliability** | **100% Deterministic** if `three` & `three-mesh-bvh` are vendored locally into `vendor/` (zero CDN flake or rate limits!) | High once installed, but slower CI/cold start |
| **Iteration Speed** | Instant browser reload (`F5`, `< 100 ms`), native ES modules & clean stack traces | Fast HMR, adds build complexity |
| **Critical Windows Gotcha** | `python -m http.server` reads Windows Registry, which often serves `.js` as **`text/plain`** → browser blocks ES modules! **Solved in 12 lines via custom `server.py`.** | Handled by Vite dev server |
| **Future Portability** | Standard ES Module syntax (`import * as THREE from 'three'`) migrates to Vite later in 2 minutes with **zero `src/` edits** | Locked to bundler until configured |

**Strong Recommendation:** Use **Zero-Build Native ES Modules + Local `vendor/` + Custom `server.py`**.
- Pin exact versions (**`three@0.172.0`** or **`0.180.0`** and compatible **`three-mesh-bvh@0.8.3` / `0.9.x`**—verify exact matching versions once during M0 setup and download the minimal ES files into `vendor/three/` and `vendor/three-mesh-bvh/` using Python `urllib`, keeping a pinned `jsDelivr` CDN URL documented as fallback).
- Minimal `server.py` override (solves Windows MIME bug permanently):
```python
import http.server, socketserver

class JSModuleHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.js': 'application/javascript; charset=utf-8',
        '.mjs': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.wasm': 'application/wasm',
    }

with socketserver.TCPServer(("127.0.0.1", 8080), JSModuleHandler) as httpd:
    print("Serving Sekiro WebGL2 at http://127.0.0.1:8080")
    httpd.serve_forever()
```

---

### 6.2 Modular Directory Structure & Parallel File-Ownership Boundaries

To allow `coder-1`, `coder-2`, and `qa-1` to work **simultaneously with zero merge conflicts**, enforce strict directory ownership and shared event/state contracts:

```text
Game/
├── index.html                  # [Owner: coder-1] Importmap + canvas + HUD mount + boot
├── server.py                   # [Owner: coder-1] Local HTTP server with .js MIME fix
├── vendor/                     # [Owner: coder-1] Pinned local three.js + addons + three-mesh-bvh
├── src/
│   ├── main.js                 # [Owner: coder-1] Bootstrap wiring + 60Hz loop integration
│   ├── core/                   # [Owner: coder-1] Shared contracts & engine primitives
│   │   ├── constants.js        #   Frozen frame data, physics & stealth tunables (shared read)
│   │   ├── eventBus.js         #   Typed pub/sub (combat:deflect, stealth:alert, sfx:play, etc.)
│   │   ├── fixedLoop.js        #   60Hz accumulator + hitstop gate + alpha interpolation
│   │   └── input.js            #   PointerLock + keyboard/mouse + 9-frame (150ms) InputBuffer
│   ├── render/                 # [Owner: coder-1] Visuals, PBR, post-processing, VFX
│   │   ├── renderer.js         #   WebGLRenderer, ACES, HalfFloat EffectComposer, Bloom, OutputPass
│   │   ├── environment.js      #   Procedural moonlit PMREM sky, FogExp2, texel-snapped moonlight
│   │   ├── proceduralPBR.js    #   Canvas/DataTexture Sobel normal + packed ORM generators (6 mats)
│   │   ├── cameraRig.js        #   3rd-person spring-arm + BVH prevent-clip + lock-on + trauma shake
│   │   └── vfx.js              #   Spark InstancedMesh pool, deflect shockwave, katana ribbon trail, ash
│   ├── physics/                # [Owner: coder-1] Spatial collision
│   │   ├── worldBVH.js         #   three-mesh-bvh static collider, shapecast capsule, accelerated raycast
│   │   └── combatCollision.js  #   Soft actor separation + sub-stepped swept blade-vs-capsule math
│   ├── rig/                    # [Owner: coder-1] Procedural articulated characters
│   │   ├── humanoidRig.js      #   Joint hierarchy, Shinobi/Guard/Boss meshes, weaponSocket, 2-bone IK
│   │   ├── poseAnimator.js     #   Quaternion SLERP keyframe player + Verlet scarf/haori solver
│   │   └── poseLibrary.js      #   All 14 combat/stealth/perilous pose keyframe clips
│   ├── level/                  # [Owner: coder-1] Ashina Courtyard map
│   │   └── courtyardLevel.js   #   70x45m architecture, Idol, pampas grass zones, ledges, Torii, Boss Arena
│   ├── combat/                 # [Owner: coder-2] Pure Sekiro combat simulation
│   │   ├── combatStats.js      #   Vitality, Posture (vitality-tiered recovery), Gourd, Resurrection nodes
│   │   ├── deflectSystem.js    #   12f deflect window, anti-spam narrowing (12->6->4->2->0), 30f decay
│   │   ├── playerFSM.js        #   Action FSM, Startup/Active/Recovery, deflect-cancel, Mikiri, Stomp, Deathblow
│   │   └── combatResolver.js   #   Hit/Deflect/Block/Perilous/GuardBreak resolution & hitstop emission
│   ├── ai/                     # [Owner: coder-2] Enemies & Boss
│   │   ├── guardAI.js          #   Patrol/Investigate/Combat FSM for Ashigaru & Elite guards
│   │   └── bossAI.js           #   2-Phase Samurai Boss (distance bands, clash counter-slash, perilous mixups)
│   ├── stealth/                # [Owner: coder-2] Stealth detection & backstab
│   │   ├── detection.js        #   Dual FOV cone + throttled BVH LOS + concealment + sound radii
│   │   └── backstab.js         #   Rear-arc & aerial plunge Deathblow eligibility & sync trigger
│   ├── audio/                  # [Owner: coder-2] Zero-asset Web Audio synth
│   │   └── soundEngine.js      #   Modal/FM Deflect clang, Block thud, Flesh hit, Perilous chime, Deathblow, Footsteps
│   └── ui/                     # [Owner: coder-2] Minimal Sekiro HUD
│       ├── hud.js              #   HP/Posture bars (vitality tint), Boss orbs, Resurrection nodes, Gourd, Kanji 危
│       └── worldMarkers.js     #   3D-to-2D projected Lock-on dot, Red Deathblow orb, Yellow/Red awareness chevrons
└── tests/                      # [Owner: qa-1] Verification & QA harness
    ├── combatLogic.test.html   #   In-browser / headless assertions for deflect anti-spam, posture curve, Mikiri, stealth math
    └── perfChecklist.md        #   60fps draw-call/frame-time validation & playtest script
```

#### Strict Cross-Team Interface Contracts (`coder-1` ↔ `coder-2`)
To prevent coupling or merge conflicts, freeze these four contracts in `src/core/` before parallel coding begins:

1. **`PhysicsQuery` (provided by `coder-1`, consumed by `coder-2`):**
   - `raycastStatic(origin, dir, maxDist) -> { hit: boolean, distance: number, point: Vector3 }`
   - `isInsideGrassZone(pos) -> boolean`
   - `getSurfaceType(pos) -> 'stone' | 'grass' | 'wood'`
2. **`ActorState` (plain mutable data struct owned per entity, read by `rig/` & `ui/`):**
   - `{ id, faction, pos, vel, yaw, grounded, crouched, radius, height, actionState, actionFrame, actionDuration, hp, maxHp, posture, maxPosture, deathblowNodes, isGuarding, deflectWindowFrames, perilousType, awareness, awarenessState }`
3. **`EventBus` Events (decouples gameplay from VFX/Audio/HUD):**
   - `combat:deflect` `{ pos, normal, defenderId, attackerId, isPerfect }` → `vfx` (bright sparks + shockwave) + `audio` (modal clang) + `fixedLoop` (4f hitstop) + `cameraRig` (trauma 0.28)
   - `combat:block` `{ pos, normal, defenderId }` → dull sparks + thud SFX + 2f hitstop
   - `combat:hit` `{ pos, normal, targetId, damage }` → flesh SFX + blood/ember burst + 3f hitstop
   - `combat:perilous` `{ attackerId, type: 'THRUST' | 'SWEEP' | 'GRAB' }` → `ui` (`危` kanji) + `audio` (warning chime)
   - `combat:deathblow` `{ attackerId, targetId, isStealth }` → `vfx` + `audio` (bass drop) + `fixedLoop` (8f hitstop) + `cameraRig` (zoom/shake)
   - `stealth:sound` `{ pos, radius, sourceId }` → `stealth/detection.js`
   - `actor:footstep` `{ pos, surface, stance }` → `audio` + dust VFX
4. **Blade Segment Query (`humanoidRig.getBladeWorldSegment(actorId) -> { base: Vector3, tip: Vector3 }`):** Provided by `coder-1`'s rig so `combatCollision` sweeps the exact visible katana mesh every tick.

---

### 6.3 Prioritized Vertical Slice Roadmap (Dependency-Ordered)

| Milestone | Parallel Workstreams | Exit Criteria (Verifiable by `qa-1`) |
| :--- | :--- | :--- |
| **M0: Boot & Contracts** | `coder-1`: `server.py`, vendored `three` + `three-mesh-bvh`, `index.html` importmap, `core/` contracts, basic moonlit scene.<br>`coder-2`: `combatStats.js`, `deflectSystem.js`, `soundEngine.js` standalone unit-testable modules. | Browser loads at `127.0.0.1:8080` with 0 console/MIME errors; 60 FPS green frame; deflect & posture unit tests pass. |
| **M1: Playable Greybox & Movement** | `coder-1`: `courtyardLevel.js` + `worldBVH.js` + `cameraRig.js` + Shinobi `humanoidRig.js` + walk/run/crouch/jump poses.<br>`coder-2`: `playerFSM.js` (locomotion, 3-hit combo, guard/deflect, dodge, jump, input buffer, coyote time). | Player moves, sprints, crouches, jumps onto the `+2.2m` ledge, slides along walls, camera never clips walls; `60 Hz` deterministic loop verified. |
| **M2: Core Combat Loop (1v1 Duel)** | `coder-1`: `combatCollision.js` (swept blade + actor separation) + `vfx.js` (sparks, ribbon trail, shockwave) + combat poses.<br>`coder-2`: `combatResolver.js` + `guardAI.js` + `hud.js` + `worldMarkers.js` (lock-on, HP/posture bars, Kanji `危`). | Full 1v1 Sekiro clash loop works: attack, deflect-cancel, 12f deflect + anti-spam, block guard-break, Mikiri counter, Jump Head Stomp, Deathblow, and modal audio clangs. |
| **M3: Stealth & Full Courtyard** | `coder-1`: `proceduralPBR.js` (all 6 Sobel/ORM materials) + `environment.js` (Moonlit PMREM, texel-snapped shadows, flickering lanterns, pampas grass).<br>`coder-2`: `stealth/detection.js` + `stealth/backstab.js` + Sculptor's Idol rest/reset + Resurrection ("Shadows Die Twice"). | Player spawns at Idol, sneaks through pampas grass, backstabs Guard A, plunges Guard B, rests at Idol, and revives once on death. |
| **M4: 2-Phase Samurai Boss** | `coder-1`: Boss armored rig (`2.05m` kabuto/haori + Phase 2 ember aura) + boss attack/telegraph poses.<br>`coder-2`: `bossAI.js` (distance bands, deflect counter-slash clashes, Phase 1 → Phase 2 transition, Resurrection lock clear on Phase 1 Deathblow). | Complete start-to-victory playthrough (Idol → Stealth → Torii → 2-Phase Boss defeat) playable end-to-end. |
| **M5: Polish, Perf & QA Hardening** | `coder-1` + `coder-2`: Post-processing tuning (`HalfFloatType` Bloom + Vignette/Grain + `OutputPass`), Quality toggle, edge-case bug fixes.<br>`qa-1`: Full frame-data verification, 60 FPS stress test (`<= 120` draw calls), zero NaN/softlock audit. | Rock-solid 60 FPS, unmistakable audio/visual combat clarity, zero console errors. |

---

## References & Verified Sources

1. **Three.js Documentation & Core Rendering (`ACESFilmicToneMapping`, `PMREMGenerator`, `OutputPass`, `HalfFloatType`):**
   - Three.js Official Docs — `PMREMGenerator`, `OutputPass`, `PCFSoftShadowMap`: `https://threejs.org/docs/`
   - Three.js GitHub Releases (`r170`–`r188` versioning): `https://github.com/mrdoob/three.js/releases`
   - DevToolsDaily — Modern Three.js `EffectComposer` + `UnrealBloomPass` + `HalfFloatType` + `OutputPass`: `https://www.devtoolsdaily.com/`
2. **Shadow Map Texel Snapping & CSM Trade-offs:**
   - Three.js `CSM` (`three/addons/csm/CSM.js`) & Directional Shadow Stabilization: `https://threejs.org/examples/` and `https://sbcode.net/threejs/`
3. **Procedural PBR Textures & Sobel Height-to-Normal:**
   - Three.js `DataTexture` & `NoColorSpace` vs `SRGBColorSpace` color-management rules: `https://threejs.org/docs/#manual/en/introduction/Color-management`
4. **Spatial Physics & Character Controller (`three-mesh-bvh` vs `rapier3d-compat`):**
   - Garrett Johnson — `three-mesh-bvh` Repository & `characterMovement` capsule `shapecast` example (`v0.8`–`v0.10`): `https://github.com/gkjohnson/three-mesh-bvh`
   - Bundlephobia — `@dimforge/rapier3d-compat` bundle footprint (~1.6 MB minified base64 WASM): `https://bundlephobia.com/package/@dimforge/rapier3d-compat`
5. **Fixed Timestep, Hitstop, Input Buffering & Coyote Time:**
   - Glenn Fiedler (*Gaffer on Games*) — *"Fix Your Timestep!"*: `https://gafferongames.com/post/fix_your_timestep/`
6. **Sekiro Frame Data, Anti-Spam Deflect, Posture Curve & Resurrection:**
   - Sekiro 60 FPS Deflect Frame Data (`12f` active, `12→6→4→0` anti-spam narrowing, `30f` reset): Arqade / Fextralife Sekiro Mechanics Wiki (`https://sekiroshadowsdietwice.wiki.fextralife.com/Deflection`, `https://sekiroshadowsdietwice.wiki.fextralife.com/Posture`)
   - Vitality-Coupled Posture Recovery (`100–75%: 100%`, `75–50%: 66%`, `50–25%: 33%`, `<25%: 1%/0%`) & Resurrection Black-Bar Lockout mechanics: Fextralife Sekiro Wiki (`https://sekiroshadowsdietwice.wiki.fextralife.com/Resurrection`)
7. **Web Audio API Modal & FM Metallic Sound Synthesis:**
   - MDN Web Audio API (`BiquadFilterNode`, `OscillatorNode`, `DynamicsCompressorNode`): `https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API`
8. **Windows Python `http.server` ES Module MIME Fix:**
   - Python `http.server.SimpleHTTPRequestHandler.extensions_map` Windows Registry `.js` `text/plain` workaround: `https://docs.python.org/3/library/http.server.html`
