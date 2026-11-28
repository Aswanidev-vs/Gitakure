import * as THREE from 'three';

// River/canal water surface with a lightweight custom shader: gentle
// scrolling normal-based ripples, fresnel sky reflection tint, and a
// shallow-to-deep color gradient. No external deps (spec §8, §14, §18).

const vertexShader = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;
  uniform float uTime;
  void main() {
    vUv = uv;
    vec3 pos = position;
    // Gentle vertical bob to suggest flow.
    pos.y += sin(pos.x * 0.15 + uTime * 0.8) * 0.06
           + sin(pos.z * 0.2 + uTime * 1.1) * 0.05;
    vec4 world = modelMatrix * vec4(pos, 1.0);
    // Follow the same winding channel the terrain carves (TerrainSystem.ts).
    world.x += sin(world.z * 0.045) * 7.5;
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

  // Cheap hash-based normal perturbation.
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

  void main() {
    vec2 uv = vWorldPos.xz * 0.15;

    // Two counter-scrolling ripple fields form the wave normal (§8.3).
    float n1 = noise(uv * 1.3 + vec2(uTime * 0.4, uTime * 0.18));
    float n2 = noise(uv * 2.1 + vec2(uTime * -0.25, uTime * 0.12));
    vec3 normal = normalize(vec3(
      (n1 - 0.5) * 0.35 + (n2 - 0.5) * 0.2,
      1.0,
      (n2 - 0.5) * 0.35 - (n1 - 0.5) * 0.2
    ));

    // Grazing angles reflect more of the golden-hour sky.
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);

    vec3 base = vec3(0.18, 0.38, 0.44);
    vec3 col = mix(base, uHorizonColor * 0.85, fresnel * 0.65);

    // Foam and darkening where the water meets the banks (§3).
    float edgeDist = abs(vUv.x - 0.5) * 2.0;
    float foam = smoothstep(0.86, 0.99, edgeDist + sin(vWorldPos.z * 1.8 + uTime * 2.0) * 0.04);
    col = mix(col * (1.0 - 0.22 * smoothstep(0.7, 1.0, edgeDist)), vec3(0.92, 0.97, 1.0), foam * 0.4);

    gl_FragColor = vec4(col, uOpacity + fresnel * 0.18);
  }
`;

export class WaterSystem {
  readonly mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;

  constructor(width: number, length: number, y = -0.6) {
    const geo = new THREE.PlaneGeometry(width, length, 1, 96);
    geo.rotateX(-Math.PI / 2);

    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uHorizonColor: { value: new THREE.Color(0xffd7a8) },
        uOpacity: { value: 0.82 },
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