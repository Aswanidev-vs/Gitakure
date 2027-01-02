import * as THREE from 'three';
import { box, taperedCylinder, blob, cone } from '@/game/procedural/geometry';
import { Rng } from '@/utils/rng';
import { createAnimeFaceTexture, createFaceCap, type CharacterExpression } from './CharacterFactory';
import { createContactShadow } from './contactShadow';
import { mergeRigPivots } from './mergeRigMeshes';
import { TOON_GRADIENT_MAP } from '@/game/procedural/materials';
import type { CollisionResolver, CylinderCollider } from '@/game/systems/MovementSystem';

const toon = (color: number) => new THREE.MeshToonMaterial({ color, gradientMap: TOON_GRADIENT_MAP });

/** Ring of thin pleat strips hugging a skirt cone, alternating two cloth shades. */
function pleatRing(
  parent: THREE.Object3D,
  matA: THREE.Material,
  matB: THREE.Material,
  count: number,
  radius: number,
  y: number,
  height: number,
  width: number,
  tilt: number,
): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const g = new THREE.Group();
    g.position.set(Math.sin(a) * radius, y, Math.cos(a) * radius);
    g.rotation.y = a;
    parent.add(g);
    part(g, box(width, height, 0.014), i % 2 === 0 ? matA : matB, 0, 0, 0, -tilt, 0, 0);
  }
}

function part(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  parent.add(m);
  return m;
}

export type NPCRole = 'elder-man' | 'elder-woman' | 'child' | 'maiden' | 'farmer';

export type NPCScheduleEntry = { start: number; x: number; z: number };

/** What the villager can read about the moment before answering. */
export interface TalkContext {
  timeOfDay: number;
  weather: string;
  friendship: number;
}

export interface NPCParams {
  name: string;
  role: NPCRole;
  wanderRadius: number;
  seed: number;
  /** Optional daily waypoints (day fraction 0..1) for work/rest routines. */
  schedule?: NPCScheduleEntry[];
}

export type NPCSchedule = NPCScheduleEntry[];

/**
 * Peaceful Villager NPCs matching the 5 designs in Image 4.
 * Features custom procedural attire, hair, accessories (hats, beards, tools),
 * wander pathing, and friendly atmospheric dialogue (Image 8).
 */
export class NPC {
  readonly group: THREE.Group;
  readonly name: string;
  readonly role: NPCRole;
  private home: THREE.Vector3;
  private target: THREE.Vector3;
  private speed = 0.85;
  private wanderRadius = 4.5;
  private talkYaw = 0;
  private waitTimer = 0;
  private walking = false;
  private walkPhase = 0;
  private parts: {
    armL: THREE.Group;
    armR: THREE.Group;
    legL: THREE.Group;
    legR: THREE.Group;
    torso: THREE.Group;
    head: THREE.Group;
  };
  private rng: Rng;
  private isTalking = false;
  private greetCooldown = 0;
  private waveTimer = 0;
  /** Live face redraw from the canvas texture; null until the rig is built. */
  private faceUpdate: ((expr: CharacterExpression) => void) | null = null;
  private baseExpression: CharacterExpression = 'smile';
  /** Seconds until a reaction expression relaxes back to the base face. */
  private expressionLeft = 0;
  private schedule: NPCScheduleEntry[] = [];
  private scheduledPos: THREE.Vector3 | null = null;
  private readonly nextPosition = new THREE.Vector3();
  private gltfMixer: THREE.AnimationMixer | null = null;
  private gltfIdle: THREE.AnimationAction | null = null;
  private gltfWalk: THREE.AnimationAction | null = null;
  private gltfActive: THREE.AnimationAction | null = null;

  constructor(params: NPCParams, home: THREE.Vector3) {
    this.name = params.name;
    this.role = params.role;
    this.home = home.clone();
    this.target = home.clone();
    this.wanderRadius = THREE.MathUtils.clamp(params.wanderRadius, 2.5, 5.0);
    this.schedule = params.schedule ? [...params.schedule].sort((a, b) => a.start - b.start) : [];
    this.rng = new Rng(params.seed);
    this.group = new THREE.Group();
    this.group.name = `npc-${params.name}`;
    this.group.add(createContactShadow(0.95, 0.42));

    const skinMat = new THREE.MeshToonMaterial({ color: 0xfce4c8, gradientMap: TOON_GRADIENT_MAP });

    // Build specific clothing and hair based on Role from Image 4
    const rig = this.buildRoleRig(params.role, skinMat);
    this.parts = rig;

    // Scale child slightly smaller (Haru)
    if (params.role === 'child') {
      this.group.scale.set(0.78, 0.78, 0.78);
      this.speed = 0.95;
    }

    this.group.position.copy(home);

    // Optional real GLTF character visual (same Mixamo skeleton as player).
    void this.loadGltfVisual(params.role);
  }

  private async loadGltfVisual(role: NPCRole): Promise<void> {
    try {
      const { GltfCharacterLoader } = await import('@/game/entities/GltfCharacterLoader');
      const { loadClips, retargetClipToRig, filterClipTracksToRig } = await import('@/game/animations/clipLoader');
      // Distinct model per role (no shared NPC/player defaults).
      const urlByRole: Record<NPCRole, string> = {
        maiden: '/assets/models/characters/claire.glb',
        'elder-woman': '/assets/models/characters/aj.glb',
        'elder-man': '/assets/models/characters/big-vegas.glb',
        farmer: '/assets/models/characters/castle-guard-01.glb',
        child: '/assets/models/characters/akai-e-espiritu.glb',
      };
      const url = urlByRole[role];
      const loader = new GltfCharacterLoader();
      const { scene, animations, mixer } = await loader.load(url);
      if (!mixer) return;
      const clips = animations.map((c) => filterClipTracksToRig(retargetClipToRig(c, scene), scene));
      try {
        const baked = await loadClips([
          '/assets/animations/idle_mixamo.json',
          '/assets/animations/walk_mixamo.json',
        ]);
        for (const c of baked) clips.push(filterClipTracksToRig(retargetClipToRig(c, scene), scene));
      } catch { /* optional */ }

      // Hide procedural rig meshes but keep group for position/logic.
      this.group.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) { (obj as THREE.Mesh).visible = false; }
      });
      // Keep contact shadow (first child) visible.
      const shadow = this.group.children[0];
      if (shadow) shadow.visible = true;

      scene.name = 'npc-gltf';
      // Scale child down a bit more for visual variety.
      if (role === 'child') scene.scale.multiplyScalar(0.85);
      this.group.add(scene);

      this.gltfMixer = mixer;
      const pick = (want: 'idle'|'walk') => {
        const wantTokens = want === 'idle' ? ['idle'] : ['walk'];
        let found: THREE.AnimationClip | null = null;
        for (const c of clips) {
          const n = c.name.toLowerCase();
          if (wantTokens.some((w) => n.includes(w))) { found = c; break; }
        }
        return found ? mixer.clipAction(found) : null;
      };
      this.gltfIdle = pick('idle');
      this.gltfWalk = pick('walk');
      if (this.gltfIdle) { this.gltfIdle.enabled = true; this.gltfIdle.setEffectiveWeight(1).play(); this.gltfActive = this.gltfIdle; }
      else if (this.gltfWalk) { this.gltfWalk.enabled = true; this.gltfWalk.setEffectiveWeight(1).play(); this.gltfActive = this.gltfWalk; }
    } catch {
      // keep procedural rig
    }
  }

  private buildRoleRig(role: NPCRole, skinMat: THREE.Material) {
    const torso = new THREE.Group();
    torso.position.y = 1.0;
    const head = new THREE.Group();
    head.position.y = 1.55;
    const armL = new THREE.Group();
    armL.position.set(-0.3, 1.34, 0);
    const armR = new THREE.Group();
    armR.position.set(0.3, 1.34, 0);
    const legL = new THREE.Group();
    legL.position.set(-0.14, 0.66, 0);
    const legR = new THREE.Group();
    legR.position.set(0.14, 0.66, 0);

    // Rounded head with a curved face patch that wraps the front (never seen
    // floating off the head from behind like a billboard).
    part(head, blob(0.26, 1, 12), skinMat);
    const isFemaleRole = role === 'elder-woman' || role === 'maiden';
    const baseExpr: CharacterExpression = role === 'maiden' ? 'happy' : 'smile';
    const { texture: faceTex, updateExpression } = createAnimeFaceTexture(
      isFemaleRole ? 'female' : 'male',
      baseExpr,
      '#fce4c8',
    );
    this.faceUpdate = updateExpression;
    this.baseExpression = baseExpr;
    const face = new THREE.Mesh(createFaceCap(0.266), new THREE.MeshToonMaterial({ map: faceTex }));
    face.castShadow = true;
    head.add(face);

    const hairDark = toon(0x2a2220);
    const sandal = toon(0x55402d);
    const feet = (groupL: THREE.Group, groupR: THREE.Group, y = -0.64) => {
      for (const g of [groupL, groupR]) {
        part(g, box(0.11, 0.035, 0.2), sandal, 0, y, 0.04);
        part(g, box(0.115, 0.018, 0.05), sandal, 0, y + 0.04, 0.09);
      }
    };

    if (role === 'elder-man') {
      // Dark tan kimono, indigo obi, white hair and long beard.
      const kimono = toon(0x7d6447);
      const obi = toon(0x335f8a);
      const pants = toon(0x34302c);
      const white = toon(0xe8e4dc);
      part(torso, taperedCylinder(0.23, 0.27, 0.5, 10), kimono, 0, -0.18);
      part(torso, taperedCylinder(0.245, 0.245, 0.16, 10), obi, 0, -0.2);
      part(torso, box(0.09, 0.26, 0.035), white, -0.07, 0.13, 0.235, 0, 0, -0.5);
      part(torso, box(0.09, 0.26, 0.035), white, 0.07, 0.13, 0.245, 0, 0, 0.5);
      part(head, blob(0.27, 0.7, 10), white, 0, 0.11, -0.04);
      part(head, blob(0.17, 0.85, 9), white, 0, -0.06, -0.11);
      part(head, blob(0.15, 0.9, 8), white, 0, -0.16, 0.16);
      // Three swept beard tufts fanning out from the beard.
      for (const a of [-0.3, 0, 0.3]) part(head, blob(0.06, 0.7, 6), white, a, 0.2, 0.2, 0, 0, -a);
      // Hiroshi walks with a slight stoop.
      torso.rotation.x = 0.08;
      for (const a of [armL, armR]) {
        part(a, taperedCylinder(0.15, 0.1, 0.4, 8), kimono, 0, -0.4);
        part(a, blob(0.055, 1, 6), skinMat, 0, -0.46);
      }
      // Wooden walking stick gripped in the right hand, resting on the ground.
      const stick = toon(0x6b4a2f);
      part(armR, taperedCylinder(0.022, 0.028, 0.9, 6), stick, 0, -1.34, 0.05);
      part(armR, blob(0.04, 0.8, 6), stick, 0, -0.44, 0.05);
      for (const l of [legL, legR]) part(l, taperedCylinder(0.12, 0.09, 0.62, 7), pants, 0, -0.62);
      feet(legL, legR, -0.64);
    } else if (role === 'elder-woman') {
      // Plum kimono, lavender skirt, silver hair in a bun.
      const plum = toon(0x6b3a58);
      const lavender = toon(0x98869a);
      const lavenderShade = toon(0x7c6c80);
      const silver = toon(0x4f565c);
      part(torso, taperedCylinder(0.22, 0.26, 0.48, 10), plum, 0, -0.16);
      part(torso, taperedCylinder(0.37, 0.22, 0.62, 10), lavender, 0, -0.78);
      pleatRing(torso, lavender, lavenderShade, 10, 0.372, -0.775, 0.54, 0.03, 0.24);
      part(torso, taperedCylinder(0.375, 0.375, 0.05, 10), plum, 0, -0.78);
      part(torso, box(0.09, 0.25, 0.035), toon(0xe8d9cc), -0.07, 0.12, 0.235, 0, 0, -0.5);
      part(torso, box(0.09, 0.25, 0.035), toon(0xe8d9cc), 0.07, 0.12, 0.245, 0, 0, 0.5);
      part(head, blob(0.27, 0.72, 10), silver, 0, 0.1, -0.04);
      part(head, blob(0.17, 0.85, 9), silver, 0, -0.05, -0.11);
      part(head, blob(0.13, 0.9, 8), silver, 0, 0.14, -0.26);
      part(head, blob(0.075, 1, 7), silver, -0.21, -0.02, -0.02);
      part(head, blob(0.075, 1, 7), silver, 0.21, -0.02, -0.02);
      for (const a of [armL, armR]) {
        part(a, taperedCylinder(0.15, 0.1, 0.4, 8), plum, 0, -0.4);
        part(a, blob(0.055, 1, 6), skinMat, 0, -0.46);
      }
      for (const l of [legL, legR]) part(l, taperedCylinder(0.08, 0.06, 0.5, 6), skinMat, 0, -0.5);
      feet(legL, legR, -0.52);
    } else if (role === 'child') {
      // Haru: teal tunic, brown shorts, playfully messy hair.
      const teal = toon(0x368e80);
      const shorts = toon(0x6a513c);
      part(torso, taperedCylinder(0.21, 0.24, 0.44, 9), teal, 0, -0.15);
      part(torso, taperedCylinder(0.23, 0.23, 0.1, 9), shorts, 0, -0.2);
      part(head, blob(0.27, 0.74, 10), hairDark, 0, 0.11, -0.04);
      part(head, blob(0.16, 0.85, 9), hairDark, 0, -0.05, -0.11);
      const tufts = [
        { x: -0.17, y: 0.23, rz: 0.5 }, { x: -0.06, y: 0.27, rz: 0.2 },
        { x: 0.06, y: 0.27, rz: -0.2 }, { x: 0.17, y: 0.23, rz: -0.5 },
      ];
      for (const t of tufts) part(head, blob(0.08, 0.7, 6), hairDark, t.x, t.y, 0.18, 0, 0, t.rz);
      for (const a of [armL, armR]) {
        part(a, taperedCylinder(0.12, 0.09, 0.38, 7), teal, 0, -0.38);
        part(a, blob(0.05, 1, 6), skinMat, 0, -0.44);
      }
      for (const l of [legL, legR]) part(l, taperedCylinder(0.1, 0.075, 0.6, 7), shorts, 0, -0.6);
      feet(legL, legR, -0.62);
    } else if (role === 'maiden') {
      // Aoi the flower maiden: white blouse, green vest, skirt and Sakura flower.
      const white = toon(0xf7efe1);
      const whiteShade = toon(0xd9cdb9);
      const green = toon(0x3b7746);
      const pink = toon(0xf2a2b8);
      part(torso, taperedCylinder(0.22, 0.26, 0.46, 10), white, 0, -0.16);
      part(torso, taperedCylinder(0.375, 0.22, 0.66, 10), white, 0, -0.8);
      pleatRing(torso, white, whiteShade, 10, 0.378, -0.795, 0.58, 0.03, 0.23);
      part(torso, taperedCylinder(0.38, 0.38, 0.05, 10), green, 0, -0.8);
      // Vest panels leave the white blouse showing down the front.
      part(torso, box(0.13, 0.42, 0.06), green, -0.16, -0.02, 0.235, 0, 0, -0.08);
      part(torso, box(0.13, 0.42, 0.06), green, 0.16, -0.02, 0.245, 0, 0, 0.08);
      part(torso, box(0.44, 0.42, 0.05), green, 0, -0.02, -0.25);
      part(head, blob(0.27, 0.74, 10), hairDark, 0, 0.1, -0.04);
      part(head, blob(0.16, 0.85, 9), hairDark, 0, -0.05, -0.11);
      for (let i = -2; i <= 2; i++) part(head, blob(0.075, 0.6, 6), hairDark, i * 0.085, 0.2, 0.2, 0, 0, i * 0.12);
      part(head, blob(0.13, 0.9, 8), hairDark, 0.22, 0.04, -0.14);
      part(head, taperedCylinder(0.045, 0.022, 0.4, 6), hairDark, -0.225, -0.32, 0.12, 0, 0, 0.06);
      part(head, taperedCylinder(0.045, 0.022, 0.4, 6), hairDark, 0.225, -0.32, 0.12, 0, 0, -0.06);
      part(head, blob(0.05, 0.6, 7), pink, 0.19, 0.14, 0.12);
      for (const a of [armL, armR]) {
        part(a, taperedCylinder(0.13, 0.1, 0.38, 8), white, 0, -0.38);
        part(a, blob(0.055, 1, 6), skinMat, 0, -0.44);
      }
      for (const l of [legL, legR]) part(l, taperedCylinder(0.08, 0.06, 0.5, 6), skinMat, 0, -0.5);
      feet(legL, legR, -0.52);
    } else {
      // Devan the farmer: straw kasa, work vest, indigo trousers and a hoe.
      const vest = toon(0x9d7b4d);
      const trousers = toon(0x3f5573);
      const straw = toon(0xddc491);
      const wood = toon(0x5a3e28);
      // Tan wrap top showing at the neckline beneath the work vest.
      part(torso, taperedCylinder(0.22, 0.25, 0.12, 10), toon(0xc2a06f), 0, 0.22);
      part(torso, taperedCylinder(0.24, 0.27, 0.5, 10), vest, 0, -0.18);
      part(head, blob(0.27, 0.74, 10), hairDark, 0, 0.08, -0.04);
      part(head, cone(0.46, 0.22, 10), straw, 0, 0.24);
      part(head, taperedCylinder(0.44, 0.3, 0.05, 10), straw, 0, 0.235);
      part(torso, taperedCylinder(0.028, 0.028, 1.35, 6), wood, 0.42, -0.2, 0.22, 0.12, 0, -0.06);
      part(torso, box(0.16, 0.09, 0.04), toon(0x565a5c), 0.5, 1.12, 0.3);
      for (const a of [armL, armR]) {
        part(a, taperedCylinder(0.14, 0.1, 0.4, 8), vest, 0, -0.4);
        part(a, blob(0.058, 1, 6), skinMat, 0, -0.46);
      }
      for (const l of [legL, legR]) part(l, taperedCylinder(0.13, 0.1, 0.62, 7), trousers, 0, -0.62);
      feet(legL, legR, -0.64);
    }

    this.group.add(torso, head, armL, armR, legL, legR);
    // Merge static cloth/hair/prop meshes within each pivot: one draw per
    // material per limb/group instead of dozens of small pieces per villager.
    mergeRigPivots([torso, head, armL, armR, legL, legR]);
    return { armL, armR, legL, legR, torso, head };
  }

  /**
   * Villagers answer the moment they are in: a close friend gets a warmer
   * line, rain and night get their own, and the role's everyday line is the
   * fallback. No branching tree, just a world that notices.
   */
  getDialogue(context?: TalkContext): string {
    const rain = context?.weather === 'lightRain' || context?.weather === 'heavyRain';
    const night = context !== undefined && (context.timeOfDay < 0.22 || context.timeOfDay >= 0.8);

    if (context && context.friendship >= 4) {
      switch (this.role) {
        case 'maiden':
          return 'You came back. I saved the shady spot by the garden for you.';
        case 'elder-man':
          return 'Ah, it is you. Sit a while; the river does not mind.';
        case 'elder-woman':
          return 'There you are. I set the kettle out when I heard your step.';
        case 'child':
          return "You're my friend! I saved you the best skipping stone.";
        case 'farmer':
          return 'Good to see you. Take a handful of tea leaves home with you.';
      }
    }

    if (rain) {
      switch (this.role) {
        case 'maiden':
          return 'The rain makes the whole garden smell sweet. Stay under the eaves a moment.';
        case 'elder-man':
          return 'Rain on the bridge is its own music. Listen.';
        case 'elder-woman':
          return 'Come in from the wet. Tea tastes better when the sky is grey.';
        case 'child':
          return "Puddles! I'm going to jump in every single one.";
        case 'farmer':
          return "The paddy drinks it up. So do I, if there's tea.";
      }
    }

    if (night) {
      switch (this.role) {
        case 'maiden':
          return 'The fireflies are out. I like the garden best when everyone else has gone home.';
        case 'elder-man':
          return 'At this hour the village belongs to the lanterns.';
        case 'elder-woman':
          return 'The crickets are louder than the river now.';
        case 'child':
          return "I'm not sleepy. The cat and I are on watch.";
        case 'farmer':
          return 'The fields are quiet now. Even the soil rests.';
      }
    }

    switch (this.role) {
      case 'maiden':
        return "It's such a beautiful day, isn't it? The gentle breeze from the river feels so peaceful.";
      case 'elder-man':
        return 'Take your time, traveler. In this village, nobody rushes. The river has flowed for centuries, and so shall our days.';
      case 'elder-woman':
        return 'Ah, have you listened to the crickets by the bridge yet? A warm cup of tea warms any quiet heart.';
      case 'child':
        return 'I saw orange butterflies down by the water! The cat was trying to catch them, but fell asleep instead!';
      case 'farmer':
        return 'The soil is rich and sweet this season. The coconut palms and riverbanks are flourishing.';
    }
  }

  get collisionRadius(): number {
    return this.role === 'child' ? 0.28 : 0.34;
  }

  get collisionHeight(): number {
    return (this.role === 'child' ? 1.38 : 1.75) * this.group.scale.y;
  }

  private readonly body: CylinderCollider = { x: 0, z: 0, radius: 0.34, top: 0 };
  private readonly dirScratch = new THREE.Vector3();
  private readonly sideScratch = new THREE.Vector3();
  private readonly secondScratch = new THREE.Vector3();
  private scheduledX = Number.NaN;
  private scheduledZ = Number.NaN;

  get collisionBody(): CylinderCollider {
    // One object per villager, refreshed in place: the per-tick blocker list is
    // built from these every frame and should not allocate.
    this.body.x = this.group.position.x;
    this.body.z = this.group.position.z;
    this.body.radius = this.collisionRadius;
    this.body.top = this.group.position.y + this.collisionHeight;
    return this.body;
  }

  /**
   * Move house: a married villager's days re-centre on the cottage instead of
   * their old post. The figure walks there through the normal schedule logic.
   * Returns the post it left, so a fresh journey can undo the move.
   */
  relocate(
    home: THREE.Vector3,
    schedule: NPCScheduleEntry[],
  ): { home: THREE.Vector3; schedule: NPCScheduleEntry[] } {
    const previous = { home: this.home.clone(), schedule: this.schedule.map((e) => ({ ...e })) };
    this.home.copy(home);
    this.target.copy(home);
    this.schedule = [...schedule].sort((a, b) => a.start - b.start);
    this.scheduledX = Number.NaN;
    this.scheduledZ = Number.NaN;
    this.scheduledPos = null;
    return previous;
  }

  /** Pick the scheduled waypoint for a world time fraction (0..1). */
  setWorldTime(t: number): void {
    if (this.schedule.length === 0) return;
    let entry = this.schedule[0]!;
    for (const e of this.schedule) if (e.start <= t) entry = e;
    if (entry.x === this.scheduledX && entry.z === this.scheduledZ) return;
    this.scheduledX = entry.x;
    this.scheduledZ = entry.z;
    this.scheduledPos = new THREE.Vector3(entry.x, this.home.y, entry.z);
    this.waitTimer = 0;
  }

  /** Flash a reaction expression; relaxes back to the role's base face. */
  setExpression(expr: CharacterExpression, seconds = 2.5): void {
    this.faceUpdate?.(expr);
    this.expressionLeft = seconds;
  }

  /**
   * Turns to face the player and stops moving during conversation.
   */
  talkTo(playerPos: THREE.Vector3, context?: TalkContext): string {
    this.setExpression(this.role === 'child' || this.role === 'maiden' ? 'happy' : 'smile');
    this.isTalking = true;
    this.walking = false;
    this.waitTimer = 8; // pause for 8 seconds after talking
    this.waveTimer = 1.2;

    // Turn smoothly toward the player over subsequent update() ticks.
    const dir = new THREE.Vector3().subVectors(playerPos, this.group.position);
    this.talkYaw = Math.atan2(dir.x, dir.z);

    return this.getDialogue(context);
  }

  update(
    dt: number,
    collision?: CollisionResolver,
    dynamicCylinders: readonly CylinderCollider[] = [],
    playerPos?: THREE.Vector3,
  ): void {
    this.gltfMixer?.update(dt);
    if (this.greetCooldown > 0) this.greetCooldown -= dt;
    if (this.waveTimer > 0) this.waveTimer = Math.max(0, this.waveTimer - dt);
    if (this.expressionLeft > 0) {
      this.expressionLeft -= dt;
      if (this.expressionLeft <= 0) this.faceUpdate?.(this.baseExpression);
    }
    // Follow the ground (or bridge deck) instead of freezing at spawn height.
    if (collision) {
      this.group.position.y = collision.surfaceHeightAt(
        this.group.position.x, this.group.position.z, this.group.position.y,
      );
    }
    // Subtle living-village awareness: glance warmly at a passing player.
    if (!this.isTalking && !this.walking && playerPos) {
      const pdx = playerPos.x - this.group.position.x;
      const pdz = playerPos.z - this.group.position.z;
      const pdistSq = pdx * pdx + pdz * pdz;
      if (pdistSq < 4.2 * 4.2 && pdistSq > 0.25) {
        const yaw = Math.atan2(pdx, pdz);
        let diff = yaw - this.group.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.group.rotation.y += THREE.MathUtils.clamp(diff, -2.8 * dt, 2.8 * dt);
        if (this.greetCooldown <= 0) {
          this.greetCooldown = 14;
          this.setExpression('smile', 2.0);
          this.waveTimer = 0.9;
        }
      }
    }
    if (this.isTalking) {
      this.waitTimer -= dt;
      if (this.waitTimer <= 0) {
        this.isTalking = false;
      }
      // Smoothly lerp toward the player while conversing (documented dt * 5).
      this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, this.talkYaw, dt * 5);
      this.animateIdle();
      this.setGltfLocomotion(false);
      return;
    }

    if (!this.walking) {
      this.waitTimer -= dt;
      // Scheduled villagers head to their work/rest waypoint instead of
      // wandering aimlessly around home.
      if (this.scheduledPos && this.group.position.distanceTo(this.scheduledPos) > 0.6) {
        this.target.copy(this.scheduledPos);
        this.walking = true;
      } else if (this.waitTimer <= 0) {
        // Pick a new wander target within radius of home.
        const a = this.rng.range(0, Math.PI * 2);
        const d = this.rng.range(2.5, this.wanderRadius);
        this.target.set(this.home.x + Math.cos(a) * d, this.home.y, this.home.z + Math.sin(a) * d);
        this.walking = true;
      }
      this.animateIdle();
      return;
    }

    // Move toward target
    const dir = this.dirScratch.subVectors(this.target, this.group.position);
    dir.y = 0;
    const dist = dir.length();
    if (dist < 0.3) {
      this.walking = false;
      this.waitTimer = this.rng.range(3, 7);
      return;
    }
    dir.normalize();
    this.nextPosition.copy(this.group.position).addScaledVector(dir, Math.min(this.speed * dt, dist));
    collision?.resolvePosition(this.nextPosition, this.collisionRadius, this.collisionHeight, dynamicCylinders);

    // A blocked waypoint should not make a villager phase through the object
    // or vibrate forever against it. Try a small lateral step first so paths
    // naturally slide around posts and corners; if both sides are blocked,
    // pause and choose another wander target on the next cycle.
    const moved = this.nextPosition.distanceToSquared(this.group.position);
    const intended = Math.min(this.speed * dt, dist);
    if (moved < Math.max(0.00001, intended * intended * 0.08)) {
      const side = this.sideScratch.set(-dir.z, 0, dir.x);
      const sideStep = Math.min(this.speed * dt, dist * 0.45);
      const first = this.nextPosition.copy(this.group.position).addScaledVector(side, sideStep);
      collision?.resolvePosition(first, this.collisionRadius, this.collisionHeight, dynamicCylinders);
      const firstProgress = first.distanceToSquared(this.target);

      const second = this.secondScratch.copy(this.group.position).addScaledVector(side, -sideStep);
      collision?.resolvePosition(second, this.collisionRadius, this.collisionHeight, dynamicCylinders);
      const secondProgress = second.distanceToSquared(this.target);

      if (first.distanceToSquared(this.group.position) > 0.00001 && firstProgress <= secondProgress) {
        this.nextPosition.copy(first);
      } else if (second.distanceToSquared(this.group.position) > 0.00001) {
        this.nextPosition.copy(second);
      } else {
        this.walking = false;
        this.waitTimer = this.rng.range(1.5, 3.5);
        this.animateIdle();
        return;
      }
    }
    this.nextPosition.y = collision
      ? collision.surfaceHeightAt(this.nextPosition.x, this.nextPosition.z, this.group.position.y)
      : this.nextPosition.y;
    this.group.position.copy(this.nextPosition);

    // Smooth turn towards movement direction
    const targetYaw = Math.atan2(dir.x, dir.z);
    this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, targetYaw, dt * 5);

    // Walk animation
    this.walkPhase += dt * 6;
    const legSwing = Math.sin(this.walkPhase) * 0.45;
    this.parts.legL.rotation.x = legSwing;
    this.parts.legR.rotation.x = -legSwing;
    this.parts.armL.rotation.x = -legSwing * 0.7;
    this.parts.armR.rotation.x = legSwing * 0.7;
    this.parts.torso.position.y = 1.0 + Math.abs(Math.sin(this.walkPhase)) * 0.02;
    this.setGltfLocomotion(true);
  }

  private setGltfLocomotion(walking: boolean): void {
    if (!this.gltfMixer) return;
    const next = walking ? (this.gltfWalk ?? this.gltfIdle) : (this.gltfIdle ?? this.gltfWalk);
    if (!next || next === this.gltfActive) return;
    next.reset().setEffectiveWeight(1).play();
    if (this.gltfActive) this.gltfActive.crossFadeTo(next, 0.25, false);
    this.gltfActive = next;
  }

  private animateIdle(): void {
    this.setGltfLocomotion(false);
    const time = performance.now() * 0.0016;
    const breathe = Math.sin(time) * 0.012;
    const weight = Math.sin(time * 0.5) * 0.015;
    this.parts.legL.rotation.x = weight * 0.4;
    this.parts.legR.rotation.x = -weight * 0.4;
    this.parts.armL.rotation.x = Math.sin(time * 0.8) * 0.025 + weight;
    if (this.waveTimer > 0) {
      const w = this.waveTimer;
      this.parts.armR.rotation.x = -0.9 + Math.sin(time * 6) * 0.35 * w;
      this.parts.armR.rotation.z = Math.sin(time * 6) * 0.25 * w;
    } else {
      this.parts.armR.rotation.x = -Math.sin(time * 0.8) * 0.025 - weight;
      this.parts.armR.rotation.z = 0;
    }
    this.parts.torso.position.y = 1.0 + breathe;
    this.parts.torso.position.x = weight * 0.6;
    this.parts.head.position.y = 1.55 + breathe * 0.6 + Math.sin(time * 0.7) * 0.006;
    this.parts.head.rotation.y = Math.sin(time * 0.35) * 0.08;
  }

  dispose(): void {
    if (this.gltfMixer) { this.gltfMixer.stopAllAction(); this.gltfMixer = null; }
    this.group.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        for (const value of Object.values(mat)) {
          if (value instanceof THREE.Texture) value.dispose();
        }
        mat.dispose();
      }
    });
    this.group.clear();
  }
}
