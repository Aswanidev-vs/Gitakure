import Dexie, { type Table } from 'dexie';
import type { PlayerState, WorldState, GameSettings } from '@/types';

// Versioned IndexedDB schema via Dexie (spec §17). Persists player position,
// world state, settings, and discovered GitHub memories.

export interface GameStateRecord {
  id: number;
  player: PlayerState;
  world: WorldState;
  inventory?: Record<string, number>;
  friendships?: Record<string, number>;
  discoveredLandmarks?: string[];
  /** Serializable gameplay module state (crops, animals, recipes, family). */
  gameplay?: unknown;
  updatedAt: number;
}

export interface MemoryRecord {
  id: string; // `${username}:${milestoneId}`
  username: string;
  milestoneId: string;
  kind: string; // 'lantern' | 'stone' | 'tree' | 'scroll' ...
  label: string;
  position: [number, number, number];
  discovered: boolean;
  createdAt: number;
}

export interface GithubMetaRecord {
  id: number;
  username: string;
  lastSyncAt: number;
  lastProcessedCommitCount: number;
  repoCount: number;
  highestStreak: number;
}

// Save fields that belonged to retired systems. Existing rows keep loading
// because the upgrade strips them in place rather than clearing the table.
const DROPPED_SAVE_FIELDS = ['energy', 'coins', 'quests', 'mining', 'skills', 'festival', 'farm'] as const;

export class GitakureDB extends Dexie {
  gameState!: Table<GameStateRecord, number>;
  settings!: Table<{ key: string; value: GameSettings }, string>;
  memories!: Table<MemoryRecord, string>;
  githubMeta!: Table<GithubMetaRecord, number>;

  constructor() {
    super('gitakure');
    this.version(1).stores({
      gameState: '++id,updatedAt',
      settings: 'key',
      memories: 'id,username,discovered,kind',
      githubMeta: '++id,username',
    });
    this.version(2)
      .stores({
        gameState: '++id,updatedAt',
        settings: 'key',
        memories: 'id,username,discovered,kind',
        githubMeta: '++id,username',
      })
      .upgrade((tx) =>
        tx
          .table('gameState')
          .toCollection()
          .modify((rec: Record<string, unknown>) => {
            for (const field of DROPPED_SAVE_FIELDS) delete rec[field];
          }),
      );
  }
}

export const db = new GitakureDB();