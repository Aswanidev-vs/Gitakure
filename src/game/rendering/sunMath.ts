import * as THREE from 'three'

/** Shared sun direction so the sky disc and the directional light agree. */
export function sunDirection(t: number, out = new THREE.Vector3()): THREE.Vector3 {
  const daylight = Math.sin(((t - 0.25) / 0.5) * Math.PI)
  const base = daylight > 0 ? Math.pow(daylight, 0.55) * 0.8 : daylight * 0.85
  // Hold the sun in the blueprint's 16–22° band across golden hour (§1.3),
  // easing in and out instead of snapping at the window edges.
  const golden =
    THREE.MathUtils.smoothstep(t, 0.62, 0.7) *
    (1 - THREE.MathUtils.smoothstep(t, 0.8, 0.9))
  const elevation = THREE.MathUtils.lerp(base, Math.max(base, 0.32), golden)
  // Rotate the azimuth through noon instead of flipping its sign at t=0.5,
  // which snapped the sun (and every shadow) 180° in a single frame.
  const swing = THREE.MathUtils.smoothstep(t, 0.45, 0.55)
  const x = THREE.MathUtils.lerp(-0.38, -0.45, swing)
  const z = THREE.MathUtils.lerp(0.925, -0.83, swing)
  // Back-left low sun ≈ normalize(-0.45, 0.32, -0.83) at golden hour (§8.1).
  // One vector drives both the sky uniform and the key light, so they agree.
  return out.set(x, elevation, z).normalize()
}
