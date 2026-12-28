export type BridgeRepairState = 'broken' | 'repaired';

export interface BridgeRepairStatus {
  state: BridgeRepairState;
  needed: { wood: number; stone: number };
  have: { wood: number; stone: number };
  canRepair: boolean;
  missing: string[];
}

export interface BridgeRepairResult {
  success: boolean;
  consumed: { wood: number; stone: number } | null;
  message: string;
  unlocked: string[];
}

const DEFAULT_NEEDS = { wood: 6, stone: 2 } as const;

export class BridgeRepairSystem {
  private state: BridgeRepairState = 'broken';
  readonly needed = { ...DEFAULT_NEEDS };

  getState(): BridgeRepairState {
    return this.state;
  }

  isRepaired(): boolean {
    return this.state === 'repaired';
  }

  load(state: BridgeRepairState): void {
    if (state === 'broken' || state === 'repaired') this.state = state;
  }

  loadFromFlag(flag: boolean): void {
    if (flag) this.state = 'repaired';
  }

  status(haveWood: number, haveStone: number): BridgeRepairStatus {
    const missing: string[] = [];
    if (haveWood < this.needed.wood) missing.push(`${this.needed.wood - haveWood} wood`);
    if (haveStone < this.needed.stone) missing.push(`${this.needed.stone - haveStone} stone`);
    return {
      state: this.state,
      needed: { ...this.needed },
      have: { wood: haveWood, stone: haveStone },
      canRepair: this.state === 'broken' && missing.length === 0,
      missing,
    };
  }

  repair(haveWood: number, haveStone: number): BridgeRepairResult {
    if (this.state === 'repaired') {
      return { success: false, consumed: null, message: 'The creek bridge is already whole.', unlocked: [] };
    }
    const missing: string[] = [];
    if (haveWood < this.needed.wood) missing.push(`${this.needed.wood - haveWood} wood`);
    if (haveStone < this.needed.stone) missing.push(`${this.needed.stone - haveStone} stone`);
    if (missing.length > 0) {
      return {
        success: false,
        consumed: null,
        message: `The bridge needs ${this.needed.wood} wood and ${this.needed.stone} stone. You are still short ${missing.join(' and ')}.`,
        unlocked: [],
      };
    }
    this.state = 'repaired';
    return {
      success: true,
      consumed: { wood: this.needed.wood, stone: this.needed.stone },
      message: 'The creek bridge is whole again. The pagoda path is open, and Hiroshi can cross to the north bank.',
      unlocked: ['pagoda-overlook', 'hiroshi-north-bank'],
    };
  }

  serialize(): { state: BridgeRepairState } {
    return { state: this.state };
  }
}
