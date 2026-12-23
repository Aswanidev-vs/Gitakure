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

  const puff = (cx: number, cy: number, radius: number, color: string) => {
    const grad = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius)
    grad.addColorStop(0, color)
    grad.addColorStop(0.55, color.replace(/[\d.]+\)$/, '0.5)'))
    grad.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'))
    ctx.fillStyle = grad
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)
  }

  // Lavender-pink underside: the part the low sun leaves in cool shadow.
  for (let i = 0; i < 12; i++) {
    const cx = 78 + rng.next() * (w - 156)
    const cy = 134 + rng.next() * 50
    puff(cx, cy, 40 + rng.next() * 54, 'rgba(158,148,192,0.5)')
  }
  // Soft rose body volumes building the cumulus mass.
  for (let i = 0; i < 12; i++) {
    const cx = 70 + rng.next() * (w - 140)
    const cy = 104 + rng.next() * 48
    puff(cx, cy, 36 + rng.next() * 48, 'rgba(244,214,208,0.55)')
  }
  // Sunlit golden-cream crowns on top.
  for (let i = 0; i < 16; i++) {
    const cx = 60 + rng.next() * (w - 120)
    const cy = 68 + rng.next() * 52
    puff(cx, cy, 30 + rng.next() * 50, 'rgba(255,246,226,0.88)')
  }
  // A few high wisps for a hand-painted silhouette.
  for (let i = 0; i < 5; i++) {
    const cx = 36 + rng.next() * (w - 72)
    const cy = 40 + rng.next() * 26
    puff(cx, cy, 20 + rng.next() * 28, 'rgba(255,236,216,0.55)')
  }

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
  // Nearer side clouds for parallax as the player walks the lane.
  { x: -182, y: 64, z: -62, w: 150, h: 56, tex: 1 },
  { x: -226, y: 40, z: -36, w: 178, h: 54, tex: 0 },
  { x: 126, y: 66, z: 84, w: 165, h: 60, tex: 0 },
  { x: 206, y: 42, z: -42, w: 168, h: 52, tex: 2 },
  { x: -138, y: 72, z: 138, w: 175, h: 62, tex: 2 },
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
