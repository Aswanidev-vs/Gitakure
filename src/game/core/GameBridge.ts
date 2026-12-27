import type { CameraMode, GameSettings, InventoryItem } from '@/types';
import type { PlayState } from '@/types/gameplay';
import type { MapMarker } from '@/game/map/mapData';
import type { AspirationState } from '@/game/gameplay/AspirationSystem';
import type { SurvivalState } from '@/game/gameplay/SurvivalSystem';
import type { WorkOrder, WorkerDef, CompletedProject } from '@/game/gameplay/WorkOrderSystem';
import type { ScenarioSnapshot } from '@/game/gameplay/ScenarioDirector';

// Typed message contract between the Vue/Pinia UI layer and the Three.js game.
// Only serializable data crosses this boundary — never scene objects, meshes,
// cameras, or materials.

export interface GameSnapshot {
  player: { x: number; y: number; z: number; rotation: number };
  mapMarkers: MapMarker[];
  time: number; // 0..1 day fraction
  day: number;
  season: string;
  weather: string;
  cameraMode: CameraMode;
  fps: number;
  drawCalls: number;
  /** Current named basin and its culture, shown in the field HUD. */
  basin: BasinSnapshot;
}

export interface LifeLedgerSnapshot {
  /** Self-chosen aspirations and their world-state progress. */
  aspirations: AspirationState[];
  /** All available directions, so the player can choose or release freely. */
  catalog: Array<{ id: string; title: string; hint: string }>;
  /** Hand-drawn melodic day-line (pentatonic degrees 0..4). */
  dayLine: number[];
  basin: BasinSnapshot;
  unlocks: string[];
  daySummary: string | null;
}

export interface WorkOrdersSnapshot {
  orders: WorkOrder[];
  workers: WorkerDef[];
  completed: CompletedProject[];
  shells: number;
  available: string[];
}

export interface BasinSnapshot {
  key: string;
  name: string;
  culture: string;
  epithet: string;
  climate: string;
}

/** A page in the field-notes journal. `found` is the only mutable part. */
export interface FieldNoteEntry {
  id: string;
  title: string;
  detail: string;
  found: boolean;
}

export type GameEvent =
  | { type: 'ready' }
  | { type: 'buildProgress'; phase: string; fraction: number }
  | { type: 'snapshot'; snapshot: GameSnapshot }
  | { type: 'error'; message: string }
  | { type: 'inventory'; items: InventoryItem[] }
  | { type: 'dialogue'; speaker: string; text: string }
  | { type: 'notes'; entries: FieldNoteEntry[] }
  | { type: 'lifeLedger'; ledger: LifeLedgerSnapshot }
  | { type: 'survival'; state: SurvivalState; threatCount: number; intensity: number; calmMode: boolean }
  | { type: 'hit'; amount: number; x: number; z: number }
  | { type: 'scenario'; snapshot: ScenarioSnapshot }
  | { type: 'workOrders'; snapshot: WorkOrdersSnapshot }
  | { type: 'playState'; state: PlayState }
  | { type: 'pause' }
  | { type: 'resume' };

export type GameCommand =
  | { type: 'setMenuMode'; isMenu: boolean }
  | { type: 'setCharacterModel'; model: 'female' | 'male' }
  | { type: 'setCameraMode'; mode: CameraMode }
  | { type: 'setFollowDistance'; distance: number }
  | { type: 'setFov'; fov: number }
  | { type: 'setQuality'; settings: GameSettings['graphics'] }
  | { type: 'setAudio'; settings: GameSettings['audio'] }
  | { type: 'setPaused'; paused: boolean }
  | { type: 'setInputContext'; owner: string; active: boolean }
  | { type: 'moveInput'; x: number; z: number; run: boolean }
  | { type: 'jump' }
  | { type: 'interact' }
  | { type: 'playAction'; action: string; payload?: unknown }
  | { type: 'setReducedMotion'; value: boolean }
  | { type: 'setCalmMode'; value: boolean }
  | { type: 'setTimeOfDay'; time: number }
  | { type: 'setSeason'; season: string }
  | { type: 'setWeather'; weather: string }
  | { type: 'saveState' }
  | { type: 'useItem'; id: string }
  | { type: 'dropItem'; id: string }
  | { type: 'teleport'; x: number; y: number; z: number }
  | { type: 'connectGithub'; username: string; token?: string }
  | { type: 'disconnectGithub' }
  | { type: 'spawnGithubKeepsake' };

type Handler<T> = (payload: T) => void;

export class GameBridge {
  private eventHandlers = new Map<GameEvent['type'], Set<Handler<never>>>();
  private commandQueue: GameCommand[] = [];
  private commandHandler: ((cmd: GameCommand) => void) | null = null;

  // --- Vue -> Game ---
  emit(cmd: GameCommand): void {
    if (this.commandHandler) {
      this.commandHandler(cmd);
    } else {
      this.commandQueue.push(cmd);
    }
  }

  /** The game engine registers its command consumer here on boot. */
  onCommand(handler: (cmd: GameCommand) => void): void {
    this.commandHandler = handler;
    // Flush anything queued before the engine was ready.
    for (const cmd of this.commandQueue) handler(cmd);
    this.commandQueue.length = 0;
  }

  // --- Game -> Vue ---
  on<K extends GameEvent['type']>(type: K, handler: Handler<Extract<GameEvent, { type: K }>>): () => void {
    let set = this.eventHandlers.get(type);
    if (!set) {
      set = new Set();
      this.eventHandlers.set(type, set);
    }
    set.add(handler as Handler<never>);
    return () => set!.delete(handler as Handler<never>);
  }

  send(event: GameEvent): void {
    const set = this.eventHandlers.get(event.type);
    if (!set) return;
    for (const h of set) (h as Handler<typeof event>)(event);
  }
}

/** Shared singleton instance. */
export const gameBridge = new GameBridge();
