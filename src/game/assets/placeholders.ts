import * as THREE from 'three';

// Procedural stand-ins so the world renders before the art pipeline ships a
// single .glb. Each placeholder is a real, lit low-poly mesh — never a grey box
// and never a labelled empty slot — and every builder is deterministic.

export type PlaceholderKind =
  | 'character'
  | 'crop'
  | 'fish'
  | 'tool'
  | 'lantern'
  | 'animal'
  | 'prop';

/** Cheap, cached materials: one instance per palette entry. */
const PALETTE = {
  clay: new THREE.Color(0xa9623f),
  teal: new THREE.Color(0x3f8b83),
  palm: new THREE.Color(0x4f7c3a),
  sakura: new THREE.Color(0xe3a7b4),
  straw: new THREE.Color(0xd2b06a),
  stone: new THREE.Color(0x8a867c),
  ink: new THREE.Color(0x2c2b28),
  cream: new THREE.Color(0xf0e4cd),
};

const materialCache = new Map<number, THREE.MeshStandardMaterial>();

function mat(color: THREE.ColorRepresentation, opts: { rough?: number; metal?: number } = {}): THREE.MeshStandardMaterial {
  const key = new THREE.Color(color).getHex() * 10 + (opts.metal && opts.metal > 0 ? 1 : 0);
  const cached = materialCache.get(key);
  if (cached) return cached;
  const created = new THREE.MeshStandardMaterial({
    color,
    roughness: opts.rough ?? 0.85,
    metalness: opts.metal ?? 0.05,
    flatShading: true,
  });
  materialCache.set(key, created);
  return created;
}

/** Map an asset id onto the family of stand-in that reads best for it. */
export function placeholderKind(id: string): PlaceholderKind {
  const key = id.toLowerCase();
  if (/(character|player|npc|villager|avatar|mito|peasant)/.test(key)) return 'character';
  // Animal before crop: "rice_cow" is a cow that happens to live near the paddy.
  if (/(cow|goat|chicken|hen|duck|cat|dog|deer|boar|rabbit|animal)/.test(key)) return 'animal';
  // Tool before fish: a "fishing_rod" is a rod, not a fish.
  if (/(hat|knife|rod|hoe|axe|tool|net|basket)/.test(key)) return 'tool';
  if (/(lantern|lamp|light|diya|torch|candle)/.test(key)) return 'lantern';
  if (/(fish|carp|koi|eel|prawn)/.test(key)) return 'fish';
  if (/(crop|seed|sprout|rice|paddy|banana|plant|tree|bush|shrub)/.test(key)) return 'crop';
  return 'prop';
}

function buildCharacter(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.62, 4, 8), mat(PALETTE.clay));
  body.position.y = 1.02;
  g.add(body);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.2, 1), mat(PALETTE.cream));
  head.position.y = 1.62;
  g.add(head);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.205, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62), mat(PALETTE.ink));
  hair.position.y = 1.66;
  g.add(hair);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.4, 3, 6), mat(PALETTE.clay));
    arm.position.set(side * 0.32, 1.1, 0);
    arm.rotation.z = side * 0.12;
    g.add(arm);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.42, 3, 6), mat(PALETTE.ink));
    leg.position.set(side * 0.12, 0.36, 0);
    g.add(leg);
  }
  return g;
}

function buildCrop(): THREE.Group {
  const g = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.55, 6), mat(PALETTE.palm));
  stem.position.y = 0.28;
  g.add(stem);
  for (let i = 0; i < 4; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 4), mat(PALETTE.teal));
    const a = (i / 4) * Math.PI * 2;
    leaf.position.set(Math.cos(a) * 0.1, 0.52, Math.sin(a) * 0.1);
    leaf.rotation.set(Math.cos(a) * 0.6, a, Math.sin(a) * 0.6);
    g.add(leaf);
  }
  const bud = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), mat(PALETTE.sakura));
  bud.position.y = 0.62;
  g.add(bud);
  return g;
}

function buildFish(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mat(PALETTE.teal, { rough: 0.35, metal: 0.3 }));
  body.scale.set(1.6, 0.85, 0.7);
  g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 4), mat(PALETTE.teal, { rough: 0.35, metal: 0.3 }));
  tail.rotation.z = Math.PI / 2;
  tail.position.x = -0.26;
  g.add(tail);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), mat(PALETTE.ink));
  eye.position.set(0.16, 0.05, 0.09);
  g.add(eye);
  return g;
}

function buildTool(): THREE.Group {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.75, 6), mat(PALETTE.straw));
  handle.position.y = 0.37;
  g.add(handle);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.1), mat(PALETTE.stone, { rough: 0.5, metal: 0.4 }));
  head.position.y = 0.72;
  g.add(head);
  return g;
}

function buildLantern(): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.08, 6), mat(PALETTE.stone));
  base.position.y = 0.04;
  g.add(base);
  const shade = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.26, 0.2), mat(PALETTE.cream));
  shade.position.y = 0.22;
  g.add(shade);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), new THREE.MeshBasicMaterial({ color: 0xffc06a }));
  flame.position.y = 0.22;
  g.add(flame);
  return g;
}

function buildAnimal(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.5, 4, 8), mat(PALETTE.cream));
  body.rotation.z = Math.PI / 2;
  body.position.y = 0.55;
  g.add(body);
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), mat(PALETTE.clay));
  head.position.set(0.42, 0.7, 0);
  g.add(head);
  for (const [x, z] of [[0.24, 0.14], [0.24, -0.14], [-0.24, 0.14], [-0.24, -0.14]] as const) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.42, 5), mat(PALETTE.clay));
    leg.position.set(x, 0.22, z);
    g.add(leg);
  }
  return g;
}

function buildProp(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22, 0), mat(PALETTE.stone));
  body.position.y = 0.2;
  g.add(body);
  return g;
}

const BUILDERS: Record<PlaceholderKind, () => THREE.Group> = {
  character: buildCharacter,
  crop: buildCrop,
  fish: buildFish,
  tool: buildTool,
  lantern: buildLantern,
  animal: buildAnimal,
  prop: buildProp,
};

/** A fresh procedural stand-in for `id`, centred on its own feet. */
export function createPlaceholder(id: string): THREE.Group {
  const group = BUILDERS[placeholderKind(id)]();
  group.name = `placeholder:${id}`;
  group.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return group;
}

export function disposePlaceholderMaterials(): void {
  for (const material of materialCache.values()) material.dispose();
  materialCache.clear();
}
