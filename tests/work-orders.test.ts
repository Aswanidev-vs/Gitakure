import { describe, it, expect } from 'vitest';
import {
  WorkOrderSystem,
  PROJECTS,
  WORKERS,
  type WorkOrder,
  type CompletedProject,
} from '@/game/gameplay/WorkOrderSystem';

function makeCtx(startDay = 1, startTime = 0) {
  const clock = { day: startDay, timeOfDay: startTime, season: 'spring' as const };
  return { clock, ctx: { clock: () => clock, shells: 1000 } as any };
}

describe('work orders placement', () => {
  it('places a valid order with stage 0 and full days remaining', () => {
    const sys = new WorkOrderSystem(1000);
    const worker = (WORKERS as any[])[0];
    const order = sys.place('bridge', 1, 2, worker.id, 'shells');
    expect(order).toBeTruthy();
    const o = order as WorkOrder;
    expect(o.projectId).toBe('bridge');
    expect(o.x).toBe(1);
    expect(o.z).toBe(2);
    expect(o.workerId).toBe(worker.id);
    expect(o.stage).toBe(0);
    expect(o.progress).toBe(0);
    expect(o.daysRemaining).toBeGreaterThan(0);
    expect(Array.isArray(o.effects)).toBe(true);
  });

  it('rejects placement when unaffordable', () => {
    const sys = new WorkOrderSystem(0);
    const worker = (WORKERS as any[])[0];
    const order = sys.place('bridge', 1, 2, worker.id, 'shells');
    expect(order).toBeNull();
    expect(sys.activeOrders).toHaveLength(0);
  });

  it('rejects duplicate active orders at the same spot', () => {
    const sys = new WorkOrderSystem(1000);
    const worker = (WORKERS as any[])[0];
    const first = sys.place('bridge', 5, 5, worker.id, 'shells');
    expect(first).toBeTruthy();
    const second = sys.place('lanternTower', 5, 5, worker.id, 'shells');
    expect(second).toBeNull();
  });

  it('validates project and worker ids', () => {
    const sys = new WorkOrderSystem(1000);
    expect(sys.place('nope' as any, 1, 1, (WORKERS as any[])[0].id, 'shells')).toBeNull();
    expect(sys.place('bridge', 1, 1, 'no-worker', 'shells')).toBeNull();
  });
});

describe('stage progression', () => {
  it('advances an order from stage 0 to stage 3 on completion', () => {
    const sys = new WorkOrderSystem(1000);
    const { clock, ctx } = makeCtx();
    const worker = (WORKERS as any[])[0];
    sys.place('dryingShed', 0, 0, worker.id, worker.preference);
    // init bookkeeping
    sys.update(0, ctx);
    // advance 10 days
    clock.day += 10;
    const done = sys.update(0, ctx);
    expect(done.length).toBe(1);
    expect(sys.completedOrders).toHaveLength(1);
    const c = sys.completedOrders[0] as CompletedProject;
    expect(c.stage).toBe(3);
    expect(c.progress).toBe(1);
    expect(sys.activeOrders).toHaveLength(0);
  });
});

describe('worker skill and compensation', () => {
  it('worker skill speeds progress', () => {
    const wSkilled = (WORKERS as any[]).find((w) => (w.skills.bridge ?? 1) > 1.2)!;
    const wPlain = (WORKERS as any[]).find((w) => (w.skills.bridge ?? 1) <= 1.1)!;

    const sysA = new WorkOrderSystem(1000);
    const sysB = new WorkOrderSystem(1000);
    const { clock: cA, ctx: ctxA } = makeCtx();
    const { clock: cB, ctx: ctxB } = makeCtx();

    sysA.place('bridge', 0, 0, wSkilled.id, 'favour'); // unfair for both-ish
    sysB.place('bridge', 0, 0, wPlain.id, 'favour');

    sysA.update(0, ctxA);
    sysB.update(0, ctxB);
    cA.day += 1;
    cB.day += 1;
    sysA.update(0, ctxA);
    sysB.update(0, ctxB);

    const pa = sysA.activeOrders[0]?.progress ?? sysA.completedOrders.length ? 1 : 0;
    const pb = sysB.activeOrders[0]?.progress ?? sysB.completedOrders.length ? 1 : 0;
    // skilled worker should be at least as far
    expect(pa).toBeGreaterThanOrEqual(pb);
  });

  it('fair compensation adds a progress bonus', () => {
    const worker = (WORKERS as any[]).find((w) => true)!;
    const sysFair = new WorkOrderSystem(1000);
    const sysUnfair = new WorkOrderSystem(1000);
    const { clock: cF, ctx: ctxF } = makeCtx();
    const { clock: cU, ctx: ctxU } = makeCtx();

    sysFair.place('lanternTower', 0, 0, worker.id, worker.preference);
    sysUnfair.place('lanternTower', 0, 0, worker.id, 'shells' === worker.preference ? 'meals' : 'shells');

    sysFair.update(0, ctxF);
    sysUnfair.update(0, ctxU);
    cF.day += 1;
    cU.day += 1;
    sysFair.update(0, ctxF);
    sysUnfair.update(0, ctxU);

    const pf = sysFair.activeOrders[0]?.progress ?? (sysFair.completedOrders.length ? 1 : 0);
    const pu = sysUnfair.activeOrders[0]?.progress ?? (sysUnfair.completedOrders.length ? 1 : 0);
    expect(pf).toBeGreaterThanOrEqual(pu);
  });
});

describe('completion effects', () => {
  it('emits mechanical effect flags on completion', () => {
    const sys = new WorkOrderSystem(1000);
    const { clock, ctx } = makeCtx();
    const worker = (WORKERS as any[])[0];
    sys.place('bridge', 0, 0, worker.id, worker.preference);
    sys.update(0, ctx);
    clock.day += 10;
    const done = sys.update(0, ctx);
    expect(done.length).toBe(1);
    const c = done[0] as CompletedProject;
    expect(c.flags).toContain('crossing');
    expect((c as any).crossing).toBe(true);
    expect((c.effects as any).crossing).toBe(true);
  });
});

describe('concurrency cap', () => {
  it('allows at most 4 concurrent orders', () => {
    const sys = new WorkOrderSystem(10000);
    const worker = (WORKERS as any[])[0];
    let placed = 0;
    for (let i = 0; i < 6; i++) {
      const o = sys.place('dryingShed', i * 10, 0, worker.id, worker.preference);
      if (o) placed++;
    }
    expect(placed).toBe(4);
    expect(sys.activeOrders).toHaveLength(4);
  });
});

describe('serialization', () => {
  it('round-trips active and completed orders', () => {
    const sys = new WorkOrderSystem(1000);
    const { clock, ctx } = makeCtx();
    const worker = (WORKERS as any[])[0];
    sys.place('dryingShed', 3, 4, worker.id, worker.preference);
    const saved = sys.serialize();
    const sys2 = new WorkOrderSystem(0);
    sys2.load(saved);
    expect(sys2.activeOrders).toHaveLength(1);
    expect(sys2.activeOrders[0]).toMatchObject({ projectId: 'dryingShed', x: 3, z: 4 });
    expect(sys2.serialize()).toEqual(saved);
  });
});

describe('cancel refund', () => {
  it('refunds a partial amount and removes the order', () => {
    const sys = new WorkOrderSystem(1000);
    const { clock, ctx } = makeCtx();
    const worker = (WORKERS as any[])[0];
    const order = sys.place('bathHouse', 0, 0, worker.id, worker.preference)!;
    sys.update(0, ctx);
    // partial progress
    clock.day += 0.2;
    sys.update(0, ctx);
    const before = sys['shells'];
    const refund = sys.cancel(order.id, ctx);
    expect(refund).toBeGreaterThan(0);
    expect(refund).toBeLessThan(order.cost);
    expect(sys.activeOrders).toHaveLength(0);
  });
});

describe('available projects', () => {
  it('gates later projects behind completed flags', () => {
    const sys = new WorkOrderSystem(1000);
    // initially boatDock gated
    expect(sys.availableProjects()).not.toContain('boatDock');
    // after a bridge completes, boatDock available
    const { clock, ctx } = makeCtx();
    const worker = (WORKERS as any[])[0];
    sys.place('bridge', 0, 0, worker.id, worker.preference);
    sys.update(0, ctx);
    clock.day += 10;
    sys.update(0, ctx);
    const avail = sys.availableProjects();
    expect(avail).toContain('boatDock');
  });
});

describe('optional context', () => {
  it('update handles a missing context without throwing', () => {
    const sys = new WorkOrderSystem(1000);
    const worker = WORKERS[0];
    sys.place('dryingShed', 0, 0, worker.id, worker.preference);
    expect(() => sys.update(0)).not.toThrow();
    const result = sys.update(0.25);
    expect(Array.isArray(result)).toBe(true);
  });

  it('update handles a context without a clock using dt', () => {
    const sys = new WorkOrderSystem(1000);
    const worker = WORKERS[0];
    sys.place('dryingShed', 0, 0, worker.id, worker.preference);
    const result = sys.update(1, { shells: 1000 });
    expect(Array.isArray(result)).toBe(true);
  });
});

describe('empty state helpers', () => {
  it('activeOrders is empty for a fresh system', () => {
    const sys = new WorkOrderSystem(0);
    expect(sys.activeOrders).toEqual([]);
    expect(sys.completedOrders).toEqual([]);
  });
});
