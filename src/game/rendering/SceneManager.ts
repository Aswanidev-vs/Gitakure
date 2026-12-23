import * as THREE from 'three';

// Owns the scene graph lifecycle, background, and fog. The sky dome itself
// lives in SkySystem, which owns the shader that includes three's tone-mapping
// and colour-space chunks; a second dome here drew raw gl_FragColor and
// overwrote it with an untone-mapped, wrong-gamma gradient.

export class SceneManager {
  readonly scene: THREE.Scene;
  private fog: THREE.FogExp2;

  constructor() {
    this.scene = new THREE.Scene();
    // Warm golden-hour fallback; SkySystem re-tints background and fog from
    // the shared AtmosphereClock every time the time of day changes.
    this.scene.background = new THREE.Color(0xf2c9a0);
    // Gentle atmospheric haze so distant valleys, hills, and mountains sit back
    this.fog = new THREE.FogExp2(0xf0c49a, 0.0038);
    this.scene.fog = this.fog;
  }

  setBackground(color: number): void {
    (this.scene.background as THREE.Color).setHex(color);
  }

  setFog(color: number, density: number): void {
    this.fog.color.setHex(color);
    this.fog.density = density;
  }

  setFogDensity(density: number): void {
    this.fog.density = density;
  }

  dispose(): void {
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          for (const key of Object.keys(m)) {
            const val = (m as unknown as Record<string, unknown>)[key];
            if (val instanceof THREE.Texture) val.dispose();
          }
          m.dispose?.();
        }
      }
    });
    this.scene.clear();
  }
}
