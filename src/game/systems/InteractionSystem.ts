import * as THREE from 'three';
import type { Player } from '@/game/entities/Player';
import type { MovementSystem } from '@/game/systems/MovementSystem';

// Proximity-based object detection: detects when the player is near an
// interactable (campfire, bench, landmark, NPC) and exposes one prompt. F is the
// primary interact key; E is kept as an alias.

/** Metres of "stickiness" for the current target, so overlapping anchors do
 * not flicker when the player stands between two of them. */
const HYSTERESIS = 0.6;

export interface Interactable {
  id: string;
  label: string;
  position: THREE.Vector3;
  radius: number;
  sit?: boolean;
  /** Defaults to true; set false to keep it registered but untouchable. */
  enabled?: boolean;
  /** Small tie-breaker between overlapping anchors. Distance still dominates. */
  priority?: number;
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
    if (item === this.current) this.onPromptChange?.(`[F] ${label}`);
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

  /** Update proximity detection; call each tick with player position.
   * Priority breaks ties, and the current target keeps a small advantage so a
   * station sharing a spot with another anchor does not steal the prompt on
   * every tiny movement. */
  update(playerPos: THREE.Vector3): void {
    let best: Interactable | null = null;
    let bestScore = -Infinity;
    for (const it of this.interactables) {
      if (it.enabled === false) continue;
      const d = it.position.distanceTo(playerPos);
      if (d > it.radius) continue;
      const score = (it.priority ?? 0) - d + (it === this.current ? HYSTERESIS : 0);
      if (score > bestScore) {
        bestScore = score;
        best = it;
      }
    }
    if (best !== this.current) {
      this.current = best;
      this.onPromptChange?.(best ? `[F] ${best.label}` : null);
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
        this.player.setAnimState('sit');
      } else {
        this.player.setAnimState('idle');
        this.player.stand();
      }
    }
    it.onInteract?.();
  }

  dispose(): void {
    this.clear();
  }
}