import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { TOON_GRADIENT_MAP } from '@/game/procedural/materials';

export interface MergeRigOptions {
  /**
   * Keep the first direct mesh child of each processed group/pivot untouched.
   * The male rig test pins `torso.children[0]` as the spec tunic cylinder; a
   * predicate lets callers protect just that pivot.
   */
  keepFirstMesh?: boolean | ((group: THREE.Object3D) => boolean);
  /** Optional disposal sink for the merged geometries (for owned-geometry rigs). */
  track?: THREE.BufferGeometry[];
}

let rigToonMat: THREE.MeshToonMaterial | null = null;

/**
 * One shared vertex-coloured toon material for every flattened rig part. Each
 * source material's hue is baked into the geometry's colour attribute, so a
 * whole torso or limb collapses to a single draw call with no per-character
 * material allocation and identical shading.
 */
function rigToonMaterial(): THREE.MeshToonMaterial {
  if (!rigToonMat) {
    rigToonMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: TOON_GRADIENT_MAP });
  }
  return rigToonMat;
}

/** Opaque, untextured, front-side toon material that can be baked to vertex colour. */
function isPlainToon(material: THREE.Material): material is THREE.MeshToonMaterial {
  if (!(material instanceof THREE.MeshToonMaterial)) return false;
  if (material.map || material.transparent || material.opacity !== 1) return false;
  if (material.side !== THREE.FrontSide) return false;
  const e = material.emissive;
  if (e && e.r + e.g + e.b > 0.0001) return false;
  return true;
}

function prepare(mesh: THREE.Mesh, material: THREE.Material, matrix: THREE.Matrix4): THREE.BufferGeometry {
  const source = mesh.geometry;
  const out = source.index ? source.toNonIndexed() : source.clone();
  const count = out.getAttribute('position').count;
  if (!out.getAttribute('normal')) out.computeVertexNormals();
  for (const name of Object.keys(out.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') {
      out.deleteAttribute(name);
    }
  }
  if (!out.getAttribute('uv')) {
    out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (isPlainToon(material)) {
    // Bake the source material's colour (and, for vertex-coloured fold
    // materials, its existing shading gradient) into one colour attribute.
    const existing = out.getAttribute('color');
    const base = material.color;
    const colors = new Float32Array(count * 3);
    if (existing && material.vertexColors) {
      for (let i = 0; i < count; i++) {
        colors[i * 3] = existing.getX(i) * base.r;
        colors[i * 3 + 1] = existing.getY(i) * base.g;
        colors[i * 3 + 2] = existing.getZ(i) * base.b;
      }
    } else {
      for (let i = 0; i < count; i++) {
        colors[i * 3] = base.r;
        colors[i * 3 + 1] = base.g;
        colors[i * 3 + 2] = base.b;
      }
    }
    out.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  } else {
    const wantsColor = (material as THREE.Material & { vertexColors?: boolean }).vertexColors === true;
    if (wantsColor) {
      if (!out.getAttribute('color')) {
        out.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(1), 3));
      }
    } else if (out.getAttribute('color')) {
      out.deleteAttribute('color');
    }
  }
  out.applyMatrix4(matrix);
  return out;
}

interface Source {
  mesh: THREE.Mesh;
  material: THREE.Material;
  matrix: THREE.Matrix4;
}

function mergeSources(root: THREE.Object3D, sources: Source[], opts: MergeRigOptions): void {
  const buckets = new Map<string, { material: THREE.Material; plain: boolean; items: Source[] }>();
  for (const item of sources) {
    const plain = isPlainToon(item.material);
    const key = plain ? '__rig-toon__' : item.material.uuid;
    const bucket = buckets.get(key);
    if (bucket) bucket.items.push(item);
    else buckets.set(key, { material: item.material, plain, items: [item] });
  }

  for (const bucket of buckets.values()) {
    if (bucket.items.length < 2) continue;
    const material = bucket.plain ? rigToonMaterial() : bucket.material;
    const prepared = bucket.items.map((item) => prepare(item.mesh, item.material, item.matrix));
    const geometry = BufferGeometryUtils.mergeGeometries(prepared, false);
    for (const part of prepared) part.dispose();
    if (!geometry) continue;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const merged = new THREE.Mesh(geometry, material);
    merged.name = 'merged';
    merged.castShadow = bucket.items.some((item) => item.mesh.castShadow);
    merged.receiveShadow = bucket.items.some((item) => item.mesh.receiveShadow);
    merged.renderOrder = bucket.items[0]!.mesh.renderOrder;
    for (const item of bucket.items) item.mesh.removeFromParent();
    root.add(merged);
    opts.track?.push(geometry);
  }
}

function keepFirstFor(opts: MergeRigOptions, group: THREE.Object3D): boolean {
  const keep = opts.keepFirstMesh ?? false;
  return typeof keep === 'function' ? keep(group) : keep;
}

/**
 * Collapse the static mesh children of a group into one mesh per material, and
 * recurse into child groups (each stays its own animation/transform pivot).
 * Plain toon materials share one vertex-coloured material per group.
 * Meshes flagged `userData.noMerge` are left alone.
 */
export function mergeGroupMeshes(root: THREE.Object3D, opts: MergeRigOptions = {}): void {
  const children = [...root.children];
  for (const child of children) {
    if (!(child as THREE.Mesh).isMesh) mergeGroupMeshes(child, opts);
  }
  const keepFirst = keepFirstFor(opts, root);
  const sources: Source[] = [];
  for (let i = 0; i < children.length; i++) {
    const child = children[i] as THREE.Mesh;
    if (!child.isMesh || (child as THREE.InstancedMesh).isInstancedMesh) continue;
    if (child.userData.noMerge) continue;
    if (keepFirst && i === 0) continue;
    const material = Array.isArray(child.material) ? child.material[0] : child.material;
    if (!material) continue;
    child.updateMatrix();
    sources.push({ mesh: child, material, matrix: child.matrix.clone() });
  }
  mergeSources(root, sources, opts);
}

/**
 * Pivot-aware rig merge: for each animation pivot (torso, head, arm, leg, hair
 * tail...), collect every static descendant mesh that is not inside another
 * pivot — including meshes nested in static accessory/wrapper groups like the
 * radial pleat rings, satchel or bun — bake them into the pivot's local space
 * and collapse them to one vertex-coloured toon draw (plus one draw per
 * textured/special material). Pivots themselves, their transforms and
 * `userData.noMerge` meshes are untouched, so animation and rig contracts hold.
 */
export function mergeRigPivots(pivots: THREE.Object3D[], opts: MergeRigOptions = {}): void {
  const list = pivots.filter((p): p is THREE.Object3D => Boolean(p));
  if (list.length === 0) return;
  const pivotSet = new Set(list);
  // Update the world matrices of the whole tree once from its top ancestor.
  let top: THREE.Object3D = list[0]!;
  while (top.parent) top = top.parent;
  top.updateMatrixWorld(true);

  for (const pivot of list) {
    const keepFirst = keepFirstFor(opts, pivot);
    const inv = pivot.matrixWorld.clone().invert();
    const sources: Source[] = [];
    const visit = (parent: THREE.Object3D): void => {
      const children = parent.children;
      for (let i = 0; i < children.length; i++) {
        const child = children[i]!;
        if (pivotSet.has(child)) continue;
        if (child.userData.noMerge) continue;
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh) {
          if (keepFirst && parent === pivot && i === 0) continue;
          const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
          if (!material) continue;
          const matrix = inv.clone().multiply(mesh.matrixWorld);
          sources.push({ mesh, material, matrix });
        } else if (!mesh.isMesh) {
          visit(child);
        }
      }
    };
    visit(pivot);
    mergeSources(pivot, sources, opts);
    // Drop static wrapper groups that were emptied by the flatten.
    pruneEmpty(pivot, pivotSet);
  }
}

function pruneEmpty(parent: THREE.Object3D, pivotSet: Set<THREE.Object3D>): void {
  for (const child of [...parent.children]) {
    if ((child as THREE.Mesh).isMesh || pivotSet.has(child)) continue;
    pruneEmpty(child, pivotSet);
    if (child.children.length === 0) child.removeFromParent();
  }
}
