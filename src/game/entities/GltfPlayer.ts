import * as THREE from 'three';
import { GltfCharacterLoader } from './GltfCharacterLoader';

/**
 * A player avatar backed by a real GLTF/GLB character (Mixamo rig) instead of
 * the procedural toon rig. Uses the embedded animation clip for idle and
 * falls back to procedural animation for other states until baked clips are
 * available.
 *
 * Implements the minimal Player interface used by Game.ts:
 *   group, playAction, setAnim, setAnimState, setFacing, stand, update
 */
export class GltfPlayer {
  readonly group: THREE.Group;
  private readonly loader = new GltfCharacterLoader();
  private mixer: THREE.AnimationMixer | null = null;
  private idleAction: THREE.AnimationAction | null = null;

  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'gltf-player';
  }

  /** Load a GLTF character and start its idle animation. */
  async load(url: string): Promise<void> {
    const { scene, animations, mixer } = await this.loader.load(url);
    this.group.add(scene);
    this.mixer = mixer;
    if (animations.length > 0 && mixer) {
      this.idleAction = mixer.clipAction(animations[0]);
      this.idleAction.play();
    }
  }

  playAction(_action: string, _duration = 0.9): void {
    // Procedural poses are not available for GLTF characters; rely on
    // AnimationMixer clips. When baked clips are available, trigger them here.
  }

  setAnim(_anim: string): void {
    // No-op until baked clips are wired; idle keeps playing.
  }

  setAnimState(_state: string, _duration = 0.9): void {
    // When baked clips are available, crossfade to the matching clip here.
  }

  setFacing(yaw: number): void {
    this.group.rotation.y = yaw;
  }

  stand(): void {
    // Reset to idle pose (handled by AnimationMixer).
  }

  update(dt: number, _speed: number): void {
    this.mixer?.update(dt);
  }
}
