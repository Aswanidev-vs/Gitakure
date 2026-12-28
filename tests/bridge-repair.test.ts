import { describe, it, expect } from 'vitest';
import { BridgeRepairSystem } from '@/game/gameplay/BridgeRepairSystem';

describe('bridge repair system', () => {
  it('starts broken', () => {
    const sys = new BridgeRepairSystem();
    expect(sys.getState()).toBe('broken');
    expect(sys.isRepaired()).toBe(false);
  });

  it('reports missing materials', () => {
    const sys = new BridgeRepairSystem();
    const s = sys.status(2, 0);
    expect(s.canRepair).toBe(false);
    expect(s.missing).toContain('4 wood');
    expect(s.missing).toContain('2 stone');
  });

  it('repairs when materials are sufficient and consumes them logically', () => {
    const sys = new BridgeRepairSystem();
    const r = sys.repair(6, 2);
    expect(r.success).toBe(true);
    expect(r.consumed).toEqual({ wood: 6, stone: 2 });
    expect(sys.isRepaired()).toBe(true);
    expect(r.unlocked).toContain('pagoda-overlook');
  });

  it('refuses a second repair', () => {
    const sys = new BridgeRepairSystem();
    sys.repair(6, 2);
    const r = sys.repair(6, 2);
    expect(r.success).toBe(false);
    expect(r.consumed).toBeNull();
  });

  it('refuses repair with insufficient materials', () => {
    const sys = new BridgeRepairSystem();
    const r = sys.repair(1, 0);
    expect(r.success).toBe(false);
    expect(sys.isRepaired()).toBe(false);
  });

  it('loads repaired state from flag', () => {
    const sys = new BridgeRepairSystem();
    sys.loadFromFlag(true);
    expect(sys.isRepaired()).toBe(true);
  });

  it('serializes and reloads state', () => {
    const sys = new BridgeRepairSystem();
    sys.repair(6, 2);
    const saved = sys.serialize();
    const next = new BridgeRepairSystem();
    next.load(saved.state);
    expect(next.isRepaired()).toBe(true);
  });
});
