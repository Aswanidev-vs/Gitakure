import * as THREE from 'three';
import type { Player } from '@/game/entities/Player';
import type { MovementSystem } from '@/game/systems/MovementSystem';

// Proximity-based object detection: detects when the player is near an
// interactable (campfire, bench, landmark, NPC) and exposes a prompt. E is the
// primary interact key; F is kept as an alias. The prompt reflects that.

export interface Interactable {
  id: string;
  label: string;
  position: THREE.Vector3;
  radius: number;
  sit?: boolean;
  /** Defaults to true; set false to keep it registered but untouchable. */
  enabled?: boolean;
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

  /** Unregister an interactable (module teardown, consumed pickups). */
  remove(id: string): void {
    const index = this.interactables.findIndex((it) => it.id === id);
    if (index === -1) return;
    if (this.current === this.interactables[index]) {
      this.current = null;
      this.onPromptChange?.(null);
    }
    this.interactables.splice(index, 1);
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

  /** Re-label an interactable whose verb changes with state (board/step out). */
  setLabel(id: string, label: string): void {
    const item = this.interactables.find((it) => it.id === id);
    if (!item || item.label === label) return;
    item.label = label;
    if (item === this.current) this.onPromptChange?.(`[E] ${label}`);
  }

  /** Re-enable/disable an interactable without unregistering it. */
  setEnabled(id: string, enabled: boolean): void {
    const item = this.interactables.find((it) => it.id === id);
    if (!item) return;
    item.enabled = enabled;
    if (item === this.current && !enabled) {
      this.current = null;
      this.onPromptChange?.(null);
    }
  }

  get active(): Interactable | null {
    return this.current;
  }

  /** Update proximity detection; call each tick with player position. */
  update(playerPos: THREE.Vector3): void {
    let nearest: Interactable | null = null;
    let nearestDist = Infinity;
    for (const it of this.interactables) {
      if (it.enabled === false) continue;
      const d = it.position.distanceTo(playerPos);
      if (d <= it.radius && d < nearestDist) {
        nearest = it;
        nearestDist = d;
      }
    }
    if (nearest !== this.current) {
      this.current = nearest;
      const prompt = nearest ? `[E] ${nearest.label}` : null;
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