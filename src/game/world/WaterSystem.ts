import * as THREE from 'three';

// Stylized backwater water ("Backwater Dusk") shared by the Kerala backwater
// river and the Japanese village creek: muted teal #3E6E74 at the banks
// stepping down to the deep channel #2A5158 (shifting deeper under dim /
// monsoon light), a slow #6FA0A0 sheen strip, quiet flowing current layers,
// faint teal caustics, a thin soft bank foam line, and live ripple rings from
// bobbers, boats and rain. No planar reflection and no orbiting specular.
//
// The sky-facing uniforms follow the same clock as the dome, so the water
// never disagrees with the horizon behind it. All colour uniforms are
// THREE.Color values, i.e. linear working space, matching the linear output
// the renderer tone-maps and converts to sRGB in OutputPass.

const MAX_RIPPLES = 24;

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
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uSheenColor;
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

  // Stylized Ghibli water caustics interference pattern.
  float caustic(vec2 p, float t) {
    float c1 = sin(p.x * 3.1 + t * 1.2 + sin(p.y * 2.4 - t * 0.9));
    float c2 = cos(p.y * 3.4 - t * 1.1 + cos(p.x * 2.1 + t * 0.8));
    return smoothstep(0.65, 0.98, abs(c1 * c2));
  }

  void main() {
    vec2 uv = vWorldPos.xz * 0.22;
    float edgeDist = abs(vUv.x - 0.5) * 2.0; // 0 center .. 1 banks

    // Two flowing ripple layers moving downstream (+Z).
    float n1 = noise(uv * vec2(1.6, 0.85) + vec2(uTime * 0.14, -uTime * 0.55));
    float n2 = noise(uv * vec2(2.6, 1.25) + vec2(-uTime * 0.18, -uTime * 0.42));
    vec3 normal = normalize(vec3(
      (n1 - 0.5) * 0.42 + (n2 - 0.5) * 0.24,
      1.0,
      (n2 - 0.5) * 0.42 - (n1 - 0.5) * 0.24
    ));

    // Backwater shallows (#3E6E74) stepping into the deep channel (#2A5158).
    // Under dim or monsoon light the shallow state pulls toward the deep
    // channel so the body reads as one colour in two states.
    float horizonLum = dot(uHorizonColor, vec3(0.2126, 0.7152, 0.0722));
    float sunLum = dot(uSunColor, vec3(0.2126, 0.7152, 0.0722));
    float daylight = smoothstep(0.05, 0.52, horizonLum) * smoothstep(0.30, 0.85, sunLum);
    vec3 bankCol = mix(uDeepColor, uShallowColor, daylight);
    float depthFactor = 1.0 - smoothstep(0.15, 0.92, edgeDist);
    vec3 waterBase = mix(bankCol, uDeepColor, clamp(depthFactor * 0.8 + n1 * 0.15, 0.0, 1.0));

    // Underwater caustics calmed to a faint lighter-teal shimmer, a touch
    // stronger in the shallows.
    float caust = caustic(vWorldPos.xz * 0.55, uTime);
    waterBase += uSheenColor * caust * 0.065 * (1.0 - depthFactor * 0.45);

    // Grazing Fresnel reflection of the live sky, kept low so the water stays
    // backwater-teal at midday instead of flipping to sky-aqua.
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 2.8);
    vec3 col = mix(waterBase, uHorizonColor * 0.72, fresnel * 0.24);

    // Slow sheen strip: one broad, soft band drifting along the channel,
    // tinted by the sheen colour and the live sun hue. No sharp specular.
    float stripWave = vWorldPos.x * 0.24 + sin(vWorldPos.z * 0.09 + uTime * 0.10) * 0.9 - uTime * 0.12;
    float strip = smoothstep(0.62, 1.0, sin(stripWave) * 0.5 + 0.5);
    float sheen = strip * (0.55 + 0.45 * smoothstep(0.35, 0.8, n2));
    float sunUp = clamp(uSunDir.y * 1.6 + 0.35, 0.15, 1.0);
    vec3 sheenTint = mix(uSheenColor, uSunColor, 0.2);
    col += sheenTint * sheen * 0.22 * sunUp;

    // Thin soft shoreline foam hugging the banks, teal-white rather than pure white.
    float foamNoise = noise(vWorldPos.xz * 1.4 + vec2(0.0, -uTime * 0.5));
    float foam = smoothstep(0.86, 0.99, edgeDist + (foamNoise - 0.5) * 0.12);
    vec3 foamCol = mix(uSheenColor, vec3(1.0), 0.6);
    col = mix(col, foamCol, foam * 0.25);

    float alpha = clamp(uOpacity + fresnel * 0.08 + foam * 0.08 - (1.0 - depthFactor) * 0.06, 0.78, 0.96);
    gl_FragColor = vec4(col, alpha);
  }
`;

export class WaterSystem {
  readonly mesh: THREE.Mesh;
  /** Ripple rings live here so they inherit the water body's transform. */
  readonly group = new THREE.Group();
  private material: THREE.ShaderMaterial;
  private readonly rings: Array<{ mesh: THREE.Mesh; age: number; life: number }> = [];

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
        uSunColor: { value: new THREE.Color(0xfff3d6) },
        uSunDir: { value: new THREE.Vector3(0.5, 0.65, 0.4).normalize() },
        // Backwater Dusk palette. THREE.Color hex setters convert sRGB hex to
        // the renderer's linear working colour space, so the shader receives
        // linear values and OutputPass tone-maps / encodes them once.
        uShallowColor: { value: new THREE.Color(0x3e6e74) }, // backwater
        uDeepColor: { value: new THREE.Color(0x2a5158) }, // deep channel
        uSheenColor: { value: new THREE.Color(0x6fa0a0) }, // slow sheen strip
        uOpacity: { value: 0.9 },
      },
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = y;
    this.mesh.name = 'water';
    this.group.name = 'water-ripples';
  }

  /** Match the water to the sky it reflects. */
  setMood(horizon: THREE.Color, sun: THREE.Color, sunDir: THREE.Vector3): void {
    (this.material.uniforms.uHorizonColor!.value as THREE.Color).copy(horizon);
    (this.material.uniforms.uSunColor!.value as THREE.Color).copy(sun);
    (this.material.uniforms.uSunDir!.value as THREE.Vector3).copy(sunDir).normalize();
  }

  /**
   * Spawn an expanding ring on the surface (bobber splash, oar stroke, rain).
   * Geometry rather than a shader loop: each ring can be culled per frame and
   * the water shader stays simple enough to compile on every driver.
   */
  addRipple(x: number, z: number, strength = 1): void {
    if (this.rings.length >= MAX_RIPPLES) {
      const oldest = this.rings.shift();
      if (oldest) {
        oldest.mesh.removeFromParent();
        (oldest.mesh.material as THREE.Material).dispose();
        oldest.mesh.geometry.dispose();
      }
    }
    const geometry = new THREE.RingGeometry(0.72, 1, 20);
    geometry.rotateX(-Math.PI / 2);
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(0xdff3f2),
      transparent: true,
      opacity: 0.55 * strength,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, this.mesh.position.y + 0.03, z);
    mesh.scale.setScalar(0.4);
    this.group.add(mesh);
    this.rings.push({ mesh, age: 0, life: 2.6 });
  }

  update(elapsed: number, dt = 1 / 60): void {
    this.material.uniforms.uTime!.value = elapsed;

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i]!;
      ring.age += dt;
      const k = ring.age / ring.life;
      if (k >= 1) {
        ring.mesh.removeFromParent();
        (ring.mesh.material as THREE.Material).dispose();
        ring.mesh.geometry.dispose();
        this.rings.splice(i, 1);
        continue;
      }
      ring.mesh.scale.setScalar(0.4 + k * 2.6);
      (ring.mesh.material as THREE.MeshBasicMaterial).opacity = 0.55 * (1 - k);
    }
  }

  get rippleCount(): number {
    return this.rings.length;
  }

  dispose(): void {
    for (const ring of this.rings) {
      (ring.mesh.material as THREE.Material).dispose();
      ring.mesh.geometry.dispose();
    }
    this.rings.length = 0;
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
