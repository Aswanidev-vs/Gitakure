import * as THREE from 'three';
import type { Player } from '@/game/entities/Player';
import type { MovementSystem } from '@/game/systems/MovementSystem';

// Proximity-based object detection: detects when the player is near an
// interactable (campfire, bench, landmark, NPC) and exposes a prompt. F is the
// primary interact key; the prompt reflects that.

export interface Interactable {
  id: string;
  label: string;
  position: THREE.Vector3;
  radius: number;
  sit?: boolean;
  onInteract?: () => void;
}

export class InteractionSystem {
  private interactables: Interactable[] = [];
  private current: Interactable | null = null;
  private onPromptChange: ((prompt: string | null) => void) | null = null;

  constructor(
    private player: Player,
    private movement: MovementSystem,
  ) {}

  setPromptListener(fn: (prompt: string | null) => void): void {
    this.onPromptChange = fn;
  }

  add(interactable: Interactable): void {
    this.interactables.push(interactable);
  }

  clear(): void {
    this.interactables.length = 0;
    this.current = null;
  }

  /** Move an existing interactable's anchor (companions, carried props). */
  setPosition(id: string, position: THREE.Vector3): void {
    const item = this.interactables.find((it) => it.id === id);
    if (item) item.position.copy(position);
  }

  get active(): Interactable | null {
    return this.current;
  }

  /** Update proximity detection; call each tick with player position. */
  update(playerPos: THREE.Vector3): void {
    let nearest: Interactable | null = null;
    let nearestDist = Infinity;
    for (const it of this.interactables) {
      const d = it.position.distanceTo(playerPos);
      if (d <= it.radius && d < nearestDist) {
        nearest = it;
        nearestDist = d;
      }
    }
    if (nearest !== this.current) {
      this.current = nearest;
      const prompt = nearest ? `[F] ${nearest.label}` : null;
      this.onPromptChange?.(prompt);
    }
  }

  /** Trigger the current interactable (F, or legacy E). */
  interact(): void {
    const it = this.current;
    if (!it) return;
    // Turn the player toward what they are using, so conversations and
    // harvests read as intentional rather than happening sideways.
    const p = this.player.group.position;
    this.movement.faceToward(p.x, p.z, it.position.x, it.position.z);
    if (it.sit) {
      const sitting = !this.movement.isSitting;
      this.movement.setSitting(sitting);
      if (sitting) {
        this.player.setAnim('sit');
      } else {
        this.player.setAnim('idle');
        this.player.stand();
      }
    }
    it.onInteract?.();
  }

  dispose(): void {
    this.clear();
  }
}