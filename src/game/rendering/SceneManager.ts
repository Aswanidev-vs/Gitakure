import * as THREE from 'three';

// Owns the scene graph lifecycle, background, and fog.

export class SceneManager {
  readonly scene: THREE.Scene;
  readonly skyDome: THREE.Mesh;
  private fog: THREE.FogExp2;

  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xd8e8e4);
    // Gentle atmospheric haze so distant valleys, hills, and mountains render clearly
    this.fog = new THREE.FogExp2(0xdce8e4, 0.0038);
    this.scene.fog = this.fog;

    this.skyDome = this.createSkyDome();
    this.scene.add(this.skyDome);
  }

  private createSkyDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(280, 24, 16);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x7ab8d9) },
        uHorizonColor: { value: new THREE.Color(0xf7dec2) },
        uBottomColor: { value: new THREE.Color(0xc8dcd8) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldPos;
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uBottomColor;
        void main() {
          float h = normalize(vWorldPos).y;
          vec3 col = h >= 0.0
            ? mix(uHorizonColor, uTopColor, pow(h, 0.55))
            : mix(uHorizonColor, uBottomColor, clamp(-h * 3.0, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'sky-dome';
    return mesh;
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