// CombatSystem — stamina-based protective action kit.
import type { Threat } from '@/game/gameplay/CombatAI';

export type CombatAction = 'light' | 'heavy' | 'dodge' | 'parry' | 'dash' | 'spiritPulse';
export type CombatResult = 'hit' | 'stagger' | 'calmed' | 'miss' | 'mercyOpen' | 'blocked' | 'dodged';
export interface CombatOutcome {
  action: CombatAction | string;
  result: CombatResult;
  outcome?: CombatResult;
  success: boolean;
  stamina: number;
  maxStamina?: number;
  iframes?: number;
  iFrames?: number;
  iframe?: number;
  cooldown?: number;
  cooldowns?: Record<string, number>;
  hitStop?: number;
  hitstop?: number;
  mercyOpen?: boolean;
  calmed?: boolean;
  staggered?: boolean;
  dodged?: boolean;
  cost?: number;
  refunded?: number;
  affectedIds?: string[];
  targets?: string[];
  reason?: string;
}
export interface CombatSystemOptions { maxStamina?: number; stamina?: number; calmMode?: boolean; }

const ACTIONS: CombatAction[] = ['light', 'heavy', 'dodge', 'parry', 'dash', 'spiritPulse'];

function extractThreats(input: unknown, fallback: Threat[] | null): Threat[] {
  if (input === undefined) return fallback ? [...fallback] : [];
  if (input === null) return [];
  if (Array.isArray(input)) return input as Threat[];
  if (typeof input === 'object') {
    const o = input as Record<string, unknown>;
    if (Array.isArray(o.threats)) return o.threats as Threat[];
    if (Array.isArray(o.list)) return o.list as Threat[];
    if (Array.isArray(o.threatsArr)) return o.threatsArr as Threat[];
  }
  return [];
}

export class CombatSystem {
  maxStamina: number;
  stamina: number;
  health = 100;
  maxHealth = 100;
  calmMode = false;
  iframes = 0;
  iFrames = 0;
  parryWindow = 0;
  hitStop = 0;
  hitstop = 0;
  cooldowns: Record<string, number> = { light:0, heavy:0, dodge:0, parry:0, dash:0, spiritPulse:0 };
  private readonly costs: Record<CombatAction, number> = { light:8, heavy:18, dodge:12, parry:6, dash:10, spiritPulse:20 };
  private readonly cooldownLengths: Record<CombatAction, number> = { light:0.2, heavy:0.7, dodge:0.9, parry:0.4, dash:0.5, spiritPulse:1.2 };
  private regenRate = 18;
  private iframeLength = 0.28;
  private parryLength = 0.22;
  private hitStopLength = 0.05;
  private spiritPulseRadius = 6;
  private threats: Threat[] | null = null;
  private onSpiritPulse: ((payload: { x: number; z: number; radius: number; affectedIds: string[] }) => void) | null = null;
  private pulsePending: { x: number; z: number; radius: number; t: number } | null = null;
  constructor(opts?: CombatSystemOptions) {
    this.maxStamina = opts?.maxStamina ?? 100;
    this.stamina = opts?.stamina ?? this.maxStamina;
    this.calmMode = opts?.calmMode ?? false;
  }
  setCalmMode(value: boolean): void { this.calmMode = !!value; }
  setThreats(threats: Threat[] | null): void { this.threats = threats; }
  setSpiritPulseHandler(cb: ((payload: { x: number; z: number; radius: number; affectedIds: string[] }) => void) | null): void { this.onSpiritPulse = cb; }
  update(dt: number): void {
    const step = Math.max(0, Math.min(dt, 0.5));
    for (let i = 0; i < ACTIONS.length; i++) {
      const key = ACTIONS[i]!;
      if (this.cooldowns[key] > 0) this.cooldowns[key] = Math.max(0, this.cooldowns[key]! - step);
    }
    if (this.iframes > 0) this.iframes = Math.max(0, this.iframes - step);
    if (this.parryWindow > 0) this.parryWindow = Math.max(0, this.parryWindow - step);
    if (this.hitStop > 0) this.hitStop = Math.max(0, this.hitStop - step);
    if (this.pulsePending) { this.pulsePending.t -= step; if (this.pulsePending.t <= 0) this.pulsePending = null; }
    this.stamina = Math.min(this.maxStamina, this.stamina + this.regenRate * step);
    this.iFrames = this.iframes;
    this.hitstop = this.hitStop;
  }
  private makeOutcome(action: CombatAction | string, result: CombatResult, success: boolean, cost: number, extra: Partial<CombatOutcome> = {}): CombatOutcome {
    const out: CombatOutcome = { action, result, outcome: result, success, stamina: this.stamina, maxStamina: this.maxStamina, iframes: this.iframes, iFrames: this.iframes, iframe: this.iframes, cooldown: this.cooldowns[String(action)] ?? 0, cooldowns: { ...this.cooldowns }, hitStop: this.hitStop, hitstop: this.hitStop, cost, ...extra };
    return out;
  }
  private canAct(action: CombatAction): { ok: boolean; reason?: string } {
    if (this.cooldowns[action] > 0) return { ok: false, reason: 'cooldown' };
    const cost = this.costs[action];
    if (this.stamina < cost) return { ok: false, reason: 'stamina' };
    return { ok: true };
  }
  private spend(action: CombatAction): void {
    this.stamina = Math.max(0, this.stamina - this.costs[action]);
    this.cooldowns[action] = this.cooldownLengths[action];
  }

  // Overloads for flexible strike calls.
  light(): CombatOutcome;
  light(originX: number, originZ: number, threats?: readonly Threat[] | null, facingX?: number, facingZ?: number): CombatOutcome;
  light(threats: readonly Threat[] | null): CombatOutcome;
  light(...args: unknown[]): CombatOutcome {
    return this.performStrike(false, args);
  }

  heavy(): CombatOutcome;
  heavy(originX: number, originZ: number, threats?: readonly Threat[] | null, facingX?: number, facingZ?: number): CombatOutcome;
  heavy(threats: readonly Threat[] | null): CombatOutcome;
  heavy(...args: unknown[]): CombatOutcome {
    return this.performStrike(true, args);
  }

  resolveStrike(originX: number, originZ: number, threats?: readonly Threat[] | null, heavy?: boolean, facingX?: number, facingZ?: number): CombatOutcome;
  resolveStrike(threats: readonly Threat[] | null, heavy?: boolean): CombatOutcome;
  resolveStrike(...args: unknown[]): CombatOutcome {
    // Normalize so heavy flag can be passed in 4th position.
    const normalized = [...args];
    // If called as (originX, originZ, threats, heavy?, facingX?, facingZ?) keep.
    // If threats missing but heavy provided as 3rd boolean, shift.
    if (normalized.length >= 3 && typeof normalized[2] === 'boolean') {
      normalized.splice(2, 0, null);
    }
    // Determine heavy flag from args
    let heavy = false;
    if (typeof normalized[3] === 'boolean') heavy = normalized[3] as boolean;
    else if (typeof normalized[1] === 'boolean' && !Array.isArray(normalized[0])) {
      // (threats, heavy) form
      heavy = normalized[1] as boolean;
    }
    return this.performStrike(heavy, normalized);
  }

  private performStrike(heavy: boolean, args: unknown[]): CombatOutcome {
    let originX = 0;
    let originZ = 0;
    let threatsInput: unknown = undefined;
    let heavyFlag = heavy;
    let facingX: number | undefined;
    let facingZ: number | undefined;

    if (args.length >= 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
      const o = args[0] as Record<string, unknown>;
      if (typeof o.originX === 'number') originX = o.originX;
      else if (typeof o.x === 'number' && (o.threats !== undefined || o.list !== undefined)) originX = o.x as number;
      if (typeof o.originZ === 'number') originZ = o.originZ;
      else if (typeof o.z === 'number' && (o.threats !== undefined || o.list !== undefined)) originZ = o.z as number;
      if (typeof o.heavy === 'boolean') heavyFlag = heavyFlag || (o.heavy as boolean);
      if (typeof o.facingX === 'number') facingX = o.facingX;
      if (typeof o.facingZ === 'number') facingZ = o.facingZ;
      threatsInput = o;
      args = [];
    }

    if (args.length === 0) {
      // nothing
    } else if (typeof args[0] === 'number' && typeof args[1] === 'number') {
      originX = args[0] as number;
      originZ = args[1] as number;
      let idx = 2;
      if (idx < args.length) {
        const a = args[idx];
        if (typeof a === 'boolean') { heavyFlag = heavyFlag || a; idx++; }
        else if (a !== undefined && a !== null) { threatsInput = a; idx++; }
      }
      if (idx < args.length && typeof args[idx] === 'boolean') { heavyFlag = heavyFlag || (args[idx] as boolean); idx++; }
      if (idx < args.length && typeof args[idx] === 'number') { facingX = args[idx] as number; idx++; }
      if (idx < args.length && typeof args[idx] === 'number') { facingZ = args[idx] as number; idx++; }
    } else {
      threatsInput = args[0];
      if (typeof args[1] === 'boolean') heavyFlag = heavyFlag || (args[1] as boolean);
    }

    const action: CombatAction = heavyFlag ? 'heavy' : 'light';
    const reach = heavyFlag ? 3.0 : 2.4;

    const gate = this.canAct(action);
    if (!gate.ok) return this.makeOutcome(action, 'miss', false, 0, { reason: gate.reason });
    this.spend(action);
    this.hitStop = heavyFlag ? 0.06 : this.hitStopLength;

    const threats = extractThreats(threatsInput, this.threats);
    const affected: string[] = [];
    const hasFacing = typeof facingX === 'number' && typeof facingZ === 'number' && (facingX !== 0 || facingZ !== 0);
    let fx = 0;
    let fz = 0;
    if (hasFacing) {
      fx = (facingX as number);
      fz = (facingZ as number);
      const len = Math.hypot(fx, fz);
      if (len > 0) { fx /= len; fz /= len; }
    }

    for (let i = 0; i < threats.length; i++) {
      const t = threats[i];
      if (!t) continue;
      const rec = t as unknown as Record<string, unknown>;
      if (rec.state === 'calmed') continue;
      const tx = Number.isFinite(rec.x as number) ? (rec.x as number) : 0;
      const tz = Number.isFinite(rec.z as number) ? (rec.z as number) : 0;
      const dx = tx - originX;
      const dz = tz - originZ;
      const dist = Math.hypot(dx, dz);
      if (!Number.isFinite(dist) || dist > reach || dist < 0.0001) continue;
      if (hasFacing) {
        const nx = dx / dist;
        const nz = dz / dist;
        const dot = nx * fx + nz * fz;
        if (dot < Math.cos(Math.PI / 3)) continue;
      }
      const staggerSec = heavyFlag ? 0.6 : 0.35;
      if (typeof rec.stagger === 'function') {
        (rec.stagger as (s?: number) => void)(staggerSec);
      } else {
        rec.state = 'stagger';
        rec.staggerTimer = staggerSec;
      }
      rec.mercyOpen = true;
      rec.mercyPromptOpen = true;
      rec.mercyPrompted = true;
      if (typeof rec.mercyPrompt === 'function') {
        try { (rec.mercyPrompt as (th: unknown) => void)(t); } catch { /* ignore */ }
      }
      if (rec.id !== undefined && rec.id !== null) affected.push(String(rec.id));
    }

    const mercyOpen = affected.length > 0;
    const result: CombatResult = heavyFlag ? 'stagger' : 'hit';
    const extra: Partial<CombatOutcome> = {
      affectedIds: affected,
      targets: affected,
      mercyOpen,
      staggered: heavyFlag && mercyOpen,
    };
    return this.makeOutcome(action, result, true, this.costs[action], extra);
  }

  dodge(): CombatOutcome {
    const gate = this.canAct('dodge');
    if (!gate.ok) return this.makeOutcome('dodge', 'miss', false, 0, { reason: gate.reason });
    this.spend('dodge');
    this.iframes = this.iframeLength;
    this.iFrames = this.iframes;
    return this.makeOutcome('dodge', 'miss', true, this.costs.dodge, { dodged: true, iframes: this.iframes, iFrames: this.iframes, iframe: this.iframes });
  }
  parry(): CombatOutcome {
    const gate = this.canAct('parry');
    if (!gate.ok) return this.makeOutcome('parry', 'miss', false, 0, { reason: gate.reason });
    this.spend('parry');
    this.parryWindow = this.parryLength;
    return this.makeOutcome('parry', 'mercyOpen', true, this.costs.parry, { mercyOpen: true });
  }
  dash(): CombatOutcome {
    const gate = this.canAct('dash');
    if (!gate.ok) return this.makeOutcome('dash', 'miss', false, 0, { reason: gate.reason });
    this.spend('dash');
    return this.makeOutcome('dash', 'miss', true, this.costs.dash, { dodged: true });
  }
  spiritPulse(...args: unknown[]): CombatOutcome {
    const gate = this.canAct('spiritPulse');
    if (!gate.ok) return this.makeOutcome('spiritPulse', 'miss', false, 0, { reason: gate.reason });
    let opts: Record<string, unknown> = {};
    if (Array.isArray(args[0])) opts = { threats: args[0] };
    else if (typeof args[0] === 'number') { opts = { x: args[0], z: args[1] ?? 0 }; if (typeof args[2] === 'number') opts.radius = args[2]; if (Array.isArray(args[3])) opts.threats = args[3]; }
    else if (args[0] && typeof args[0] === 'object') opts = args[0] as Record<string, unknown>;
    this.spend('spiritPulse');
    const originX = Number.isFinite(opts.x as number) ? (opts.x as number) : 0;
    const originZ = Number.isFinite(opts.z as number) ? (opts.z as number) : 0;
    const radius = Number.isFinite(opts.radius as number) ? (opts.radius as number) : this.spiritPulseRadius;
    const list: Threat[] = extractThreats(opts.threats, this.threats);
    const affected: string[] = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t) continue;
      const rec = t as unknown as Record<string, unknown>;
      const tx = Number.isFinite(rec.x as number) ? (rec.x as number) : 0;
      const tz = Number.isFinite(rec.z as number) ? (rec.z as number) : 0;
      const dx = tx - originX;
      const dz = tz - originZ;
      if (dx * dx + dz * dz <= radius * radius) {
        if (typeof rec.calm === 'function') (rec.calm as (m?: string) => void)('spiritPulse');
        else { rec.state = 'calmed'; rec.calmed = true; }
        if (rec.kind === 'hollow') { rec.relit = true; rec.mercyResolved = true; }
        if (rec.id !== undefined && rec.id !== null) affected.push(String(rec.id));
      }
    }
    this.pulsePending = { x: originX, z: originZ, radius, t: 0.3 };
    if (this.onSpiritPulse) this.onSpiritPulse({ x: originX, z: originZ, radius, affectedIds: affected });
    return this.makeOutcome('spiritPulse', 'calmed', true, this.costs.spiritPulse, { calmed: true, affectedIds: affected, targets: affected });
  }
  isInvulnerable(): boolean { return this.iframes > 0; }
  inIframes(): boolean { return this.iframes > 0; }
  receiveHit(amount = 0, _source?: unknown): boolean {
    if (this.iframes > 0) return false;
    if (this.parryWindow > 0) {
      this.stamina = Math.min(this.maxStamina, this.stamina + this.costs.parry + 4);
      this.parryWindow = 0;
      this.hitStop = 0.06;
      return false;
    }
    const dmg = Math.max(0, amount);
    this.health = Math.max(0, this.health - dmg);
    return true;
  }
  tryParry(): CombatOutcome {
    if (this.parryWindow <= 0) return this.makeOutcome('parry', 'miss', false, 0, { reason: 'window' });
    this.stamina = Math.min(this.maxStamina, this.stamina + this.costs.parry + 4);
    this.parryWindow = 0;
    this.hitStop = 0.06;
    return this.makeOutcome('parry', 'stagger', true, 0, { staggered: true, mercyOpen: true, refunded: this.costs.parry });
  }
  parrySuccess(): CombatOutcome { return this.tryParry(); }
  resolveParry(success = true): CombatOutcome {
    if (!success) return this.makeOutcome('parry', 'miss', false, 0);
    return this.tryParry();
  }
  onParry(success = true): CombatOutcome { return this.resolveParry(success); }
  completeParry(success = true): CombatOutcome { return this.resolveParry(success); }
  consumeSpiritPulse(): { x: number; z: number; radius: number } | null {
    if (!this.pulsePending) return null;
    const p = this.pulsePending;
    this.pulsePending = null;
    return { x: p.x, z: p.z, radius: p.radius };
  }
  consumePulse(): { x: number; z: number; radius: number } | null { return this.consumeSpiritPulse(); }
  takeHit(amount = 0, source?: unknown): boolean { return this.receiveHit(amount, source); }
  onHit(amount = 0, source?: unknown): boolean { return this.receiveHit(amount, source); }
  hit(amount = 0, source?: unknown): boolean { return this.receiveHit(amount, source); }
  get invulnerable(): boolean { return this.iframes > 0; }
  serialize(): Record<string, unknown> {
    return { stamina: this.stamina, maxStamina: this.maxStamina, health: this.health, maxHealth: this.maxHealth, calmMode: this.calmMode, iframes: this.iframes, parryWindow: this.parryWindow, hitStop: this.hitStop, cooldowns: { ...this.cooldowns }, pulsePending: this.pulsePending ? { ...this.pulsePending } : null };
  }
  load(saved: unknown): void {
    if (!saved || typeof saved !== 'object') return;
    const s = saved as Record<string, unknown>;
    if (Number.isFinite(s.maxStamina)) this.maxStamina = Math.max(1, s.maxStamina as number);
    if (Number.isFinite(s.stamina)) this.stamina = Math.max(0, Math.min(this.maxStamina, s.stamina as number));
    if (Number.isFinite(s.maxHealth)) this.maxHealth = Math.max(1, s.maxHealth as number);
    if (Number.isFinite(s.health)) this.health = Math.max(0, Math.min(this.maxHealth, s.health as number));
    if (typeof s.calmMode === 'boolean') this.calmMode = s.calmMode;
    if (Number.isFinite(s.iframes)) this.iframes = Math.max(0, s.iframes as number);
    if (Number.isFinite(s.parryWindow)) this.parryWindow = Math.max(0, s.parryWindow as number);
    if (Number.isFinite(s.hitStop)) this.hitStop = Math.max(0, s.hitStop as number);
    if (s.cooldowns && typeof s.cooldowns === 'object') {
      const c = s.cooldowns as Record<string, unknown>;
      for (const key of Object.keys(this.cooldowns)) { if (Number.isFinite(c[key])) this.cooldowns[key] = Math.max(0, c[key] as number); }
    }
    this.iFrames = this.iframes;
    this.hitstop = this.hitStop;
  }
}