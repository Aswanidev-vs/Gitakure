import * as THREE from 'three'
import { Rng } from '@/utils/rng'
import type { AtmosphereSample } from './AtmosphereClock'

// Painted cloud billboards that hang above the mountain ridge. Each cloud is a
// single soft-textured plane, so the whole sky costs a handful of draw calls
// while giving the sunset something to sit in — matching the streaky pink
// clouds in the reference menu art.

/** A soft painterly cumulus: lavender-pink shaded base, warm body, sunlit crowns. */
function createCloudTexture(seed: number): THREE.CanvasTexture {
  const w = 512
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const rng = new Rng(seed)

  // Puffs are kept sparse and low-alpha: dozens of overlapping opaque puffs
  // saturated the whole canvas into a near-solid rectangle that read as a flat
  // pastel band wherever a billboard crossed the mountains.
  const puff = (cx: number, cy: number, radius: number, rgb: string, alpha: number) => {
    const grad = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius)
    grad.addColorStop(0, `rgba(${rgb},${alpha})`)
    grad.addColorStop(0.5, `rgba(${rgb},${alpha * 0.5})`)
    grad.addColorStop(1, `rgba(${rgb},0)`)
    ctx.fillStyle = grad
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
  }

  // Keep each puff fully inside the canvas (a puff touching an edge would bake
  // a straight opaque border into the billboard) and fade the borders to clear
  // as a belt-and-braces guard against any residual edge.
  const area = (r: number, minY: number, maxY: number, rgb: string, alpha: number) => {
    const pad = r + 10
    const xLo = pad + w * 0.08
    const xHi = Math.max(xLo + 1, w - pad - w * 0.08)
    const cx = xLo + rng.next() * (xHi - xLo)
    const yLo = Math.max(minY, pad)
    const yHi = Math.max(yLo + 1, Math.min(maxY, h - pad))
    const cy = yLo + rng.next() * (yHi - yLo)
    puff(cx, cy, r, rgb, alpha)
  }

  // Lavender-pink underside: the part the low sun leaves in cool shadow.
  for (let i = 0; i < 6; i++) {
    area(26 + rng.next() * 24, 118, 176, '158,148,192', 0.26)
  }
  // Soft rose body volumes building the cumulus mass.
  for (let i = 0; i < 6; i++) {
    area(26 + rng.next() * 22, 96, 154, '244,214,208', 0.3)
  }
  // Sunlit golden-cream crowns on top.
  for (let i = 0; i < 7; i++) {
    area(22 + rng.next() * 22, 74, 128, '255,246,226', 0.5)
  }
  // A few high wisps for a hand-painted silhouette.
  for (let i = 0; i < 3; i++) {
    area(14 + rng.next() * 12, 44, 78, '255,236,216', 0.28)
  }

  // Soft fade at all four borders (removes any straight billboard edge).
  ctx.globalCompositeOperation = 'destination-out';
  const fade = 22;
  const edges: Array<[number, number, number, number]> = [
    [0, 0, fade, 0],
    [w, 0, w - fade, 0],
    [0, 0, 0, fade],
    [0, h, 0, h - fade],
  ];
  for (const [x0, y0, x1, y1] of edges) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

type CloudDef = { x: number; y: number; z: number; w: number; h: number; tex: number }

const CLOUDS: CloudDef[] = [
  // High layered cumulus bank across the far ridge.
  { x: -100, y: 74, z: -215, w: 205, h: 68, tex: 0 },
  { x: 55, y: 84, z: -232, w: 245, h: 80, tex: 1 },
  { x: -18, y: 94, z: -262, w: 275, h: 90, tex: 2 },
  { x: 152, y: 58, z: -160, w: 160, h: 58, tex: 2 },
  // Low horizon band near the sun: sits behind the ridgeline at golden hour.
  { x: -96, y: 46, z: -250, w: 250, h: 62, tex: 0 },
  { x: 44, y: 50, z: -255, w: 220, h: 56, tex: 1 },
  // Nearer side clouds for parallax as the player walks the lane. Kept well
  // outside the village ring (radius ~230-260 m) so they never loom as giant
  // cropped billboards in the menu or spawn framing.
  { x: -214, y: 80, z: -92, w: 130, h: 46, tex: 1 },
  { x: -248, y: 54, z: -48, w: 140, h: 44, tex: 0 },
  { x: 176, y: 88, z: 128, w: 135, h: 48, tex: 0 },
  { x: 244, y: 60, z: -56, w: 140, h: 44, tex: 2 },
  { x: -168, y: 90, z: 182, w: 140, h: 50, tex: 2 },
]

export class CloudSystem {
  private readonly group = new THREE.Group()
  private readonly textures: THREE.CanvasTexture[]
  private readonly materials: THREE.MeshBasicMaterial[]
  private readonly meshes: THREE.Mesh[] = []
  private readonly color = new THREE.Color()
  private opacity = 0.8

  constructor(scene: THREE.Scene) {
    this.group.name = 'clouds'
    this.textures = [createCloudTexture(11), createCloudTexture(37), createCloudTexture(73)]
    this.materials = this.textures.map(
      (map) =>
        new THREE.MeshBasicMaterial({
          map,
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
          fog: false,
        }),
    )

    for (const def of CLOUDS) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(def.w, def.h), this.materials[def.tex]!)
      mesh.position.set(def.x, def.y, def.z)
      // Faces roughly toward the village centre; at this distance the slight
      // parallax from walking around is invisible.
      mesh.rotation.y = Math.atan2(def.x, def.z) + Math.PI
      mesh.renderOrder = 900
      this.group.add(mesh)
      this.meshes.push(mesh)
    }

    scene.add(this.group)
  }

  /** Tint and fade the clouds from the shared atmosphere sample (weather-aware). */
  applyAtmosphere(at: AtmosphereSample): void {
    this.color.copy(at.cloudColor)
    this.opacity = at.cloudOpacity
    for (const mat of this.materials) {
      mat.color.copy(this.color)
      mat.opacity = this.opacity
    }
    this.group.visible = this.opacity > 0.05
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const mesh of this.meshes) mesh.geometry.dispose()
    for (const mat of this.materials) mat.dispose()
    for (const tex of this.textures) tex.dispose()
    this.group.clear()
  }
}
