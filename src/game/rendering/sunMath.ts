import * as THREE from 'three'

/** Shared sun direction so the sky disc and the directional light agree. */
export function sunDirection(t: number, out = new THREE.Vector3()): THREE.Vector3 {
  const daylight = Math.sin(((t - 0.25) / 0.5) * Math.PI)
  const evening = t >= 0.5
  let elevation: number
  if (daylight > 0) {
    const raw = Math.pow(daylight, 0.55) * 0.8
    // Hold the sun in the blueprint's 16–22° band only across golden hour
    // (§1.3); outside it the sun must still set as the day ends.
    elevation = evening && t >= 0.68 && t <= 0.8 ? Math.max(raw, 0.32) : raw
  } else {
    elevation = daylight * 0.85
  }
  // Back-left low sun ≈ normalize(-0.45, 0.32, -0.83) at golden hour (§8.1).
  // One vector drives both the sky uniform and the key light, so they agree.
  return out.set(evening ? -0.45 : -0.38, elevation, evening ? -0.83 : 0.925).normalize()
}
