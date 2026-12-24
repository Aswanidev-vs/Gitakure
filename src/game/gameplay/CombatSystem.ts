// CombatSystem — stamina-based protective action kit.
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
  private threats: any[] | null = null;
  private onSpiritPulse: ((payload: any) => void) | null = null;
  private pulsePending: { x: number; z: number; radius: number; t: number } | null = null;
  constructor(opts?: CombatSystemOptions) {
    this.maxStamina = opts?.maxStamina ?? 100;
    this.stamina = opts?.stamina ?? this.maxStamina;
    this.calmMode = opts?.calmMode ?? false;
  }
  setCalmMode(value: boolean): void { this.calmMode = !!value; }
  setThreats(threats: any[] | null): void { this.threats = threats; }
  setSpiritPulseHandler(cb: ((payload: any) => void) | null): void { this.onSpiritPulse = cb; }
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
  light(): CombatOutcome {
    const gate = this.canAct('light');
    if (!gate.ok) return this.makeOutcome('light', 'miss', false, 0, { reason: gate.reason });
    this.spend('light');
    this.hitStop = this.hitStopLength;
    return this.makeOutcome('light', 'hit', true, this.costs.light, { hitStop: this.hitStop });
  }
  heavy(): CombatOutcome {
    const gate = this.canAct('heavy');
    if (!gate.ok) return this.makeOutcome('heavy', 'miss', false, 0, { reason: gate.reason });
    this.spend('heavy');
    this.hitStop = 0.06;
    return this.makeOutcome('heavy', 'stagger', true, this.costs.heavy, { staggered: true, hitStop: this.hitStop });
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
    return this.makeOutcome('parry', 'mercyOpen', true, this.costs.parry, { mercyOpen: true } as any);
  }
  dash(): CombatOutcome {
    const gate = this.canAct('dash');
    if (!gate.ok) return this.makeOutcome('dash', 'miss', false, 0, { reason: gate.reason });
    this.spend('dash');
    return this.makeOutcome('dash', 'miss', true, this.costs.dash, { dodged: true });
  }
  spiritPulse(...args: any[]): CombatOutcome {
    const gate = this.canAct('spiritPulse');
    if (!gate.ok) return this.makeOutcome('spiritPulse', 'miss', false, 0, { reason: gate.reason });
    let opts: any = {};
    if (Array.isArray(args[0])) opts = { threats: args[0] };
    else if (typeof args[0] === 'number') { opts = { x: args[0], z: args[1] ?? 0 }; if (typeof args[2] === 'number') opts.radius = args[2]; if (Array.isArray(args[3])) opts.threats = args[3]; }
    else if (args[0] && typeof args[0] === 'object') opts = args[0];
    this.spend('spiritPulse');
    const originX = Number.isFinite(opts.x) ? opts.x : 0;
    const originZ = Number.isFinite(opts.z) ? opts.z : 0;
    const radius = Number.isFinite(opts.radius) ? opts.radius : this.spiritPulseRadius;
    const list: any[] = Array.isArray(opts.threats) ? opts.threats : (this.threats ? this.threats : []);
    const affected: string[] = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      if (!t) continue;
      const tx = Number.isFinite(t.x) ? t.x : 0;
      const tz = Number.isFinite(t.z) ? t.z : 0;
      const dx = tx - originX;
      const dz = tz - originZ;
      if (dx * dx + dz * dz <= radius * radius) {
        if (typeof t.calm === 'function') t.calm('spiritPulse');
        else { t.state = 'calmed'; t.calmed = true; }
        if (t.kind === 'hollow') { t.relit = true; t.mercyResolved = true; }
        if (t.id) affected.push(String(t.id));
      }
    }
    this.pulsePending = { x: originX, z: originZ, radius, t: 0.3 };
    if (this.onSpiritPulse) this.onSpiritPulse({ x: originX, z: originZ, radius, affectedIds: affected });
    return this.makeOutcome('spiritPulse', 'calmed', true, this.costs.spiritPulse, { calmed: true, affectedIds: affected, targets: affected });
  }
  isInvulnerable(): boolean { return this.iframes > 0; }
  inIframes(): boolean { return this.iframes > 0; }
  receiveHit(amount = 0, _source?: any): boolean {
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
  takeHit(amount = 0, source?: any): boolean { return this.receiveHit(amount, source); }
  onHit(amount = 0, source?: any): boolean { return this.receiveHit(amount, source); }
  hit(amount = 0, source?: any): boolean { return this.receiveHit(amount, source); }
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
