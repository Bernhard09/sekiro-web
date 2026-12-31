import * as THREE from 'three';

const MOON_DIR = new THREE.Vector3(-0.24, 0.44, -0.865).normalize();
const LIGHT_OFFSET = MOON_DIR.clone().multiplyScalar(42);
const MAX_LANTERN_LIGHTS = 6;

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform vec3 uGround;
  uniform vec3 uMoonDir;
  uniform float uMoonIntensity;
  varying vec3 vDir;

  void main() {
    vec3 dir = normalize(vDir);
    float h = dir.y;
    vec3 col = h >= 0.0
      ? mix(uHorizon, uZenith, pow(h, 0.58))
      : mix(uHorizon * 0.42, uGround, pow(-h, 0.48));

    // Faint horizon mist band
    float horizonBand = exp(-abs(h) * 8.5);
    col += vec3(0.06, 0.09, 0.15) * horizonBand;

    // Soft moon atmospheric halo + specular core
    float mDot = max(dot(dir, uMoonDir), 0.0);
    col += vec3(0.36, 0.52, 0.82) * pow(mDot, 8.0) * 0.34;
    col += vec3(0.55, 0.70, 0.95) * pow(mDot, 48.0) * 0.45 * uMoonIntensity;
    col += vec3(1.85, 2.15, 2.70) * uMoonIntensity * smoothstep(0.992, 0.9988, mDot);

    gl_FragColor = vec4(col, 1.0);
  }
`;

export class MoonlitEnvironment {
  constructor(renderer, scene) {
    this.scene = scene;
    this._lanterns = [];
    this._invLightMat = new THREE.Matrix4();
    this._lightSpacePos = new THREE.Vector3();
    this._snappedTarget = new THREE.Vector3();
    this._shadowFrustumHalf = 22;
    this._shadowMapSize = 2048;

    scene.background = new THREE.Color(0x090f1b);
    scene.fog = new THREE.FogExp2(0x0b1220, 0.0175);

    this._envRT = this._bakePMREM(renderer, scene);
    this._buildVisibleSky(scene);
    this._buildLights(scene);
  }

  _bakePMREM(renderer, scene) {
    const envScene = new THREE.Scene();

    const envSkyGeo = new THREE.SphereGeometry(50, 32, 16);
    const envSkyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x070d1a) },
        uHorizon: { value: new THREE.Color(0x1f324d) },
        uGround: { value: new THREE.Color(0x0b0a0d) },
        uMoonDir: { value: MOON_DIR.clone() },
        uMoonIntensity: { value: 0.42 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    envScene.add(new THREE.Mesh(envSkyGeo, envSkyMat));

    // Warm low-angle emissive bounce cards for subtle amber specular reflections on steel & wet stone
    const warmMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 0.68, 0.24),
      side: THREE.DoubleSide,
    });
    const cardGeo = new THREE.PlaneGeometry(8, 5);
    const cardA = new THREE.Mesh(cardGeo, warmMat);
    cardA.position.set(16, 2.5, 12);
    cardA.lookAt(0, 0, 0);
    envScene.add(cardA);

    const cardB = new THREE.Mesh(cardGeo, warmMat);
    cardB.position.set(-14, 2.0, -16);
    cardB.lookAt(0, 0, 0);
    envScene.add(cardB);

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileCubemapShader();
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = 0.72;

    envSkyGeo.dispose();
    envSkyMat.dispose();
    cardGeo.dispose();
    warmMat.dispose();
    pmrem.dispose();

    return envRT;
  }

  _buildVisibleSky(scene) {
    this.skyGroup = new THREE.Group();
    this.skyGroup.name = 'MoonlitSkyGroup';

    const skyGeo = new THREE.SphereGeometry(180, 32, 18);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenith: { value: new THREE.Color(0x060b16) },
        uHorizon: { value: new THREE.Color(0x1b2d47) },
        uGround: { value: new THREE.Color(0x090b10) },
        uMoonDir: { value: MOON_DIR.clone() },
        uMoonIntensity: { value: 1.15 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;
    this.skyGroup.add(this.skyDome);

    // Visible HDR moon disc framed above the Torii Gate & Boss Arena
    const moonGeo = new THREE.CircleGeometry(10.5, 36);
    const moonMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.45, 1.62, 1.95),
      fog: false,
      depthWrite: false,
    });
    this.moonDisc = new THREE.Mesh(moonGeo, moonMat);
    this.moonDisc.position.copy(MOON_DIR).multiplyScalar(155);
    this.moonDisc.lookAt(0, 0, 0);
    this.skyGroup.add(this.moonDisc);

    scene.add(this.skyGroup);
  }

  _buildLights(scene) {
    this.hemiLight = new THREE.HemisphereLight(0x2e466e, 0x1a130e, 0.58);
    scene.add(this.hemiLight);

    this.moonLight = new THREE.DirectionalLight(0x9bbcff, 2.15);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(this._shadowMapSize, this._shadowMapSize);
    this.moonLight.shadow.camera.left = -this._shadowFrustumHalf;
    this.moonLight.shadow.camera.right = this._shadowFrustumHalf;
    this.moonLight.shadow.camera.top = this._shadowFrustumHalf;
    this.moonLight.shadow.camera.bottom = -this._shadowFrustumHalf;
    this.moonLight.shadow.camera.near = 1;
    this.moonLight.shadow.camera.far = 96;
    this.moonLight.shadow.bias = -0.0004;
    this.moonLight.shadow.normalBias = 0.03;

    this.moonLight.position.copy(LIGHT_OFFSET);
    this.moonLight.target.position.set(0, 0, 0);
    scene.add(this.moonLight);
    scene.add(this.moonLight.target);
  }

  addLanternLight(
    position,
    { color = 0xff8c3a, intensity = 4.2, distance = 13, seed = null } = {}
  ) {
    if (this._lanterns.length >= MAX_LANTERN_LIGHTS) {
      return null;
    }
    const light = new THREE.PointLight(color, intensity, distance, 2);
    light.castShadow = false;
    light.position.copy(position);
    this.scene.add(light);

    const entry = {
      light,
      baseIntensity: intensity,
      seed: seed !== null ? seed : this._lanterns.length * 2.17,
    };
    this._lanterns.push(entry);
    return light;
  }

  update(focusPos, cameraPos, elapsedSec) {
    // Keep sky dome & moon centered around camera so they appear infinitely distant
    if (cameraPos) {
      this.skyGroup.position.copy(cameraPos);
    }

    // Texel-snapped directional shadow frustum around focusPos (eliminates shadow shimmer)
    if (focusPos) {
      const worldUnitsPerTexel = (this._shadowFrustumHalf * 2) / this._shadowMapSize;

      this.moonLight.position.copy(focusPos).add(LIGHT_OFFSET);
      this.moonLight.target.position.copy(focusPos);
      this.moonLight.target.updateMatrixWorld();
      this.moonLight.updateMatrixWorld();

      this._invLightMat.copy(this.moonLight.matrixWorld).invert();
      this._lightSpacePos.copy(focusPos).applyMatrix4(this._invLightMat);

      this._lightSpacePos.x =
        Math.round(this._lightSpacePos.x / worldUnitsPerTexel) * worldUnitsPerTexel;
      this._lightSpacePos.y =
        Math.round(this._lightSpacePos.y / worldUnitsPerTexel) * worldUnitsPerTexel;

      this._snappedTarget.copy(this._lightSpacePos).applyMatrix4(this.moonLight.matrixWorld);
      this.moonLight.target.position.copy(this._snappedTarget);
      this.moonLight.position.copy(this._snappedTarget).add(LIGHT_OFFSET);
      this.moonLight.target.updateMatrixWorld();
    }

    // Flickering warm lantern lights
    for (let i = 0; i < this._lanterns.length; i += 1) {
      const l = this._lanterns[i];
      const flicker =
        1.0 +
        0.08 * Math.sin(elapsedSec * 7.3 + l.seed) +
        0.05 * Math.sin(elapsedSec * 17.1 + l.seed * 1.9) +
        0.03 * Math.cos(elapsedSec * 29.4 + l.seed * 0.7);
      l.light.intensity = l.baseIntensity * flicker;
    }
  }

  dispose() {
    if (this._envRT) {
      this._envRT.dispose();
    }
    this.skyDome.geometry.dispose();
    this.skyDome.material.dispose();
    this.moonDisc.geometry.dispose();
    this.moonDisc.material.dispose();
  }
}
