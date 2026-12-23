import * as THREE from 'three';
import { TerrainSystem } from './TerrainSystem';
import { createHouse } from '@/game/procedural/buildings/house';
import { createTorii } from '@/game/procedural/buildings/torii';
import { createBridge } from '@/game/procedural/buildings/bridge';
import { createShrineSanctuary } from '@/game/procedural/buildings/shrine';
import {
  createRock, createStoneLantern, createPaddyPlot, createRiverBoat, createPagoda, createThresholdCluster,
  createStoneWallSegment, createWoodenFenceSegment, createWoodenGate, createSteppingStones,
  createFlowerPlanter, createFlowerPotCluster, createWovenBasket, createFirewoodStack, createDryingRack,
  createSignpost, createMarketStallDressing, createSmallStoneShrine, createClothLine, createPaperLantern,
} from '@/game/procedural/props';
import { createChayaKada, createStoneWell, createRiverGhat, createChappals } from '@/game/procedural/dressing';
import { createGhibliTree } from '@/game/procedural/vegetation/ghibliTree';
import { createGhibliCottage } from '@/game/procedural/buildings/ghibliCottage';
import { MAT } from '@/game/procedural/materials';
import { box } from '@/game/procedural/geometry';
import type { WalkableArch } from '@/game/systems/MovementSystem';

// house.ts: verandaDepth = 1.38 * rng.range(0.92, 1.14) on the door (+Z) side.
// Threshold dressing clears this reach so no prop lands under the deck or in
// the step lane (the house steps span local x -1.35..0.55).
const VERANDA_REACH = 1.38 * 1.14;

// Places a small handcrafted-feeling village on the plateau: a few houses,
// a shrine gate, a bridge over the river, stone paths, and a campfire spot.

export interface VillageResult {
  group: THREE.Group;
  campfirePosition: THREE.Vector3;
  benchPosition: THREE.Vector3;
  colliders: Array<{ min: THREE.Vector3; max: THREE.Vector3 }>;
  walkableArches: WalkableArch[];
  trunks: Array<{ x: number; z: number; radius: number; top: number }>;
}

export class VillageGenerator {
  readonly group = new THREE.Group();
  readonly campfirePosition = new THREE.Vector3();
  readonly benchPosition = new THREE.Vector3();
  readonly colliders: Array<{ min: THREE.Vector3; max: THREE.Vector3 }> = [];
  readonly walkableArches: WalkableArch[] = [];
  readonly trunks: Array<{ x: number; z: number; radius: number; top: number }> = [];

  constructor(private terrain: TerrainSystem) {
    this.group.name = 'village';
  }

  /** Axis-aligned collider for a solid landmark, slightly inset at the base. */
  private addBoxCollider(x: number, y: number, z: number, hx: number, hy: number, hz: number): void {
    this.colliders.push({
      min: new THREE.Vector3(x - hx, y, z - hz),
      max: new THREE.Vector3(x + hx, y + hy, z + hz),
    });
  }

  /**
   * Collider for a rotated box: the tight axis-aligned bounds of the rotated
   * footprint. House meshes carry a yaw, so an unrotated AABB either clipped
   * corners the player could walk through or blocked air beside the walls.
   */
  private addRotatedBoxCollider(
    x: number, y: number, z: number, hx: number, hy: number, hz: number, rotY: number,
  ): void {
    const cos = Math.abs(Math.cos(rotY));
    const sin = Math.abs(Math.sin(rotY));
    this.addBoxCollider(x, y, z, cos * hx + sin * hz, hy, sin * hx + cos * hz);
  }

  /** Map a house-local (lx, lz) offset to world XZ using the house yaw. */
  private houseOffset(x: number, z: number, rot: number, lx: number, lz: number): { x: number; z: number } {
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    return { x: x + lx * cos + lz * sin, z: z - lx * sin + lz * cos };
  }

  /**
   * §7.7 "props, dressed not scattered": the hashed kalash / brass lamp / coir
   * coil cluster at a house door, offset along local +Z (the veranda side in
   * house.ts), seated on the terrain and rotated with the house.
   */
  private placeDoorDressing(x: number, z: number, rot: number, lx: number, lz: number, seed: number): void {
    const at = this.houseOffset(x, z, rot, lx, lz);
    const cluster = createThresholdCluster({ seed });
    cluster.position.set(at.x, this.terrain.heightAt(at.x, at.z), at.z);
    cluster.rotation.y = rot;
    this.group.add(cluster);
  }

  /** Chappals on a coir mat beside a door's top step, rotated with the house. */
  private placeChappals(x: number, z: number, rot: number, lx: number, lz: number): void {
    const at = this.houseOffset(x, z, rot, lx, lz);
    const chappals = createChappals();
    chappals.position.set(at.x, this.terrain.heightAt(at.x, at.z), at.z);
    chappals.rotation.y = rot;
    this.group.add(chappals);
  }

  build(): VillageResult {
    // Kept for the campfire/bench vista and secondary props; the landmark
    // footprints themselves now follow the exact §7.3 coordinate map.
    const cx = 18;
    const cz = -10;

    // Four minka at the documented footprints (spec §7.3). `clusterX` nudges
    // the threshold cluster along the frontage to stay beside the steps and on
    // the higher ground where the yard slopes; negative puts it left of the steps.
    const houseSpots: Array<{
      x: number; z: number; w: number; d: number;
      style: 'japanese' | 'kerala'; rot: number; secondFloor?: boolean;
      clusterX?: number; chappals?: boolean;
    }> = [
      { x: -11, z: 8, w: 9, d: 7, style: 'japanese', rot: 0.25 },
      { x: 10, z: 16, w: 8, d: 6.5, style: 'kerala', rot: -0.35, clusterX: 3.0 },
      { x: -13, z: -14, w: 10, d: 7.5, style: 'japanese', rot: 0.15, secondFloor: true, clusterX: -2.0, chappals: true },
      { x: 11, z: -18, w: 8.5, d: 6.5, style: 'kerala', rot: -0.2, chappals: true },
    ];
    const worldSeed = this.terrain.opts.seed;
    for (const spot of houseSpots) {
      // Seat the pad on the rendered terrain: a fixed pad height floats a
      // house wherever the ground happens to be lower.
      const y = this.terrain.heightAt(spot.x, spot.z);
      const house = createHouse({
        width: spot.w,
        depth: spot.d,
        style: spot.style,
        hasSecondFloor: spot.secondFloor ?? false,
        seed: (spot.x * 31 + spot.z) | 0,
        // All four main village houses sit on the spawn lane: richer roof
        // sampling, lattice, braces and plinth wear; outer farmhouse stays standard.
        detail: 'hero',
      });
      house.position.set(spot.x, y, spot.z);
      house.rotation.y = spot.rot;
      this.group.add(house);
      this.addRotatedBoxCollider(spot.x, y, spot.z, spot.w * 0.42, spot.secondFloor ? 7 : 3.6, spot.d * 0.42, spot.rot);

      // Mossy river-stone pad supporting the raised yard (spec §2.2).
      this.buildFoundationWall(spot.x, y, spot.z, spot.w, spot.d);

      // §7.7 threshold dressing: kalash + brass lamp + coir coil cluster just
      // outside the veranda, rotated with the house, plus chappals at two doors.
      const doorSeed = (worldSeed * 131 + (spot.x * 31 + spot.z) * 7 + 5) | 0;
      const clusterZ = spot.d / 2 + VERANDA_REACH + 0.72;
      this.placeDoorDressing(spot.x, spot.z, spot.rot, spot.clusterX ?? 2.1, clusterZ, doorSeed);
      if (spot.chappals) {
        this.placeChappals(spot.x, spot.z, spot.rot, 0.86, spot.d / 2 + VERANDA_REACH + 0.36);
      }
    }

    // Vermilion torii straddling the main road at the shrine approach.
    const toriiX = -1;
    const toriiZ = -38;
    const torii = createTorii({ seed: 42, width: 5.2, height: 4.8, postThickness: 0.3, detail: 'hero' });
    torii.position.set(toriiX, this.terrain.heightAt(toriiX, toriiZ), toriiZ);
    torii.rotation.y = 0.05;
    this.group.add(torii);
    // The gate is walkable between its posts; collide only with the posts.
    for (const side of [-1, 1]) {
      const px = toriiX + side * 2.35;
      this.addBoxCollider(px, this.terrain.heightAt(px, toriiZ), toriiZ, 0.25, 4.8, 0.25);
    }

    // Four-tiered pagoda silhouette framed behind the torii (spec §4.3).
    // x=0 is inside the river channel at this z, so stand it on the east bank.
    const pagodaZ = -72;
    const pagodaX = this.terrain.riverCenterAt(pagodaZ) + this.terrain.opts.riverHalfWidth + 2;
    const pagoda = createPagoda({ tiers: 4, height: 14 });
    pagoda.position.set(pagodaX, this.terrain.heightAt(pagodaX, pagodaZ), pagodaZ);
    this.group.add(pagoda);
    this.addBoxCollider(pagodaX, this.terrain.heightAt(pagodaX, pagodaZ), pagodaZ, 1.7, 6, 1.7);

    // Kavu-Jinja Sacred Sanctuary Pavilion directly behind the main Torii (-1, -48)
    const shrinePavilion = createShrineSanctuary({ scale: 1.05, detail: 'hero' });
    const shrineMainY = this.terrain.heightAt(-1, -48);
    shrinePavilion.position.set(-1, shrineMainY, -48);
    this.group.add(shrinePavilion);
    this.addBoxCollider(-1, shrineMainY, -48, 2.5, 2.8, 2.4);

    // Taiko-bashi arch bridge spanning the eastern creek toward the sakura grove.
    const bridgeBaseY = Math.max(0.2, this.terrain.heightAt(18 + 3.4, -2) - 0.1);
    // Span the full 7.6 m creek carve, not just its inner 6.5 m.
    const bridge = createBridge({ length: 8, width: 2.6, arch: 0.85, seed: 43, detail: 'hero' });
    bridge.position.set(18, bridgeBaseY, -2);
    bridge.rotation.y = 0;
    this.group.add(bridge);
    this.registerBridgePhysics(18, bridgeBaseY, -2, 8, 2.6, 0.85, 0);

    // Warm stone lanterns at the documented road positions (spec §7.3).
    const lanternSpots = [
      { x: -3.5, z: 6 },
      { x: 3.5, z: -10 },
      { x: -4.5, z: -35 },
      { x: 2.5, z: -35 },
    ];
    for (const spot of lanternSpots) {
      const lantern = createStoneLantern({ withLight: true, detail: 'hero' });
      const lanternY = this.terrain.heightAt(spot.x, spot.z);
      lantern.position.set(spot.x, lanternY, spot.z);
      lantern.rotation.y = Math.atan2(-spot.x, -spot.z); // face the road/village center
      this.group.add(lantern);
      this.addBoxCollider(spot.x, lanternY, spot.z, 0.32, 1.7, 0.32);
    }

    // Campfire: a clearing a short walk from the houses.
    const fireX = cx - 12;
    const fireZ = cz + 8;
    const fireY = this.terrain.heightAt(fireX, fireZ);
    this.campfirePosition.set(fireX, fireY, fireZ);
    this.buildCampfireBase(fireX, fireY, fireZ);
    this.addBoxCollider(fireX, fireY, fireZ, 0.55, 0.5, 0.55);

    // A bench overlooking the river near the campfire (Image 1 vista)
    const benchX = fireX + 2.5;
    const benchZ = fireZ + 1;
    const benchY = this.terrain.heightAt(benchX, benchZ);
    this.benchPosition.set(benchX, benchY, benchZ);
    this.buildBench(benchX, benchY, benchZ, Math.PI + 0.5);
    this.addBoxCollider(benchX, benchY, benchZ, 1.05, 0.6, 0.35);

    // Iconic stone lantern beside the riverside bench (Image 1 signature)
    const benchLantern = createStoneLantern({ withLight: true, detail: 'hero' });
    benchLantern.position.set(benchX + 1.6, benchY, benchZ + 0.5);
    benchLantern.scale.setScalar(0.86);
    this.group.add(benchLantern);

    // Chaya kada (tea stall) on the dry grass shoulder east of the main road,
    // tucked against the campfire square and facing the road. The hollows at
    // (4, 2) and (2, 12) are wet, so the stall stands here at (4.9, 0.1) where
    // both terrain resolutions stay above the waterline and off the road beds.
    const chayaX = 4.9;
    const chayaZ = 0.1;
    const chayaRot = -Math.PI / 2; // local +Z (counter side) faces the main road
    const chayaY = this.terrain.heightAt(chayaX, chayaZ);
    const chaya = createChayaKada({ seed: worldSeed * 53 + 7 });
    chaya.position.set(chayaX, chayaY, chayaZ);
    chaya.rotation.y = chayaRot;
    this.group.add(chaya);
    // Two rotated AABBs: the stall body and the open sitting bench beside it.
    // With rot = -PI/2 local X maps to world Z and local Z to world -X; both
    // footprints stay clear of the main and branch road beds.
    const chayaBody = this.houseOffset(chayaX, chayaZ, chayaRot, -0.01, 0.05);
    this.addRotatedBoxCollider(chayaBody.x, chayaY, chayaBody.z, 1.31, 2.3, 0.9, chayaRot);
    const chayaBench = this.houseOffset(chayaX, chayaZ, chayaRot, 1.54, 0.18);
    this.addRotatedBoxCollider(chayaBench.x, chayaY, chayaBench.z, 0.24, 0.55, 0.74, chayaRot);

    // Stone well on the level grass at the south edge of the village square,
    // between the campfire clearing and the lower Kerala house.
    const wellX = 7.6;
    const wellZ = -8.5;
    const wellY = this.terrain.heightAt(wellX, wellZ);
    const well = createStoneWell();
    well.position.set(wellX, wellY, wellZ);
    well.rotation.y = (worldSeed % 7) * 0.22;
    this.group.add(well);
    this.addBoxCollider(wellX, wellY, wellZ, 0.95, 1.05, 0.95);

    // Riverside props sit on the main river: the dock on the east bank, the
    // boat on the water surface (y = -0.55).
    const dockZ = 6;
    const riverX = this.terrain.riverCenterAt(dockZ);
    const dockX = riverX + this.terrain.opts.riverHalfWidth + 0.5;

    // Riverside wooden dock / pier
    const dock = this.buildDock(dockX, dockZ);
    this.group.add(dock);
    // The deck is standable: register it like a flat bridge (no rails), so the
    // player steps up onto the planks instead of wading through them.
    const dockY = this.terrain.heightAt(dockX, dockZ);
    this.walkableArches.push({
      x: dockX, z: dockZ, halfLen: 1.6, halfWidth: 0.9, rotY: 0, baseY: dockY + 0.42, arch: 0,
    });

    // River ghat: five laterite steps beside (south of) the dock, descending
    // from the bank at x ≈ 8.55 west to the waterline near x ≈ 5.1. Purely
    // decorative (no collider) and clear of the dock's walkable deck.
    const ghatZ = dockZ + 2.35;
    const ghat = createRiverGhat({ steps: 5 });
    ghat.position.set(dockX - 0.95, this.terrain.heightAt(dockX - 0.95, ghatZ) + 0.05, ghatZ);
    this.group.add(ghat);

    // Paddy plot near the village.
    const paddy = createPaddyPlot({ columns: 2, rows: 2, seed: 7 });
    paddy.position.set(cx + 12, this.terrain.heightAt(cx + 12, cz + 2), cz + 2);
    this.group.add(paddy);

    // River boat moored by the dock, floating at the river surface
    const boat = createRiverBoat({ seed: 3 });
    boat.position.set(riverX + 1.5, -0.55, dockZ + 0.5);
    boat.rotation.y = -0.3;
    this.group.add(boat);

    // Village quarry: three large boulders.
    for (const [qx, qz] of [[24, 10], [26, 16], [21, 19]] as const) {
      const rock = createRock({ seed: (qx * 17 + qz) | 0, radius: 0.85 });
      rock.position.set(qx, this.terrain.heightAt(qx, qz) + 0.35, qz);
      rock.rotation.y = (qx + qz) * 0.3;
      this.group.add(rock);
      this.addBoxCollider(qx, this.terrain.heightAt(qx, qz), qz, 0.5, 1.1, 0.5);
    }

    // Ghibli-style cottage and round-canopy trees near the village.
    const cottage = createGhibliCottage({ detail: 'hero' });
    const cottageX = cx + 14;
    const cottageZ = cz - 6;
    const cottageY = this.terrain.heightAt(cottageX, cottageZ);
    cottage.position.set(cottageX, cottageY, cottageZ);
    cottage.rotation.y = -0.6;
    this.group.add(cottage);
    this.addRotatedBoxCollider(cottageX, cottageY, cottageZ, 2.4, 3.2, 2.2, -0.6);
    // Threshold cluster beside the cottage stoop (door on local +Z; the stoop
    // spans local x ±0.58, z 1.52..2.07, and the cluster stands at (1.45, 2.55)).
    this.placeDoorDressing(cottageX, cottageZ, -0.6, 1.45, 2.55, (worldSeed * 131 + 1313) | 0);

    for (let i = 0; i < 3; i++) {
      const h = 2.8 + i * 0.4;
      const t = createGhibliTree({ seed: 100 + i, height: h, detailSegments: 10, leafClusters: 12 });
      const tx = cottageX - 4 + i * 2.5;
      const tz = cottageZ + 3 + i * 1.5;
      const ty = this.terrain.heightAt(tx, tz);
      t.position.set(tx, ty, tz);
      this.group.add(t);
      this.trunks.push({ x: tx, z: tz, radius: 0.25, top: ty + h });
    }

    // Rustic wooden fences along the village path (Images 1, 5, 6, 7)
    this.buildVillageFences(cx, cz);

    // Dense lived-in set dressing: retaining walls, gates, planters, baskets,
    // firewood, drying racks, signposts, cloth lines, paper lanterns, stepping
    // stones and market dressing. Deterministic from worldSeed.
    this.buildSetDressing(cx, cz, worldSeed);

    // Outer-region landmarks so every quadrant of the world is populated:
    // 1. West Bank Farmstead (-22, 16)
    const farmX = -22;
    const farmZ = 16;
    const farmY = this.terrain.heightAt(farmX, farmZ);
    const farmHouse = createHouse({ style: 'kerala', seed: 201 });
    farmHouse.position.set(farmX, farmY, farmZ);
    farmHouse.rotation.y = 0.8;
    this.group.add(farmHouse);
    this.addRotatedBoxCollider(farmX, farmY, farmZ, 2.8, 3.5, 2.4, 0.8);
    // Threshold cluster at the farmhouse door (createHouse defaults: depth 4.4).
    this.placeDoorDressing(
      farmX, farmZ, 0.8, 2.1, 4.4 / 2 + VERANDA_REACH + 0.72, (worldSeed * 131 + 201 * 7 + 5) | 0,
    );

    const westPaddy = createPaddyPlot({ columns: 3, rows: 2, width: 5, depth: 3.5, seed: 19 });
    westPaddy.position.set(farmX + 6, this.terrain.heightAt(farmX + 6, farmZ - 2), farmZ - 2);
    this.group.add(westPaddy);

    // 2. North Hilltop Shrine (-14, -32) + Sanctuary Pavilion (-14, -38)
    const shrineX = -14;
    const shrineZ = -32;
    const shrineY = this.terrain.heightAt(shrineX, shrineZ);
    const shrineTorii = createTorii({ seed: 77 });
    shrineTorii.position.set(shrineX, shrineY, shrineZ);
    shrineTorii.rotation.y = 0.3;
    this.group.add(shrineTorii);

    const northPavilion = createShrineSanctuary({ scale: 0.78 });
    const northPavY = this.terrain.heightAt(shrineX - 1.5, shrineZ - 6);
    northPavilion.position.set(shrineX - 1.5, northPavY, shrineZ - 6);
    northPavilion.rotation.y = 0.3;
    this.group.add(northPavilion);
    this.addRotatedBoxCollider(shrineX - 1.5, northPavY, shrineZ - 6, 1.9, 3.8, 1.8, 0.3);

    const shrineLantern = createStoneLantern({ withLight: true, detail: 'hero' });
    shrineLantern.position.set(shrineX + 2.2, this.terrain.heightAt(shrineX + 2.2, shrineZ + 1), shrineZ + 1);
    this.group.add(shrineLantern);

    // 3. South River Crossing (bridge oriented perpendicular across southern river bend)
    const southZ = 28;
    const southBridgeX = this.terrain.riverCenterAt(southZ);
    const southBaseY = Math.max(-0.05, this.terrain.heightAt(southBridgeX + 6, southZ) - 0.15);
    // The main channel is 14 m wide; an 11 m deck stopped short of both banks.
    const southBridge = createBridge({ length: 14.5, width: 2.6, arch: 1.2, seed: 88 });
    southBridge.position.set(southBridgeX, southBaseY, southZ);
    southBridge.rotation.y = 0;
    this.group.add(southBridge);
    this.registerBridgePhysics(southBridgeX, southBaseY, southZ, 14.5, 2.6, 1.2, 0);

    return {
      group: this.group,
      campfirePosition: this.campfirePosition,
      benchPosition: this.benchPosition,
      colliders: this.colliders,
      walkableArches: this.walkableArches,
      trunks: this.trunks,
    };
  }

  private registerBridgePhysics(
    bx: number,
    by: number,
    bz: number,
    length: number,
    width: number,
    arch: number,
    rotY: number,
  ): void {
    const halfLen = length / 2;
    const halfWidth = width / 2;
    this.walkableArches.push({ x: bx, z: bz, halfLen, halfWidth, rotY, baseY: by, arch });
    // Handrail side colliders prevent walking sideways off the arch or clipping rails.
    for (const sz of [-1, 1]) {
      const rz = bz + sz * halfWidth;
      this.addBoxCollider(bx, by, rz, halfLen, arch + 1.15, 0.18);
    }
  }

  /** Irregular mossy river stones edging a raised house pad (spec §2.2). */
  private buildFoundationWall(x: number, y: number, z: number, w: number, d: number): void {
    const ring = new THREE.Group();
    const halfW = w / 2 + 0.5;
    const halfD = d / 2 + 0.5;
    const count = 14;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const stone = createRock({ seed: (x * 7 + z + i) | 0, radius: 0.2 + (i % 3) * 0.05 });
      stone.position.set(Math.cos(a) * halfW, 0.04, Math.sin(a) * halfD);
      ring.add(stone);
    }
    ring.position.set(x, y, z);
    this.group.add(ring);
  }

  private buildDock(x: number, z: number): THREE.Group {
    const dock = new THREE.Group();
    const dockY = this.terrain.heightAt(x, z);
    const deck = new THREE.Mesh(box(3.2, 0.14, 1.8), MAT.woodPlank());
    deck.position.set(0, 0.35, 0);
    dock.add(deck);

    for (const sx of [-1.4, 1.4]) {
      for (const sz of [-0.7, 0.7]) {
        const post = new THREE.Mesh(box(0.12, 1.6, 0.12), MAT.woodDark());
        // Top of the 1.6 m post meets the deck at +0.35.
        post.position.set(sx, -0.45, sz);
        dock.add(post);
      }
    }
    dock.position.set(x, dockY, z);
    return dock;
  }

  private buildVillageFences(cx: number, cz: number): void {
    const fenceSegments = [
      { x1: cx - 4, z1: cz + 2, x2: cx - 4, z2: cz + 8 },
      { x1: cx + 2, z1: cz - 8, x2: cx + 8, z2: cz - 8 },
      { x1: cx - 8, z1: cz + 6, x2: cx - 11, z2: cz + 6 },
    ];
    for (const seg of fenceSegments) {
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz);
      const angle = Math.atan2(dz, dx);
      const midX = (seg.x1 + seg.x2) / 2;
      const midZ = (seg.z1 + seg.z2) / 2;
      const midY = this.terrain.heightAt(midX, midZ);

      const fGroup = new THREE.Group();
      // Rails
      const railTop = new THREE.Mesh(box(len, 0.08, 0.06), MAT.woodDark());
      railTop.position.set(0, 0.7, 0);
      fGroup.add(railTop);

      const railBot = new THREE.Mesh(box(len, 0.08, 0.06), MAT.woodDark());
      railBot.position.set(0, 0.35, 0);
      fGroup.add(railBot);

      // Posts rooted cleanly in ground (0..0.85)
      const postsCount = Math.max(2, Math.round(len / 1.5));
      for (let i = 0; i <= postsCount; i++) {
        const post = new THREE.Mesh(box(0.1, 0.85, 0.1), MAT.woodDark());
        post.position.set(-len / 2 + (i / postsCount) * len, 0, 0);
        fGroup.add(post);
      }

      fGroup.position.set(midX, midY, midZ);
      fGroup.rotation.y = -angle;
      this.group.add(fGroup);

      // Fences are solid: an AABB along the segment (posts + rails), based a
      // little below the lowest sampled ground so slopes cannot leak under it.
      const baseY = Math.min(
        this.terrain.heightAt(seg.x1, seg.z1),
        midY,
        this.terrain.heightAt(seg.x2, seg.z2),
      ) - 0.3;
      const aligned = Math.abs(dx) < 0.01 || Math.abs(dz) < 0.01;
      if (aligned) {
        this.addBoxCollider(
          midX, baseY, midZ,
          Math.abs(dx) / 2 + 0.14, 1.15, Math.abs(dz) / 2 + 0.14,
        );
      }
    }
  }

  private buildCampfireBase(x: number, y: number, z: number): void {
    const fire = new THREE.Group();
    // Stone ring
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = createRock({ seed: (x * 13 + i) | 0, radius: 0.18 });
      r.position.set(Math.cos(a) * 0.7, 0.05, Math.sin(a) * 0.7);
      fire.add(r);
    }
    // Logs
    const logMat = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 1 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.3;
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.9, 5), logMat);
      log.rotation.z = Math.PI / 2;
      log.rotation.y = a;
      log.position.set(Math.cos(a) * 0.15, 0.15, Math.sin(a) * 0.15);
      log.castShadow = true;
      fire.add(log);
    }
    fire.position.set(x, y, z);
    fire.name = 'campfire-base';
    this.group.add(fire);
  }

  private buildBench(x: number, y: number, z: number, rotY: number): void {
    const bench = new THREE.Group();
    // Chunky plank seat: low so the seated character reads from behind.
    const wood = new THREE.MeshStandardMaterial({ color: 0x4e3320, roughness: 1, flatShading: true });
    const woodDark = new THREE.MeshStandardMaterial({ color: 0x3a2415, roughness: 1, flatShading: true });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.14, 0.56), wood);
    seat.position.y = 0.5;
    seat.castShadow = true;
    seat.receiveShadow = true;
    bench.add(seat);
    for (const sx of [-0.85, 0.85]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.48), woodDark);
      leg.position.set(sx * 0.82, 0.25, 0);
      leg.castShadow = true;
      bench.add(leg);
    }
    const brace = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.08), woodDark);
    brace.position.set(0, 0.22, 0);
    bench.add(brace);
    bench.position.set(x, y, z);
    bench.rotation.y = rotY;
    bench.name = 'bench';
    this.group.add(bench);
  }

  private placeDressing(
    factory: () => THREE.Group,
    x: number,
    z: number,
    rotY = 0,
    scale = 1,
  ): void {
    const g = factory();
    g.position.set(x, this.terrain.heightAt(x, z), z);
    g.rotation.y = rotY;
    if (scale !== 1) g.scale.setScalar(scale);
    this.group.add(g);
  }

  private buildSetDressing(cx: number, cz: number, seed: number): void {
    // Retaining walls along the riverbank (east bank near dock).
    for (let i = 0; i < 6; i++) {
      const z = -2 + i * 2.2;
      const x = this.terrain.riverCenterAt(z) + this.terrain.opts.riverHalfWidth + 0.15;
      this.placeDressing(() => createStoneWallSegment({ length: 2.0, seed: seed + i }), x, z, Math.atan2(1, 0));
    }
    // Retaining walls around house pads (low, single segments).
    for (const spot of [
      { x: -11, z: 8 }, { x: 10, z: 16 }, { x: -13, z: -14 }, { x: 11, z: -18 },
    ]) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const rx = spot.x + Math.cos(a) * 5.2;
        const rz = spot.z + Math.sin(a) * 4.0;
        this.placeDressing(() => createStoneWallSegment({ length: 1.8, seed: seed + spot.x * 3 + i }), rx, rz, a + Math.PI / 2);
      }
    }
    // Wooden gates at path entrances.
    this.placeDressing(() => createWoodenGate({ seed: seed + 1 }), cx - 4, cz + 5, 0.2);
    this.placeDressing(() => createWoodenGate({ seed: seed + 2 }), cx + 6, cz - 6, -0.6);
    // Extra wooden fence segments along lanes.
    this.placeDressing(() => createWoodenFenceSegment({ length: 3.2 }), cx - 8, cz + 3, 0.1);
    this.placeDressing(() => createWoodenFenceSegment({ length: 2.6 }), cx + 4, cz + 10, -0.4);
    this.placeDressing(() => createWoodenFenceSegment({ length: 2.8 }), cx - 2, cz - 12, 0.3);
    // Stepping stones along the lane between houses and shrine.
    this.placeDressing(() => createSteppingStones({ count: 6, span: 3.6, seed: seed + 3 }), cx - 6, cz - 4, 0.5);
    this.placeDressing(() => createSteppingStones({ count: 5, span: 3.0, seed: seed + 4 }), cx + 3, cz + 2, -0.3);
    // Flower planters at thresholds (extra clusters).
    for (const spot of [
      { x: -9, z: 6 }, { x: 12, z: 14 }, { x: -11, z: -12 }, { x: 13, z: -16 },
      { x: cx + 14, z: cz - 6 + 2 },
    ]) {
      this.placeDressing(() => createFlowerPlanter({ seed: seed + spot.x * 5 + spot.z }), spot.x + 0.6, spot.z + 0.6, 0.3);
    }
    this.placeDressing(() => createFlowerPotCluster({ count: 3, seed: seed + 5 }), cx + 5, cz + 1, 0.2);
    this.placeDressing(() => createFlowerPotCluster({ count: 4, seed: seed + 6 }), cx - 3, cz + 6, -0.2);
    // Baskets near houses and chaya.
    for (const spot of [{ x: -10, z: 9 }, { x: 11, z: 17 }, { x: 4.9, z: 0.1 }, { x: cx + 14, z: cz - 4 }]) {
      this.placeDressing(() => createWovenBasket({ seed: seed + spot.x + spot.z }), spot.x + 1.2, spot.z - 0.8, 0.4);
    }
    // Firewood stacks near campfire and chaya.
    this.placeDressing(() => createFirewoodStack({ seed: seed + 7 }), cx - 12 + 1.6, cz + 8 - 0.6, 0.6);
    this.placeDressing(() => createFirewoodStack({ seed: seed + 8 }), 4.9 + 1.2, 0.1 + 0.8, -0.3);
    // Drying racks near houses.
    this.placeDressing(() => createDryingRack({ seed: seed + 9 }), -10, 10, 0.3);
    this.placeDressing(() => createDryingRack({ seed: seed + 10 }), 12, -16, -0.4);
    // Signposts along the road.
    for (const [sx, sz] of [[-6, -2], [2, -12], [7, -6], [cx - 10, cz + 4]] as const) {
      this.placeDressing(() => createSignpost({ seed: seed + sx + sz }), sx, sz, 0.1);
    }
    // Cloth lines between houses.
    this.placeDressing(() => createClothLine({ length: 3.4, seed: seed + 11 }), -5, 4, 0.4);
    this.placeDressing(() => createClothLine({ length: 3.0, seed: seed + 12 }), 8, -14, -0.3);
    // Paper lanterns along lanes (standing).
    for (const [lx, lz] of [[-4, 2], [1, -6], [-2, -20], [5, -4], [cx - 4, cz + 1], [cx + 6, cz - 3]] as const) {
      this.placeDressing(() => createPaperLantern({ hanging: false, seed: seed + lx + lz }), lx, lz, 0);
    }
    // Hanging paper lanterns at eaves (near houses).
    this.placeDressing(() => createPaperLantern({ hanging: true, seed: seed + 13 }), -10, 9, 0.2);
    this.placeDressing(() => createPaperLantern({ hanging: true, seed: seed + 14 }), 10, 15, -0.2);
    // Extra stone lanterns along lanes.
    for (const spot of [{ x: -7, z: -6 }, { x: 4, z: -14 }, { x: 9, z: 4 }]) {
      const lantern = createStoneLantern({ withLight: true, detail: 'hero' });
      const lanternY = this.terrain.heightAt(spot.x, spot.z);
      lantern.position.set(spot.x, lanternY, spot.z);
      lantern.rotation.y = Math.atan2(-spot.x, -spot.z);
      this.group.add(lantern);
      this.addBoxCollider(spot.x, lanternY, spot.z, 0.32, 1.7, 0.32);
    }
    // Small stone shrine near the north hilltop shrine.
    this.placeDressing(() => createSmallStoneShrine({ seed: seed + 15 }), -12, -28, 0.3);
    // Market stall dressing near chaya kada.
    this.placeDressing(() => createMarketStallDressing({ seed: seed + 16 }), 4.9 + 0.6, 0.1 + 1.4, -Math.PI / 2);
    // Market stall dressing near village square.
    this.placeDressing(() => createMarketStallDressing({ seed: seed + 17 }), cx - 2, cz + 2, 0.4);
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry?.dispose();
    });
    this.group.clear();
  }
}