import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { assetUrl } from '@/game/assets/AssetLoader';

interface PropDef {
  id: string;
  path: string;
  x: number;
  z: number;
  scale?: number;
  rotY?: number;
  bob?: boolean;
}

/**
 * Places a handful of real CC0 GLB props into the world for visual richness.
 * Fails silently per-prop so a missing file never breaks boot.
 */
export class WorldPropPlacer {
  readonly group = new THREE.Group();

  constructor(private readonly heightAt: (x: number, z: number) => number) {
    this.group.name = 'world-props-glb';
  }

  async loadAll(): Promise<void> {
    const defs: PropDef[] = [
      // Village core / manor
      { id: 'painted_wooden_bench', path: 'assets/models/props/painted_wooden_bench.glb', x: 10, z: -14, scale: 1.1, rotY: 0.4 },
      { id: 'painted_wooden_bench2', path: 'assets/models/props/painted_wooden_bench.glb', x: -16, z: -22, scale: 1.0, rotY: -0.6 },
      { id: 'wooden_crate_01', path: 'assets/models/props/wooden_crate_01.glb', x: 26, z: -8, scale: 0.9, rotY: 0.8 },
      { id: 'wooden_crate_01b', path: 'assets/models/props/wooden_crate_01.glb', x: 26.8, z: -7.2, scale: 0.75, rotY: 1.6 },
      { id: 'wooden_barrels_01', path: 'assets/models/props/wooden_barrels_01.glb', x: 24.5, z: -10.5, scale: 0.9, rotY: 1.2 },
      { id: 'wooden_barrels_01b', path: 'assets/models/props/wooden_barrels_01.glb', x: -20, z: -8, scale: 0.85, rotY: 0.3 },
      { id: 'planter_pot_clay', path: 'assets/models/props/planter_pot_clay.glb', x: 30, z: -12.5, scale: 1.0, rotY: 0.0 },
      { id: 'ceramic_pot', path: 'assets/models/props/ceramic_pot.glb', x: 27.5, z: -15.5, scale: 1.0, rotY: 0.5 },
      { id: 'antique_ceramic_vase_01', path: 'assets/models/props/antique_ceramic_vase_01.glb', x: -12.5, z: -10.5, scale: 1.0, rotY: 0.3 },
      { id: 'brass_pot_01', path: 'assets/models/props/brass_pot_01.glb', x: -10.5, z: -12.5, scale: 0.9, rotY: 1.1 },
      { id: 'brass_pot_01b', path: 'assets/models/props/brass_pot_01.glb', x: 15.5, z: -5.5, scale: 0.8, rotY: 0.4 },
      { id: 'brass_pan_01', path: 'assets/models/props/brass_pan_01.glb', x: 14.5, z: -6.5, scale: 0.8, rotY: 0.9 },
      // Shrine / lantern path
      { id: 'wooden_lantern_01', path: 'assets/models/props/wooden_lantern_01.glb', x: 6.5, z: -30, scale: 1.0, rotY: 0.2 },
      { id: 'wooden_lantern_01b', path: 'assets/models/props/wooden_lantern_01.glb', x: -6, z: -30, scale: 1.0, rotY: -0.2 },
      { id: 'kerala_diya_lantern', path: 'assets/models/props/kerala_diya_lantern.glb', x: -1, z: -36, scale: 1.1, rotY: 0.0 },
      { id: 'kerala_diya_lantern2', path: 'assets/models/props/kerala_diya_lantern.glb', x: 2.5, z: -36, scale: 1.1, rotY: 0.5 },
      { id: 'oil_lamp', path: 'assets/models/props/oil_lamp.glb', x: 8.5, z: -33.5, scale: 1.0, rotY: 0.7 },
      { id: 'oil_lamp2', path: 'assets/models/props/oil_lamp.glb', x: -4, z: -42, scale: 0.9, rotY: -0.4 },
      // River / fishing
      { id: 'fish_knife', path: 'assets/models/props/fish_knife.glb', x: 20.5, z: -3.5, scale: 0.7, rotY: 1.4 },
      { id: 'fishermans_hat', path: 'assets/models/props/fishermans_hat.glb', x: 21.5, z: -4.2, scale: 0.8, rotY: 0.2 },
      { id: 'wooden_crate_01c', path: 'assets/models/props/wooden_crate_01.glb', x: 19.5, z: -4.8, scale: 0.7, rotY: 0.3 },
      // Shrine / combat flavor
      { id: 'antique_katana_01', path: 'assets/models/props/antique_katana_01.glb', x: 8.8, z: -33.2, scale: 1.0, rotY: 0.8 },
      { id: 'ArmChair_01', path: 'assets/models/props/ArmChair_01.glb', x: -14, z: -9.5, scale: 1.0, rotY: 1.2 },
    ];

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    await Promise.all(defs.map(async (def) => {
      try {
        const gltf = await loader.loadAsync(assetUrl(def.path));
        const root = gltf.scene;
        root.name = `prop-${def.id}`;
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        // Normalize overly large props to a sensible size; keep small props as-authored.
        const target = def.scale ?? 1;
        const auto = maxDim > 2.5 ? (1.2 / maxDim) : (maxDim < 0.05 ? (0.4 / maxDim) : 1);
        const finalScale = Math.min(2.5, Math.max(0.05, auto * target));
        root.scale.setScalar(finalScale);

        // Recompute after scale.
        box.setFromObject(root);
        const minY = box.min.y;
        const x = def.x;
        const z = def.z;
        const y = this.heightAt(x, z) - minY;
        root.position.set(x, y, z);
        root.rotation.y = def.rotY ?? 0;

        root.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          // Ensure materials render nicely.
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if (mat && 'envMapIntensity' in mat) {
            mat.envMapIntensity = Math.max(mat.envMapIntensity ?? 0.6, 0.6);
            mat.needsUpdate = true;
          }
        });

        this.group.add(root);
      } catch (err) {
        console.warn('[WorldPropPlacer] failed to load prop', def.id, err);
      }
    }));
  }

  update(_dt: number): void {
    // reserved for future animated props
  }

  dispose(): void {
    this.group.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.geometry?.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[];
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    });
    this.group.removeFromParent();
  }
}
