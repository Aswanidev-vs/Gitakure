// Work Orders & Hired Hands — pure rules, no renderer, no DOM.
//
// A Work Order is a promise made physical: post a project, assign a named
// worker, set compensation, and over in-game days the four construction stages
// (stake-out → frame → roof → lit) walk themselves to completion. Completion
// flips mechanical flags (crossing, lanternLight, …) that other systems read.
//
// Everything here is plain data so tests and the delta store can exercise it
// without a scene.

export type Culture = 'Surali' | 'Vayara' | 'Niruna' | 'Arvale' | 'Elyra';
export type WagePreference = 'shells' | 'meals' | 'harvest' | 'favour';

export type ProjectId =
  | 'bridge'
  | 'lanternTower'
  | 'dryingShed'
  | 'nursery'
  | 'bathHouse'
  | 'marketStall'
  | 'watchBell'
  | 'boatDock';

export type EffectFlag =
  | 'crossing'
  | 'lanternLight'
  | 'preserveFood'
  | 'children'
  | 'safeRest'
  | 'trade'
  | 'warning'
  | 'dock';

export interface ProjectDef {
  id: ProjectId;
  name: string;
  kind: string;
  cost: number;
  buildDays: number;
  effect: string;
  flags: EffectFlag[];
  requires: EffectFlag[];
}

export interface WorkerDef {
  id: string;
  name: string;
  culture: Culture;
  skills: Record<string, number>;
  preference: WagePreference;
  wage: number;
  dislike: string;
}

export type Worker = WorkerDef;

export type CompensationInput =
  | WagePreference
  | {
      type?: WagePreference;
      kind?: WagePreference;
      amount?: number;
      fair?: boolean;
      shells?: number;
    };

export interface Compensation {
  type: WagePreference;
  amount: number;
  fair: boolean;
}

export interface WorkOrder {
  id: string;
  projectId: ProjectId;
  x: number;
  z: number;
  workerId: string;
  compensation: Compensation;
  stage: number;
  progress: number;
  daysRemaining: number;
  cost: number;
  buildDays: number;
  flags: EffectFlag[];
  effects: EffectFlag[] & Record<EffectFlag, boolean>;
  startedDay?: number;
}

export interface CompletedProject {
  id: string;
  orderId: string;
  projectId: ProjectId;
  x: number;
  z: number;
  workerId: string;
  stage: number;
  progress: number;
  flags: EffectFlag[];
  effects: EffectFlag[] & Record<EffectFlag, boolean>;
  crossing?: boolean;
  lanternLight?: boolean;
  preserveFood?: boolean;
  children?: boolean;
  safeRest?: boolean;
  trade?: boolean;
  warning?: boolean;
  dock?: boolean;
  completedDay?: number;
}

export interface WorkOrderContext {
  clock?: () => { day: number; timeOfDay: number; season?: string };
  inventory?: {
    count?: (id: string) => number;
    has?: (id: string) => boolean;
    add?: (id: string, amount?: number) => boolean;
    remove?: (id: string, amount?: number) => boolean;
    shells?: number;
  };
  shells?: number;
  funds?: number;
  balance?: number;
  reportAction?: (action: string, payload?: Record<string, unknown>) => unknown;
  toast?: (text: string, tone?: string) => void;
  refreshUi?: () => void;
  rng?: { next: () => number };
}

export interface SavedWorkOrders {
  activeOrders: WorkOrder[];
  completedOrders: CompletedProject[];
  shells?: number;
  completedFlags?: EffectFlag[];
}

const ALL_FLAGS: EffectFlag[] = [
  'crossing', 'lanternLight', 'preserveFood', 'children', 'safeRest', 'trade', 'warning', 'dock',
];

function makeEffects(flags: EffectFlag[]): EffectFlag[] & Record<EffectFlag, boolean> {
  const arr = [...flags] as EffectFlag[] & Record<EffectFlag, boolean>;
  for (const f of ALL_FLAGS) arr[f] = flags.includes(f);
  return arr;
}

function normalizeCompensation(
  raw: CompensationInput,
  worker: WorkerDef | undefined,
): Compensation {
  if (typeof raw === 'string') {
    const type = raw as WagePreference;
    const fair = worker ? type === worker.preference : true;
    return { type, amount: worker?.wage ?? 1, fair };
  }
  const obj = raw ?? {};
  const type = (obj.type ?? obj.kind ?? worker?.preference ?? 'shells') as WagePreference;
  const amount = typeof obj.amount === 'number' ? obj.amount : (typeof obj.shells === 'number' ? obj.shells : (worker?.wage ?? 1));
  let fair: boolean;
  if (typeof obj.fair === 'boolean') fair = obj.fair;
  else if (worker) fair = type === worker.preference || amount >= (worker.wage ?? 0);
  else fair = true;
  return { type, amount, fair };
}

function cloneOrder(o: WorkOrder): WorkOrder {
  return {
    ...o,
    compensation: { ...o.compensation },
    flags: [...o.flags],
    effects: makeEffects(o.flags),
  };
}

function cloneCompleted(c: CompletedProject): CompletedProject {
  const flags = [...c.flags];
  const out: CompletedProject = {
    ...c,
    flags,
    effects: makeEffects(flags),
  };
  for (const f of ALL_FLAGS) out[f] = flags.includes(f);
  return out;
}

function extractShells(ctxOrValue: unknown): number {
  if (typeof ctxOrValue === 'number') return ctxOrValue;
  if (!ctxOrValue || typeof ctxOrValue !== 'object') return 0;
  const o = ctxOrValue as Record<string, unknown>;
  if (typeof o.shells === 'number') return o.shells;
  if (typeof o.funds === 'number') return o.funds;
  if (typeof o.balance === 'number') return o.balance;
  if (o.inventory && typeof o.inventory === 'object') {
    const inv = o.inventory as Record<string, unknown>;
    if (typeof inv.shells === 'number') return inv.shells;
    if (typeof inv.count === 'function') {
      try { return (inv.count as (id: string) => number)('shell'); } catch { /* ignore */ }
    }
  }
  return 0;
}

function workerById(id: string): WorkerDef | undefined {
  return (WORKERS as WorkerDef[]).find((w) => w.id === id || w.name === id);
}

let _orderSeq = 0;

export const PROJECTS: (ProjectDef & { cost: number })[] & Record<string, ProjectDef> =
  [] as unknown as (ProjectDef & { cost: number })[] & Record<string, ProjectDef>;

const _projectDefs: ProjectDef[] = [
  { id: 'bridge', name: 'Coir Bridge', kind: 'construction', cost: 12, buildDays: 0.5, effect: 'Spans a basin gap so travellers can cross.', flags: ['crossing'], requires: [] },
  { id: 'lanternTower', name: 'Lantern Tower', kind: 'lantern', cost: 10, buildDays: 0.5, effect: 'Pushes back the Thinning with steady light.', flags: ['lanternLight'], requires: [] },
  { id: 'dryingShed', name: 'Drying Shed', kind: 'food', cost: 8, buildDays: 0.4, effect: 'Unlocks preserved goods and smoked stores.', flags: ['preserveFood'], requires: [] },
  { id: 'nursery', name: 'Nursery', kind: 'care', cost: 9, buildDays: 0.5, effect: 'Enables children and apprentices to grow.', flags: ['children'], requires: [] },
  { id: 'bathHouse', name: 'Bath House', kind: 'care', cost: 11, buildDays: 0.6, effect: 'Offers safe rest and warm water.', flags: ['safeRest'], requires: [] },
  { id: 'marketStall', name: 'Market Stall', kind: 'trade', cost: 6, buildDays: 0.25, effect: 'Opens trade and barter with caravans.', flags: ['trade'], requires: ['crossing'] },
  { id: 'watchBell', name: 'Watch Bell', kind: 'warning', cost: 5, buildDays: 0.25, effect: 'Warns of surges and thinning nights.', flags: ['warning'], requires: ['lanternLight'] },
  { id: 'boatDock', name: 'Boat Dock', kind: 'dock', cost: 14, buildDays: 0.75, effect: 'Allows boat travel and river trade.', flags: ['dock'], requires: ['crossing'] },
];

for (const p of _projectDefs) (PROJECTS as unknown as ProjectDef[]).push(p);
for (const p of _projectDefs) PROJECTS[p.id] = p;

export const WORKERS: WorkerDef[] & Record<string, WorkerDef> = [] as unknown as WorkerDef[] & Record<string, WorkerDef>;

const _workerDefs: WorkerDef[] = [
  { id: 'iri', name: 'Iri', culture: 'Surali', skills: { bridge: 1.15, nursery: 1.25, bathHouse: 1.1, construction: 1.1 }, preference: 'meals', wage: 3, dislike: 'wet work' },
  { id: 'torr', name: 'Torr', culture: 'Arvale', skills: { bridge: 1.3, boatDock: 1.2, watchBell: 1.15, construction: 1.2 }, preference: 'shells', wage: 4, dislike: 'heat' },
  { id: 'mael', name: 'Mael', culture: 'Vayara', skills: { lanternTower: 1.25, watchBell: 1.2, lantern: 1.2 }, preference: 'favour', wage: 2, dislike: 'crowds' },
  { id: 'sefa', name: 'Sefa', culture: 'Niruna', skills: { dryingShed: 1.3, bathHouse: 1.2, food: 1.2, care: 1.1 }, preference: 'harvest', wage: 3, dislike: 'noise' },
  { id: 'lysa', name: 'Lysa', culture: 'Elyra', skills: { marketStall: 1.3, boatDock: 1.15, trade: 1.25 }, preference: 'shells', wage: 4, dislike: 'cold' },
  { id: 'bren', name: 'Bren', culture: 'Arvale', skills: { bridge: 1.1, dryingShed: 1.1, construction: 1.05 }, preference: 'meals', wage: 2, dislike: 'heights' },
  { id: 'nuri', name: 'Nuri', culture: 'Surali', skills: { nursery: 1.2, lanternTower: 1.15, care: 1.1, lantern: 1.1 }, preference: 'harvest', wage: 3, dislike: 'dusk work' },
];

for (const w of _workerDefs) (WORKERS as unknown as WorkerDef[]).push(w);
for (const w of _workerDefs) WORKERS[w.id] = w;
for (const w of _workerDefs) WORKERS[w.name] = w;

export class WorkOrderSystem {
  private activeList: WorkOrder[] = [];
  private completedList: CompletedProject[] = [];
  shells = 0;
  private completedFlags = new Set<EffectFlag>();
  private lastDay = 0;
  private lastTime = 0;
  private hasLast = false;
  private maxConcurrent = 4;

  constructor(initial?: number | { shells?: number; funds?: number; balance?: number }) {
    if (typeof initial === 'number') this.shells = initial;
    else if (initial) this.shells = extractShells(initial);
  }

  get activeOrders(): WorkOrder[] {
    return this.activeList.map(cloneOrder);
  }
  get active(): WorkOrder[] {
    return this.activeOrders;
  }
  get completed(): CompletedProject[] {
    return this.completedOrders;
  }
  get completedOrders(): CompletedProject[] {
    return this.completedList.map(cloneCompleted);
  }
  get orders(): WorkOrder[] {
    return this.activeOrders;
  }

  get funds(): number {
    return this.shells;
  }
  set funds(v: number) { this.shells = v; }

  get balance(): number {
    return this.shells;
  }
  set balance(v: number) { this.shells = v; }

  canAfford(projectOrCost: ProjectId | number | string | Record<string, unknown>, availableOrCtx?: number | WorkOrderContext | Record<string, unknown>): boolean {
    let cost: number;
    if (typeof projectOrCost === 'number') cost = projectOrCost;
    else if (projectOrCost && typeof projectOrCost === 'object') {
      const o = projectOrCost as Record<string, unknown>;
      if (typeof o.cost === 'number') cost = o.cost;
      else {
        const p = PROJECTS[String(o.projectId ?? o.id ?? o.project)] as ProjectDef | undefined;
        cost = p ? p.cost : Infinity;
      }
    } else {
      const p = PROJECTS[projectOrCost as string] as ProjectDef | undefined;
      cost = p ? p.cost : Infinity;
    }
    let available = this.shells;
    if (typeof availableOrCtx === 'number') available = availableOrCtx;
    else if (availableOrCtx) available = extractShells(availableOrCtx);
    return available >= cost;
  }

  place(
    projectId: ProjectId | string | Record<string, unknown>,
    x?: number,
    z?: number,
    workerId?: string,
    compensation: CompensationInput = 'shells',
    ctx?: WorkOrderContext,
  ): WorkOrder | null {
    let pid: string;
    let px = x ?? 0;
    let pz = z ?? 0;
    let wid = workerId ?? '';
    let comp = compensation;
    let c = ctx;
    if (projectId && typeof projectId === 'object') {
      const o = projectId as Record<string, unknown>;
      pid = String(o.projectId ?? o.id ?? o.project ?? '');
      if (typeof o.x === 'number') px = o.x;
      if (typeof o.z === 'number') pz = o.z;
      if (typeof o.workerId === 'string') wid = o.workerId;
      if (o.compensation !== undefined) comp = o.compensation as CompensationInput;
      if (o.ctx) c = o.ctx as WorkOrderContext;
    } else {
      pid = String(projectId);
    }
    const project = PROJECTS[pid] as ProjectDef | undefined;
    if (!project) return null;
    const worker = workerById(wid);
    if (!worker) return null;
    if (this.activeList.length >= this.maxConcurrent) return null;
    // duplicate active order at same spot
    if (this.activeList.some((o) => o.x === px && o.z === pz)) return null;

    if (!this.canAfford(project.id, c ?? this.shells)) return null;

    // pay
    const cost = project.cost;
    if (c) {
      if (typeof c.shells === 'number') c.shells -= cost;
      else if (c.inventory && typeof c.inventory.shells === 'number') c.inventory.shells -= cost;
    }
    this.shells -= cost;

    const compNorm = normalizeCompensation(comp, worker);
    const flags = [...project.flags];
    const order: WorkOrder = {
      id: `wo-${++_orderSeq}`,
      projectId: project.id,
      x: px,
      z: pz,
      workerId: worker.id,
      compensation: compNorm,
      stage: 0,
      progress: 0,
      daysRemaining: project.buildDays,
      cost,
      buildDays: project.buildDays,
      flags,
      effects: makeEffects(flags),
      startedDay: c?.clock ? c.clock().day : this.lastDay,
    };
    this.activeList.push(order);
    if (c?.refreshUi) c.refreshUi();
    return cloneOrder(order);
  }

  cancel(orderIdOrIndex: string | number | Record<string, unknown>, ctx?: WorkOrderContext): number {
    let key: string | number = typeof orderIdOrIndex === 'object' ? '' : orderIdOrIndex;
    if (orderIdOrIndex && typeof orderIdOrIndex === 'object') {
      const o = orderIdOrIndex as Record<string, unknown>;
      const v = o.id ?? o.orderId ?? o.projectId ?? '';
      key = typeof v === 'number' ? v : String(v);
    }
    let index = -1;
    if (typeof key === 'number') {
      if (key >= 0 && key < this.activeList.length) index = key;
    } else {
      index = this.activeList.findIndex((o) => o.id === key || o.projectId === key);
      if (index < 0) {
        const asNum = Number(key);
        if (Number.isInteger(asNum) && asNum >= 0 && asNum < this.activeList.length) index = asNum;
      }
    }
    if (index < 0) return 0;
    const order = this.activeList[index]!;
    const refund = Math.round(order.cost * (1 - order.progress) * 100) / 100;
    this.activeList.splice(index, 1);
    this.shells += refund;
    if (ctx) {
      if (typeof ctx.shells === 'number') ctx.shells += refund;
      else if (ctx.inventory && typeof ctx.inventory.shells === 'number') ctx.inventory.shells += refund;
    }
    if (ctx?.refreshUi) ctx.refreshUi();
    return refund;
  }

  update(dt: number, ctx?: WorkOrderContext): CompletedProject[] {
    const elapsed = this.elapsedDays(dt, ctx);
    const newlyCompleted: CompletedProject[] = [];
    if (elapsed <= 0) {
      // still update bookkeeping
      this.updateLast(ctx);
      return newlyCompleted;
    }

    for (let i = 0; i < this.maxConcurrent; i++) {
      if (i >= this.activeList.length) break;
      const order = this.activeList[i]!;
      const project = PROJECTS[order.projectId] as ProjectDef;
      const worker = workerById(order.workerId);
      const skill = this.skillFor(worker, project);
      const fairBonus = order.compensation.fair ? 1.25 : 1;
      const rate = (skill * fairBonus) / project.buildDays; // progress per day
      order.progress = Math.min(1, order.progress + elapsed * rate);
      order.stage = Math.min(3, Math.floor(order.progress * 4));
      order.daysRemaining = Math.max(0, (1 - order.progress) * project.buildDays / (skill * fairBonus));

      if (order.progress >= 1) {
        order.progress = 1;
        order.stage = 3;
        order.daysRemaining = 0;
        this.activeList.splice(i, 1);
        i--;

        const flags = [...order.flags];
        const completed: CompletedProject = {
          id: `done-${order.id}`,
          orderId: order.id,
          projectId: order.projectId,
          x: order.x,
          z: order.z,
          workerId: order.workerId,
          stage: 3,
          progress: 1,
          flags,
          effects: makeEffects(flags),
          completedDay: ctx?.clock ? ctx.clock().day : this.lastDay,
        };
        for (const f of ALL_FLAGS) completed[f] = flags.includes(f);
        this.completedList.push(completed);
        for (const f of flags) this.completedFlags.add(f);

        if (ctx?.reportAction) ctx.reportAction('work-order:complete', { projectId: order.projectId, flags });
        if (ctx?.toast) ctx.toast(`${project.name} is complete.`, 'success');
        if (ctx?.refreshUi) ctx.refreshUi();
        newlyCompleted.push(cloneCompleted(completed));
      }
    }
    this.updateLast(ctx);
    return newlyCompleted;
  }

  availableProjects(flags?: unknown): ProjectId[] {
    const set = this.normalizeFlags(flags);
    const result: ProjectId[] = [];
    for (const p of _projectDefs) {
      if (p.requires.every((r) => set.has(r))) result.push(p.id);
    }
    return result;
  }

  serialize(): SavedWorkOrders & { active: WorkOrder[]; completed: CompletedProject[]; orders: WorkOrder[] } {
    const active = this.activeList.map(cloneOrder);
    const completed = this.completedList.map(cloneCompleted);
    return {
      activeOrders: active,
      completedOrders: completed,
      active,
      completed,
      orders: active,
      shells: this.shells,
      completedFlags: [...this.completedFlags],
    };
  }

  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') {
      this.activeList = [];
      this.completedList = [];
      this.completedFlags = new Set();
      return;
    }
    const data = saved as Partial<SavedWorkOrders> & Record<string, unknown>;
    const activeRaw = Array.isArray(data.activeOrders)
      ? data.activeOrders
      : Array.isArray(data.active)
      ? data.active
      : Array.isArray(data.orders)
      ? data.orders
      : [];
    const completedRaw = Array.isArray(data.completedOrders)
      ? data.completedOrders
      : Array.isArray(data.completed)
      ? data.completed
      : [];

    this.activeList = activeRaw.map((raw: unknown, idx: number) => this.coerceOrder(raw, idx));
    this.completedList = completedRaw.map((raw: unknown, idx: number) => this.coerceCompleted(raw, idx));
    if (typeof data.shells === 'number') this.shells = data.shells;
    if (typeof data.funds === 'number') this.shells = data.funds;
    if (typeof data.balance === 'number') this.shells = data.balance;

    this.completedFlags = new Set();
    if (Array.isArray(data.completedFlags)) for (const f of data.completedFlags) this.completedFlags.add(f as EffectFlag);
    for (const c of this.completedList) for (const f of c.flags) this.completedFlags.add(f);
  }

  // --- internals ---

  private elapsedDays(dt: number, ctx?: WorkOrderContext): number {
    let elapsed = 0;
    if (ctx?.clock) {
      const c = ctx.clock();
      if (this.hasLast) {
        const prevAbs = this.lastDay + this.lastTime;
        const currAbs = c.day + c.timeOfDay;
        elapsed = currAbs - prevAbs;
      } else {
        this.hasLast = true;
        this.lastDay = c.day;
        this.lastTime = c.timeOfDay;
        // first call: no elapsed from clock; fall back to dt
        elapsed = dt > 0 ? dt : 0;
        // store and return
        this.lastDay = c.day;
        this.lastTime = c.timeOfDay;
        return Math.max(0, Math.min(7, elapsed));
      }
    } else {
      elapsed = dt;
    }
    if (elapsed <= 0 && dt > 0) elapsed = dt;
    // update bookkeeping
    if (ctx?.clock) {
      const c = ctx.clock();
      this.lastDay = c.day;
      this.lastTime = c.timeOfDay;
      this.hasLast = true;
    }
    return Math.max(0, Math.min(7, elapsed));
  }

  private updateLast(ctx?: WorkOrderContext): void {
    if (ctx?.clock) {
      const c = ctx.clock();
      this.lastDay = c.day;
      this.lastTime = c.timeOfDay;
      this.hasLast = true;
    }
  }

  private skillFor(worker: WorkerDef | undefined, project: ProjectDef): number {
    if (!worker) return 1;
    if (typeof worker.skills[project.id] === 'number') return worker.skills[project.id]!;
    if (typeof worker.skills[project.kind] === 'number') return worker.skills[project.kind]!;
    // generic
    if (typeof worker.skills.all === 'number') return worker.skills.all;
    return 1;
  }

  private normalizeFlags(flags: unknown): Set<EffectFlag> {
    const set = new Set<EffectFlag>();
    if (!flags) {
      for (const f of this.completedFlags) set.add(f);
      return set;
    }
    if (Array.isArray(flags)) {
      for (const f of flags) if (typeof f === 'string') set.add(f as EffectFlag);
      return set;
    }
    if (flags instanceof Set) {
      for (const f of flags) if (typeof f === 'string') set.add(f as EffectFlag);
      return set;
    }
    if (typeof flags === 'object') {
      const o = flags as Record<string, unknown>;
      for (const k of Object.keys(o)) {
        if (o[k]) set.add(k as EffectFlag);
      }
      // also completed flags
      for (const f of this.completedFlags) set.add(f);
      return set;
    }
    for (const f of this.completedFlags) set.add(f);
    return set;
  }

  private coerceOrder(raw: unknown, idx: number): WorkOrder {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const project = PROJECTS[String(r.projectId ?? '')] as ProjectDef | undefined;
    const projectId = (project ? project.id : (r.projectId as ProjectId)) as ProjectId;
    const flags = Array.isArray(r.flags) ? (r.flags as EffectFlag[]) : (project ? [...project.flags] : []);
    const workerId = typeof r.workerId === 'string' ? r.workerId : '';
    const comp = normalizeCompensation(r.compensation as CompensationInput, workerById(workerId));
    const compRaw = r.compensation;
    if (compRaw && typeof compRaw === 'object') {
      const co = compRaw as Record<string, unknown>;
      if (typeof co.type === 'string') comp.type = co.type as WagePreference;
      if (typeof co.amount === 'number') comp.amount = co.amount;
      if (typeof co.fair === 'boolean') comp.fair = co.fair;
    }
    const progress = typeof r.progress === 'number' ? Math.max(0, Math.min(1, r.progress)) : 0;
    const stage = typeof r.stage === 'number' ? Math.max(0, Math.min(3, Math.floor(r.stage))) : Math.min(3, Math.floor(progress * 4));
    const buildDays = typeof r.buildDays === 'number' ? r.buildDays : (project?.buildDays ?? 1);
    const cost = typeof r.cost === 'number' ? r.cost : (project?.cost ?? 0);
    const daysRemaining = typeof r.daysRemaining === 'number' ? r.daysRemaining : Math.max(0, (1 - progress) * buildDays);
    return {
      id: typeof r.id === 'string' ? r.id : `wo-${idx}`,
      projectId,
      x: typeof r.x === 'number' ? r.x : 0,
      z: typeof r.z === 'number' ? r.z : 0,
      workerId,
      compensation: comp,
      stage: progress >= 1 ? 3 : stage,
      progress: progress >= 1 ? 1 : progress,
      daysRemaining,
      cost,
      buildDays,
      flags,
      effects: makeEffects(flags),
      startedDay: typeof r.startedDay === 'number' ? r.startedDay : 0,
    };
  }

  private coerceCompleted(raw: unknown, idx: number): CompletedProject {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const projectId = r.projectId as ProjectId;
    const project = PROJECTS[String(projectId ?? '')] as ProjectDef | undefined;
    const flags = Array.isArray(r.flags) ? (r.flags as EffectFlag[]) : (project ? [...project.flags] : []);
    const out: CompletedProject = {
      id: typeof r.id === 'string' ? r.id : `done-${idx}`,
      orderId: typeof r.orderId === 'string' ? r.orderId : (typeof r.id === 'string' ? r.id : `wo-${idx}`),
      projectId,
      x: typeof r.x === 'number' ? r.x : 0,
      z: typeof r.z === 'number' ? r.z : 0,
      workerId: typeof r.workerId === 'string' ? r.workerId : '',
      stage: 3,
      progress: 1,
      flags,
      effects: makeEffects(flags),
      completedDay: typeof r.completedDay === 'number' ? r.completedDay : 0,
    };
    for (const f of ALL_FLAGS) out[f] = flags.includes(f);
    return out;
  }
}
