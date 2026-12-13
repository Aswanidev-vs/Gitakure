import * as THREE from 'three'
import type { AtmosphereSample } from './AtmosphereClock'

// Sky colours come from the shared AtmosphereClock sample; this class owns
// only the dome, sun/moon billboards, stars and fog tint application.

// vWorldPos is the dome-local direction from its centre; the dome is kept on
// the camera, so normalizing it yields the view ray used by the sky gradient.
const VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vWorldPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uTopColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  varying vec3 vWorldPos;

  void main() {
    float h = normalize(vWorldPos).y;
    vec3 sky = mix(uHorizonColor, uTopColor, pow(max(h, 0.0), 0.55));

    float sunDot = max(dot(normalize(vWorldPos), uSunDir), 0.0);
    // Tight disc plus a soft Mie halo (§8.1).
    sky += uSunColor * (smoothstep(0.9985, 0.9995, sunDot) * 2.0 + pow(sunDot, 24.0) * 0.45);

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`

// Golden-hour fog stays warm misty beige instead of following the sky tint (§1.3).
const FOG_DAY = new THREE.Color(0xd8c7b8)

/** Soft radial fuzz so the sun reads as glowing light, not a flat sticker. */
function createSunTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const ctx = canvas.getContext('2d')!
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62)
  grad.addColorStop(0, 'rgba(255,250,236,1)')
  grad.addColorStop(0.14, 'rgba(255,232,186,0.95)')
  grad.addColorStop(0.34, 'rgba(255,200,132,0.46)')
  grad.addColorStop(0.68, 'rgba(255,176,104,0.12)')
  grad.addColorStop(1, 'rgba(255,168,96,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/**
 * A deterministic star shell for the night sky. Points ride on the dome, so
 * they parallax with the camera exactly like the gradient behind them.
 */
function createStarField(): THREE.Points {
  const count = 520
  const positions = new Float32Array(count * 3)
  // Small LCG: the same sky every session, without Math.random.
  let seed = 20261208
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2
    // Bias toward the upper hemisphere; few stars sit on the horizon.
    const y = Math.pow(rand(), 0.7)
    const r = Math.sqrt(Math.max(0, 1 - y * y))
    const radius = 258
    positions[i * 3] = Math.cos(theta) * r * radius
    positions[i * 3 + 1] = y * radius
    positions[i * 3 + 2] = Math.sin(theta) * r * radius
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const material = new THREE.PointsMaterial({
    color: 0xdfe8ff,
    size: 1.6,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  })
  const points = new THREE.Points(geometry, material)
  points.name = 'night-stars'
  points.frustumCulled = false
  return points
}

export class SkySystem {
  private readonly scene: THREE.Scene
  private readonly mesh: THREE.Mesh
  private readonly material: THREE.ShaderMaterial
  private readonly sunDisc: THREE.Mesh
  private readonly sunHalo: THREE.Mesh
  private readonly moonDisc: THREE.Mesh
  private readonly moonDir = new THREE.Vector3(0, 1, 0)
  private readonly stars: THREE.Points
  private readonly fog: THREE.FogExp2 | null
  private readonly camera: THREE.Camera
  private readonly top = new THREE.Color()
  private readonly horizon = new THREE.Color()
  private readonly sun = new THREE.Color()
  private readonly sunDir = new THREE.Vector3()
  private sunStrength = 1

  constructor(scene: THREE.Scene, camera: THREE.Camera) {
    this.scene = scene
    this.camera = camera
    this.fog = scene.fog instanceof THREE.FogExp2 ? scene.fog : null

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTopColor: { value: this.top },
        uHorizonColor: { value: this.horizon },
        uSunDir: { value: this.sunDir },
        uSunColor: { value: this.sun },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    })

    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(280, 32, 24), this.material)
    this.mesh.name = 'storybook-sky'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -1000
    scene.add(this.mesh)

    this.stars = createStarField()
    this.stars.renderOrder = -999
    this.mesh.add(this.stars)

    // The mountain backdrop must occlude a low sun, so these depth-test against
    // the scene like any other transparent billboard; only their own depth
    // writes stay off so they never mask each other.
    const sunTex = createSunTexture()
    this.sunHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 46),
      new THREE.MeshBasicMaterial({
        map: sunTex,
        color: 0xffa860,
        transparent: true,
        opacity: 0.22,
        blending: THREE.AdditiveBlending,
        depthTest: true,
        depthWrite: false,
        fog: false,
      }),
    )
    this.sunHalo.renderOrder = 997
    scene.add(this.sunHalo)

    this.sunDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(15, 15),
      new THREE.MeshBasicMaterial({
        map: sunTex,
        color: 0xffe3ad,
        transparent: true,
        opacity: 0.96,
        depthTest: true,
        depthWrite: false,
        fog: false,
      }),
    )
    this.sunDisc.renderOrder = 998
    scene.add(this.sunDisc)

    // The moon the night key light is named after: opposite the sun, so night
    // finally has the disc its lighting always claimed to come from.
    this.moonDisc = new THREE.Mesh(
      new THREE.PlaneGeometry(11, 11),
      new THREE.MeshBasicMaterial({
        map: sunTex,
        color: 0xdfe8ff,
        transparent: true,
        opacity: 0,
        depthTest: true,
        depthWrite: false,
        fog: false,
      }),
    )
    this.moonDisc.name = 'moon-disc'
    this.moonDisc.renderOrder = 998
    this.moonDisc.visible = false
    scene.add(this.moonDisc)
  }

  /** Horizon tint the water and fog should reflect. */
  get horizonColor(): THREE.Color {
    return this.horizon;
  }

  /** Colour of the live sun disc, used for specular highlights. */
  get sunColor(): THREE.Color {
    return this.sun;
  }

  /** Normalized direction from the viewer toward the sun. */
  get sunDirection(): THREE.Vector3 {
    return this.sunDir;
  }

  /** Apply one shared atmosphere sample to gradient, sun, moon, stars and fog. */
  applyAtmosphere(at: AtmosphereSample): void {
    this.top.copy(at.skyTop)
    this.horizon.copy(at.skyHorizon)
    this.sun.copy(at.skySun)
    this.sunStrength = at.sunStrength

    // Same shared vector drives the shader uniform, the billboards and the key light.
    this.sunDir.copy(at.sunDir)
    ;(this.sunDisc.material as THREE.MeshBasicMaterial).color.copy(this.sun)
    ;(this.sunHalo.material as THREE.MeshBasicMaterial).color.copy(this.sun)
    ;(this.sunHalo.material as THREE.MeshBasicMaterial).opacity = 0.22 * this.sunStrength
    this.sunDisc.visible = this.sunHalo.visible = this.sunStrength > 0.1

    // Moon opposite the sun, lifted clear of the horizon at the extremes.
    this.moonDir.copy(this.sunDir).multiplyScalar(-1)
    if (this.moonDir.y < 0.22) this.moonDir.y = 0.22
    this.moonDir.normalize()
    const moonMat = this.moonDisc.material as THREE.MeshBasicMaterial
    moonMat.opacity = THREE.MathUtils.clamp(1 - this.sunStrength * 1.4, 0, 1) * 0.85
    this.moonDisc.visible = moonMat.opacity > 0.02

    // Stars own the sky exactly when the sun does not.
    const starMaterial = this.stars.material as THREE.PointsMaterial
    starMaterial.opacity = Math.max(0, 1 - this.sunStrength * 1.35) * 0.9
    this.stars.visible = starMaterial.opacity > 0.02
    // Fog takes its tint from the horizon it is hiding, warmed toward the day
    // mist so the far hills always sit inside the sky rather than in front of it.
    if (this.fog) this.fog.color.copy(this.horizon).lerp(FOG_DAY, 0.18 + 0.35 * this.sunStrength)
    if (this.scene.background instanceof THREE.Color) this.scene.background.copy(this.horizon)
  }

  /** Keep the dome centred on the viewer so the horizon never parallaxes. */
  update(): void {
    this.mesh.position.copy(this.camera.position)
    const distance = 300
    if (this.sunDisc.visible) {
      const x = this.camera.position.x + this.sunDir.x * distance
      const y = this.camera.position.y + this.sunDir.y * distance
      const z = this.camera.position.z + this.sunDir.z * distance
      this.sunDisc.position.set(x, y, z)
      this.sunHalo.position.set(x, y, z)
      this.sunDisc.lookAt(this.camera.position)
      this.sunHalo.lookAt(this.camera.position)
    }
    if (this.moonDisc.visible) {
      this.moonDisc.position.set(
        this.camera.position.x + this.moonDir.x * distance,
        this.camera.position.y + this.moonDir.y * distance,
        this.camera.position.z + this.moonDir.z * distance,
      )
      this.moonDisc.lookAt(this.camera.position)
    }
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.material.dispose()
    this.stars.geometry.dispose()
    ;(this.stars.material as THREE.Material).dispose()
    this.sunDisc.removeFromParent()
    this.sunDisc.geometry.dispose()
    const discMat = this.sunDisc.material as THREE.MeshBasicMaterial
    discMat.map?.dispose()
    discMat.dispose()
    this.sunHalo.removeFromParent()
    this.sunHalo.geometry.dispose()
    ;(this.sunHalo.material as THREE.Material).dispose()
    this.moonDisc.removeFromParent()
    this.moonDisc.geometry.dispose()
    ;(this.moonDisc.material as THREE.Material).dispose()
  }
}
