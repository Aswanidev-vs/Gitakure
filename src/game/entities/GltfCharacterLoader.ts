import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * Loads a rigged GLTF/GLB character and returns its scene graph plus any
 * embedded animation clips. Used to drop real Mixamo characters into the
 * game instead of the procedural toon rigs.
 *
 * The loader is a thin wrapper around GLTFLoader with meshopt decoding
 * enabled (the shipped pack uses EXT_meshopt_compression).
 */
export interface GltfCharacter {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  mixer: THREE.AnimationMixer | null;
}

export class GltfCharacterLoader {
  private readonly loader: GLTFLoader;

  constructor() {
    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
  }

  /** Load a character GLB and return its scene + embedded clips. */
  async load(url: string): Promise<GltfCharacter> {
    return new Promise((resolve, reject) => {
      this.loader.load(
        url,
        (gltf) => {
          const scene = gltf.scene;
          scene.name = 'gltf-character';
          // Scale to match the game's 1-unit = 1-metre convention.
          // Mixamo characters export at ~0.01 scale in some pipelines; check.
          const box = new THREE.Box3().setFromObject(scene, true);
          const height = box.max.y - box.min.y;
          if (height > 0 && height < 0.5) {
            // Likely scaled down; normalize to ~1.7 m tall.
            const scale = 1.7 / height;
            scene.scale.setScalar(scale);
          }
          // Ground the character: shift so feet sit at y=0.
          const grounded = new THREE.Box3().setFromObject(scene, true);
          scene.position.y -= grounded.min.y;

          const mixer = gltf.animations.length > 0 ? new THREE.AnimationMixer(scene) : null;
          resolve({ scene, animations: gltf.animations, mixer });
        },
        undefined,
        (err) => reject(err),
      );
    });
  }
}
