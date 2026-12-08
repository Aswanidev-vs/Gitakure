import * as THREE from 'three';
import { sunDirection } from './sunMath';

// One main directional (sun) light + hemisphere ambient, per spec §18.
// No image-based lighting on purpose: the PMREM RoomEnvironment rode on top of
// the hemisphere term as a uniform studio fill, which is what flattened the
// toon bands. Hemisphere + camera-side fill carry ambient and leave the ramp's
// shadow side its own modelling.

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

export class Lighting {
  readonly sun: THREE.DirectionalLight;
  readonly hemi: THREE.HemisphereLight;
  readonly fill: THREE.DirectionalLight;
  private readonly target: THREE.Object3D;
  private follow: THREE.Object3D | null = null;
  private readonly renderer: THREE.WebGLRenderer | null;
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
    this.renderer = renderer ?? null;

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
    // Only enough bias to kill acne on the flat-shaded low-poly surfaces; the
    // previous normalBias of 2 cm lifted contact shadows off their objects.
    this.sun.shadow.bias = -0.0002;
    this.sun.shadow.normalBias = 0.008;
    this.setShadowMapSize(shadowMapSize);
    scene.add(this.sun);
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

  /** Update sun position/color/intensity for a time-of-day fraction (0..1). */
  setTimeOfDay(t: number): void {
    // Match the sky dome: same sun direction drives light and visible disc.
    const angle = t * Math.PI * 2 - Math.PI / 2;
    const height = Math.sin(angle);
    const dir = sunDirection(t, this.sunDirScratch);
    // Never let the key light drop far below the horizon, or it would light
    // upward-facing surfaces from underneath at night.
    if (dir.y < -0.2) dir.setY(-0.2).normalize();
    this.lightDir.copy(dir);
    // Offsets are measured from the shadow anchor, not the world origin: a
    // world-fixed position pointed the sun away from the village as soon as the
    // player walked off-centre.
    this.sun.position.copy(this.anchor).addScaledVector(dir, SUN_DISTANCE);
    this.fill.position.copy(this.anchor).addScaledVector(FILL_DIR, FILL_DISTANCE);

    if (height > 0.2) {
      // Day: bright warm white sunlight + clear blue sky ambient
      this.sun.color.setHex(0xfff5dd);
      this.sun.intensity = 2.15;
      this.hemi.intensity = 0.92;
      this.hemi.color.setHex(0xc8e4ff);
      this.hemi.groundColor.setHex(0x6d8a52);
      this.fill.color.setHex(0xffe4c8);
      this.fill.intensity = 0.36;
    } else if (height > -0.05) {
      // Golden hour: warm amber key + cool lavender sky fill (§1.1, §1.3).
      this.sun.color.setHex(0xffcc88);
      this.sun.intensity = 2.6;
      this.hemi.intensity = 0.9;
      this.hemi.color.setHex(0x8faadc);
      this.hemi.groundColor.setHex(0x5e5240);
      this.fill.color.setHex(0xffdfc6);
      this.fill.intensity = 0.32;
    } else if (height > -0.2) {
      // Twilight / Dusk: deep violet ambient, lifted just enough that the
      // countryside stays navigable instead of collapsing into silhouette.
      this.sun.color.setHex(0xcc6655);
      this.sun.intensity = 0.95;
      this.hemi.intensity = 0.7;
      this.hemi.color.setHex(0x755885);
      this.hemi.groundColor.setHex(0x2a2536);
      this.fill.color.setHex(0x8a6f9a);
      this.fill.intensity = 0.4;
    } else {
      // Night: readable moonlight. Keep the blue-hour mood, but lift the
      // ground and foliage enough that the world remains navigable instead of
      // collapsing into black silhouettes.
      this.sun.color.setHex(0x9bbcff);
      this.sun.intensity = 0.72;
      this.hemi.intensity = 0.58;
      this.hemi.color.setHex(0x6079ab);
      this.hemi.groundColor.setHex(0x293b40);
      this.fill.color.setHex(0x7894c2);
      this.fill.intensity = 0.3;
    }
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
    this.sun.removeFromParent();
    this.fill.removeFromParent();
    this.hemi.removeFromParent();
    this.target.removeFromParent();
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
  }
}
