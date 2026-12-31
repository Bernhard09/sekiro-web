import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createProceduralPBRMaterials, ensureUV1 } from '../render/proceduralPBR.js';

function normalizeForMerge(geometry, matrix) {
  let g = geometry.clone();
  if (matrix) {
    g.applyMatrix4(matrix);
  }
  if (g.index) {
    const nonIdx = g.toNonIndexed();
    g.dispose();
    g = nonIdx;
  }
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  ensureUV1(g);

  // Strip any stray attributes so mergeGeometries never mismatches
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv' && key !== 'uv1') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

export class CourtyardLevel {
  constructor(scene, worldBVH, environment) {
    this.scene = scene;
    this.worldBVH = worldBVH;
    this.environment = environment;
    this.group = new THREE.Group();
    this.group.name = 'AshinaCourtyard';
    scene.add(this.group);

    this.spawnPosition = new THREE.Vector3(0, 0, 18.2);
    this.idolPosition = new THREE.Vector3(-2.4, 0, 15.8);
    this.toriiPosition = new THREE.Vector3(0, 0, -24.0);
    this.bossArenaCenter = new THREE.Vector3(0, 0, -36.0);

    this._grassUniforms = { uTime: { value: 0 } };
    this._petalMesh = null;
    this._petalData = [];
    this._brazierFlames = [];
    this._dummy = new THREE.Object3D();

    // Static merge buckets keyed by "<matKey>|<castShadow>"
    this._mergeBuckets = new Map();
    this._tempMatrix = new THREE.Matrix4();
    this._tempQuat = new THREE.Quaternion();
    this._tempEuler = new THREE.Euler();
    this._tempPos = new THREE.Vector3();
    this._tempScale = new THREE.Vector3(1, 1, 1);

    this._materials = this._createMaterials();
    this._buildFloorsAndWalls();
    this._buildIdolAndBrazier();
    this._buildCoverWalls();
    this._buildFlankingLedge();
    this._buildBrokenBridge();
    this._buildToriiGate();
    this._buildBossArena();
    this._buildLanterns();
    this._buildDistantSilhouettes();
    this._flushMergedStaticMeshes();

    this._buildPampasGrass();
    this._buildDriftingPetals();

    this.worldBVH.build();
  }

  getEnemySpawns() {
    return [
      {
        id: 'lookout',
        variant: 'guard',
        pos: { x: 2.0, y: 0, z: 7.2 },
        yaw: 0.4,
        patrolWaypoints: null,
        deathblowNodes: 1,
      },
      {
        id: 'patrol',
        variant: 'guard',
        pos: { x: -4.2, y: 0, z: -2.0 },
        yaw: Math.PI * 0.5,
        patrolWaypoints: [
          { x: -5.2, y: 0, z: -2.0 },
          { x: 5.5, y: 0, z: -2.0 },
        ],
        deathblowNodes: 1,
      },
      {
        id: 'sentry',
        variant: 'elite',
        pos: { x: 0.0, y: 0, z: -13.0 },
        yaw: Math.PI,
        patrolWaypoints: null,
        deathblowNodes: 2,
      },
    ];
  }

  getShadowZones() {
    return [
      // Deep shadow along west perimeter & beneath flanking stone ledge overhang
      { minX: -21.5, maxX: -11.5, minY: -0.5, maxY: 4.5, minZ: -14.0, maxZ: 21.0 },
      // Shadow along east courtyard wall
      { minX: 15.5, maxX: 21.5, minY: -0.5, maxY: 3.5, minZ: -14.0, maxZ: 21.0 },
      // Shadow pocket behind waist-high stone cover walls (Z = +6m)
      { minX: -8.2, maxX: -2.2, minY: -0.5, maxY: 2.2, minZ: 5.2, maxZ: 8.6 },
      { minX: 3.4, maxX: 9.6, minY: -0.5, maxY: 2.2, minZ: 5.0, maxZ: 8.4 },
      // Deep eaves shadow beneath the Torii Gate archway
      { minX: -5.0, maxX: 5.0, minY: -0.5, maxY: 4.0, minZ: -26.5, maxZ: -21.5 },
    ];
  }

  _createMaterials() {
    const pbr = createProceduralPBRMaterials();
    return {
      wetStone: pbr.wetStone,
      arenaStone: pbr.arenaStone,
      ruinedStone: pbr.ruinedStone,
      mossSoil: pbr.mossSoil,
      cedarWood: pbr.cedarWood,
      plasterWall: pbr.shikkuiPlaster,
      darkRoof: new THREE.MeshStandardMaterial({
        color: 0x1d232d,
        roughness: 0.62,
        metalness: 0.14,
      }),
      vermilionTorii: new THREE.MeshStandardMaterial({
        color: 0xa4221a,
        roughness: 0.36,
        metalness: 0.08,
      }),
      blackLacquer: new THREE.MeshStandardMaterial({
        color: 0x151820,
        roughness: 0.32,
        metalness: 0.16,
      }),
      bronzeMetal: new THREE.MeshStandardMaterial({
        color: 0x3b342c,
        roughness: 0.44,
        metalness: 0.78,
      }),
      pineFoliage: new THREE.MeshStandardMaterial({
        color: 0x141d21,
        roughness: 0.92,
        metalness: 0.0,
      }),
      charcoalBed: new THREE.MeshStandardMaterial({
        color: 0x26120c,
        emissive: new THREE.Color(0.95, 0.24, 0.04),
        emissiveIntensity: 1.85,
        roughness: 0.9,
        metalness: 0.0,
      }),
      lanternFlame: new THREE.MeshStandardMaterial({
        color: 0xffd7a0,
        emissive: new THREE.Color(1.0, 0.46, 0.12),
        emissiveIntensity: 3.6,
        roughness: 0.2,
        metalness: 0.0,
      }),
      flameOuter: new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.4, 0.72, 0.14),
        transparent: true,
        opacity: 0.82,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
      flameCore: new THREE.MeshBasicMaterial({
        color: new THREE.Color(3.6, 1.9, 0.55),
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
      idolFlame: new THREE.MeshStandardMaterial({
        color: 0xc2e9ff,
        emissive: new THREE.Color(0.32, 0.72, 1.35),
        emissiveIntensity: 3.2,
        roughness: 0.1,
        metalness: 0.0,
      }),
    };
  }

  _queueGeo(geo, matKey, x, y, z, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, collide = false, shadow = true, surface = 'stone', surfaceZone = false } = {}) {
    this._tempEuler.set(rx, ry, rz);
    this._tempQuat.setFromEuler(this._tempEuler);
    this._tempPos.set(x, y, z);
    this._tempScale.set(sx, sy, sz);
    this._tempMatrix.compose(this._tempPos, this._tempQuat, this._tempScale);

    if (collide) {
      const colMesh = new THREE.Mesh(geo);
      colMesh.position.set(x, y, z);
      colMesh.rotation.set(rx, ry, rz);
      colMesh.scale.set(sx, sy, sz);
      this.worldBVH.addColliderMesh(colMesh, {
        surface,
        registerSurfaceZone: surfaceZone,
      });
    }

    const normalized = normalizeForMerge(geo, this._tempMatrix);
    const bucketKey = `${matKey}|${shadow ? 1 : 0}`;
    let list = this._mergeBuckets.get(bucketKey);
    if (!list) {
      list = [];
      this._mergeBuckets.set(bucketKey, list);
    }
    list.push(normalized);
  }

  _addBox(w, h, d, x, y, z, matKey, opts = {}) {
    const geo = new THREE.BoxGeometry(w, h, d);
    this._queueGeo(geo, matKey, x, y, z, { collide: true, shadow: true, ...opts });
    geo.dispose();
  }

  _flushMergedStaticMeshes() {
    for (const [bucketKey, geoms] of this._mergeBuckets.entries()) {
      if (geoms.length === 0) continue;
      const [matKey, shadowFlag] = bucketKey.split('|');
      const mat = this._materials[matKey];
      const merged = mergeGeometries(geoms, false);
      for (const g of geoms) g.dispose();
      if (!merged || !mat) continue;

      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = shadowFlag === '1';
      mesh.receiveShadow = true;
      mesh.name = `Merged_${matKey}_${shadowFlag}`;
      this.group.add(mesh);
    }
    this._mergeBuckets.clear();
  }

  _buildFloorsAndWalls() {
    // South courtyard main wet slate ground: X[-22..22], Z[-14..22] (44m x 36m)
    this._addBox(44, 1.0, 36, 0, -0.5, 4, 'wetStone', {
      shadow: false,
      surface: 'stone',
    });

    // Mossy soil beds beneath pampas grass patches
    const soilGeoA = new THREE.PlaneGeometry(11, 13);
    soilGeoA.rotateX(-Math.PI / 2);
    this._queueGeo(soilGeoA, 'mossSoil', -7.0, 0.015, -1.0, { shadow: false, collide: false });
    soilGeoA.dispose();

    const soilGeoB = new THREE.PlaneGeometry(9, 8);
    soilGeoB.rotateX(-Math.PI / 2);
    this._queueGeo(soilGeoB, 'mossSoil', 8.8, 0.015, -2.0, { shadow: false, collide: false });
    soilGeoB.dispose();

    // Recessed dry ravine bed beneath broken stone bridge (Z[-24..-14])
    this._addBox(44, 1.0, 10, 0, -2.3, -19, 'mossSoil', {
      shadow: false,
      surface: 'stone',
    });

    // Perimeter walls (3.6m tall)
    this._addBox(44, 3.6, 1.2, 0, 1.8, 22.0, 'plasterWall');
    this._addBox(44.4, 0.45, 1.8, 0, 3.75, 22.0, 'darkRoof', { collide: false });

    this._addBox(1.2, 3.8, 46, -22.0, 1.9, -1.0, 'plasterWall');
    this._addBox(1.8, 0.45, 46.4, -22.0, 3.95, -1.0, 'darkRoof', { collide: false });

    this._addBox(1.2, 3.8, 46, 22.0, 1.9, -1.0, 'plasterWall');
    this._addBox(1.8, 0.45, 46.4, 22.0, 3.95, -1.0, 'darkRoof', { collide: false });

    // Ravine retaining walls flanking bridge opening
    this._addBox(19.0, 2.2, 1.0, -12.5, 1.1, -14.2, 'ruinedStone');
    this._addBox(19.0, 2.2, 1.0, 12.5, 1.1, -14.2, 'ruinedStone');

    // Timber hashira posts along perimeter walls
    for (let z = -12; z <= 20; z += 8) {
      this._addBox(0.36, 3.7, 0.36, -21.3, 1.85, z, 'cedarWood', { collide: false });
      this._addBox(0.36, 3.7, 0.36, 21.3, 1.85, z, 'cedarWood', { collide: false });
    }
  }

  _buildIdolAndBrazier() {
    const ix = this.idolPosition.x;
    const iz = this.idolPosition.z;

    // Stepped stone shrine pedestal
    this._addBox(1.5, 0.35, 1.5, ix, 0.175, iz, 'ruinedStone');
    this._addBox(0.95, 0.45, 0.95, ix, 0.55, iz, 'ruinedStone');

    // Sculpted Idol silhouette
    const bodyGeo = new THREE.CylinderGeometry(0.24, 0.34, 0.88, 8);
    this._queueGeo(bodyGeo, 'cedarWood', ix, 1.2, iz, { shadow: true });
    bodyGeo.dispose();

    const headGeo = new THREE.SphereGeometry(0.18, 10, 8);
    this._queueGeo(headGeo, 'cedarWood', ix, 1.76, iz, { shadow: true });
    headGeo.dispose();

    // Floating spectral Idol wisp (individual animated mesh)
    const wisp = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      this._materials.idolFlame
    );
    wisp.position.set(ix, 1.55, iz + 0.32);
    this.group.add(wisp);
    this._idolWisp = wisp;

    // Warm iron brazier opposite the Idol at (+2.6, 0, +15.5)
    const bx = 2.6;
    const bz = 15.5;
    this._addBox(0.85, 0.75, 0.85, bx, 0.375, bz, 'bronzeMetal');

    const bowlGeo = new THREE.CylinderGeometry(0.58, 0.34, 0.38, 10);
    this._queueGeo(bowlGeo, 'bronzeMetal', bx, 0.92, bz, { shadow: true });
    bowlGeo.dispose();

    // Glowing charcoal ember bed (replaces old solid ball dome!)
    const coalGeo = new THREE.CylinderGeometry(0.46, 0.40, 0.12, 9);
    this._queueGeo(coalGeo, 'charcoalBed', bx, 1.07, bz, { shadow: false });
    coalGeo.dispose();

    // Layered flickering flame cones + crossed flame cards (animated in update)
    const flameGroup = new THREE.Group();
    flameGroup.position.set(bx, 1.12, bz);
    this.group.add(flameGroup);

    const flameSpecs = [
      { r: 0.24, h: 0.62, ox: 0.0, oz: 0.0, mat: this._materials.flameOuter, phase: 0.0 },
      { r: 0.14, h: 0.46, ox: 0.0, oz: 0.0, mat: this._materials.flameCore, phase: 1.3 },
      { r: 0.13, h: 0.38, ox: 0.14, oz: 0.08, mat: this._materials.flameOuter, phase: 2.5 },
      { r: 0.12, h: 0.34, ox: -0.13, oz: -0.09, mat: this._materials.flameOuter, phase: 4.1 },
    ];
    for (const s of flameSpecs) {
      const coneGeo = new THREE.ConeGeometry(s.r, s.h, 6, 1, true);
      coneGeo.translate(0, s.h * 0.5, 0);
      const cone = new THREE.Mesh(coneGeo, s.mat);
      cone.position.set(s.ox, 0, s.oz);
      flameGroup.add(cone);
      this._brazierFlames.push({ mesh: cone, baseH: s.h, phase: s.phase });
    }

    this.environment.addLanternLight(new THREE.Vector3(bx, 1.85, bz), {
      color: 0xff8632,
      intensity: 5.0,
      distance: 15,
      seed: 0.7,
    });
  }

  _buildCoverWalls() {
    this._addBox(5.2, 1.22, 0.75, -5.2, 0.61, 6.2, 'ruinedStone');
    this._addBox(5.5, 0.18, 0.92, -5.2, 1.28, 6.2, 'ruinedStone', { collide: false });

    this._addBox(5.6, 1.22, 0.75, 6.4, 0.61, 6.0, 'ruinedStone');
    this._addBox(5.9, 0.18, 0.92, 6.4, 1.28, 6.0, 'ruinedStone', { collide: false });

    // Low weathered stone pillar stump near Guard A area
    this._addBox(1.1, 1.85, 1.1, 3.6, 0.925, 1.4, 'ruinedStone');

    // Ruined stone rubble on eastern edge
    this._addBox(4.2, 1.35, 0.85, 15.2, 0.675, -5.8, 'ruinedStone');
  }

  _buildFlankingLedge() {
    // Climbable +2.2m elevated flanking stone platform on West side
    this._addBox(8.8, 2.2, 12.0, -16.4, 1.1, -7.5, 'ruinedStone', { surface: 'stone' });

    // Low broken parapet stones with plunge opening in center
    this._addBox(0.55, 0.85, 2.8, -12.25, 2.625, -3.2, 'ruinedStone');
    this._addBox(0.55, 0.85, 3.0, -12.25, 2.625, -11.6, 'ruinedStone');

    // Timber watch awning
    this._addBox(0.28, 2.8, 0.28, -20.2, 3.6, -12.6, 'cedarWood', { collide: false });
    this._addBox(0.28, 2.8, 0.28, -13.0, 3.6, -12.6, 'cedarWood', { collide: false });
    this._addBox(7.8, 0.24, 2.4, -16.6, 5.05, -12.6, 'darkRoof', { collide: false });

    // Stepped visual stone stairs + smooth invisible sloped collision ramp
    const stepCount = 9;
    const stairWidth = 4.6;
    const stairX = -16.2;
    const startZ = 4.3;
    const endZ = -1.5;
    const totalHeight = 2.2;
    const stepDepth = (startZ - endZ) / stepCount;
    const stepRise = totalHeight / stepCount;

    for (let i = 0; i < stepCount; i += 1) {
      const h = (i + 1) * stepRise;
      const zCenter = startZ - (i + 0.5) * stepDepth;
      this._addBox(stairWidth, h, stepDepth + 0.04, stairX, h * 0.5, zCenter, 'ruinedStone', {
        collide: false,
      });
    }

    const rampRun = startZ - endZ;
    const rampHyp = Math.hypot(rampRun, totalHeight);
    const rampAngle = Math.atan2(totalHeight, rampRun);
    const rampGeo = new THREE.BoxGeometry(stairWidth + 0.2, 0.35, rampHyp + 0.2);
    const rampMesh = new THREE.Mesh(rampGeo);
    rampMesh.rotation.x = rampAngle;
    rampMesh.position.set(stairX, totalHeight * 0.5 - 0.16, (startZ + endZ) * 0.5);
    this.worldBVH.addColliderMesh(rampMesh, { surface: 'stone' });
    rampGeo.dispose();

    this._addBox(0.45, 1.2, 5.8, stairX + stairWidth * 0.5 + 0.22, 0.6, 1.4, 'ruinedStone');
  }

  _buildBrokenBridge() {
    this._addBox(5.4, 0.55, 10.4, 0, -0.275, -19.0, 'ruinedStone', { surface: 'stone' });
    this._addBox(4.8, 0.08, 9.6, 0, 0.04, -19.0, 'cedarWood', {
      collide: true,
      surface: 'wood',
      surfaceZone: true,
    });

    this._addBox(0.45, 0.72, 3.6, -2.92, 0.36, -16.0, 'ruinedStone');
    this._addBox(0.45, 0.55, 2.8, -2.92, 0.275, -21.8, 'ruinedStone');
    this._addBox(0.45, 0.72, 4.2, 2.92, 0.36, -16.5, 'ruinedStone');
    this._addBox(0.45, 0.62, 2.4, 2.92, 0.31, -22.2, 'ruinedStone');

    this._addBox(5.0, 2.4, 1.1, 0, -1.2, -16.5, 'ruinedStone', { collide: false });
    this._addBox(5.0, 2.4, 1.1, 0, -1.2, -21.5, 'ruinedStone', { collide: false });
  }

  _buildToriiGate() {
    const z = this.toriiPosition.z;
    const halfSpan = 3.15;
    const pillarH = 6.8;

    const baseGeo = new THREE.CylinderGeometry(0.48, 0.56, 1.1, 12);
    const pillarGeo = new THREE.CylinderGeometry(0.32, 0.40, pillarH, 14);
    for (const side of [-1, 1]) {
      const px = side * halfSpan;
      this._queueGeo(baseGeo, 'blackLacquer', px, 0.55, z, { collide: true, surface: 'stone' });
      this._queueGeo(pillarGeo, 'vermilionTorii', px, pillarH * 0.5 + 0.6, z, { collide: true, surface: 'wood' });
    }
    baseGeo.dispose();
    pillarGeo.dispose();

    this._addBox(8.6, 0.42, 0.38, 0, 5.75, z, 'vermilionTorii', { collide: false });
    this._addBox(0.75, 1.05, 0.24, 0, 6.45, z, 'blackLacquer', { collide: false });
    this._addBox(9.6, 0.48, 0.64, 0, 7.15, z, 'vermilionTorii', { collide: false });
    this._addBox(10.2, 0.32, 0.78, 0, 7.52, z, 'blackLacquer', { collide: false });

    const wingGeo = new THREE.BoxGeometry(1.4, 0.28, 0.78);
    for (const side of [-1, 1]) {
      this._queueGeo(wingGeo, 'blackLacquer', side * 5.45, 7.72, z, { rz: side * 0.26, shadow: true });
    }
    wingGeo.dispose();
  }

  _buildBossArena() {
    // Obstacle-free 24m x 24m Boss Arena
    this._addBox(26, 1.0, 26, 0, -0.5, -36.0, 'arenaStone', {
      shadow: false,
      surface: 'stone',
    });

    const ringGeo = new THREE.RingGeometry(8.6, 9.2, 48);
    ringGeo.rotateX(-Math.PI / 2);
    this._queueGeo(ringGeo, 'ruinedStone', 0, 0.012, -36.0, { shadow: false });
    ringGeo.dispose();

    // Perimeter temple walls
    this._addBox(26, 4.2, 1.2, 0, 2.1, -48.5, 'plasterWall');
    this._addBox(26.8, 0.55, 2.1, 0, 4.4, -48.5, 'darkRoof', { collide: false });

    this._addBox(1.2, 3.8, 25.0, -12.6, 1.9, -36.0, 'plasterWall');
    this._addBox(2.0, 0.45, 25.6, -12.6, 3.95, -36.0, 'darkRoof', { collide: false });

    this._addBox(1.2, 3.8, 25.0, 12.6, 1.9, -36.0, 'plasterWall');
    this._addBox(2.0, 0.45, 25.6, 12.6, 3.95, -36.0, 'darkRoof', { collide: false });

    this._addBox(9.2, 3.6, 1.1, -8.1, 1.8, -24.0, 'plasterWall');
    this._addBox(9.2, 3.6, 1.1, 8.1, 1.8, -24.0, 'plasterWall');
    this._addBox(9.6, 0.42, 1.7, -8.1, 3.75, -24.0, 'darkRoof', { collide: false });
    this._addBox(9.6, 0.42, 1.7, 8.1, 3.75, -24.0, 'darkRoof', { collide: false });
  }

  _buildLanterns() {
    const placements = [
      { x: 4.5, z: 4.8, light: true },
      { x: -3.8, z: -13.5, light: true },
      { x: 3.8, z: -22.8, light: true },
      { x: -3.8, z: -22.8, light: false },
      { x: -10.4, z: -26.2, light: false },
      { x: 10.4, z: -26.2, light: true },
      { x: -10.4, z: -45.6, light: true },
      { x: 10.4, z: -45.6, light: false },
    ];

    const capGeo = new THREE.ConeGeometry(0.62, 0.38, 4);
    const coreGeo = new THREE.BoxGeometry(0.28, 0.36, 0.28);

    for (let i = 0; i < placements.length; i += 1) {
      const p = placements[i];
      this._addBox(0.75, 0.35, 0.75, p.x, 0.175, p.z, 'ruinedStone');
      this._addBox(0.36, 1.25, 0.36, p.x, 0.95, p.z, 'ruinedStone');
      this._addBox(0.68, 0.16, 0.68, p.x, 1.62, p.z, 'ruinedStone', { collide: false });

      this._queueGeo(capGeo, 'darkRoof', p.x, 2.34, p.z, { ry: Math.PI * 0.25, shadow: true });
      this._queueGeo(coreGeo, 'lanternFlame', p.x, 1.92, p.z, { shadow: false });

      if (p.light) {
        this.environment.addLanternLight(new THREE.Vector3(p.x, 2.15, p.z), {
          color: 0xff8b36,
          intensity: 4.3,
          distance: 13.5,
          seed: 1.4 + i * 1.37,
        });
      }
    }

    capGeo.dispose();
    coreGeo.dispose();
  }

  _buildDistantSilhouettes() {
    // Distant pagoda silhouette beyond Boss Arena
    const tiers = [
      { y: 2.2, w: 6.2, h: 4.4, rw: 8.6 },
      { y: 6.4, w: 4.8, h: 3.4, rw: 7.2 },
      { y: 9.8, w: 3.4, h: 2.8, rw: 5.6 },
    ];
    for (const t of tiers) {
      this._addBox(t.w, t.h, t.w, 17, t.y, -58, 'blackLacquer', { collide: false, shadow: false });
      const roofGeo = new THREE.ConeGeometry(t.rw * 0.68, 1.35, 4);
      this._queueGeo(roofGeo, 'darkRoof', 17, t.y + t.h * 0.5 + 0.55, -58, {
        ry: Math.PI * 0.25,
        shadow: false,
      });
      roofGeo.dispose();
    }

    // Gnarled pine/cedar tree silhouettes framing courtyard edges (merged into 2 static batches!)
    const treeCoords = [
      [-26, 12], [-27, -6], [-24, -22], [26, 10], [27, -8], [25, -24], [-18, -54],
    ];
    const trunkGeo = new THREE.CylinderGeometry(0.28, 0.45, 5.2, 6);
    const canopyGeo = new THREE.ConeGeometry(2.8, 4.6, 7);

    for (let i = 0; i < treeCoords.length; i += 1) {
      const [tx, tz] = treeCoords[i];
      this._queueGeo(trunkGeo, 'cedarWood', tx, 2.6, tz, { shadow: false });
      this._queueGeo(canopyGeo, 'pineFoliage', tx, 5.4, tz, { shadow: false });
      this._queueGeo(canopyGeo, 'pineFoliage', tx, 7.6, tz, { sx: 0.76, sy: 0.76, sz: 0.76, shadow: false });
    }
    trunkGeo.dispose();
    canopyGeo.dispose();
  }

  _buildPampasGrass() {
    const zones = [
      { minX: -11.4, maxX: -2.6, minY: -0.2, maxY: 2.0, minZ: -6.4, maxZ: 4.2, count: 290 },
      { minX: 4.8, maxX: 12.6, minY: -0.2, maxY: 2.0, minZ: -5.4, maxZ: 1.4, count: 175 },
    ];

    let totalCount = 0;
    for (const z of zones) {
      this.worldBVH.addGrassZone(z);
      totalCount += z.count;
    }

    // Multi-blade curved tapered tuft with silver-moonlight plume tips (vertex color gradient!)
    const bladeParts = [];
    const bladeCount = 5;
    for (let b = 0; b < bladeCount; b += 1) {
      const angle = (b / bladeCount) * Math.PI * 2 + (b % 2) * 0.35;
      const height = 1.38 + (b % 3) * 0.16;
      const width = 0.11;
      const bendCurve = 0.24 + (b % 2) * 0.12;

      const plane = new THREE.PlaneGeometry(width, height, 1, 5);
      plane.translate(0, height * 0.5, 0);
      const pos = plane.attributes.position;
      const colors = new Float32Array(pos.count * 3);

      for (let i = 0; i < pos.count; i += 1) {
        const y = pos.getY(i);
        const t = Math.max(0, Math.min(1, y / height));
        // Taper blade gracefully toward feathery silver plume tip
        const taper = t < 0.72 ? (1.0 - t * 0.55) : (0.60 * (1.0 - (t - 0.72) / 0.28) + 0.08);
        pos.setX(i, pos.getX(i) * taper);
        pos.setZ(i, t * t * bendCurve);

        // Dark mossy root -> reed mid -> silvery moonlight plume tip
        let r, g, bl;
        if (t < 0.65) {
          const u = t / 0.65;
          r = 0.16 + u * 0.26;
          g = 0.20 + u * 0.26;
          bl = 0.14 + u * 0.22;
        } else {
          const u = (t - 0.65) / 0.35;
          r = 0.42 + u * 0.50;
          g = 0.46 + u * 0.50;
          bl = 0.36 + u * 0.62;
        }
        colors[i * 3] = r;
        colors[i * 3 + 1] = g;
        colors[i * 3 + 2] = bl;
      }

      plane.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      plane.rotateY(angle);
      plane.translate(Math.cos(angle) * 0.08, 0, Math.sin(angle) * 0.08);

      const nonIdx = plane.toNonIndexed();
      plane.dispose();
      bladeParts.push(nonIdx);
    }

    const tuftGeo = mergeGeometries(bladeParts, false);
    for (const p of bladeParts) p.dispose();
    tuftGeo.computeVertexNormals();

    const grassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      color: 0xffffff,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const uniforms = this._grassUniforms;
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.uTime;
      shader.vertexShader =
        'uniform float uTime;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          float bend = clamp(position.y / 1.55, 0.0, 1.0);
          #ifdef USE_INSTANCING
            vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          #else
            vec4 instWorld = vec4(0.0, 0.0, 0.0, 1.0);
          #endif
          float phase = uTime * 1.9 + instWorld.x * 0.45 + instWorld.z * 0.35;
          transformed.x += sin(phase) * 0.18 * bend * bend;
          transformed.z += cos(phase * 0.8) * 0.11 * bend * bend;
          `
        );
    };

    const instMesh = new THREE.InstancedMesh(tuftGeo, grassMat, totalCount);
    instMesh.castShadow = false;
    instMesh.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    let idx = 0;
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (const z of zones) {
      for (let i = 0; i < z.count; i += 1) {
        const px = z.minX + 0.3 + rand() * (z.maxX - z.minX - 0.6);
        const pz = z.minZ + 0.3 + rand() * (z.maxZ - z.minZ - 0.6);
        const scaleY = 0.84 + rand() * 0.38;
        const scaleXZ = 0.9 + rand() * 0.45;
        dummy.position.set(px, 0, pz);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.set(scaleXZ, scaleY, scaleXZ);
        dummy.updateMatrix();
        instMesh.setMatrixAt(idx, dummy.matrix);

        const tint = 0.88 + rand() * 0.24;
        color.setRGB(tint, tint, tint * 1.04);
        instMesh.setColorAt(idx, color);
        idx += 1;
      }
    }
    instMesh.instanceMatrix.needsUpdate = true;
    if (instMesh.instanceColor) instMesh.instanceColor.needsUpdate = true;

    this.group.add(instMesh);
  }

  _buildDriftingPetals() {
    const count = 160;
    const petalGeo = new THREE.PlaneGeometry(0.11, 0.07);
    const petalMat = new THREE.MeshBasicMaterial({
      color: 0xd8d2e2,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this._petalMesh = new THREE.InstancedMesh(petalGeo, petalMat, count);
    this._petalMesh.castShadow = false;
    this._petalMesh.frustumCulled = false;

    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < count; i += 1) {
      this._petalData.push({
        x: (rand() - 0.5) * 44,
        y: 0.4 + rand() * 8.5,
        z: -46 + rand() * 66,
        vx: 0.35 + rand() * 0.45,
        vy: -(0.22 + rand() * 0.32),
        vz: -0.15 + rand() * 0.3,
        rx: rand() * Math.PI * 2,
        ry: rand() * Math.PI * 2,
        phase: rand() * Math.PI * 2,
        scale: 0.7 + rand() * 0.75,
      });
    }

    this.group.add(this._petalMesh);
  }

  update(dt, elapsedSec, cameraPos = null) {
    this._grassUniforms.uTime.value = elapsedSec;

    if (this._idolWisp) {
      this._idolWisp.position.y = 1.55 + Math.sin(elapsedSec * 2.8) * 0.07;
      this._idolWisp.rotation.y = elapsedSec * 1.4;
    }

    for (let i = 0; i < this._brazierFlames.length; i += 1) {
      const f = this._brazierFlames[i];
      const wave = Math.sin(elapsedSec * 11.5 + f.phase) * 0.16 + Math.cos(elapsedSec * 19.3 + f.phase) * 0.09;
      f.mesh.scale.set(1.0 - wave * 0.3, 1.0 + wave, 1.0 - wave * 0.3);
      f.mesh.rotation.y = elapsedSec * 1.8 + f.phase;
    }

    if (this._petalMesh) {
      const dummy = this._dummy;
      const hideDistSq = 1.4 * 1.4;
      for (let i = 0; i < this._petalData.length; i += 1) {
        const p = this._petalData[i];
        p.x += (p.vx + Math.sin(elapsedSec * 0.8 + p.phase) * 0.3) * dt;
        p.y += p.vy * dt;
        p.z += (p.vz + Math.cos(elapsedSec * 0.6 + p.phase) * 0.25) * dt;
        p.rx += dt * 1.4;
        p.ry += dt * 1.1;

        if (p.y < 0.15) {
          p.y = 8.8;
        }
        if (p.x > 22) p.x = -22;
        if (p.z < -47) p.z = 21;
        if (p.z > 21) p.z = -47;

        let finalScale = p.scale;
        if (cameraPos) {
          const dx = p.x - cameraPos.x;
          const dy = p.y - cameraPos.y;
          const dz = p.z - cameraPos.z;
          const dSq = dx * dx + dy * dy + dz * dz;
          if (dSq < hideDistSq) {
            finalScale = 0;
          }
        }

        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, p.phase * 0.3);
        dummy.scale.setScalar(finalScale);
        dummy.updateMatrix();
        this._petalMesh.setMatrixAt(i, dummy.matrix);
      }
      this._petalMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
