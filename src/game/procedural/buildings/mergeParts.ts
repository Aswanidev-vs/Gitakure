import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';

export interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  position?: readonly [number, number, number];
  rotation?: readonly [number, number, number];
  /** Only used to label the merged draw call; ignored for bucketing. */
  name?: string;
}

// mergeGeometries only accepts identical attribute layouts, so every part is
// normalised to the same three attributes and de-indexed first. After that the
// only thing left to bucket by is the material, which is what a draw call costs.
// Scratch transform reused across parts: applyMatrix4 consumes it immediately.
const scratchMatrix = new THREE.Matrix4();
const scratchQuat = new THREE.Quaternion();
const scratchEuler = new THREE.Euler();
const scratchPos = new THREE.Vector3();
const scratchScale = new THREE.Vector3(1, 1, 1);

function prepare(part: Part): THREE.BufferGeometry {
  // Cloning before baking: a geometry handed in here may be shared with another
  // mesh, and mutating it in place (as WorldManager does with mesh.matrixWorld)
  // would silently corrupt the other user. toNonIndexed() already returns a
  // fresh geometry, so indexed parts skip the intermediate clone entirely.
  const flat = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
  // Re-derive normals from the de-indexed triangles: with no shared vertices
  // left, computeVertexNormals writes the face normal to all three of them, so
  // the facets become normals rather than a per-fragment derivative. Costs
  // nothing at runtime and keeps the cheap MeshToonMaterial (which has no
  // flatShading option).
  if (flat.getAttribute('normal')) flat.deleteAttribute('normal');
  flat.computeVertexNormals();
  for (const attribute of Object.keys(flat.attributes)) {
    if (attribute !== 'position' && attribute !== 'normal' && attribute !== 'uv' && attribute !== 'color') {
      flat.deleteAttribute(attribute);
    }
  }
  if (!flat.getAttribute('uv')) {
    const count = flat.getAttribute('position').count;
    flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(count * 2), 2));
  }
  if (part.position || part.rotation) {
    const [px, py, pz] = part.position ?? [0, 0, 0];
    const [rx, ry, rz] = part.rotation ?? [0, 0, 0];
    scratchMatrix.compose(
      scratchPos.set(px, py, pz),
      scratchQuat.setFromEuler(scratchEuler.set(rx, ry, rz)),
      scratchScale,
    );
    flat.applyMatrix4(scratchMatrix);
  }
  return flat;
}

/**
 * Collapse a pile of positioned parts into one mesh per material. Buildings are
 * authored as hundreds of small pieces; submitting them individually was the
 * dominant draw-call cost in the village.
 */
export function mergeParts(parts: readonly Part[], label: string): THREE.Mesh[] {
  const buckets = new Map<string, { material: THREE.Material; name: string; geometries: THREE.BufferGeometry[] }>();
  for (const part of parts) {
    const geometry = prepare(part);
    const bucket = buckets.get(part.material.uuid);
    if (bucket) {
      bucket.geometries.push(geometry);
    } else {
      buckets.set(part.material.uuid, { material: part.material, name: part.name ?? '', geometries: [geometry] });
    }
  }

  const meshes: THREE.Mesh[] = [];
  let index = 0;
  for (const bucket of buckets.values()) {
    // mergeGeometries needs one attribute layout per bucket, so a bucket whose
    // parts are a mix of tinted and untinted geometry gets white for the parts
    // that carry no `color` (and a vertex-coloured material ignores nothing).
    const tinted = bucket.geometries.some((g) => g.getAttribute('color'));
    if (tinted) {
      for (const g of bucket.geometries) {
        if (g.getAttribute('color')) continue;
        const count = g.getAttribute('position').count;
        g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(count * 3).fill(1), 3));
      }
    }
    const merged =
      bucket.geometries.length > 1
        ? BufferGeometryUtils.mergeGeometries(bucket.geometries, false)
        : bucket.geometries[0]!;
    if (!merged) continue;
    if (bucket.geometries.length > 1) for (const source of bucket.geometries) source.dispose();

    // Tight bounds keep the merged mesh's culling and shadow frustum honest.
    merged.computeBoundingBox();
    merged.computeBoundingSphere();

    const mesh = new THREE.Mesh(merged, bucket.material);
    mesh.name = `${label}-${bucket.name || index}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    meshes.push(mesh);
    index += 1;
  }
  return meshes;
}
