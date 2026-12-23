import * as THREE from 'three';
import { MAT } from '@/game/procedural/materials';
import { mergeGroupMeshes } from '@/game/entities/mergeRigMeshes';
import type { FarmKind, WildKind } from './rules';

// Procedural bodies for the farm animals and the wild three.
//
// MAT has no literal `cream` / `clay` entries: the shared palette's cream is
// plaster (#f2e8d5) and its clay is laterite (#9c5f42), so those two carry the
// animal look. They belong to the global palette, which means only the geometry
// built here is ours to dispose.

export interface AnimalMesh {
  /** Origin sits on the ground, +z is forward. */
  group: THREE.Group;
  /** Pivot the head hangs from, so graze can lower it. */
  head: THREE.Object3D;
  /** Legs, back-left first; the walk cycle alternates them. */
  legs: THREE.Mesh[];
  geometries: THREE.BufferGeometry[];
  /** Shoulder height in metres. */
  height: number;
}

const CREAM = () => MAT.plaster();
const CLAY = () => MAT.laterite();

function add(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  sink: THREE.BufferGeometry[],
  position?: readonly [number, number, number],
  rotation?: readonly [number, number, number],
): THREE.Mesh {
  sink.push(geometry);
  const mesh = new THREE.Mesh(geometry, material);
  if (position) mesh.position.set(position[0], position[1], position[2]);
  if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  parent.add(mesh);
  return mesh;
}

/** Four legs around a body, split evenly left/right of the spine. */
function legsAt(
  group: THREE.Object3D,
  sink: THREE.BufferGeometry[],
  hint: { radius: number; length: number; spread: number; inset: number; material: THREE.Material },
): THREE.Mesh[] {
  const legs: THREE.Mesh[] = [];
  const y = hint.length / 2;
  for (const z of [-hint.inset, hint.inset]) {
    for (const x of [-hint.spread, hint.spread]) {
      const leg = add(
        group,
        new THREE.CylinderGeometry(hint.radius, hint.radius * 0.85, hint.length, 6),
        hint.material,
        sink,
        [x, y, z],
      );
      // Each leg is animated individually: keep it out of the static body merge.
      leg.userData.noMerge = true;
      legs.push(leg);
    }
  }
  return legs;
}

function buildChicken(): AnimalMesh {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'animal-chicken';

  const body = add(group, new THREE.CapsuleGeometry(0.17, 0.18, 4, 8), CREAM(), geometries, [0, 0.3, 0]);
  body.rotation.x = Math.PI / 2;
  add(group, new THREE.ConeGeometry(0.1, 0.18, 6), CREAM(), geometries, [0, 0.36, -0.2], [-Math.PI / 2, 0, 0]);

  const head = new THREE.Object3D();
  head.position.set(0, 0.36, 0.16);
  group.add(head);
  add(head, new THREE.SphereGeometry(0.11, 8, 6), CREAM(), geometries, [0, 0.06, 0.04]);
  add(head, new THREE.ConeGeometry(0.045, 0.1, 6), MAT.brass(), geometries, [0, 0.05, 0.16], [Math.PI / 2, 0, 0]);
  add(head, new THREE.BoxGeometry(0.02, 0.07, 0.06), MAT.vermillion(), geometries, [0, 0.16, 0.02]);

  const legs = legsAt(group, geometries, {
    radius: 0.022,
    length: 0.16,
    spread: 0.06,
    inset: 0.02,
    material: CLAY(),
  });
  return { group, head, legs, geometries, height: 0.55 };
}

function buildGoat(): AnimalMesh {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'animal-goat';

  const body = add(group, new THREE.CapsuleGeometry(0.24, 0.5, 4, 8), CREAM(), geometries, [0, 0.56, 0]);
  body.rotation.x = Math.PI / 2;
  add(group, new THREE.ConeGeometry(0.11, 0.2, 6), CREAM(), geometries, [0, 0.62, -0.36], [-Math.PI / 2, 0, 0]);

  const head = new THREE.Object3D();
  head.position.set(0, 0.68, 0.4);
  group.add(head);
  add(head, new THREE.SphereGeometry(0.15, 8, 6), CLAY(), geometries, [0, 0.02, 0.06]);
  add(head, new THREE.ConeGeometry(0.028, 0.2, 5), MAT.woodDark(), geometries, [-0.06, 0.16, 0.0], [0, 0, 0.3]);
  add(head, new THREE.ConeGeometry(0.028, 0.2, 5), MAT.woodDark(), geometries, [0.06, 0.16, 0.0], [0, 0, -0.3]);
  add(head, new THREE.BoxGeometry(0.12, 0.03, 0.05), CLAY(), geometries, [-0.14, 0.06, 0.02], [0, 0, 0.25]);
  add(head, new THREE.BoxGeometry(0.12, 0.03, 0.05), CLAY(), geometries, [0.14, 0.06, 0.02], [0, 0, -0.25]);

  const legs = legsAt(group, geometries, {
    radius: 0.042,
    length: 0.5,
    spread: 0.13,
    inset: 0.22,
    material: CLAY(),
  });
  return { group, head, legs, geometries, height: 0.95 };
}

function buildCow(): AnimalMesh {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'animal-cow';

  const body = add(group, new THREE.CapsuleGeometry(0.38, 0.85, 4, 10), CREAM(), geometries, [0, 1.02, 0]);
  body.rotation.x = Math.PI / 2;
  // Two clay patches mark her flanks without another texture.
  add(group, new THREE.SphereGeometry(0.28, 7, 5), CLAY(), geometries, [-0.24, 1.14, -0.14]).scale.set(0.4, 0.9, 0.8);
  add(group, new THREE.SphereGeometry(0.24, 7, 5), CLAY(), geometries, [0.26, 0.94, 0.22]).scale.set(0.4, 0.8, 0.7);

  const head = new THREE.Object3D();
  head.position.set(0, 1.16, 0.62);
  group.add(head);
  add(head, new THREE.SphereGeometry(0.24, 8, 6), CLAY(), geometries, [0, 0.02, 0.1]);
  add(head, new THREE.BoxGeometry(0.22, 0.16, 0.16), CREAM(), geometries, [0, -0.06, 0.26]);
  add(head, new THREE.ConeGeometry(0.05, 0.16, 5), CLAY(), geometries, [-0.22, 0.08, 0.06], [0, 0, 0.9]);
  add(head, new THREE.ConeGeometry(0.05, 0.16, 5), CLAY(), geometries, [0.22, 0.08, 0.06], [0, 0, -0.9]);

  const legs = legsAt(group, geometries, {
    radius: 0.062,
    length: 0.66,
    spread: 0.21,
    inset: 0.34,
    material: MAT.woodDark(),
  });
  return { group, head, legs, geometries, height: 1.45 };
}

function buildDeer(): AnimalMesh {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'wild-deer';

  const body = add(group, new THREE.CapsuleGeometry(0.28, 0.62, 4, 8), CLAY(), geometries, [0, 0.94, 0]);
  body.rotation.x = Math.PI / 2;
  add(group, new THREE.CylinderGeometry(0.11, 0.14, 0.42, 6), CLAY(), geometries, [0, 1.12, 0.34], [0.55, 0, 0]);

  const head = new THREE.Object3D();
  head.position.set(0, 1.26, 0.46);
  group.add(head);
  add(head, new THREE.SphereGeometry(0.15, 8, 6), CLAY(), geometries, [0, 0.04, 0.12]);
  add(head, new THREE.CylinderGeometry(0.02, 0.024, 0.3, 5), MAT.woodDark(), geometries, [-0.07, 0.24, 0.08], [0.25, 0, 0.2]);
  add(head, new THREE.CylinderGeometry(0.02, 0.024, 0.3, 5), MAT.woodDark(), geometries, [0.07, 0.24, 0.08], [0.25, 0, -0.2]);
  add(head, new THREE.BoxGeometry(0.1, 0.04, 0.06), CLAY(), geometries, [-0.13, 0.08, 0.1], [0, 0, 0.4]);
  add(head, new THREE.BoxGeometry(0.1, 0.04, 0.06), CLAY(), geometries, [0.13, 0.08, 0.1], [0, 0, -0.4]);

  const legs = legsAt(group, geometries, {
    radius: 0.045,
    length: 0.9,
    spread: 0.16,
    inset: 0.3,
    material: MAT.woodDark(),
  });
  return { group, head, legs, geometries, height: 1.5 };
}

function buildHare(): AnimalMesh {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'wild-hare';

  const body = add(group, new THREE.CapsuleGeometry(0.13, 0.24, 4, 8), MAT.bark(), geometries, [0, 0.24, 0]);
  body.rotation.x = Math.PI / 2;
  // Two long ears and a white scut are the whole silhouette in the grass.
  add(group, new THREE.SphereGeometry(0.05, 6, 5), CREAM(), geometries, [0, 0.26, -0.24]);

  const head = new THREE.Object3D();
  head.position.set(0, 0.32, 0.18);
  group.add(head);
  add(head, new THREE.SphereGeometry(0.085, 7, 6), MAT.bark(), geometries, [0, 0.01, 0.03]);
  add(head, new THREE.BoxGeometry(0.03, 0.17, 0.02), MAT.bark(), geometries, [-0.04, 0.12, -0.02], [0.2, 0, 0.25]);
  add(head, new THREE.BoxGeometry(0.03, 0.17, 0.02), MAT.bark(), geometries, [0.04, 0.12, -0.02], [0.2, 0, -0.25]);

  const legs = legsAt(group, geometries, {
    radius: 0.022,
    length: 0.16,
    spread: 0.08,
    inset: 0.13,
    material: MAT.bark(),
  });
  return { group, head, legs, geometries, height: 0.35 };
}

function buildPheasant(): AnimalMesh {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'wild-pheasant';

  const body = add(group, new THREE.CapsuleGeometry(0.14, 0.2, 4, 8), CLAY(), geometries, [0, 0.28, 0]);
  body.rotation.x = Math.PI / 2;
  // Three long tail feathers are the whole silhouette at forty paces.
  for (const [x, yaw] of [[-0.04, 0.14], [0, 0], [0.04, -0.14]] as const) {
    add(group, new THREE.BoxGeometry(0.025, 0.025, 0.46), MAT.vermillion(), geometries, [x, 0.32, -0.3], [0.28, yaw, 0]);
  }

  const head = new THREE.Object3D();
  head.position.set(0, 0.36, 0.14);
  group.add(head);
  add(head, new THREE.SphereGeometry(0.075, 8, 6), MAT.leafDark(), geometries, [0, 0.03, 0.03]);
  add(head, new THREE.ConeGeometry(0.03, 0.09, 5), MAT.brass(), geometries, [0, 0.02, 0.12], [Math.PI / 2, 0, 0]);

  const legs = legsAt(group, geometries, {
    radius: 0.016,
    length: 0.2,
    spread: 0.05,
    inset: 0.02,
    material: MAT.woodDark(),
  });
  return { group, head, legs, geometries, height: 0.5 };
}


function buildSheep(): AnimalMesh {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'animal-sheep';

  const body = add(group, new THREE.CapsuleGeometry(0.3, 0.55, 4, 10), CREAM(), geometries, [0, 0.62, 0]);
  body.rotation.x = Math.PI / 2;
  // A woolly cloud over a clay body.
  add(group, new THREE.SphereGeometry(0.34, 8, 6), CREAM(), geometries, [0, 0.66, 0]).scale.set(1.05, 0.9, 1.1);
  add(group, new THREE.SphereGeometry(0.22, 7, 5), CREAM(), geometries, [0, 0.78, 0.18]);

  const head = new THREE.Object3D();
  head.position.set(0, 0.7, 0.42);
  group.add(head);
  add(head, new THREE.SphereGeometry(0.16, 8, 6), CREAM(), geometries, [0, 0.02, 0.06]);
  add(head, new THREE.ConeGeometry(0.03, 0.16, 5), MAT.woodDark(), geometries, [-0.08, 0.18, 0.0], [0, 0, 0.25]);
  add(head, new THREE.ConeGeometry(0.03, 0.16, 5), MAT.woodDark(), geometries, [0.08, 0.18, 0.0], [0, 0, -0.25]);

  const legs = legsAt(group, geometries, {
    radius: 0.045,
    length: 0.46,
    spread: 0.15,
    inset: 0.24,
    material: CLAY(),
  });
  return { group, head, legs, geometries, height: 0.95 };
}

function buildDuck(): AnimalMesh {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'animal-duck';

  const body = add(group, new THREE.CapsuleGeometry(0.16, 0.22, 4, 8), CREAM(), geometries, [0, 0.22, 0]);
  body.rotation.x = Math.PI / 2;
  add(group, new THREE.SphereGeometry(0.13, 8, 6), CREAM(), geometries, [0, 0.26, 0.18]);

  const head = new THREE.Object3D();
  head.position.set(0, 0.34, 0.22);
  group.add(head);
  add(head, new THREE.SphereGeometry(0.11, 8, 6), CREAM(), geometries, [0, 0.02, 0.02]);
  add(head, new THREE.ConeGeometry(0.05, 0.12, 5), MAT.brass(), geometries, [0, 0.0, 0.14], [Math.PI / 2, 0, 0]);

  const legs = legsAt(group, geometries, {
    radius: 0.018,
    length: 0.12,
    spread: 0.05,
    inset: 0.02,
    material: CLAY(),
  });
  return { group, head, legs, geometries, height: 0.42 };
}

function buildFox(): AnimalMesh {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'wild-fox';

  const body = add(group, new THREE.CapsuleGeometry(0.18, 0.42, 4, 8), CLAY(), geometries, [0, 0.42, 0]);
  body.rotation.x = Math.PI / 2;
  // Bushy white-tipped tail.
  add(group, new THREE.ConeGeometry(0.1, 0.34, 6), CREAM(), geometries, [0, 0.36, -0.34], [-1.1, 0, 0]);
  add(group, new THREE.SphereGeometry(0.07, 6, 5), CREAM(), geometries, [0, 0.26, -0.52]);

  const head = new THREE.Object3D();
  head.position.set(0, 0.5, 0.32);
  group.add(head);
  add(head, new THREE.SphereGeometry(0.13, 8, 6), CLAY(), geometries, [0, 0.02, 0.06]);
  add(head, new THREE.ConeGeometry(0.04, 0.12, 5), CLAY(), geometries, [-0.09, 0.14, 0.0], [0, 0, 0.5]);
  add(head, new THREE.ConeGeometry(0.04, 0.12, 5), CLAY(), geometries, [0.09, 0.14, 0.0], [0, 0, -0.5]);
  add(head, new THREE.BoxGeometry(0.08, 0.04, 0.06), CREAM(), geometries, [0, -0.02, 0.14]);

  const legs = legsAt(group, geometries, {
    radius: 0.032,
    length: 0.34,
    spread: 0.1,
    inset: 0.18,
    material: CLAY(),
  });
  return { group, head, legs, geometries, height: 0.7 };
}

function buildBoar(): AnimalMesh {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'wild-boar';

  const body = add(group, new THREE.CapsuleGeometry(0.3, 0.62, 4, 8), MAT.bark(), geometries, [0, 0.62, 0]);
  body.rotation.x = Math.PI / 2;
  // A coarse ridge along the back.
  add(group, new THREE.ConeGeometry(0.08, 0.62, 5), MAT.bark(), geometries, [0, 0.82, -0.05], [Math.PI / 2, 0, 0]);

  const head = new THREE.Object3D();
  head.position.set(0, 0.66, 0.52);
  group.add(head);
  add(head, new THREE.SphereGeometry(0.2, 8, 6), MAT.bark(), geometries, [0, 0.02, 0.1]);
  add(head, new THREE.BoxGeometry(0.16, 0.12, 0.18), MAT.bark(), geometries, [0, -0.06, 0.24]);
  add(head, new THREE.ConeGeometry(0.04, 0.14, 4), MAT.woodDark(), geometries, [-0.1, 0.0, 0.3], [Math.PI / 2, 0, 0.2]);
  add(head, new THREE.ConeGeometry(0.04, 0.14, 4), MAT.woodDark(), geometries, [0.1, 0.0, 0.3], [Math.PI / 2, 0, -0.2]);

  const legs = legsAt(group, geometries, {
    radius: 0.055,
    length: 0.5,
    spread: 0.16,
    inset: 0.28,
    material: MAT.woodDark(),
  });
  return { group, head, legs, geometries, height: 1.0 };
}


export function buildFarmMesh(kind: FarmKind): AnimalMesh {
  const mesh = kind === 'goat' ? buildGoat()
    : kind === 'cow' ? buildCow()
    : kind === 'sheep' ? buildSheep()
    : kind === 'duck' ? buildDuck()
    : buildChicken();
  mergeGroupMeshes(mesh.group, { keepFirstMesh: false, track: mesh.geometries });
  return mesh;
}

export function buildWildMesh(kind: WildKind): AnimalMesh {
  const mesh = kind === 'hare' ? buildHare()
    : kind === 'pheasant' ? buildPheasant()
    : kind === 'fox' ? buildFox()
    : kind === 'boar' ? buildBoar()
    : buildDeer();
  mergeGroupMeshes(mesh.group, { keepFirstMesh: false, track: mesh.geometries });
  return mesh;
}

export interface PenProp {
  group: THREE.Group;
  geometries: THREE.BufferGeometry[];
}

/** The hen coop: a raised box on four legs, open toward +z with a nesting box. */
export function buildCoop(): PenProp {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'hen-coop';

  for (const x of [-0.32, 0.32]) {
    for (const z of [-0.26, 0.26]) {
      add(group, new THREE.CylinderGeometry(0.035, 0.045, 0.32, 6), MAT.woodDark(), geometries, [x, 0.16, z]);
    }
  }
  add(group, new THREE.BoxGeometry(0.9, 0.46, 0.72), MAT.woodPlank(), geometries, [0, 0.55, 0]);
  add(group, new THREE.BoxGeometry(1.02, 0.06, 0.86), MAT.roofTerracotta(), geometries, [0, 0.8, -0.02], [-0.12, 0, 0]);
  // The nesting box sits low in the front wall, where the eggs are lifted from.
  add(group, new THREE.BoxGeometry(0.36, 0.26, 0.08), MAT.woodDark(), geometries, [0, 0.46, 0.37]);
  add(group, new THREE.BoxGeometry(0.3, 0.05, 0.1), MAT.rope(), geometries, [0, 0.34, 0.38], [0.3, 0, 0]);
  mergeGroupMeshes(group, { keepFirstMesh: false, track: geometries });
  return { group, geometries };
}

/** A lean-to for the goat and the cow: four posts under a sloped thatch. */
export function buildShelter(): PenProp {
  const geometries: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  group.name = 'animal-shelter';

  for (const x of [-0.95, 0.95]) {
    add(group, new THREE.CylinderGeometry(0.055, 0.065, 1.85, 6), MAT.woodDark(), geometries, [x, 0.92, -0.6]);
    add(group, new THREE.CylinderGeometry(0.045, 0.055, 1.3, 6), MAT.woodDark(), geometries, [x, 0.65, 0.6]);
    add(group, new THREE.BoxGeometry(0.06, 0.07, 1.5), MAT.woodPlank(), geometries, [x, 1.32, 0], [-0.24, 0, 0]);
  }
  add(group, new THREE.BoxGeometry(2.3, 0.09, 1.7), MAT.rope(), geometries, [0, 1.5, -0.02], [-0.24, 0, 0]);
  mergeGroupMeshes(group, { keepFirstMesh: false, track: geometries });
  return { group, geometries };
}
