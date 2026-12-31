import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  MeshBVH,
  computeBoundsTree,
  disposeBoundsTree,
  acceleratedRaycast,
} from 'three-mesh-bvh';

// Patch Three.js prototypes once for BVH-accelerated raycasting
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

const SUBSTEPS = 4;
const WALKABLE_NORMAL_Y = 0.707; // cos(45 deg)
const CEILING_NORMAL_Y = -0.707;

export class WorldBVH {
  constructor() {
    this._pendingGeoms = [];
    this._grassZones = [];
    this._surfaceZones = [];
    this.bvh = null;
    this.colliderMesh = null;

    // Pre-allocated scratch objects for zero GC churn at 60Hz
    this._raycaster = new THREE.Raycaster();
    this._raycaster.firstHitOnly = true;
    this._rayOrigin = new THREE.Vector3();
    this._rayDir = new THREE.Vector3();
    this._downDir = new THREE.Vector3(0, -1, 0);

    this._vel = new THREE.Vector3();
    this._segment = new THREE.Line3();
    this._capBox = new THREE.Box3();
    this._triPoint = new THREE.Vector3();
    this._capPoint = new THREE.Vector3();
    this._delta = new THREE.Vector3();
    this._normal = new THREE.Vector3();
    this._tempBox = new THREE.Box3();
  }

  /**
   * Registers a static mesh (or geometry + transform) into the merged static BVH collider.
   */
  addColliderMesh(mesh, { surface = 'stone', registerSurfaceZone = false } = {}) {
    if (!mesh || !mesh.geometry) return;
    mesh.updateMatrixWorld(true);

    let geom = mesh.geometry.clone();
    geom.applyMatrix4(mesh.matrixWorld);
    if (geom.index) {
      const nonIndexed = geom.toNonIndexed();
      geom.dispose();
      geom = nonIndexed;
    }

    // Keep only position attribute so mergeGeometries never fails on mismatched UV/normal sets
    for (const key of Object.keys(geom.attributes)) {
      if (key !== 'position') {
        geom.deleteAttribute(key);
      }
    }

    geom.computeBoundingBox();
    if (registerSurfaceZone && geom.boundingBox) {
      const b = geom.boundingBox;
      this._surfaceZones.push({
        minX: b.min.x,
        maxX: b.max.x,
        minY: b.min.y - 0.15,
        maxY: b.max.y + 0.35,
        minZ: b.min.z,
        maxZ: b.max.z,
        surface,
      });
    }

    this._pendingGeoms.push(geom);
  }

  addColliderBox(center, size, { surface = 'stone', registerSurfaceZone = false } = {}) {
    const geom = new THREE.BoxGeometry(size.x, size.y, size.z);
    geom.translate(center.x, center.y, center.z);
    const nonIndexed = geom.toNonIndexed();
    geom.dispose();
    for (const key of Object.keys(nonIndexed.attributes)) {
      if (key !== 'position') nonIndexed.deleteAttribute(key);
    }
    this._pendingGeoms.push(nonIndexed);

    if (registerSurfaceZone) {
      this._surfaceZones.push({
        minX: center.x - size.x * 0.5,
        maxX: center.x + size.x * 0.5,
        minY: center.y - size.y * 0.5 - 0.15,
        maxY: center.y + size.y * 0.5 + 0.35,
        minZ: center.z - size.z * 0.5,
        maxZ: center.z + size.z * 0.5,
        surface,
      });
    }
  }

  addGrassZone(zone) {
    this._grassZones.push({
      minX: zone.minX,
      maxX: zone.maxX,
      minY: zone.minY ?? -0.5,
      maxY: zone.maxY ?? 2.2,
      minZ: zone.minZ,
      maxZ: zone.maxZ,
    });
  }

  addSurfaceZone(zone) {
    this._surfaceZones.push({
      minX: zone.minX,
      maxX: zone.maxX,
      minY: zone.minY ?? -0.5,
      maxY: zone.maxY ?? 1.0,
      minZ: zone.minZ,
      maxZ: zone.maxZ,
      surface: zone.surface || 'stone',
    });
  }

  build() {
    if (this._pendingGeoms.length === 0) return;

    const merged = mergeGeometries(this._pendingGeoms, false);
    for (const g of this._pendingGeoms) {
      g.dispose();
    }
    this._pendingGeoms.length = 0;

    if (!merged) {
      throw new Error('WorldBVH: mergeGeometries returned null');
    }

    merged.computeVertexNormals();
    this.bvh = new MeshBVH(merged, { maxLeafTris: 10 });
    merged.boundsTree = this.bvh;

    this.colliderMesh = new THREE.Mesh(
      merged,
      new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide })
    );
    this.colliderMesh.updateMatrixWorld(true);
  }

  resolveCapsule(actor, dt) {
    if (!this.bvh || !actor) return;

    const radius = actor.radius || 0.38;
    const height = actor.height || (actor.crouched ? 1.30 : 1.80);
    const segLen = Math.max(0.05, height - radius * 2);

    this._vel.set(actor.vel.x, actor.vel.y, actor.vel.z);

    let posX = actor.pos.x;
    let posY = actor.pos.y;
    let posZ = actor.pos.z;
    let hitGround = false;

    const subDt = dt / SUBSTEPS;

    for (let step = 0; step < SUBSTEPS; step += 1) {
      posX += this._vel.x * subDt;
      posY += this._vel.y * subDt;
      posZ += this._vel.z * subDt;

      this._segment.start.set(posX, posY + radius, posZ);
      this._segment.end.set(posX, posY + radius + segLen, posZ);

      this._updateCapsuleBox(radius);

      this.bvh.shapecast({
        intersectsBounds: (box) => box.intersectsBox(this._capBox),
        intersectsTriangle: (tri) => {
          const dist = tri.closestPointToSegment(
            this._segment,
            this._triPoint,
            this._capPoint
          );
          if (dist < radius) {
            const depth = radius - dist;
            if (dist > 1e-6) {
              this._normal.subVectors(this._capPoint, this._triPoint).divideScalar(dist);
            } else {
              tri.getNormal(this._normal);
            }

            this._segment.start.addScaledVector(this._normal, depth);
            this._segment.end.addScaledVector(this._normal, depth);
            this._updateCapsuleBox(radius);

            if (this._normal.y >= WALKABLE_NORMAL_Y) {
              hitGround = true;
              if (this._vel.y < 0) {
                this._vel.y = 0;
              }
            } else if (this._normal.y <= CEILING_NORMAL_Y) {
              if (this._vel.y > 0) {
                this._vel.y = 0;
              }
            } else {
              // Frictionless wall sliding: remove inward velocity component
              const vn = this._vel.dot(this._normal);
              if (vn < 0) {
                this._vel.addScaledVector(this._normal, -vn);
              }
            }
          }
          return false;
        },
      });

      posX = this._segment.start.x;
      posY = this._segment.start.y - radius;
      posZ = this._segment.start.z;
    }

    // Ground stick probe so standing/walking down ramps never flickers grounded=false
    if (!hitGround && this._vel.y <= 0.08) {
      this._rayOrigin.set(posX, posY + 0.14, posZ);
      const probe = this.raycastStatic(this._rayOrigin, this._downDir, 0.24);
      if (probe.hit && (!probe.normal || probe.normal.y >= WALKABLE_NORMAL_Y)) {
        posY = probe.point.y;
        if (this._vel.y < 0) this._vel.y = 0;
        hitGround = true;
      }
    }

    // Safety fallback against falling infinitely out of world
    if (posY < -14) {
      posX = 0;
      posY = 0.2;
      posZ = 18.0;
      this._vel.set(0, 0, 0);
      hitGround = true;
    }

    actor.pos.x = posX;
    actor.pos.y = posY;
    actor.pos.z = posZ;
    actor.vel.x = this._vel.x;
    actor.vel.y = this._vel.y;
    actor.vel.z = this._vel.z;
    actor.grounded = hitGround;
    actor.insideGrass = this.isInsideGrassZone(actor.pos);
    actor.surface = this.getSurfaceType(actor.pos);
  }

  _updateCapsuleBox(radius) {
    this._capBox.makeEmpty();
    this._capBox.expandByPoint(this._segment.start);
    this._capBox.expandByPoint(this._segment.end);
    this._capBox.min.addScalar(-radius);
    this._capBox.max.addScalar(radius);
  }

  raycastStatic(origin, dir, maxDist = 100) {
    if (!this.colliderMesh) {
      return { hit: false, distance: maxDist, point: null, normal: null };
    }

    this._rayOrigin.set(origin.x, origin.y, origin.z);
    this._rayDir.set(dir.x, dir.y, dir.z).normalize();

    this._raycaster.ray.origin.copy(this._rayOrigin);
    this._raycaster.ray.direction.copy(this._rayDir);
    this._raycaster.near = 0.001;
    this._raycaster.far = maxDist;
    this._raycaster.firstHitOnly = true;

    const hits = this._raycaster.intersectObject(this.colliderMesh, false);
    if (hits.length === 0) {
      return { hit: false, distance: maxDist, point: null, normal: null };
    }

    const h = hits[0];
    return {
      hit: true,
      distance: h.distance,
      point: h.point.clone(),
      normal: h.face ? h.face.normal.clone() : null,
    };
  }

  isInsideGrassZone(pos) {
    const x = pos.x;
    const y = pos.y;
    const z = pos.z;
    for (let i = 0; i < this._grassZones.length; i += 1) {
      const z0 = this._grassZones[i];
      if (
        x >= z0.minX && x <= z0.maxX &&
        y >= z0.minY && y <= z0.maxY &&
        z >= z0.minZ && z <= z0.maxZ
      ) {
        return true;
      }
    }
    return false;
  }

  getSurfaceType(pos) {
    if (this.isInsideGrassZone(pos)) {
      return 'grass';
    }
    const x = pos.x;
    const y = pos.y;
    const z = pos.z;
    for (let i = this._surfaceZones.length - 1; i >= 0; i -= 1) {
      const z0 = this._surfaceZones[i];
      if (
        x >= z0.minX && x <= z0.maxX &&
        y >= z0.minY && y <= z0.maxY &&
        z >= z0.minZ && z <= z0.maxZ
      ) {
        return z0.surface;
      }
    }
    return 'stone';
  }

  dispose() {
    if (this.colliderMesh) {
      this.colliderMesh.geometry.disposeBoundsTree?.();
      this.colliderMesh.geometry.dispose();
      this.colliderMesh.material.dispose();
      this.colliderMesh = null;
      this.bvh = null;
    }
  }
}
