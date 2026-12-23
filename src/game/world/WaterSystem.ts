import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// Painterly golden-hour water shared by the Kerala backwater river and the
// Japanese village creek: a turquoise-to-deep-teal gradient, warm sun-lit
// shallows, animated caustics and flowing current streaks, a soft twin bank
// foam line, a golden sun path and sparkling glints driven by uSunDir, plus an
// optional planar reflection rendered with Three's Reflector addon (high preset
// only; medium/low use the shader's live-sky fallback).
//
// The sky-facing uniforms follow the same clock as the dome, so the water
// never disagrees with the horizon behind it. All colour uniforms are
// THREE.Color values, i.e. linear working space, matching the linear output
// the renderer tone-maps and converts to sRGB in OutputPass.
//
// Reflection pipeline: a Reflector mesh (custom no-op shader, colorWrite and
// depthWrite off) lives just below the water surface as a child of the water
// mesh. During the opaque pass its onBeforeRender renders the scene into a
// small HalfFloat target from the mirrored camera; the water shader then
// samples that target through the Reflector's live textureMatrix, waving the
// projection with the ripple normal. The reflector object itself draws nothing
// and is hidden unless planar reflections are enabled (high preset) via
// setReflectionEnabled(false). The target edge defaults to 256 px and can be
// resized via setReflectionResolution without touching the water shader cost.

const MAX_RIPPLES = 24;
/** Default planar reflection render-target edge in pixels (kept tiny for iGPUs). */
const REFLECTION_SIZE = 256;
/** Accepted reflection target edge range for setReflectionResolution. */
const REFLECTION_SIZE_MIN = 64;
const REFLECTION_SIZE_MAX = 1024;
/** Vertical gap between the animated water plane and the mirror plane. */
const REFLECTION_PLANE_OFFSET = 0.05;
/**
 * Depth of an in-flight reflection render. While one water body renders its
 * mirror pass, nested reflector passes are skipped and the owning water mesh is
 * hidden so the target texture is never bound while it is being rendered to.
 */
let reflectionPassDepth = 0;

// Reflector only needs the three uniforms it rewrites; the shader itself is a
// clipped no-op so the mirror pass never draws over the real water surface.
const WATER_REFLECTOR_PASS_SHADER = {
  name: 'WaterReflectorPass',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
  },
  vertexShader: /* glsl */ `
    void main() {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    void main() {
      gl_FragColor = vec4(0.0);
    }
  `,
};

const vertexShader = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying vec4 vReflectUv;
  uniform float uTime;
  uniform float uMeanderFreq;
  uniform float uMeanderAmp;
  uniform mat4 uReflectionMatrix;
  void main() {
    vUv = uv;
    vec3 pos = position;
    // Gentle multi-wave vertical bob across both axes.
    pos.y += sin(pos.x * 0.45 + uTime * 1.1) * 0.035
           + sin(pos.z * 0.35 - uTime * 1.4) * 0.04;
    vec4 world = modelMatrix * vec4(pos, 1.0);
    world.x += sin(world.z * uMeanderFreq) * uMeanderAmp;
    vWorldPos = world.xyz;

    // Reflection projection uses the un-bobbed, meandered surface position so
    // it lines up with the flat Reflector mirror plane below the waves.
    vec4 flatWorld = modelMatrix * vec4(position, 1.0);
    flatWorld.x += sin(flatWorld.z * uMeanderFreq) * uMeanderAmp;
    vReflectUv = uReflectionMatrix * flatWorld;

    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;
  varying vec4 vReflectUv;
  uniform float uTime;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunDir;
  uniform vec3 uShallowColor;
  uniform vec3 uDeepColor;
  uniform vec3 uSheenColor;
  uniform float uOpacity;
  uniform float uReflectionStrength;
  uniform float uReflectionEnabled;
  uniform sampler2D tReflection;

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
  float fbm2d(vec2 p) {
    return noise(p) * 0.6 + noise(p * 2.13 + 7.1) * 0.4;
  }

  // Stylized Ghibli water caustics: domain-warped interference ridges.
  float caustic(vec2 p, float t) {
    float w = sin(p.y * 1.8 + t * 0.7) * 0.55;
    float c1 = sin(p.x * 3.1 + w + t * 1.15 + sin(p.y * 2.4 - t * 0.9));
    float c2 = cos(p.y * 3.4 - t * 1.05 + cos(p.x * 2.1 + w * 0.6 + t * 0.8));
    float c3 = sin((p.x + p.y) * 2.2 - t * 0.6 + w);
    float ridge = abs(c1 * c2) * 0.75 + abs(c3) * 0.25;
    return smoothstep(0.58, 0.96, ridge);
  }

  void main() {
    vec2 uv = vWorldPos.xz * 0.22;
    float edgeDist = abs(vUv.x - 0.5) * 2.0; // 0 center .. 1 banks
    vec3 viewDir = normalize(cameraPosition - vWorldPos);

    // Three flowing ripple layers drifting downstream (+Z).
    float n1 = noise(uv * vec2(1.6, 0.85) + vec2(uTime * 0.14, -uTime * 0.55));
    float n2 = noise(uv * vec2(2.6, 1.25) + vec2(-uTime * 0.18, -uTime * 0.42));
    float n3 = noise(uv * vec2(5.0, 2.9) + vec2(uTime * 0.20, -uTime * 0.90));
    vec3 normal = normalize(vec3(
      (n1 - 0.5) * 0.50 + (n2 - 0.5) * 0.30 + (n3 - 0.5) * 0.16,
      1.0,
      (n2 - 0.5) * 0.46 - (n1 - 0.5) * 0.26 + (n3 - 0.5) * 0.18
    ));

    // Painterly turquoise shallows stepping down into the deep channel. Under
    // dim or monsoon light the shallow state pulls toward the deep channel so
    // the body still reads as one colour in two states.
    float horizonLum = dot(uHorizonColor, vec3(0.2126, 0.7152, 0.0722));
    float sunLum = dot(uSunColor, vec3(0.2126, 0.7152, 0.0722));
    float daylight = smoothstep(0.05, 0.52, horizonLum) * smoothstep(0.30, 0.85, sunLum);
    vec3 bankCol = mix(uDeepColor, uShallowColor, daylight);
    float depthFactor = 1.0 - smoothstep(0.15, 0.92, edgeDist);
    float depthMix = clamp(
      depthFactor * 0.78 + (n1 - 0.5) * 0.22 + (fbm2d(uv * 0.7 + vec2(0.0, uTime * 0.05)) - 0.5) * 0.2,
      0.0,
      1.0
    );
    vec3 waterBase = mix(bankCol, uDeepColor, depthMix);

    // Sunlit turquoise glow hugging the shallows.
    float shallowGlow = (1.0 - smoothstep(0.55, 1.0, edgeDist)) * (0.6 + 0.4 * n2);
    waterBase += uShallowColor * shallowGlow * 0.06 * daylight;

    // Visible flowing current streaks sliding downstream (+Z).
    float streakField = noise(vec2(
      vWorldPos.x * 0.55 + sin(vWorldPos.z * 0.18 + uTime * 0.2) * 0.8,
      vWorldPos.z * 0.13 + uTime * 0.42
    ));
    float streakFine = noise(vec2(vWorldPos.x * 1.4, vWorldPos.z * 0.32 + uTime * 0.75));
    float streak = smoothstep(0.58, 0.9, streakField) * smoothstep(0.35, 0.8, streakFine);
    waterBase += mix(uSheenColor, uSunColor, 0.25) * streak * 0.12 * (0.5 + 0.5 * daylight);

    // Stronger painterly caustics, strongest in the shallower water.
    float caust = caustic(vWorldPos.xz * 0.62 + vec2(0.0, uTime * 0.05), uTime);
    float caust2 = caustic(vWorldPos.xz * 0.95 + vec2(3.7, -uTime * 0.08), uTime * 1.15);
    waterBase += uSheenColor * (caust * 0.11 + caust2 * 0.06) * (1.0 - depthFactor * 0.4);

    // Fresnel-weighted planar scene reflection (or live-sky fallback when the
    // reflection pass is disabled on low quality).
    float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);
    vec3 col = waterBase;
    if (uReflectionEnabled > 0.5) {
      float w = max(vReflectUv.w, 0.0001);
      vec2 ruv = vReflectUv.xy / w + normal.xz * 0.045 + vec2(n2 - 0.5, 0.0) * 0.012;
      ruv = clamp(ruv, vec2(0.003), vec2(0.997));
      vec3 sampled = texture2D(tReflection, ruv).rgb;
      vec3 reflCol = mix(sampled, uHorizonColor, 0.08) * 0.94;
      // Fresnel-weighted so the turquoise body stays visible when looking
      // down steeply, while grazing views pick up the sky, treeline and lanterns.
      float planarMix = clamp((0.14 + fresnel * 0.85) * uReflectionStrength, 0.0, 0.55);
      col = mix(waterBase, reflCol + reflCol * 0.06, planarMix);
    } else {
      // Live-sky fallback (medium/low, and high when planar reflection is off):
      // a muted horizon sheen blended with the deep channel and a darker
      // bank/foliage band near the edges. Without the bank band the bright
      // golden-hour horizon washed the whole river out to near-white.
      float skyMix = clamp(0.02 + fresnel * 0.34, 0.0, 0.36);
      vec3 skyRefl = mix(uHorizonColor * 0.62, uDeepColor * 0.95, 0.22 + edgeDist * 0.28);
      skyRefl = mix(skyRefl, uDeepColor * 0.72, smoothstep(0.55, 0.95, edgeDist) * 0.45);
      col = mix(waterBase, skyRefl, skyMix);
    }

    // Slow sheen band drifting diagonally along the channel.
    float stripWave = vWorldPos.x * 0.24 + sin(vWorldPos.z * 0.09 + uTime * 0.10) * 0.9 - uTime * 0.12;
    float strip = smoothstep(0.62, 1.0, sin(stripWave) * 0.5 + 0.5);
    float sheen = strip * (0.55 + 0.45 * smoothstep(0.35, 0.8, n2));
    float sunUp = clamp(uSunDir.y * 1.6 + 0.35, 0.15, 1.0);
    col += mix(uSheenColor, uSunColor, 0.2) * sheen * 0.10 * sunUp;

    // Warm golden sun path + sparkling glints driven by the live sun direction.
    vec3 sunDirN = normalize(uSunDir);
    vec3 reflRay = reflect(-viewDir, normal);
    float sunSpec = max(dot(reflRay, sunDirN), 0.0);
    float glintMask = smoothstep(0.42, 0.82, n3 * 0.55 + n2 * 0.55);
    float glints = (pow(sunSpec, 46.0) * 0.55 * (0.4 + 0.6 * glintMask) + pow(sunSpec, 180.0) * 0.9) * sunUp;
    col += uSunColor * glints * (0.45 + 0.55 * daylight);
    float sunPath = pow(sunSpec, 5.0) * 0.16 * sunUp * daylight;
    col += mix(uSunColor, vec3(1.0, 0.74, 0.40), 0.4) * sunPath;

    // Soft twin-line shoreline foam hugging the banks.
    float foamNoise = noise(vWorldPos.xz * 1.4 + vec2(0.0, -uTime * 0.5));
    float foamDetail = noise(vWorldPos.xz * 3.2 + vec2(uTime * 0.22, -uTime * 0.85));
    float foamEdge = edgeDist + (foamNoise - 0.5) * 0.12 + (foamDetail - 0.5) * 0.05;
    float foam = smoothstep(0.82, 0.985, foamEdge) * (0.62 + 0.38 * smoothstep(0.3, 0.75, foamDetail));
    float innerFoam =
      smoothstep(0.76, 0.80, foamEdge) *
      (1.0 - smoothstep(0.80, 0.86, foamEdge)) *
      smoothstep(0.55, 0.85, foamNoise) *
      0.35;
    vec3 foamCol = mix(uSheenColor, vec3(1.0, 0.98, 0.94), 0.66);
    col = mix(col, foamCol, clamp(foam * 0.34 + innerFoam, 0.0, 0.55));

    float alpha = clamp(uOpacity + fresnel * 0.06 + foam * 0.10 - (1.0 - depthFactor) * 0.02, 0.80, 0.97);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class WaterSystem {
  readonly mesh: THREE.Mesh;
  /** Ripple rings live here so they inherit the water body's transform. */
  readonly group = new THREE.Group();
  private material: THREE.ShaderMaterial;
  private readonly rings: Array<{ mesh: THREE.Mesh; age: number; life: number }> = [];
  private reflector: Reflector | null = null;
  private reflectionOn = true;
  private reflectionSize = REFLECTION_SIZE;
  private readonly inverseReflectorWorld = new THREE.Matrix4();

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
        // Painterly turquoise backwater: sunlit shallows, deep teal channel and
        // a pale aqua sheen. THREE.Color converts sRGB hex to linear working
        // space, matching the linear output the composer tone-maps once.
        uShallowColor: { value: new THREE.Color(0x3a9a98) },
        uDeepColor: { value: new THREE.Color(0x1f5a6a) },
        uSheenColor: { value: new THREE.Color(0x9adbd0) },
        uOpacity: { value: 0.9 },
        uReflectionStrength: { value: 0.48 },
        uReflectionEnabled: { value: 1 },
        uReflectionMatrix: { value: new THREE.Matrix4() },
        tReflection: { value: null },
      },
    });

    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.position.y = y;
    this.mesh.name = 'water';
    this.group.name = 'water-ripples';

    this.attachReflector();
  }

  /**
   * Build the default-size Reflector pass beneath the water surface. Failure
   * is non-fatal (headless or restricted contexts simply fall back to the
   * live-sky reflection in the water shader).
   */
  private attachReflector(): void {
    try {
      const reflector = new Reflector(new THREE.PlaneGeometry(1, 1), {
        textureWidth: this.reflectionSize,
        textureHeight: this.reflectionSize,
        clipBias: 0.003,
        multisample: 0,
        color: 0xffffff,
        shader: WATER_REFLECTOR_PASS_SHADER,
      });
      this.bindReflector(reflector);
    } catch {
      this.reflector = null;
      this.material.uniforms.uReflectionEnabled!.value = 0;
    }
  }

  /**
   * Wire a freshly built Reflector into the water mesh: no-op pass material,
   * live target texture uniform, enabled state, and the feedback-loop guard.
   * Shared by construction and by resolution changes so the two paths can
   * never drift apart.
   */
  private bindReflector(reflector: Reflector): void {
    reflector.name = 'water-reflection-pass';
    // Reflector expects geometry in XY with local normal +Z; lay it flat so
    // the mirror plane normal points up (+Y), just under the water surface.
    reflector.rotation.x = -Math.PI / 2;
    reflector.position.y = -REFLECTION_PLANE_OFFSET;
    reflector.frustumCulled = false;
    reflector.renderOrder = -10;
    const passMaterial = reflector.material as THREE.ShaderMaterial;
    passMaterial.colorWrite = false;
    passMaterial.depthWrite = false;
    passMaterial.depthTest = false;
    passMaterial.toneMapped = false;
    this.mesh.add(reflector);
    this.reflector = reflector;
    this.material.uniforms.tReflection!.value = reflector.getRenderTarget().texture;
    this.material.uniforms.uReflectionEnabled!.value = this.reflectionOn ? 1 : 0;
    reflector.visible = this.reflectionOn;
    // The Reflector refreshes its textureMatrix during the opaque pass; just
    // before the transparent water draws, fold that matrix into water world
    // space so the projection matches the meandered surface exactly.
    this.mesh.onBeforeRender = () => this.syncReflectionMatrix();

    // Guard the nested scene render: hide this water mesh (its shader samples
    // the very target being rendered, which WebGL flags as a feedback loop
    // even for culled back faces) and skip any other reflector pass that the
    // mirrored camera happens to trigger until this one finishes.
    const renderPass = reflector.onBeforeRender as (
      renderer: THREE.WebGLRenderer,
      scene: THREE.Scene,
      camera: THREE.Camera,
    ) => void;
    reflector.onBeforeRender = (renderer, scene, camera) => {
      if (reflectionPassDepth > 0) return;
      const wasVisible = this.mesh.visible;
      this.mesh.visible = false;
      reflectionPassDepth++;
      try {
        // Reflector's pass uses `this` for getReflectionCamera, so bind it.
        renderPass.call(reflector, renderer, scene, camera);
      } finally {
        reflectionPassDepth--;
        this.mesh.visible = wasVisible;
      }
    };
  }

  private syncReflectionMatrix(): void {
    const reflector = this.reflector;
    if (!reflector || !this.reflectionOn) return;
    const src = reflector.material as THREE.ShaderMaterial;
    const textureMatrix = src.uniforms.textureMatrix?.value as THREE.Matrix4 | undefined;
    if (!textureMatrix) return;
    reflector.updateWorldMatrix(true, false);
    this.inverseReflectorWorld.copy(reflector.matrixWorld).invert();
    (this.material.uniforms.uReflectionMatrix!.value as THREE.Matrix4)
      .copy(textureMatrix)
      .multiply(this.inverseReflectorWorld);
  }

  /**
   * Toggle the planar reflection pass (quality gate). Disabled keeps the water
   * look intact using the live-sky fallback with no extra scene render.
   */
  setReflectionEnabled(enabled: boolean): void {
    this.reflectionOn = enabled;
    this.material.uniforms.uReflectionEnabled!.value = enabled && this.reflector ? 1 : 0;
    if (this.reflector) this.reflector.visible = enabled;
  }

  get reflectionEnabled(): boolean {
    return this.reflectionOn;
  }

  /** Current planar reflection target edge in pixels (256 unless lowered). */
  get reflectionResolution(): number {
    return this.reflectionSize;
  }

  /**
   * Resize the planar reflection target (e.g. 128 px for a cheaper reflection,
   * 256 px on high quality). The Reflector is rebuilt at the new size reusing its
   * dummy geometry: the replacement is created first, then the old target
   * and pass material are disposed and the new reflector takes their place
   * in the mesh and in the `tReflection` uniform — all synchronously, so no
   * render can observe the swap or sample a disposed/feedback target. A
   * creation failure keeps the old reflector untouched. Non-finite sizes
   * are ignored; finite sizes clamp to [64, 1024].
   */
  setReflectionResolution(size: number): void {
    const next = Math.floor(size);
    if (!Number.isFinite(next)) return;
    const clamped = Math.max(REFLECTION_SIZE_MIN, Math.min(REFLECTION_SIZE_MAX, next));
    if (clamped === this.reflectionSize) return;
    this.reflectionSize = clamped;
    const old = this.reflector;
    if (!old) return;
    let created: Reflector;
    try {
      created = new Reflector(old.geometry, {
        textureWidth: clamped,
        textureHeight: clamped,
        clipBias: 0.003,
        multisample: 0,
        color: 0xffffff,
        shader: WATER_REFLECTOR_PASS_SHADER,
      });
    } catch {
      return;
    }
    old.removeFromParent();
    // Reflector.dispose frees the render target and the pass material; the
    // shared dummy geometry deliberately survives for the replacement (and
    // is disposed once by dispose()).
    old.dispose();
    this.bindReflector(created);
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
    this.mesh.onBeforeRender = () => {};
    if (this.reflector) {
      this.reflector.removeFromParent();
      this.reflector.geometry.dispose();
      this.reflector.dispose();
      this.reflector = null;
    }
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
