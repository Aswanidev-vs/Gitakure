import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { MAT } from '@/game/procedural/materials';
import type { WorkOrder } from '@/game/gameplay/WorkOrderSystem';

// ConstructionVisuals — pooled 3D representation of active Work Orders.
//
// Renders at most 4 concurrent construction sites, each walking the four
// construction stages (stake-out → frame → roof/walls → lit). Shared toon
// materials only, no real lights, and at most 2 draw calls per site.

const MAX_SITES = 4;

interface Site {
  group: THREE.Group;
  pegs: THREE.InstancedMesh;
  rope: THREE.Mesh;
  frame: THREE.Mesh;
  shell: THREE.Mesh;
  lamp: THREE.Mesh;
}

function mergeGeometries(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = BufferGeometryUtils.mergeGeometries(geos, false);
  if (!merged) {
    // Fallback: concatenate manually is unnecessary; mergeGeometries is reliable.
    return geos[0]!.clone();
  }
  return merged;
}

function box(x: number, y: number, z: number, w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y + h / 2, z);
  return g;
}

function buildPegsGeometry(): THREE.BufferGeometry {
  const pegs: THREE.BufferGeometry[] = [];
  const half = 0.62;
  for (const [sx, sz] of [[-half, -half], [half, -half], [-half, half], [half, half]] as const) {
    const g = new THREE.CylinderGeometry(0.05, 0.06, 0.32, 6);
    g.translate(sx, 0.16, sz);
    pegs.push(g);
  }
  return mergeGeometries(pegs);
}

function buildRopeGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1.3, 0.04, 0.04);
  g.translate(0, 0.28, 0);
  return g;
}

function buildFrameGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const half = 0.62;
  const height = 1.25;
  for (const [sx, sz] of [[-half, -half], [half, -half], [-half, half], [half, half]] as const) {
    parts.push(box(sx - 0.05, 0, sz - 0.05, 0.1, height, 0.1));
  }
  // top beams
  parts.push(box(-half, height - 0.1, -half, 1.24, 0.1, 0.1));
  parts.push(box(-half, height - 0.1, half - 0.1, 1.24, 0.1, 0.1));
  parts.push(box(-half, 0.05, -half, 0.1, 0.1, 1.24));
  parts.push(box(half - 0.1, 0.05, -half, 0.1, 0.1, 1.24));
  return mergeGeometries(parts);
}

function buildShellGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // walls
  parts.push(box(-0.7, 0, -0.7, 1.4, 1.15, 0.12));
  parts.push(box(-0.7, 0, 0.58, 1.4, 1.15, 0.12));
  parts.push(box(-0.7, 0, -0.7, 0.12, 1.15, 1.4));
  parts.push(box(0.58, 0, -0.7, 0.12, 1.15, 1.4));
  // roof slab
  parts.push(box(-0.75, 1.15, -0.75, 1.5, 0.18, 1.5));
  return mergeGeometries(parts);
}

function buildLampGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  parts.push(box(-0.06, 1.33, -0.06, 0.12, 0.35, 0.12));
  const cap = new THREE.CylinderGeometry(0.12, 0.12, 0.08, 8);
  cap.translate(0, 1.72, 0);
  parts.push(cap);
  return mergeGeometries(parts);
}

export class ConstructionVisuals {
  readonly group = new THREE.Group();

  private readonly sites: Site[] = [];

  private readonly pegsGeometry: THREE.BufferGeometry;
  private readonly ropeGeometry: THREE.BufferGeometry;
  private readonly frameGeometry: THREE.BufferGeometry;
  private readonly shellGeometry: THREE.BufferGeometry;
  private readonly lampGeometry: THREE.BufferGeometry;

  private readonly pegsMaterial = MAT.woodDark();
  private readonly ropeMaterial = MAT.coir();
  private readonly frameMaterial = MAT.woodPlank();
  private readonly shellMaterial = MAT.roofTerracotta();
  private readonly lampMaterial = MAT.brassLamp();

  private readonly previewGroup = new THREE.Group();
  private readonly previewGhost: THREE.Mesh;
  private readonly previewRing: THREE.Mesh;
  private readonly previewGhostMaterial: THREE.MeshToonMaterial;
  private readonly previewRingMaterial: THREE.MeshToonMaterial;

  constructor() {
    this.group.name = 'construction-visuals';

    this.pegsGeometry = buildPegsGeometry();
    this.ropeGeometry = buildRopeGeometry();
    this.frameGeometry = buildFrameGeometry();
    this.shellGeometry = buildShellGeometry();
    this.lampGeometry = buildLampGeometry();

    // Pooled sites.
    for (let i = 0; i < MAX_SITES; i++) {
      const pegs = new THREE.InstancedMesh(this.pegsGeometry, this.pegsMaterial, 4);
      pegs.name = `construction-pegs-${i}`;
      pegs.castShadow = false;
      pegs.receiveShadow = false;
      // Seed instance matrices for the four corner pegs.
      const dummy = new THREE.Object3D();
      const half = 0.62;
      const corners: [number, number][] = [[-half, -half], [half, -half], [-half, half], [half, half]];
      for (let c = 0; c < 4; c++) {
        const [cx, cz] = corners[c]!;
        dummy.position.set(cx, 0, cz);
        dummy.updateMatrix();
        pegs.setMatrixAt(c, dummy.matrix);
      }
      pegs.instanceMatrix.needsUpdate = true;
      pegs.computeBoundingBox();
      pegs.computeBoundingSphere();

      const rope = new THREE.Mesh(this.ropeGeometry, this.ropeMaterial);
      rope.name = `construction-rope-${i}`;
      const frame = new THREE.Mesh(this.frameGeometry, this.frameMaterial);
      frame.name = `construction-frame-${i}`;
      const shell = new THREE.Mesh(this.shellGeometry, this.shellMaterial);
      shell.name = `construction-shell-${i}`;
      const lamp = new THREE.Mesh(this.lampGeometry, this.lampMaterial);
      lamp.name = `construction-lamp-${i}`;

      const siteGroup = new THREE.Group();
      siteGroup.name = `construction-site-${i}`;
      siteGroup.add(pegs);
      siteGroup.add(rope);
      siteGroup.add(frame);
      siteGroup.add(shell);
      siteGroup.add(lamp);

      pegs.visible = false;
      rope.visible = false;
      frame.visible = false;
      shell.visible = false;
      lamp.visible = false;

      this.group.add(siteGroup);
      this.sites.push({ group: siteGroup, pegs, rope, frame, shell, lamp });
    }

    // Preview ghost + ground ring.
    this.previewGhostMaterial = MAT.shojiPaper().clone() as THREE.MeshToonMaterial;
    this.previewGhostMaterial.transparent = true;
    this.previewGhostMaterial.opacity = 0.32;
    this.previewGhostMaterial.depthWrite = false;

    this.previewRingMaterial = MAT.brass().clone() as THREE.MeshToonMaterial;
    this.previewRingMaterial.transparent = true;
    this.previewRingMaterial.opacity = 0.45;
    this.previewRingMaterial.depthWrite = false;
    this.previewRingMaterial.side = THREE.DoubleSide;

    const ghostGeo = new THREE.BoxGeometry(1.3, 1.0, 1.3);
    ghostGeo.translate(0, 0.5, 0);
    this.previewGhost = new THREE.Mesh(ghostGeo, this.previewGhostMaterial);
    this.previewGhost.name = 'construction-preview-ghost';

    const ringGeo = new THREE.RingGeometry(0.85, 1.05, 24);
    ringGeo.rotateX(-Math.PI / 2);
    this.previewRing = new THREE.Mesh(ringGeo, this.previewRingMaterial);
    this.previewRing.name = 'construction-preview-ring';

    this.previewGroup.name = 'construction-preview';
    this.previewGroup.add(this.previewGhost);
    this.previewGroup.add(this.previewRing);
    this.previewGroup.visible = false;
    this.group.add(this.previewGroup);
  }

  sync(orders: readonly WorkOrder[], heightAt: (x: number, z: number) => number, elapsed: number): void {
    const count = orders.length < MAX_SITES ? orders.length : MAX_SITES;
    for (let i = 0; i < this.sites.length; i++) {
      const site = this.sites[i]!;
      const order = i < count ? orders[i]! : null;
      if (!order) {
        site.group.visible = false;
        continue;
      }
      site.group.visible = true;
      site.group.position.set(order.x, heightAt(order.x, order.z), order.z);

      // Hide all stage meshes first.
      site.pegs.visible = false;
      site.rope.visible = false;
      site.frame.visible = false;
      site.shell.visible = false;
      site.lamp.visible = false;

      const stage = Math.max(0, Math.min(3, Math.floor(order.stage)));
      const t = Math.max(0, Math.min(1, order.progress * 4 - stage));

      // Gentle idle animation factor.
      const wobble = 1 + Math.sin(elapsed * 1.6 + i) * 0.015;

      if (stage === 0) {
        site.pegs.visible = true;
        site.rope.visible = true;
        site.pegs.scale.setScalar(wobble);
      } else if (stage === 1) {
        site.frame.visible = true;
        const s = 0.12 + 0.88 * t;
        site.frame.scale.set(1, s, 1);
      } else if (stage === 2) {
        site.shell.visible = true;
        const s = 0.12 + 0.88 * t;
        site.shell.scale.set(1, s, 1);
      } else {
        site.shell.visible = true;
        site.lamp.visible = true;
        site.shell.scale.set(1, 1, 1);
        const ls = 0.12 + 0.88 * t;
        site.lamp.scale.setScalar(ls);
      }
    }
  }

  setPreview(x: number, z: number, projectId: string | null, valid: boolean, heightAt: (x: number, z: number) => number): void {
    if (projectId === null) {
      this.previewGroup.visible = false;
      return;
    }
    this.previewGroup.visible = true;
    this.previewGroup.position.set(x, heightAt(x, z), z);

    const color = valid ? 0xf2b23c : 0xc83e2b;
    this.previewGhostMaterial.color.setHex(color);
    this.previewRingMaterial.color.setHex(color);

    // Subtle pulse.
    const pulse = valid ? 1 : 0.9;
    this.previewGhost.scale.setScalar(pulse);
    this.previewRing.scale.setScalar(1);
  }

  dispose(): void {
    // Free owned geometries.
    this.pegsGeometry.dispose();
    this.ropeGeometry.dispose();
    this.frameGeometry.dispose();
    this.shellGeometry.dispose();
    this.lampGeometry.dispose();
    // Preview geometries.
    this.previewGhost.geometry.dispose();
    this.previewRing.geometry.dispose();
    // Cloned materials.
    this.previewGhostMaterial.dispose();
    this.previewRingMaterial.dispose();

    for (const site of this.sites) {
      site.group.removeFromParent();
    }
    this.previewGroup.removeFromParent();
    this.group.clear();
  }
}
