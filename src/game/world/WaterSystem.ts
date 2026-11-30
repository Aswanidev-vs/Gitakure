import * as THREE from 'three';

// Stylized Ghibli river/creek water shader: multi-layered cellular caustics,
// turquoise-to-emerald depth gradient, flowing current streaks, sunlit specular
// sparkles, and organic bank foam. Follows terrain meander curves via uniforms.

const vertexShader = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uMeanderFreq;
  uniform float uMeanderAmp;
  void main() {
    vUv = uv;
    vec3 pos = position;
    // Gentle multi-wave vertical bob across both axes.
    pos.y += sin(pos.x * 0.45 + uTime * 1.1) * 0.035
           + sin(pos.z * 0.35 - uTime * 1.4) * 0.04;
    vec4 world = modelMatrix * vec4(pos, 1.0);
    world.x += sin(world.z * uMeanderFreq) * uMeanderAmp;
    vWorldPos = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;
  uniform float uTime;
  uniform vec3 uHorizonColor;
  uniform float uOpacity;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  // Stylized Ghibli water caustics interference pattern
  float caustic(vec2 p, float t) {
    float c1 = sin(p.x * 3.1 + t * 1.2 + sin(p.y * 2.4 - t * 0.9));
    float c2 = cos(p.y * 3.4 - t * 1.1 + cos(p.x * 2.1 + t * 0.8));
    return smoothstep(0.65, 0.98, abs(c1 * c2));
  }

  void main() {
    vec2 uv = vWorldPos.xz * 0.22;
    float edgeDist = abs(vUv.x - 0.5) * 2.0; // 0 center .. 1 banks

    // Two flowing ripple layers moving downstream (+Z)
    float n1 = noise(uv * vec2(1.6, 0.85) + vec2(uTime * 0.14, -uTime * 0.55));
    float n2 = noise(uv * vec2(2.6, 1.25) + vec2(-uTime * 0.18, -uTime * 0.42));
    vec3 normal = normalize(vec3(
      (n1 - 0.5) * 0.42 + (n2 - 0.5) * 0.24,
      1.0,
      (n2 - 0.5) * 0.42 - (n1 - 0.5) * 0.24
    ));

    // Turquoise-jade shallows transitioning into deep emerald-cerulean channel
    vec3 shallowCol = vec3(0.32, 0.69, 0.67);
    vec3 deepCol = vec3(0.09, 0.35, 0.48);
    float depthFactor = 1.0 - smoothstep(0.15, 0.92, edgeDist);
    vec3 waterBase = mix(shallowCol, deepCol, depthFactor * 0.8 + n1 * 0.15);

    // Underwater sunlight caustics stronger in clear shallows
    float caust = caustic(vWorldPos.xz * 0.55, uTime);
    waterBase += vec3(0.14, 0.24, 0.22) * caust * (1.1 - depthFactor * 0.5);

    // Grazing Fresnel reflection + golden-hour sky tint
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 2.8);
    vec3 col = mix(waterBase, uHorizonColor * 0.9, fresnel * 0.68);

    // Sunlit wave crest sparkles
    vec3 sunDir = normalize(vec3(0.5, 0.65, 0.4));
    float spec = pow(max(dot(reflect(-sunDir, normal), viewDir), 0.0), 42.0);
    col += vec3(1.0, 0.93, 0.76) * spec * 0.72;

    // Animated organic shoreline foam hugging banks
    float foamNoise = noise(vWorldPos.xz * 1.4 + vec2(0.0, -uTime * 0.5));
    float foam = smoothstep(0.84, 0.98, edgeDist + (foamNoise - 0.5) * 0.12);
    col = mix(col, vec3(0.94, 0.98, 1.0), foam * 0.58);

    float alpha = clamp(uOpacity + fresnel * 0.14 + foam * 0.18 - (1.0 - depthFactor) * 0.12, 0.58, 0.95);
    gl_FragColor = vec4(col, alpha);
  }
`;

export class WaterSystem {
  readonly mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;

  constructor(width: number, length: number, y = -0.6, meanderFreq = 0.045, meanderAmp = 7.5) {
    const geo = new THREE.PlaneGeometry(width, length, 16, 160);
    geo.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uMeanderFreq: { value: meanderFreq },
        uMeanderAmp: { value: meanderAmp },
        uHorizonColor: { value: new THREE.Color(0xffd7a8) },
        uOpacity: { value: 0.84 },
      },
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = y;
    this.mesh.name = 'water';
  }

  update(elapsed: number): void {
    this.material.uniforms.uTime!.value = elapsed;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}