import * as THREE from 'three';

/**
 * Gentle falling petals/leaves. GPU-cheap: single Points buffer, no shadows.
 * Drifts with a wind vector supplied by GuidingWind/WeatherDirector.
 */
export class PetalRain {
  readonly points: THREE.Points;
  private readonly positions: Float32Array;
  private readonly velocities: Float32Array;
  private readonly colors: Float32Array;
  private readonly count: number;
  private readonly bounds = { x: 80, y: 18, z: 80 };
  private windX = 0;
  private windZ = 0;
  private intensity = 0.0;
  private readonly baseOpacity = 0.75;

  constructor(count = 180) {
    this.count = count;
    this.positions = new Float32Array(count * 3);
    this.velocities = new Float32Array(count * 3);
    this.colors = new Float32Array(count * 3);

    const palette = [
      new THREE.Color('#ffbfd2'), // sakura
      new THREE.Color('#ffd89a'), // warm
      new THREE.Color('#ffc3a8'),
      new THREE.Color('#fff0f4'),
    ];

    for (let i = 0; i < count; i++) {
      this.respawn(i, true);
      const c = palette[i % palette.length]!;
      this.colors[i * 3] = c.r;
      this.colors[i * 3 + 1] = c.g;
      this.colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.14,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.name = 'petal-rain';
  }

  setIntensity(v: number): void {
    this.intensity = THREE.MathUtils.clamp(v, 0, 1);
  }

  setWind(x: number, z: number): void {
    this.windX = x;
    this.windZ = z;
  }

  /** Anchor the emitter volume around the player so it's always visible. */
  update(dt: number, time: number, centerX: number, centerZ: number): void {
    const mat = this.points.material as THREE.PointsMaterial;
    const targetOpacity = this.intensity * this.baseOpacity;
    mat.opacity += (targetOpacity - mat.opacity) * 0.05;
    this.points.visible = mat.opacity > 0.01;
    if (!this.points.visible) return;

    const gustX = this.windX * 1.8 + Math.sin(time * 0.4) * 0.25;
    const gustZ = this.windZ * 1.8 + Math.cos(time * 0.35) * 0.2;

    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      this.velocities[i3] += (gustX - this.velocities[i3]) * dt * 0.6;
      this.velocities[i3 + 2] += (gustZ - this.velocities[i3 + 2]) * dt * 0.6;
      this.velocities[i3 + 1] += (-0.55 - this.velocities[i3 + 1]) * dt * 0.4;

      this.positions[i3] += (this.velocities[i3] + Math.sin(time * 1.2 + i) * 0.12) * dt;
      this.positions[i3 + 1] += this.velocities[i3 + 1] * dt;
      this.positions[i3 + 2] += (this.velocities[i3 + 2] + Math.cos(time * 1.1 + i * 0.7) * 0.12) * dt;

      const minX = centerX - this.bounds.x * 0.5;
      const maxX = centerX + this.bounds.x * 0.5;
      const minZ = centerZ - this.bounds.z * 0.5;
      const maxZ = centerZ + this.bounds.z * 0.5;
      if (
        this.positions[i3 + 1] < -0.5 ||
        this.positions[i3] < minX || this.positions[i3] > maxX ||
        this.positions[i3 + 2] < minZ || this.positions[i3 + 2] > maxZ
      ) {
        this.respawn(i, false, centerX, centerZ);
      }
    }

    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  private respawn(i: number, randomY: boolean, cx = 0, cz = 0): void {
    const i3 = i * 3;
    this.positions[i3] = cx + (Math.random() - 0.5) * this.bounds.x;
    this.positions[i3 + 1] = randomY ? Math.random() * this.bounds.y : this.bounds.y * (0.7 + Math.random() * 0.3);
    this.positions[i3 + 2] = cz + (Math.random() - 0.5) * this.bounds.z;
    this.velocities[i3] = (Math.random() - 0.5) * 0.4;
    this.velocities[i3 + 1] = -0.35 - Math.random() * 0.35;
    this.velocities[i3 + 2] = (Math.random() - 0.5) * 0.4;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
    this.points.removeFromParent();
  }
}
