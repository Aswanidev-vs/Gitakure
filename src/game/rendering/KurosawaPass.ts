import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

export const KurosawaShader = {
  name: 'KurosawaShader',
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.08 },
    uContrast: { value: 1.35 },
    uVignette: { value: 0.55 },
    uSepia: { value: 0.12 },
  },
  vertexShader: /* glsl */ `
    // texture2D sampling and uTime animation happen in the fragment shader.
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uContrast;
    uniform float uVignette;
    uniform float uSepia;

    varying vec2 vUv;

    float kurosawaHash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      float lum = dot(base.rgb, vec3(0.299, 0.587, 0.114));
      lum = (lum - 0.5) * uContrast + 0.5;
      lum = clamp(lum, 0.0, 1.0);

      vec3 gray = vec3(lum);
      vec3 sepiaTone = vec3(lum * 1.06, lum * 0.90, lum * 0.70);
      vec3 rgb = mix(gray, sepiaTone, uSepia);

      float grain = kurosawaHash(vUv * 1024.0 + uTime) * 2.0 - 1.0;
      rgb += grain * uGrain;

      float d = distance(vUv, vec2(0.5));
      float vignette = 1.0 - smoothstep(0.35, 0.85, d) * uVignette;
      rgb *= vignette;

      gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), base.a);
    }
  `,
};

export class KurosawaPass {
  readonly pass: ShaderPass;

  constructor() {
    this.pass = new ShaderPass(KurosawaShader);
  }

  setEnabled(v: boolean): void {
    this.pass.enabled = v;
  }

  update(dt: number): void {
    this.pass.uniforms.uTime.value += dt;
  }

  setIntensity(v: number): void {
    const t = Math.min(Math.max(v, 0), 2);
    this.pass.uniforms.uGrain.value = Math.min(Math.max(0.08 * t, 0), 0.5);
    this.pass.uniforms.uContrast.value = Math.min(Math.max(1.0 + 0.35 * t, 0.5), 2.0);
    this.pass.uniforms.uVignette.value = Math.min(Math.max(0.55 * t, 0), 1.0);
  }

  dispose(): void {
    this.pass.material.dispose();
  }
}
