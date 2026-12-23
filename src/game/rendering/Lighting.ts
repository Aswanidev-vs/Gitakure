import * as THREE from 'three';
import type { AtmosphereSample } from './AtmosphereClock';

// One main directional (sun) light + hemisphere ambient, per spec §18, plus a
// one-time static PMREM environment (below). This is deliberately NOT the old
// RoomEnvironment studio fill, which rode on top of the hemisphere term and
// flattened the toon bands: the capture here is a tiny warm-cool gradient sky
// applied at low intensity, and three only feeds scene.environment to
// Standard/Lambert/Phong materials, so MeshToon shading is untouched while
// the terrain's MeshStandardMaterial picks up a whisper of ambient IBL.

/** Half-width of the orthographic shadow frustum, in metres. */
const SHADOW_HALF_EXTENT = 24;
/** Re-fit and re-render the shadow map once the player strays this far. */
const SHADOW_MOVE_THRESHOLD = 2;
/** ...or once the sun has swung this far (radians, ~0.6°). */
const SHADOW_ANGLE_THRESHOLD = 0.01;
const SUN_DISTANCE = 45;
const FILL_DISTANCE = 44;
const WORLD_UP = new THREE.Vector3(0, 1, 0);
const FILL_DIR = new THREE.Vector3(-18, 22, 34).normalize();
/** Scene.environmentIntensity for the static gradient PMREM (subtle by design). */
const ENV_INTENSITY = 0.35;

/**
 * Tiny warm-cool gradient environment scene for a one-time PMREM capture:
 * periwinkle overhead, peach-gold horizon, warm earth below, plus one bright
 * warm glow ball toward the sun side so rough standard materials get a hint
 * of directional warmth. Captured once at construction; no per-frame cost.
 */
function createGradientEnvScene(): THREE.Scene {
  const envScene = new THREE.Scene();
  const top = new THREE.Color(0x5f8fd0);
  const horizon = new THREE.Color(0xffbf85);
  const ground = new THREE.Color(0x77684c);
  const scratch = new THREE.Color();

  const domeGeo = new THREE.SphereGeometry(50, 32, 16);
  const pos = domeGeo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 50;
    if (y >= 0) scratch.copy(horizon).lerp(top, Math.pow(y, 0.55));
    else scratch.copy(horizon).lerp(ground, Math.pow(-y, 0.7));
    colors[i * 3] = scratch.r;
    colors[i * 3 + 1] = scratch.g;
    colors[i * 3 + 2] = scratch.b;
  }
  domeGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const dome = new THREE.Mesh(
    domeGeo,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.BackSide,
      toneMapped: false,
      fog: false,
    }),
  );
  envScene.add(dome);

  const glowMat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
  glowMat.color.setRGB(2.0, 1.25, 0.6);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(7, 16, 12), glowMat);
  glow.position.set(30, 13, 16);
  envScene.add(glow);
  return envScene;
}

export class Lighting {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly fill: THREE.DirectionalLight;
  private readonly scene: THREE.Scene;
  private readonly target: THREE.Object3D;
  private follow: THREE.Object3D | null = null;
  private readonly renderer: THREE.WebGLRenderer | null;
  /** PMREM capture backing scene.environment; disposed in dispose(). */
  private envTarget: THREE.WebGLCubeRenderTarget | null = null;
  private readonly lightDir = new THREE.Vector3();
  private readonly basisX = new THREE.Vector3();
  private readonly basisY = new THREE.Vector3();
  /** Snapped look-at point the shadow frustum is currently fitted to. */
  private readonly anchor = new THREE.Vector3();
  private readonly lastFollow = new THREE.Vector3();
  private readonly lastDir = new THREE.Vector3();
  private readonly sunDirScratch = new THREE.Vector3();
  private hasShadowAnchor = false;
  private texelSize = (SHADOW_HALF_EXTENT * 2) / 2048;

  constructor(scene: THREE.Scene, renderer?: THREE.WebGLRenderer, shadowMapSize = 2048) {
    this.scene = scene;
    this.renderer = renderer ?? null;
    this.installStaticEnvironment(scene);

    this.hemi = new THREE.HemisphereLight(0x8faadc, 0x5e5240, 0.9);
    scene.add(this.hemi);

    this.sun = new THREE.DirectionalLight(0xffcc88, 2.6);
    this.target = new THREE.Object3D();
    scene.add(this.target);
    this.sun.target = this.target;

    // Camera-side bounce light: keeps facades readable when the low sun is
    // behind the village. No shadows, so it is cheap and purely painterly.
    this.fill = new THREE.DirectionalLight(0xffd2ae, 0.55);
    this.fill.target = this.target;
    this.fill.castShadow = false;
    scene.add(this.fill);

    this.sun.castShadow = true;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 120;
    this.sun.shadow.camera.left = -SHADOW_HALF_EXTENT;
    this.sun.shadow.camera.right = SHADOW_HALF_EXTENT;
    this.sun.shadow.camera.top = SHADOW_HALF_EXTENT;
    this.sun.shadow.camera.bottom = -SHADOW_HALF_EXTENT;
    // Soft long shadows: bias/normalBias tuned for the flat-shaded low-poly
    // surfaces, radius 3 for feathered PCF edges (see Renderer.ts for why
    // PCFShadowMap is the soft path in current Three).
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.02;
    this.sun.shadow.radius = 3;
    this.setShadowMapSize(shadowMapSize);
    scene.add(this.sun);
  }

  /**
   * Generate the static gradient PMREM once and pin it to the scene at low
   * intensity. The generator and the temp capture scene are disposed
   * immediately; only the capture render target lives on (until dispose()).
   */
  private installStaticEnvironment(scene: THREE.Scene): void {
    if (!this.renderer) return;
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = createGradientEnvScene();
    try {
      const rt = pmrem.fromScene(envScene, 0.03, 1, 100);
      this.envTarget = rt;
      scene.environment = rt.texture;
      scene.environmentIntensity = ENV_INTENSITY;
    } finally {
      pmrem.dispose();
      envScene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (obj.material as THREE.Material).dispose();
        }
      });
    }
  }

  setShadows(enabled: boolean): void {
    this.sun.castShadow = enabled;
    if (enabled && this.renderer) this.renderer.shadowMap.needsUpdate = true;
  }

  /** Shadow map resolution; low-end presets take 1024. */
  setShadowMapSize(size: number): void {
    if (this.sun.shadow.mapSize.x === size) return;
    this.sun.shadow.mapSize.set(size, size);
    this.texelSize = (SHADOW_HALF_EXTENT * 2) / size;
    // three keeps the old target until it is released, so changing the size
    // without dropping the map would leave the stale resolution bound.
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
  }

  /**
   * Apply one sampled atmosphere state. Palette and direction come from the
   * shared AtmosphereClock, so light and sky can never disagree again.
   */
  applyAtmosphere(at: AtmosphereSample): void {
    const dir = this.sunDirScratch.copy(at.sunDir);
    // Never let the key light drop far below the horizon, or it would light
    // upward-facing surfaces from underneath at night.
    if (dir.y < -0.2) dir.setY(-0.2).normalize();
    this.lightDir.copy(dir);
    // Offsets are measured from the shadow anchor, not the world origin: a
    // world-fixed position pointed the sun away from the village as soon as the
    // player walked off-centre.
    this.sun.position.copy(this.anchor).addScaledVector(dir, SUN_DISTANCE);
    this.fill.position.copy(this.anchor).addScaledVector(FILL_DIR, FILL_DISTANCE);

    this.sun.color.copy(at.sunColor);
    this.sun.intensity = at.sunIntensity;
    this.hemi.color.copy(at.hemiColor);
    this.hemi.groundColor.copy(at.hemiGround);
    this.hemi.intensity = at.hemiIntensity;
    // Camera-side fill borrows a little of the key light's hue so facades and
    // the character's back pick up a warm golden rim without a second sun.
    this.fill.color.copy(at.fillColor).lerp(at.sunColor, 0.16);
    this.fill.intensity = at.fillIntensity;
  }

  /**
   * The player the shadow frustum follows. Only the position is read: the light
   * aims at its own snapped anchor so the frustum can stay on a texel grid.
   */
  setFollowTarget(target: THREE.Object3D): void {
    this.follow = target;
  }

  /**
   * Re-fit the shadow frustum and request a shadow re-render when the follow
   * target or the sun direction has actually moved. Cheap enough for the tick
   * rate: it only does vector math unless an update is due.
   */
  updateShadow(): void {
    const follow = this.follow;
    if (!follow) return;

    const dir = this.lightDir;
    const basisX = this.basisX.copy(WORLD_UP).cross(dir);
    if (basisX.lengthSq() < 1e-6) basisX.set(1, 0, 0);
    basisX.normalize();
    const basisY = this.basisY.copy(dir).cross(basisX);

    const p = follow.position;
    // Round the anchor to whole shadow texels in light space. Without this the
    // 2 cm texel grid slides under stationary geometry and the map crawls.
    const alongX = p.dot(basisX);
    const alongY = p.dot(basisY);
    const snapX = Math.round(alongX / this.texelSize) * this.texelSize;
    const snapY = Math.round(alongY / this.texelSize) * this.texelSize;

    const moved =
      !this.hasShadowAnchor ||
      p.distanceToSquared(this.lastFollow) > SHADOW_MOVE_THRESHOLD * SHADOW_MOVE_THRESHOLD;
    const turned = !this.hasShadowAnchor || this.lastDir.angleTo(dir) > SHADOW_ANGLE_THRESHOLD;
    if (!moved && !turned) return;

    this.anchor
      .copy(p)
      .addScaledVector(basisX, snapX - alongX)
      .addScaledVector(basisY, snapY - alongY);
    this.target.position.copy(this.anchor);
    this.sun.position.copy(this.anchor).addScaledVector(dir, SUN_DISTANCE);
    this.fill.position.copy(this.anchor).addScaledVector(FILL_DIR, FILL_DISTANCE);
    this.lastFollow.copy(p);
    this.lastDir.copy(dir);
    this.hasShadowAnchor = true;
    if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
  }

  dispose(): void {
    if (this.envTarget) {
      if (this.scene.environment === this.envTarget.texture) this.scene.environment = null;
      this.envTarget.dispose();
      this.envTarget = null;
    }
    this.sun.removeFromParent();
    this.fill.removeFromParent();
    this.hemi.removeFromParent();
    this.target.removeFromParent();
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }
}
