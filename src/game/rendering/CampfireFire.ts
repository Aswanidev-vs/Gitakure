import * as THREE from 'three';

/**
 * Cinematic campfire fire effect using a billboarded flame shader.
 * Based on the threejsresources.com fire/smoke guide.
 * Uses additive blending, rising noise, and a flickering point light.
 */
export class CampfireFire {
  readonly group = new THREE.Group();
  private readonly flameMaterial: THREE.ShaderMaterial;
  private readonly sparks: THREE.Points;
  private readonly light: THREE.PointLight;
  private elapsed = 0;

  constructor() {
    this.group.name = 'campfire-fire';

    // Flame shader uniforms
    const uTime = { value: 0 };

    // Flame material (billboarded plane with rising noise)
    this.flameMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime, uSeed: { value: Math.random() * 10 } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec2 scale = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
          mv.xy += position.xy * scale;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform float uTime, uSeed;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1) * 0.3 + noise(p * 4.3) * 0.15; }
        void main() {
          vec2 uv = vUv;
          float x = uv.x * 2.0 - 1.0;
          float n = fbm(vec2(x * 2.2 + uSeed, uv.y * 2.4 - uTime * 1.5));
          n = mix(n, fbm(vec2(x * 4.5 - uSeed, uv.y * 4.0 - uTime * 2.6)), 0.4);
          x += (n - 0.5) * 0.7 * uv.y;
          float width = mix(0.62, 0.08, pow(uv.y, 0.8));
          float shape = 1.0 - smoothstep(0.0, width + 0.15, abs(x));
          shape *= smoothstep(0.0, 0.12, uv.y) * smoothstep(1.0, 0.55, uv.y);
          float heat = clamp(shape * 1.5 - n * (0.35 + uv.y * 1.7), 0.0, 1.0);
          if (heat < 0.01) discard;
          vec3 color = mix(vec3(0.55, 0.05, 0.01), vec3(1.0, 0.38, 0.05), smoothstep(0.0, 0.35, heat));
          color = mix(color, vec3(1.0, 0.85, 0.45), smoothstep(0.35, 0.85, heat));
          gl_FragColor = vec4(color * smoothstep(0.0, 0.25, heat), 1.0);
        }`,
    });

    // Flame planes
    for (const [x, z, w, h, seed] of [[0, 0, 1.2, 1.8, 0], [-0.15, 0.08, 0.9, 1.3, 7], [0.18, 0.1, 0.85, 1.2, 13]] as const) {
      const flame = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), this.flameMaterial);
      flame.position.set(x, 0.05, z);
      flame.scale.set(w, h, 1);
      flame.material = this.flameMaterial.clone();
      (flame.material as THREE.ShaderMaterial).uniforms.uSeed.value = seed;
      this.group.add(flame);
    }

    // Sparks
    const COUNT = 80;
    const seeds = new Float32Array(COUNT * 4);
    for (let i = 0; i < COUNT * 4; i++) seeds[i] = Math.random();
    this.sparks = new THREE.Points(
      new THREE.BufferGeometry()
        .setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3))
        .setAttribute('seed', new THREE.BufferAttribute(seeds, 4)),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
        vertexShader: /* glsl */ `
          attribute vec4 seed;
          uniform float uTime, uScale;
          varying float vAge;
          void main() {
            float age = fract(uTime * (0.25 + seed.x * 0.35) + seed.y);
            vAge = age;
            vec3 p = vec3((seed.z - 0.5) * 0.5, 0.15, (seed.w - 0.5) * 0.5);
            p.y += age * (1.2 + seed.x * 1.2);
            p.x += (seed.z - 0.5) * age * 1.2 + sin(age * 9.0 + seed.y * 40.0) * 0.08;
            p.z += (seed.w - 0.5) * age * 1.2;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = (0.015 + seed.w * 0.02) * (1.0 - age) * uScale / -mv.z;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying float vAge;
          void main() {
            float d = length(gl_PointCoord - 0.5);
            float glow = smoothstep(0.5, 0.0, d) * (1.0 - vAge);
            gl_FragColor = vec4(mix(vec3(1.0, 0.75, 0.3), vec3(1.0, 0.2, 0.05), vAge) * glow * 1.6, 1.0);
          }`,
      }),
    );
    this.sparks.frustumCulled = false;
    this.group.add(this.sparks);

    // Flickering light
    this.light = new THREE.PointLight(0xff8a3c, 2, 6);
    this.light.position.set(0, 0.8, 0);
    this.group.add(this.light);

    this.group.position.set(0, 0, 0);
  }

  setPosition(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z);
  }

  update(dt: number): void {
    this.elapsed += dt;
    this.flameMaterial.uniforms.uTime.value = this.elapsed;
    (this.sparks.material as THREE.ShaderMaterial).uniforms.uTime.value = this.elapsed;
    // Flicker
    this.light.intensity = 1.5 + Math.sin(this.elapsed * 11) * 0.3 + Math.sin(this.elapsed * 17.3) * 0.3 + Math.sin(this.elapsed * 5.1) * 0.4;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry?.dispose();
      if (o instanceof THREE.Points) o.geometry?.dispose();
    });
    this.group.clear();
  }
}
