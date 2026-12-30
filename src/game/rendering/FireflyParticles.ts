import * as THREE from 'three';

/**
 * Firefly particle system — GPU-friendly THREE.Points with additive blending.
 * Particles drift in a sphere around the player, pulsing in brightness.
 * Reuses a single geometry; positions updated on the CPU (few hundred particles).
 */
export class FireflyParticles {
  readonly group = new THREE.Group();
  private readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly phases: Float32Array;
  private readonly count: number;
  private readonly radius: number;
  private elapsed = 0;

  constructor(count = 120, radius = 18) {
    this.count = count;
    this.radius = radius;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.phases = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const r = Math.random() * radius;
      this.positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      this.positions[i * 3 + 1] = 0.5 + Math.random() * 2.5;
      this.positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      this.velocities[i * 3] = (Math.random() - 0.5) * 0.4;
      this.velocities[i * 3 + 1] = (Math.random() - 0.5) * 0.2;
      this.velocities[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
      this.phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffdd88,
      size: 0.12,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.group.name = 'fireflies';
  }

  update(dt: number, playerX: number, playerZ: number): void {
    this.elapsed += dt;
    const pos = this.positions;
    const vel = this.velocities;
    const r = this.radius;
    for (let i = 0; i < this.count; i++) {
      const ix = i * 3;
      // Drift
      pos[ix] += vel[ix] * dt;
      pos[ix + 1] += vel[ix + 1] * dt;
      pos[ix + 2] += vel[ix + 2] * dt;
      // Wrap around player
      const dx = pos[ix] - playerX;
      const dz = pos[ix + 2] - playerZ;
      if (dx * dx + dz * dz > r * r) {
        const a = Math.random() * Math.PI * 2;
        const dist = Math.random() * r * 0.5;
        pos[ix] = playerX + Math.cos(a) * dist;
        pos[ix + 2] = playerZ + Math.sin(a) * dist;
        pos[ix + 1] = 0.5 + Math.random() * 2.5;
      }
      // Gentle vertical bob
      pos[ix + 1] += Math.sin(this.elapsed * 1.5 + this.phases[i]) * 0.002;
    }
    (this.points.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.group.position.set(playerX, 0, playerZ);
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
