import * as THREE from 'three';
import { createProceduralPBRMaterials, ensureUV1 } from '../render/proceduralPBR.js';
import { PoseAnimator } from './poseAnimator.js';

const SCARF_NODES = 6;

export class HumanoidRig {
  constructor(scene, { variant = 'shinobi' } = {}) {
    this.scene = scene;
    this.variant = variant;
    this.root = new THREE.Group();
    this.root.name = `HumanoidRig_${variant}`;
    if (variant === 'elite') {
      this.root.scale.setScalar(1.07);
    }
    scene.add(this.root);

    this.upperArmLen = 0.29;
    this.forearmLen = 0.27;

    this.joints = {};
    this._bladeBaseWorld = new THREE.Vector3();
    this._bladeTipWorld = new THREE.Vector3();
    this.scarfGeometry = null;
    this.scarfMesh = null;

    this._materials = this._createMaterials(variant);
    this._buildHierarchy(variant);

    if (variant === 'shinobi') {
      this._buildVerletScarfMesh(scene);
    }

    this.animator = new PoseAnimator(this);
  }

  _createMaterials(variant) {
    const pbr = createProceduralPBRMaterials();

    const clothColor =
      variant === 'guard'
        ? 0x262420
        : variant === 'elite'
          ? 0x1a151b
          : 0x1b2336;
    const hakamaColor =
      variant === 'guard'
        ? 0x1b1a18
        : variant === 'elite'
          ? 0x141218
          : 0x141822;
    const armorMat = variant === 'elite' ? pbr.urushiCrimson : pbr.urushiArmor;

    return {
      cloth: new THREE.MeshStandardMaterial({
        color: clothColor,
        roughness: 0.85,
        metalness: 0.04,
      }),
      hakama: new THREE.MeshStandardMaterial({
        color: hakamaColor,
        roughness: 0.88,
        metalness: 0.02,
      }),
      leather: new THREE.MeshStandardMaterial({
        color: 0x2f221a,
        roughness: 0.70,
        metalness: 0.10,
      }),
      armor: armorMat,
      darkIron: new THREE.MeshStandardMaterial({
        color: 0x232730,
        roughness: 0.42,
        metalness: 0.74,
      }),
      bronzeTrim: new THREE.MeshStandardMaterial({
        color: variant === 'elite' ? 0xc29842 : 0x9b793e,
        roughness: 0.30,
        metalness: 0.86,
      }),
      crimsonAccent: new THREE.MeshStandardMaterial({
        color: 0x9e1f1b,
        roughness: 0.76,
        metalness: 0.04,
        side: THREE.DoubleSide,
      }),
      skin: new THREE.MeshStandardMaterial({
        color: 0xbfa084,
        roughness: 0.74,
        metalness: 0.0,
      }),
      katanaSteel: pbr.tamahaganeSteel,
      katanaHilt: new THREE.MeshStandardMaterial({
        color: 0x1e1818,
        roughness: 0.82,
        metalness: 0.08,
      }),
    };
  }

  _makePart(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0]) {
    ensureUV1(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  _buildHierarchy(variant) {
    const m = this._materials;

    // Pelvis
    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.91, 0);
    this.root.add(pelvis);
    this.joints.pelvis = pelvis;

    pelvis.add(this._makePart(new THREE.BoxGeometry(0.31, 0.16, 0.21), m.hakama, [0, 0, 0]));
    pelvis.add(
      this._makePart(
        new THREE.BoxGeometry(0.335, 0.075, 0.23),
        variant === 'guard' ? m.leather : m.crimsonAccent,
        [0, 0.06, 0]
      )
    );

    // Kusazuri / Haori skirt tassets
    const skirtMat = variant === 'shinobi' ? m.cloth : m.armor;
    pelvis.add(this._makePart(new THREE.BoxGeometry(0.32, 0.32, 0.04), skirtMat, [0, -0.14, 0.115], [0.10, 0, 0]));
    pelvis.add(this._makePart(new THREE.BoxGeometry(0.28, 0.24, 0.04), skirtMat, [0, -0.11, -0.115], [-0.08, 0, 0]));

    // Spine -> Chest
    const spine = new THREE.Group();
    spine.position.set(0, 0.09, 0);
    pelvis.add(spine);
    this.joints.spine = spine;

    spine.add(this._makePart(new THREE.BoxGeometry(0.29, 0.21, 0.19), m.cloth, [0, 0.105, 0]));

    const chest = new THREE.Group();
    chest.position.set(0, 0.20, 0);
    spine.add(chest);
    this.joints.chest = chest;

    // Armored torso cuirass (Do)
    chest.add(this._makePart(new THREE.BoxGeometry(0.36, 0.27, 0.235), m.armor, [0, 0.13, 0]));
    if (variant === 'shinobi') {
      chest.add(this._makePart(new THREE.BoxGeometry(0.045, 0.33, 0.248), m.leather, [0, 0.135, 0], [0, 0, 0.56]));
      chest.add(this._makePart(new THREE.BoxGeometry(0.045, 0.33, 0.248), m.leather, [0, 0.135, 0], [0, 0, -0.56]));
      // Crimson scarf collar wrap
      chest.add(this._makePart(new THREE.CylinderGeometry(0.112, 0.132, 0.075, 10), m.crimsonAccent, [0, 0.275, 0]));
      this.scarfAnchor = new THREE.Object3D();
      this.scarfAnchor.position.set(0, 0.26, 0.125);
      chest.add(this.scarfAnchor);
    } else {
      // Brass chest trim bar for Guards / Elites
      chest.add(this._makePart(new THREE.BoxGeometry(0.37, 0.032, 0.246), m.bronzeTrim, [0, 0.23, 0]));
      chest.add(this._makePart(new THREE.CylinderGeometry(0.105, 0.125, 0.065, 10), m.darkIron, [0, 0.275, 0]));
    }

    // Head (variant-specific silhouette)
    const head = new THREE.Group();
    head.position.set(0, 0.305, 0);
    chest.add(head);
    this.joints.head = head;

    if (variant === 'guard') {
      // Ashigaru conical iron Jingasa war hat + face mask
      head.add(this._makePart(new THREE.SphereGeometry(0.105, 10, 8), m.skin, [0, 0.095, 0]));
      head.add(this._makePart(new THREE.BoxGeometry(0.16, 0.08, 0.14), m.darkIron, [0, 0.055, -0.04]));
      head.add(this._makePart(new THREE.ConeGeometry(0.285, 0.145, 14), m.darkIron, [0, 0.215, 0]));
      head.add(this._makePart(new THREE.CylinderGeometry(0.288, 0.288, 0.016, 14), m.bronzeTrim, [0, 0.148, 0]));
    } else if (variant === 'elite') {
      // Samurai Elite Kabuto helmet with golden crescent horns (Kuwagata)
      head.add(this._makePart(new THREE.SphereGeometry(0.118, 12, 10), m.armor, [0, 0.125, 0]));
      head.add(this._makePart(new THREE.CylinderGeometry(0.14, 0.17, 0.09, 10), m.armor, [0, 0.08, 0.02]));
      head.add(this._makePart(new THREE.BoxGeometry(0.16, 0.085, 0.13), m.darkIron, [0, 0.065, -0.055]));
      // Golden V-crescent horns
      head.add(this._makePart(new THREE.BoxGeometry(0.028, 0.22, 0.02), m.bronzeTrim, [-0.075, 0.255, -0.105], [-0.12, 0, 0.52]));
      head.add(this._makePart(new THREE.BoxGeometry(0.028, 0.22, 0.02), m.bronzeTrim, [0.075, 0.255, -0.105], [-0.12, 0, -0.52]));
    } else {
      // Refined rounded Shinobi hood & cloth mask (no blocky box corners)
      const hoodGeo = new THREE.SphereGeometry(0.124, 14, 12);
      hoodGeo.scale(0.96, 1.06, 1.08);
      head.add(this._makePart(hoodGeo, m.cloth, [0, 0.115, 0.008]));
      // Recessed upper eye band + lower face mask
      head.add(this._makePart(new THREE.BoxGeometry(0.14, 0.044, 0.036), m.skin, [0, 0.115, -0.102]));
      head.add(this._makePart(new THREE.CylinderGeometry(0.092, 0.102, 0.085, 10), m.hakama, [0, 0.055, -0.025]));
      // Subtle bronze shinobi forehead plate
      head.add(this._makePart(new THREE.BoxGeometry(0.13, 0.028, 0.026), m.bronzeTrim, [0, 0.155, -0.11]));
    }

    // Right Arm (dominant katana arm) — sleek downward-hugging Sode pauldron (+rz tilts top inward!)
    const shoulderR = new THREE.Group();
    shoulderR.position.set(0.215, 0.225, 0);
    chest.add(shoulderR);
    this.joints.shoulderR = shoulderR;

    const sodeW = variant === 'elite' ? 0.115 : 0.09;
    const sodeH = variant === 'elite' ? 0.16 : 0.125;
    shoulderR.add(
      this._makePart(
        new THREE.BoxGeometry(sodeW, sodeH, 0.155),
        m.armor,
        [0.038, -0.045, 0],
        [0, 0, 0.28] // Positive rz hugs deltoid downward (fixes M1 flared wing bug!)
      )
    );
    shoulderR.add(
      this._makePart(
        new THREE.CylinderGeometry(0.050, 0.044, this.upperArmLen, 8),
        m.cloth,
        [0, -this.upperArmLen * 0.5, 0]
      )
    );

    const forearmR = new THREE.Group();
    forearmR.position.set(0, -this.upperArmLen, 0);
    shoulderR.add(forearmR);
    this.joints.forearmR = forearmR;

    forearmR.add(
      this._makePart(
        new THREE.CylinderGeometry(0.044, 0.037, this.forearmLen, 8),
        m.darkIron,
        [0, -this.forearmLen * 0.5, 0]
      )
    );

    const handR = new THREE.Group();
    handR.position.set(0, -this.forearmLen, 0);
    forearmR.add(handR);
    this.joints.handR = handR;
    handR.add(this._makePart(new THREE.BoxGeometry(0.066, 0.076, 0.072), m.leather, [0, -0.03, 0]));

    // Weapon Socket + Curved Tamahagane Katana
    const weapon = new THREE.Group();
    weapon.position.set(0, -0.04, -0.02);
    handR.add(weapon);
    this.joints.weapon = weapon;
    this._buildKatana(weapon, variant === 'elite' ? 1.12 : 1.0);

    // Left Arm (driven by 2-bone IK onto katana hilt) — downward-hugging Sode (-rz tilts top inward!)
    const shoulderL = new THREE.Group();
    shoulderL.position.set(-0.215, 0.225, 0);
    chest.add(shoulderL);
    this.joints.shoulderL = shoulderL;

    shoulderL.add(
      this._makePart(
        new THREE.BoxGeometry(sodeW, sodeH, 0.155),
        m.armor,
        [-0.038, -0.045, 0],
        [0, 0, -0.28] // Negative rz hugs left deltoid downward
      )
    );
    shoulderL.add(
      this._makePart(
        new THREE.CylinderGeometry(0.050, 0.044, this.upperArmLen, 8),
        m.cloth,
        [0, -this.upperArmLen * 0.5, 0]
      )
    );

    const forearmL = new THREE.Group();
    forearmL.position.set(0, -this.upperArmLen, 0);
    shoulderL.add(forearmL);
    this.joints.forearmL = forearmL;

    forearmL.add(
      this._makePart(
        new THREE.CylinderGeometry(0.044, 0.037, this.forearmLen, 8),
        m.leather,
        [0, -this.forearmLen * 0.5, 0]
      )
    );
    forearmL.add(
      this._makePart(
        new THREE.BoxGeometry(0.064, 0.074, 0.070),
        m.leather,
        [0, -this.forearmLen - 0.03, 0]
      )
    );

    // Left Leg
    const thighL = new THREE.Group();
    thighL.position.set(-0.105, -0.05, 0);
    pelvis.add(thighL);
    this.joints.thighL = thighL;
    thighL.add(this._makePart(new THREE.CylinderGeometry(0.085, 0.066, 0.44, 8), m.hakama, [0, -0.22, 0]));

    const shinL = new THREE.Group();
    shinL.position.set(0, -0.44, 0);
    thighL.add(shinL);
    this.joints.shinL = shinL;
    shinL.add(this._makePart(new THREE.CylinderGeometry(0.054, 0.042, 0.42, 8), m.darkIron, [0, -0.21, 0]));
    shinL.add(this._makePart(new THREE.BoxGeometry(0.092, 0.068, 0.20), m.leather, [0, -0.42, -0.04]));

    // Right Leg
    const thighR = new THREE.Group();
    thighR.position.set(0.105, -0.05, 0);
    pelvis.add(thighR);
    this.joints.thighR = thighR;
    thighR.add(this._makePart(new THREE.CylinderGeometry(0.085, 0.066, 0.44, 8), m.hakama, [0, -0.22, 0]));

    const shinR = new THREE.Group();
    shinR.position.set(0, -0.44, 0);
    thighR.add(shinR);
    this.joints.shinR = shinR;
    shinR.add(this._makePart(new THREE.CylinderGeometry(0.054, 0.042, 0.42, 8), m.darkIron, [0, -0.21, 0]));
    shinR.add(this._makePart(new THREE.BoxGeometry(0.092, 0.068, 0.20), m.leather, [0, -0.42, -0.04]));

    // Saya scabbard slung at left hip
    pelvis.add(
      this._makePart(
        new THREE.BoxGeometry(0.034, 0.048, 0.86),
        m.katanaHilt,
        [-0.185, -0.02, 0.14],
        [0.22, -0.14, 0]
      )
    );
  }

  _buildKatana(weaponGroup, lengthScale = 1.0) {
    const m = this._materials;

    weaponGroup.add(this._makePart(new THREE.CylinderGeometry(0.015, 0.017, 0.28, 8), m.katanaHilt, [0, -0.09, 0]));
    weaponGroup.add(this._makePart(new THREE.CylinderGeometry(0.019, 0.019, 0.022, 8), m.bronzeTrim, [0, -0.23, 0]));
    weaponGroup.add(this._makePart(new THREE.CylinderGeometry(0.052, 0.052, 0.014, 10), m.bronzeTrim, [0, 0.055, 0]));

    this.leftHandGripSocket = new THREE.Object3D();
    this.leftHandGripSocket.position.set(0, -0.15, 0);
    weaponGroup.add(this.leftHandGripSocket);

    // Curved Tamahagane steel blade
    const s = lengthScale;
    const seg1 = this._makePart(new THREE.BoxGeometry(0.010, 0.36 * s, 0.032), m.katanaSteel, [0, 0.24 * s, -0.004], [0.02, 0, 0]);
    const seg2 = this._makePart(new THREE.BoxGeometry(0.009, 0.36 * s, 0.028), m.katanaSteel, [0, 0.59 * s, 0.010], [0.055, 0, 0]);
    const seg3 = this._makePart(new THREE.BoxGeometry(0.007, 0.32 * s, 0.022), m.katanaSteel, [0, 0.92 * s, 0.036], [0.09, 0, 0]);
    weaponGroup.add(seg1, seg2, seg3);

    this.bladeBaseMarker = new THREE.Object3D();
    this.bladeBaseMarker.position.set(0, 0.07, 0);
    weaponGroup.add(this.bladeBaseMarker);

    this.bladeTipMarker = new THREE.Object3D();
    this.bladeTipMarker.position.set(0, 1.08 * s, 0.052);
    weaponGroup.add(this.bladeTipMarker);
  }

  _buildVerletScarfMesh(scene) {
    const vertCount = SCARF_NODES * 2;
    const positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices = [];

    for (let i = 0; i < SCARF_NODES; i += 1) {
      const v = i / (SCARF_NODES - 1);
      uvs[i * 4 + 0] = 0;
      uvs[i * 4 + 1] = v;
      uvs[i * 4 + 2] = 1;
      uvs[i * 4 + 3] = v;

      if (i < SCARF_NODES - 1) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, c, b, b, c, d);
      }
    }

    this.scarfGeometry = new THREE.BufferGeometry();
    this.scarfGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.scarfGeometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.scarfGeometry.setIndex(indices);

    this.scarfMesh = new THREE.Mesh(this.scarfGeometry, this._materials.crimsonAccent);
    this.scarfMesh.castShadow = true;
    this.scarfMesh.receiveShadow = false;
    this.scarfMesh.frustumCulled = false;
    scene.add(this.scarfMesh);
  }

  setRenderTransform(x, y, z, yaw) {
    this.root.position.set(x, y, z);
    this.root.rotation.y = yaw;
  }

  update(actor, animState, dt, worldWind = null) {
    let actualAnim = animState;
    let actualDt = dt;
    let actualWind = worldWind;
    if (typeof animState === 'number') {
      actualDt = animState;
      actualWind = dt;
      actualAnim = null;
    }

    this.animator.update(actor, actualAnim, actualDt || 1 / 60, actualWind);
  }

  triggerParryRaise(side = 1) {
    this.animator.triggerParryRaise(side);
  }

  triggerDeflectRecoil(side = 1) {
    this.animator.triggerDeflectRecoil(side);
  }

  triggerBlockRecoil() {
    this.animator.triggerBlockRecoil();
  }

  getBladeWorldSegment() {
    this.root.updateMatrixWorld(true);
    this.bladeBaseMarker.getWorldPosition(this._bladeBaseWorld);
    this.bladeTipMarker.getWorldPosition(this._bladeTipWorld);
    return {
      base: this._bladeBaseWorld.clone(),
      tip: this._bladeTipWorld.clone(),
    };
  }

  dispose() {
    if (this.scarfGeometry) {
      this.scarfGeometry.dispose();
    }
    if (this.scarfMesh) {
      this.scene.remove(this.scarfMesh);
    }
    this.scene.remove(this.root);
    for (const mat of Object.values(this._materials)) {
      mat.dispose();
    }
  }
}
