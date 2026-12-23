import * as THREE from 'three';

// Forward-rendered point lights are evaluated per fragment for every lit
// material, so 25-30 lantern/fire lights across the village cost far more than
// the few nearest ones could ever add. Each procedural prop still authors its
// own PointLight (and may animate its intensity or colour); this pool hides
// those originals and drives a small constant set of real lights toward the
// nearest sources around the camera. Because the number of visible point
// lights never changes, Three's shader programs never recompile as the player
// walks from lantern to lantern.
const POOL_SIZE = 4;
/** Seconds between re-picking the nearest sources (attenuation is short, so
 *  swapping beyond ~8 m is invisible and a slow cadence avoids churn). */
const RESELECT_INTERVAL = 0.25;
/** Seconds between scans for newly spawned PointLights (cooking hearth, etc.). */
const SCAN_INTERVAL = 0.5;
const PARK_Y = -500;

interface Source {
  light: THREE.PointLight;
}

export class PointLightPool {
  private readonly root: THREE.Object3D;
  private readonly pool: THREE.PointLight[] = [];
  private readonly known = new WeakSet<THREE.PointLight>();
  private sources: Source[] = [];
  /** Indices into `sources` currently driving the pool, nearest first. */
  private active: Source[] = [];
  private selectTimer = 0;
  private scanTimer = 0;
  private readonly lightPos = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly ranked: Array<{ source: Source; d2: number }> = [];

  constructor(scene: THREE.Scene, size = POOL_SIZE) {
    this.root = scene;
    for (let i = 0; i < size; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 1, 2);
      light.name = `pooled-point-light-${i}`;
      light.userData.lightPool = true;
      light.position.set(0, PARK_Y, 0);
      scene.add(light);
      this.pool.push(light);
    }
    this.refresh();
  }

  /** Find any PointLight not yet owned by the pool and turn it into a source. */
  scan(): void {
    const found: THREE.PointLight[] = [];
    this.root.traverse((object) => {
      if ((object as THREE.PointLight).isPointLight && !object.userData.lightPool) {
        found.push(object as THREE.PointLight);
      }
    });
    // Drop sources whose prop group left the scene (e.g. a removed hearth).
    this.sources = this.sources.filter((source) => this.isPresent(source.light));
    for (const light of found) {
      if (this.known.has(light)) continue;
      this.known.add(light);
      // Hidden originals keep their references, parent transforms and any
      // animation of intensity/colour alive without being submitted as lights.
      light.visible = false;
      this.sources.push({ light });
    }
  }

  /** True while the original light is attached under the scene root and no
   *  ancestor group is hidden. */
  private isPresent(light: THREE.PointLight): boolean {
    let node: THREE.Object3D | null = light.parent;
    if (!node) return false;
    while (node) {
      if (!node.visible) return false;
      if (node === this.root) return true;
      node = node.parent;
    }
    return false;
  }

  /** Re-scan sources and immediately re-pick the nearest lights. */
  refresh(): void {
    this.scan();
    this.reselect();
    this.apply();
  }

  private reselect(): void {
    // Rank sources by distance from the last camera position.
    this.ranked.length = 0;
    for (const source of this.sources) {
      const light = source.light;
      if (!this.isPresent(light)) continue;
      light.updateWorldMatrix(true, false);
      light.getWorldPosition(this.lightPos);
      const dx = this.lightPos.x - this.focus.x;
      const dy = this.lightPos.y - this.focus.y;
      const dz = this.lightPos.z - this.focus.z;
      this.ranked.push({ source, d2: dx * dx + dy * dy + dz * dz });
    }
    this.ranked.sort((a, b) => a.d2 - b.d2);
    this.active = this.ranked.slice(0, this.pool.length).map((entry) => entry.source);
  }

  private apply(): void {
    for (let i = 0; i < this.pool.length; i++) {
      const target = this.pool[i]!;
      const source = this.active[i];
      if (!source) {
        target.intensity = 0;
        target.position.set(0, PARK_Y, 0);
        continue;
      }
      const light = source.light;
      light.updateWorldMatrix(true, false);
      light.getWorldPosition(target.position);
      target.color.copy(light.color);
      target.intensity = light.intensity;
      target.distance = light.distance;
      target.decay = light.decay;
    }
  }

  /** Refresh the nearest-light assignment as the camera moves. */
  update(dt: number, cameraPosition: THREE.Vector3): void {
    this.focus.copy(cameraPosition);
    this.scanTimer += dt;
    if (this.scanTimer >= SCAN_INTERVAL) {
      this.scanTimer = 0;
      this.scan();
    }
    this.selectTimer += dt;
    if (this.selectTimer >= RESELECT_INTERVAL || this.active.length === 0) {
      this.selectTimer = 0;
      this.reselect();
    }
    // Copy live intensity/colour every frame so campfire flicker and lantern
    // day/night dimming on the original lights still show on the pool.
    this.apply();
  }

  dispose(): void {
    for (const light of this.pool) light.removeFromParent();
    this.pool.length = 0;
    this.sources = [];
    this.active = [];
  }
}
