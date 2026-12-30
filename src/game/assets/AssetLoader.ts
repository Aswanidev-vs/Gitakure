import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { createPlaceholder } from './placeholders';
import { loadClipJson } from '@/game/animations/clipLoader';

// Manifest-driven asset loader for the shared art pipeline.
//
// The manifest is authored by a separate tool (and may not exist yet), so every
// path through this module is a safe fallback: a missing manifest, a missing
// entry, a 404, a corrupt GLB or a browser without WebGL all resolve to a
// procedural stand-in rather than an exception. The game must boot green with
// zero .glb files on disk.

export interface ManifestModelEntry {
  path: string;
  /** Uniform scale applied to the instantiated root. */
  scale?: number;
  /** Clip references: bare names ("idle") or paths ("assets/animations/idle.json"). */
  clips?: string[];
}

export interface AssetManifest {
  models?: Record<string, ManifestModelEntry>;
}

export interface LoadedAsset {
  id: string;
  scene: THREE.Group;
  clips: THREE.AnimationClip[];
  size: THREE.Vector3;
  bounds: THREE.Box3;
  triangles: number;
  /** True when this is the procedural stand-in, not the authored model. */
  fallback: boolean;
}

export interface AssetInstance {
  group: THREE.Group;
  clips: THREE.AnimationClip[];
  mixer: THREE.AnimationMixer;
  fallback: boolean;
}

const MANIFEST_CANDIDATES = ['asset-manifest.json', 'assets/asset-manifest.json'];
const CANONICAL_CLIP_DIR = 'assets/animations/';

/** Absolute-for-the-page URL, honouring Vite's configured base. */
export function assetUrl(path: string): string {
  let base = '/';
  try {
    base = import.meta.env?.BASE_URL ?? '/';
  } catch {
    base = '/';
  }
  const clean = path.replace(/^\.?\//, '');
  return base.endsWith('/') ? `${base}${clean}` : `${base}/${clean}`;
}

function normalisePath(path: string): string {
  if (/^(https?:)?\/\//i.test(path) || path.startsWith('data:')) return path;
  return assetUrl(path);
}

/**
 * Where a logical clip name may live, in priority order:
 *   1. an explicit .json path as written in the manifest,
 *   2. the canonical clips directory.
 */
function clipCandidatesFor(ref: string): string[] {
  const trimmed = ref.trim();
  if (!trimmed) return [];
  if (/\.(glb|gltf)$/i.test(trimmed)) return []; // embedded clips come from the GLB
  if (/\.json$/i.test(trimmed)) return [normalisePath(trimmed)];
  return [assetUrl(`${CANONICAL_CLIP_DIR}${trimmed}.json`)];
}

/** Count triangles without instantiating anything. */
function countTriangles(root: THREE.Object3D): number {
  let total = 0;
  root.traverse((object) => {
    const geometry = (object as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (!geometry?.attributes?.position) return;
    const index = geometry.index;
    total += index ? index.count / 3 : geometry.attributes.position.count / 3;
  });
  return Math.round(total);
}

export class AssetLoader {
  private manifest: AssetManifest | null = null;
  private manifestPromise: Promise<AssetManifest> | null = null;
  private readonly assets = new Map<string, Promise<LoadedAsset>>();
  private readonly loader = new GLTFLoader();
  private readonly ktx2 = new KTX2Loader();

  constructor() {
    // The shipped pack uses EXT_meshopt_compression; without the decoder every
    // GLB load rejects and the whole world falls back to placeholders.
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    // KTX2/Basis Universal textures stay compressed on the GPU (quarter-eighth
    // memory). The transcoder is served from the three.js examples folder.
    try {
      this.ktx2.setTranscoderPath('https://cdn.jsdelivr.net/npm/three@0.187.0/examples/jsm/libs/basis/');
      this.loader.setKTX2Loader(this.ktx2);
    } catch {
      // KTX2 support is optional; GLBs without KTX2 textures still load.
    }
  }

  /** Read the manifest once. A missing file resolves to an empty manifest. */
  loadManifest(force = false): Promise<AssetManifest> {
    if (this.manifest && !force) return Promise.resolve(this.manifest);
    if (this.manifestPromise && !force) return this.manifestPromise;
    this.manifestPromise = (async () => {
      for (const candidate of MANIFEST_CANDIDATES) {
        try {
          const response = await fetch(assetUrl(candidate), { cache: 'no-cache' });
          if (!response.ok) continue;
          const text = await response.text();
          if (!text.trim().startsWith('{')) continue;
          const parsed = JSON.parse(text) as AssetManifest;
          if (parsed?.models) return parsed;
        } catch {
          // try the next location
        }
      }
      return { models: {} };
    })();
    this.manifest = null;
    void this.manifestPromise.then((value) => {
      this.manifest = value;
    });
    return this.manifestPromise;
  }

  /** True once a manifest has been read and lists this id. */
  async has(id: string): Promise<boolean> {
    const manifest = await this.loadManifest();
    return Boolean(manifest.models?.[id]);
  }

  /** Every id the manifest advertises (empty before the manifest exists). */
  async ids(): Promise<string[]> {
    const manifest = await this.loadManifest();
    return Object.keys(manifest.models ?? {});
  }

  /**
   * Load one asset by manifest id. Always resolves: on any failure the result is
   * a procedural placeholder flagged with `fallback: true`.
   */
  load(id: string): Promise<LoadedAsset> {
    const cached = this.assets.get(id);
    if (cached) return cached;
    const promise = this.loadUncached(id);
    this.assets.set(id, promise);
    return promise;
  }

  private async loadUncached(id: string): Promise<LoadedAsset> {
    const manifest = await this.loadManifest();
    const entry = manifest.models?.[id];
    if (!entry?.path) return this.placeholderAsset(id);

    try {
      const gltf = await this.loadGltf(normalisePath(entry.path));
      const scene = gltf.scene;
      const scale = entry.scale ?? 1;
      if (scale !== 1) scene.scale.setScalar(scale);
      scene.updateMatrixWorld(true);
      const bounds = new THREE.Box3().setFromObject(scene);
      const clips = await this.resolveClips(entry, gltf.animations);
      return {
        id,
        scene,
        clips,
        bounds,
        size: bounds.getSize(new THREE.Vector3()),
        triangles: countTriangles(scene),
        fallback: false,
      };
    } catch {
      // A corrupt or absent GLB must not take the world down with it.
      return this.placeholderAsset(id);
    }
  }

  private placeholderAsset(id: string): LoadedAsset {
    const scene = createPlaceholder(id);
    const bounds = new THREE.Box3().setFromObject(scene);
    return {
      id,
      scene,
      clips: [],
      bounds,
      size: bounds.getSize(new THREE.Vector3()),
      triangles: countTriangles(scene),
      fallback: true,
    };
  }

  private loadGltf(url: string): Promise<GLTF> {
    return new Promise<GLTF>((resolve, reject) => {
      this.loader.load(url, resolve, undefined, (error) =>
        reject(error instanceof Error ? error : new Error(String(error))),
      );
    });
  }

  private async resolveClips(
    entry: ManifestModelEntry,
    embedded: THREE.AnimationClip[],
  ): Promise<THREE.AnimationClip[]> {
    const loaded: THREE.AnimationClip[] = [];
    for (const ref of entry.clips ?? []) {
      for (const url of clipCandidatesFor(ref)) {
        const clip = await loadClipJson(url);
        if (clip) {
          loaded.push(clip);
          break;
        }
      }
    }
    const byName = new Map<string, THREE.AnimationClip>();
    for (const clip of [...embedded, ...loaded]) byName.set(clip.name, clip);
    return [...byName.values()];
  }

  /**
   * A ready-to-add instance with its own skeletal clone and bound mixer. The
   * mixer is created but not started: the caller owns the animation state.
   */
  async createInstance(id: string): Promise<AssetInstance> {
    const asset = await this.load(id);
    const group = (asset.fallback ? asset.scene.clone(true) : cloneSkeleton(asset.scene)) as THREE.Group;
    group.name = `asset:${id}`;
    const mixer = new THREE.AnimationMixer(group);
    // SkeletonUtils.clone shares materials; make the clone's meshes cast/receive
    // shadows like the source so the instantiation is a drop-in replacement.
    group.traverse((object) => {
      if (object instanceof THREE.Mesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
    return { group, clips: asset.clips, mixer, fallback: asset.fallback };
  }

  /** Drop every cached model and free its GPU resources. */
  dispose(): void {
    const pending = [...this.assets.values()];
    this.assets.clear();
    for (const promise of pending) this.releaseAsset(promise);
  }

  private releaseAsset(promise: Promise<LoadedAsset>): void {
    void promise.then((asset) => {
      asset.scene.traverse((object) => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
          if (!material) continue;
          for (const value of Object.values(material as unknown as Record<string, unknown>)) {
            if (value instanceof THREE.Texture) value.dispose();
          }
          material.dispose?.();
        }
      });
    });
  }
}

/** One shared loader for the whole game. */
export const assetLoader = new AssetLoader();
