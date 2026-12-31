import * as THREE from 'three';
import { EVENTS } from '../core/eventBus.js';

const MAX_SPARKS = 160;
const SHOCKWAVE_POOL_SIZE = 4;
const TRAIL_SEGMENTS = 24;

const SPARK_PRESETS = Object.freeze({
  deflect: { count: 30, color: [4.5, 2.3, 0.6], speedMin: 5.5, speedMax: 12.5, lifeMin: 0.18, lifeMax: 0.36, spread: 1.25 },
  block: { count: 10, color: [1.4, 0.9, 0.3], speedMin: 3.0, speedMax: 7.0, lifeMin: 0.14, lifeMax: 0.26, spread: 1.0 },
  hit: { count: 16, color: [3.2, 0.45, 0.2], speedMin: 3.5, speedMax: 8.5, lifeMin: 0.20, lifeMax: 0.38, spread: 1.4 },
  mikiri: { count: 34, color: [4.8, 1.9, 0.45], speedMin: 6.0, speedMax: 14.0, lifeMin: 0.22, lifeMax: 0.42, spread: 1.4 },
  deathblow: { count: 42, color: [5.0, 0.85, 0.5], speedMin: 6.5, speedMax: 15.0, lifeMin: 0.26, lifeMax: 0.50, spread: 1.65 },
});

export class CombatVFX {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.name = 'CombatVFX';
    scene.add(this.group);

    this._sparks = [];
    this._sparkCursor = 0;
    this._shockwaves = [];
    this._trails = new Map();
    this._unsubs = [];

    // Scratch math objects
    this._dummy = new THREE.Object3D();
    this._up = new THREE.Vector3(0, 1, 0);
    this._velDir = new THREE.Vector3();
    this._tmpColor = new THREE.Color();
    this._normalVec = new THREE.Vector3();
    this._tanA = new THREE.Vector3();
    this._tanB = new THREE.Vector3();

    this._initSparkPool();
    this._initShockwavePool();
  }

  _initSparkPool() {
    const geo = new THREE.PlaneGeometry(0.032, 0.22);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    this._sparkMesh = new THREE.InstancedMesh(geo, mat, MAX_SPARKS);
    this._sparkMesh.castShadow = false;
    this._sparkMesh.receiveShadow = false;
    this._sparkMesh.frustumCulled = false;

    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const initCol = new THREE.Color(1, 1, 1);
    for (let i = 0; i < MAX_SPARKS; i += 1) {
      this._sparkMesh.setMatrixAt(i, zeroMat);
      this._sparkMesh.setColorAt(i, initCol);
      this._sparks.push({
        active: false,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        age: 0,
        maxLife: 0.25,
        r: 1, g: 1, b: 1,
      });
    }
    this._sparkMesh.instanceMatrix.needsUpdate = true;
    if (this._sparkMesh.instanceColor) this._sparkMesh.instanceColor.needsUpdate = true;
    this.group.add(this._sparkMesh);
  }

  _initShockwavePool() {
    const geo = new THREE.RingGeometry(0.76, 1.0, 32);
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i += 1) {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(2.8, 1.6, 0.65),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.onBeforeRender = (_renderer, _scene, camera) => {
        mesh.quaternion.copy(camera.quaternion);
      };
      this.group.add(mesh);
      this._shockwaves.push({
        mesh,
        mat,
        active: false,
        age: 0,
        duration: 0.15,
      });
    }
    this._shockwaveGeo = geo;
  }

  _getOrCreateTrail(actorId) {
    let trail = this._trails.get(actorId);
    if (trail) return trail;

    const vertCount = TRAIL_SEGMENTS * 2;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const indices = [];

    for (let i = 0; i < TRAIL_SEGMENTS - 1; i += 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setIndex(indices);

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.group.add(mesh);

    const samples = [];
    for (let i = 0; i < TRAIL_SEGMENTS; i += 1) {
      samples.push({ bx: 0, by: 0, bz: 0, tx: 0, ty: 0, tz: 0 });
    }

    trail = {
      geo,
      mat,
      mesh,
      samples,
      filled: 0,
      fade: 0,
      isPerilous: false,
    };
    this._trails.set(actorId, trail);
    return trail;
  }

  bindEvents(eventBus) {
    if (!eventBus) return [];
    const pickPos = (payload) => payload?.pos || payload?.hitPos || { x: 0, y: 1.15, z: 0 };
    const pickNormal = (payload) => payload?.normal || payload?.hitNormal || { x: 0, y: 1, z: 0 };

    this._unsubs = [
      eventBus.on(EVENTS.COMBAT_DEFLECT, (p) => {
        const pos = pickPos(p);
        this.spawnSparks(pos, pickNormal(p), 'deflect');
        this.spawnShockwave(pos, 0xffc66d);
      }),
      eventBus.on(EVENTS.COMBAT_BLOCK, (p) => {
        this.spawnSparks(pickPos(p), pickNormal(p), 'block');
      }),
      eventBus.on(EVENTS.COMBAT_HIT, (p) => {
        this.spawnSparks(pickPos(p), pickNormal(p), 'hit');
      }),
      eventBus.on(EVENTS.COMBAT_MIKIRI, (p) => {
        const pos = pickPos(p);
        this.spawnSparks(pos, pickNormal(p), 'mikiri');
        this.spawnShockwave(pos, 0xff5a2e);
      }),
      eventBus.on(EVENTS.COMBAT_HEAD_STOMP, (p) => {
        const pos = pickPos(p);
        this.spawnSparks(pos, { x: 0, y: 1, z: 0 }, 'block');
        this.spawnShockwave(pos, 0xdce6ff);
      }),
      eventBus.on(EVENTS.COMBAT_DEATHBLOW, (p) => {
        const pos = pickPos(p);
        if (p?.isStealth) {
          this.spawnStealthSlash(pos);
        } else {
          this.spawnSparks(pos, pickNormal(p), 'deathblow');
          this.spawnShockwave(pos, 0xff281c);
        }
      }),
      eventBus.on(EVENTS.PLAYER_RESURRECT, (p) => {
        if (p?.pos) {
          this.spawnResurrectBurst(p.pos);
        }
      }),
    ];
    return this._unsubs;
  }

  updateBladeTrail(actorId, base, tip, active, isPerilous = false) {
    if (!actorId || !base || !tip) return;
    const trail = this._getOrCreateTrail(actorId);

    if (active) {
      trail.isPerilous = Boolean(isPerilous);
      trail.fade = 1.0;

      // Shift ring history back by 1 segment
      for (let i = TRAIL_SEGMENTS - 1; i > 0; i -= 1) {
        const dst = trail.samples[i];
        const src = trail.samples[i - 1];
        dst.bx = src.bx; dst.by = src.by; dst.bz = src.bz;
        dst.tx = src.tx; dst.ty = src.ty; dst.tz = src.tz;
      }

      const head = trail.samples[0];
      head.bx = base.x; head.by = base.y; head.bz = base.z;
      head.tx = tip.x; head.ty = tip.y; head.tz = tip.z;

      if (trail.filled === 0) {
        for (let i = 1; i < TRAIL_SEGMENTS; i += 1) {
          const s = trail.samples[i];
          s.bx = base.x; s.by = base.y; s.bz = base.z;
          s.tx = tip.x; s.ty = tip.y; s.tz = tip.z;
        }
      }
      trail.filled = Math.min(TRAIL_SEGMENTS, trail.filled + 1);
      trail.mesh.visible = trail.filled >= 2;
      this._rebuildTrailBuffers(trail);
    } else if (trail.fade > 0) {
      trail.fade = Math.max(0, trail.fade - 0.14);
      if (trail.fade <= 0.01) {
        trail.filled = 0;
        trail.mesh.visible = false;
      } else {
        this._rebuildTrailBuffers(trail);
      }
    }
  }

  _rebuildTrailBuffers(trail) {
    const posAttr = trail.geo.attributes.position;
    const colAttr = trail.geo.attributes.color;
    const baseR = trail.isPerilous ? 3.2 : 1.45;
    const baseG = trail.isPerilous ? 0.55 : 1.85;
    const baseB = trail.isPerilous ? 0.18 : 2.35;

    for (let i = 0; i < TRAIL_SEGMENTS; i += 1) {
      const s = trail.samples[i];
      const u = 1.0 - i / (TRAIL_SEGMENTS - 1);
      const intensity = u * u * trail.fade;

      const vBase = i * 2;
      const vTip = vBase + 1;

      posAttr.setXYZ(vBase, s.bx, s.by, s.bz);
      posAttr.setXYZ(vTip, s.tx, s.ty, s.tz);

      // Subtle fade at blade base vs crisp bright edge at blade tip
      colAttr.setXYZ(vBase, baseR * intensity * 0.25, baseG * intensity * 0.25, baseB * intensity * 0.25);
      colAttr.setXYZ(vTip, baseR * intensity, baseG * intensity, baseB * intensity);
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  }

  spawnSparks(pos, normal, type = 'deflect') {
    if (!pos) return;
    const preset = SPARK_PRESETS[type] || SPARK_PRESETS.deflect;

    this._normalVec.set(
      normal?.x ?? 0,
      normal?.y ?? 0.6,
      normal?.z ?? 0
    );
    if (this._normalVec.lengthSq() < 1e-4) {
      this._normalVec.set(0, 1, 0);
    } else {
      this._normalVec.normalize();
    }

    // Build orthonormal basis around clash normal
    if (Math.abs(this._normalVec.y) < 0.9) {
      this._tanA.crossVectors(this._normalVec, this._up).normalize();
    } else {
      this._tanA.set(1, 0, 0);
    }
    this._tanB.crossVectors(this._normalVec, this._tanA).normalize();

    for (let i = 0; i < preset.count; i += 1) {
      const sp = this._sparks[this._sparkCursor];
      this._sparkCursor = (this._sparkCursor + 1) % MAX_SPARKS;

      const theta = Math.random() * Math.PI * 2;
      const spreadR = Math.random() * preset.spread;
      const speed = preset.speedMin + Math.random() * (preset.speedMax - preset.speedMin);

      const dx =
        this._normalVec.x * 0.8 +
        (Math.cos(theta) * this._tanA.x + Math.sin(theta) * this._tanB.x) * spreadR;
      const dy =
        this._normalVec.y * 0.8 +
        (Math.cos(theta) * this._tanA.y + Math.sin(theta) * this._tanB.y) * spreadR +
        0.35;
      const dz =
        this._normalVec.z * 0.8 +
        (Math.cos(theta) * this._tanA.z + Math.sin(theta) * this._tanB.z) * spreadR;
      const dLen = Math.hypot(dx, dy, dz) || 1;

      sp.active = true;
      sp.x = pos.x + (Math.random() - 0.5) * 0.08;
      sp.y = pos.y + (Math.random() - 0.5) * 0.08;
      sp.z = pos.z + (Math.random() - 0.5) * 0.08;
      sp.vx = (dx / dLen) * speed;
      sp.vy = (dy / dLen) * speed;
      sp.vz = (dz / dLen) * speed;
      sp.age = 0;
      sp.maxLife = preset.lifeMin + Math.random() * (preset.lifeMax - preset.lifeMin);

      const lumJitter = 0.85 + Math.random() * 0.35;
      sp.r = preset.color[0] * lumJitter;
      sp.g = preset.color[1] * lumJitter;
      sp.b = preset.color[2] * lumJitter;
    }
  }

  spawnShockwave(pos, colorHex = 0xffb86c) {
    if (!pos) return;
    let slot = this._shockwaves.find((s) => !s.active) || this._shockwaves[0];
    slot.active = true;
    slot.age = 0;
    slot.duration = 0.15;
    slot.mesh.position.set(pos.x, pos.y, pos.z);
    slot.mesh.scale.setScalar(0.15);
    slot.mesh.visible = true;

    this._tmpColor.setHex(colorHex).multiplyScalar(2.6);
    slot.mat.color.copy(this._tmpColor);
    slot.mat.opacity = 0.92;
  }

  /**
   * Blooming crimson-petal shockwave + upward ember fountain on Resurrection ("Shadows Die Twice").
   */
  spawnResurrectBurst(pos) {
    if (!pos) return;
    const burstPos = { x: pos.x, y: (pos.y ?? 0) + 1.05, z: pos.z };
    this.spawnShockwave(burstPos, 0xff2620);

    const count = 38;
    for (let i = 0; i < count; i += 1) {
      const sp = this._sparks[this._sparkCursor];
      this._sparkCursor = (this._sparkCursor + 1) % MAX_SPARKS;

      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const radialSpeed = 2.6 + Math.random() * 5.2;
      const upSpeed = 4.5 + Math.random() * 6.8;

      sp.active = true;
      sp.x = pos.x + Math.cos(angle) * 0.28;
      sp.y = (pos.y ?? 0) + 0.35 + Math.random() * 0.65;
      sp.z = pos.z + Math.sin(angle) * 0.28;
      sp.vx = Math.cos(angle) * radialSpeed;
      sp.vy = upSpeed;
      sp.vz = Math.sin(angle) * radialSpeed;
      sp.age = 0;
      sp.maxLife = 0.36 + Math.random() * 0.32;

      const bright = Math.random() > 0.72;
      sp.r = bright ? 5.2 : 4.2;
      sp.g = bright ? 1.8 : 0.42;
      sp.b = bright ? 1.2 : 0.28;
    }
  }

  /**
   * Tight crimson horizontal tear burst for Stealth Backstab / Plunging Deathblow executions.
   */
  spawnStealthSlash(pos) {
    if (!pos) return;
    const slashPos = { x: pos.x, y: (pos.y ?? 0) + 1.12, z: pos.z };
    this.spawnShockwave(slashPos, 0xff1c1c);

    const count = 28;
    for (let i = 0; i < count; i += 1) {
      const sp = this._sparks[this._sparkCursor];
      this._sparkCursor = (this._sparkCursor + 1) % MAX_SPARKS;

      const angle = (Math.random() - 0.5) * Math.PI * 1.4;
      const speed = 5.5 + Math.random() * 9.5;
      const dirSign = i % 2 === 0 ? 1 : -1;

      sp.active = true;
      sp.x = slashPos.x + (Math.random() - 0.5) * 0.16;
      sp.y = slashPos.y + (Math.random() - 0.5) * 0.12;
      sp.z = slashPos.z + (Math.random() - 0.5) * 0.16;
      sp.vx = Math.cos(angle) * speed * dirSign;
      sp.vy = (Math.random() - 0.2) * 3.2;
      sp.vz = Math.sin(angle) * speed * dirSign;
      sp.age = 0;
      sp.maxLife = 0.20 + Math.random() * 0.22;

      const core = i % 4 === 0;
      sp.r = core ? 5.4 : 4.0;
      sp.g = core ? 1.4 : 0.25;
      sp.b = core ? 0.9 : 0.18;
    }
  }

  update(dt) {
    const safeDt = Math.max(0.0001, Math.min(dt, 0.05));

    // Update sparks
    let anySparkDirty = false;
    const dummy = this._dummy;
    for (let i = 0; i < MAX_SPARKS; i += 1) {
      const sp = this._sparks[i];
      if (!sp.active) continue;
      anySparkDirty = true;

      sp.age += safeDt;
      if (sp.age >= sp.maxLife) {
        sp.active = false;
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        this._sparkMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }

      sp.vy -= 14.0 * safeDt;
      sp.vx *= 1 - safeDt * 1.4;
      sp.vz *= 1 - safeDt * 1.4;

      sp.x += sp.vx * safeDt;
      sp.y += sp.vy * safeDt;
      sp.z += sp.vz * safeDt;

      // Ground bounce
      if (sp.y < 0.03) {
        sp.y = 0.03;
        sp.vy = Math.abs(sp.vy) * 0.32;
        sp.vx *= 0.72;
        sp.vz *= 0.72;
      }

      const lifeT = 1.0 - sp.age / sp.maxLife;
      const speed = Math.hypot(sp.vx, sp.vy, sp.vz);
      this._velDir.set(sp.vx, sp.vy, sp.vz);
      if (speed > 1e-4) {
        this._velDir.divideScalar(speed);
        dummy.quaternion.setFromUnitVectors(this._up, this._velDir);
      }

      dummy.position.set(sp.x, sp.y, sp.z);
      dummy.scale.set(0.65 + lifeT * 0.5, Math.max(0.2, speed * 0.22 * lifeT), 1);
      dummy.updateMatrix();
      this._sparkMesh.setMatrixAt(i, dummy.matrix);

      this._tmpColor.setRGB(sp.r * lifeT, sp.g * lifeT, sp.b * lifeT);
      this._sparkMesh.setColorAt(i, this._tmpColor);
    }

    if (anySparkDirty) {
      this._sparkMesh.instanceMatrix.needsUpdate = true;
      if (this._sparkMesh.instanceColor) this._sparkMesh.instanceColor.needsUpdate = true;
    }

    // Update shockwave rings (0.15m -> 1.55m in 150ms)
    for (let i = 0; i < this._shockwaves.length; i += 1) {
      const sw = this._shockwaves[i];
      if (!sw.active) continue;

      sw.age += safeDt;
      const u = sw.age / sw.duration;
      if (u >= 1.0) {
        sw.active = false;
        sw.mesh.visible = false;
        continue;
      }
      const easeOut = 1 - (1 - u) * (1 - u);
      const radius = 0.15 + easeOut * 1.40;
      sw.mesh.scale.setScalar(radius);
      sw.mat.opacity = (1 - u) * (1 - u) * 0.92;
    }
  }

  dispose() {
    for (const unsub of this._unsubs) unsub();
    this._unsubs.length = 0;
    this._sparkMesh.geometry.dispose();
    this._sparkMesh.material.dispose();
    this._shockwaveGeo.dispose();
    for (const sw of this._shockwaves) sw.mat.dispose();
    for (const tr of this._trails.values()) {
      tr.geo.dispose();
      tr.mat.dispose();
    }
    this._trails.clear();
    this.scene.remove(this.group);
  }
}
