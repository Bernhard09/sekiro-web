import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const AshinaGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignetteStrength: { value: 0.42 },
    uGrainAmount: { value: 0.022 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignetteStrength;
    uniform float uGrainAmount;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Subtle cool-shadow / warm-highlight split tone (linear HDR domain)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float shadowMask = 1.0 - smoothstep(0.02, 0.35, luma);
      float highMask = smoothstep(0.35, 1.25, luma);
      col += vec3(-0.008, 0.003, 0.018) * shadowMask;
      col += vec3(0.022, 0.010, -0.006) * highMask;
      col = max(col, vec3(0.0));

      // Subtle animated film grain
      float grain = (hash12(vUv * 512.0 + fract(uTime * 13.7)) - 0.5) * uGrainAmount;
      col = max(col + grain * (0.35 + 0.65 * clamp(luma, 0.0, 1.0)), vec3(0.0));

      // Smooth vignette
      vec2 centered = vUv - 0.5;
      float dist = length(centered);
      float vig = 1.0 - smoothstep(0.42, 0.92, dist) * uVignetteStrength;
      col *= vig;

      gl_FragColor = vec4(col, texel.a);
    }
  `,
};

export class GameRenderer {
  constructor({
    canvas,
    scene,
    camera,
    width = window.innerWidth,
    height = window.innerHeight,
  }) {
    this.scene = scene;
    this.camera = camera;
    this._elapsed = 0;
    this._lastDrawCalls = 0;
    this._lastTriangles = 0;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;

    const rtWidth = Math.max(1, Math.floor(width * dpr));
    const rtHeight = Math.max(1, Math.floor(height * dpr));
    this.renderTarget = new THREE.WebGLRenderTarget(rtWidth, rtHeight, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      samples: 4,
    });

    this.composer = new EffectComposer(this.renderer, this.renderTarget);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(width, height);

    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // Half-resolution HDR selective bloom
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5))),
      0.50,
      0.35,
      0.98
    );
    this.composer.addPass(this.bloomPass);

    this.gradePass = new ShaderPass(AshinaGradeShader);
    this.composer.addPass(this.gradePass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  resize(width = window.innerWidth, height = window.innerHeight) {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.bloomPass.resolution.set(
      Math.max(1, Math.floor(w * 0.5)),
      Math.max(1, Math.floor(h * 0.5))
    );
  }

  render(dt = 1 / 60) {
    this._elapsed += dt;
    this.gradePass.uniforms.uTime.value = this._elapsed;

    this.renderer.info.reset();
    this.composer.render(dt);
    this._lastDrawCalls = this.renderer.info.render.calls;
    this._lastTriangles = this.renderer.info.render.triangles;
  }

  getStats() {
    return {
      drawCalls: this._lastDrawCalls,
      triangles: this._lastTriangles,
    };
  }

  dispose() {
    this.bloomPass.dispose();
    this.renderTarget.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
