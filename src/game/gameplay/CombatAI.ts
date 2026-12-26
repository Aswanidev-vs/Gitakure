// CombatAI — fixed-cap pool of natural/dream threats. Pure TS, no allocations per frame.
export type ThreatKind = 'rooter' | 'drifter' | 'hollow';
export type ThreatState = 'idle' | 'telegraph' | 'recover' | 'stagger' | 'calmed';

export interface Threat {
  kind: ThreatKind;
  id: string;
  x: number;
  z: number;
  state: ThreatState;
  telegraphTimer: number;
  telegraphDuration: number;
  recoverTimer: number;
  staggerTimer: number;
  calmTimer: number;
  idleTimer: number;
  mercyResolved: boolean;
  recruitable: boolean;
  disarmed: boolean;
  hearthRightOffered: boolean;
  relit: boolean;
  fed: boolean;
  calmed: boolean;
  mercyOpen?: boolean;
  mercyPromptOpen?: boolean;
  mercyPrompted?: boolean;
  calm(method?: string): void;
  stagger(seconds?: number): void;
}

export class ThreatImpl implements Threat {
  kind: ThreatKind;
  id: string;
  x: number;
  z: number;
  state: ThreatState = 'idle';
  telegraphTimer = 0;
  telegraphDuration: number;
  recoverTimer = 0;
  staggerTimer = 0;
  calmTimer = 0;
  idleTimer = 1;
  mercyResolved = false;
  recruitable = false;
  disarmed = false;
  hearthRightOffered = false;
  relit = false;
  fed = false;
  calmed = false;
  mercyOpen = false;
  mercyPromptOpen = false;
  mercyPrompted = false;
  constructor(kind: ThreatKind, id: string, x: number, z: number, dur: number) {
    this.kind = kind;
    this.id = id;
    this.x = x;
    this.z = z;
    this.telegraphDuration = dur;
  }
  calm(method = 'calm'): void {
    this.state = 'calmed';
    this.calmed = true;
    const m = method.toLowerCase();
    if (m.includes('feed') || m.includes('calm') || m.includes('herd')) this.fed = true;
  }
  stagger(seconds = 0.4): void {
    this.state = 'stagger';
    this.staggerTimer = seconds;
  }
}

export interface CombatAIContext {
  playerX?: number;
  playerZ?: number;
  calmMode?: boolean;
  spiritPulse?: boolean;
  pulse?: { x: number; z: number; radius?: number } | null;
  combat?: unknown;
  invulnerable?: boolean;
  parrying?: boolean;
  onPlayerHit?: (threat: Threat, damage: number) => void;
  refundStamina?: (threat: Threat) => void;
  onParrySuccess?: (threat: Threat) => void;
  strikeRange?: number;
}

export class CombatAI {
  static readonly MAX_ACTIVE = 6;
  private readonly threatsArr: ThreatImpl[] = [];
  threats: ThreatImpl[] = this.threatsArr;
  private combat: unknown = null;
  constructor(combat?: unknown) {
    this.combat = combat ?? null;
  }
  bindCombat(combat: unknown): void { this.combat = combat; }
  get activeCount(): number { return this.threatsArr.length; }
  get list(): ThreatImpl[] { return this.threatsArr; }
  spawn(kind: ThreatKind, id: string, x: number, z: number): ThreatImpl | null {
    if (this.threatsArr.length >= CombatAI.MAX_ACTIVE) return null;
    if (this.threatsArr.some((t) => t.id === id)) {
      const existing = this.threatsArr.find((t) => t.id === id)!;
      existing.x = x;
      existing.z = z;
      return existing;
    }
    const dur = kind === 'rooter' ? 0.6 : kind === 'drifter' ? 0.7 : 0.8;
    const t = new ThreatImpl(kind, id, x, z, dur);
    this.threatsArr.push(t);
    return t;
  }
  get(id: string): ThreatImpl | undefined { return this.threatsArr.find((t) => t.id === id); }
  applySpiritPulse(originX = 0, originZ = 0, radius = 6): string[] {
    const affected: string[] = [];
    for (let i = 0; i < this.threatsArr.length; i++) {
      const t = this.threatsArr[i]!;
      if (t.state === 'calmed') continue;
      const dx = t.x - originX;
      const dz = t.z - originZ;
      if (dx * dx + dz * dz <= radius * radius) {
        t.calm('spiritPulse');
        if (t.kind === 'hollow') {
          t.relit = true;
          t.mercyResolved = true;
        }
        affected.push(t.id);
      }
    }
    return affected;
  }
  resolveMercy(id: string, method: string = 'mercy'): boolean {
    const t = this.get(id);
    if (!t) return false;
    const m = String(method).toLowerCase();
    t.state = 'calmed';
    t.calmed = true;
    t.mercyResolved = true;
    if (t.kind === 'rooter') {
      t.fed = true;
    }
    if (t.kind === 'drifter') {
      t.disarmed = true;
      t.recruitable = true;
      if (m.includes('hearth') || m.includes('recruit') || m.includes('offer') || m.includes('right') || m.includes('disarm')) t.hearthRightOffered = true;
      else t.hearthRightOffered = true;
    }
    if (t.kind === 'hollow') {
      t.relit = true;
    }
    return true;
  }
  mercyPrompt(threatOrId: Threat | string): boolean {
    const t = typeof threatOrId === 'string' ? this.get(threatOrId) : (threatOrId as ThreatImpl);
    if (!t) return false;
    if (t.state !== 'calmed') {
      t.state = 'stagger';
      t.staggerTimer = Math.max(t.staggerTimer, 0.6);
    }
    t.mercyOpen = true;
    t.mercyPromptOpen = true;
    t.mercyPrompted = true;
    if (t.kind === 'drifter') t.disarmed = true;
    return true;
  }
  private updateThreat(t: ThreatImpl, dt: number, ctx: CombatAIContext): void {
    if (ctx.calmMode) { t.calm('calmMode'); return; }
    const px = ctx.playerX ?? 0;
    const pz = ctx.playerZ ?? 0;
    const moveStates = t.state === 'idle' || t.state === 'telegraph';
    if (moveStates) {
      const dx = px - t.x;
      const dz = pz - t.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 1.85 && dist > 0.001) {
        const speed = t.kind === 'rooter' ? 2.2 : t.kind === 'drifter' ? 1.5 : 1.0;
        const step = Math.min(dist - 1.8, speed * dt);
        t.x += (dx / dist) * step;
        t.z += (dz / dist) * step;
      }
    }
    switch (t.state) {
      case 'idle':
        t.idleTimer -= dt;
        if (t.idleTimer <= 0) { t.state = 'telegraph'; t.telegraphTimer = t.telegraphDuration; }
        break;
      case 'telegraph':
        t.telegraphTimer -= dt;
        if (t.telegraphTimer <= 0) {
          const dx2 = px - t.x;
          const dz2 = pz - t.z;
          const dist2 = Math.hypot(dx2, dz2);
          const range = ctx.strikeRange ?? 2.0;
          if (dist2 <= range) {
            if (ctx.parrying) {
              t.stagger(0.4);
              const combat = ctx.combat ?? this.combat;
              if (combat && typeof combat === 'object') {
                const c = combat as Record<string, unknown>;
                if (typeof c.stamina === 'number' && typeof c.maxStamina === 'number') {
                  c.stamina = Math.min(c.maxStamina as number, (c.stamina as number) + 6);
                }
              }
              if (typeof ctx.refundStamina === 'function') ctx.refundStamina(t);
              if (typeof ctx.onParrySuccess === 'function') ctx.onParrySuccess(t);
            } else if (!ctx.invulnerable) {
              if (typeof ctx.onPlayerHit === 'function') {
                const damage = t.kind === 'rooter' ? 12 : t.kind === 'drifter' ? 8 : 6;
                ctx.onPlayerHit(t, damage);
              }
            }
          }
          if ((t as ThreatImpl).state !== 'stagger') { t.state = 'recover'; t.recoverTimer = 0.4; }
        }
        break;
      case 'recover':
        t.recoverTimer -= dt;
        if (t.recoverTimer <= 0) { t.state = 'idle'; t.idleTimer = 1.2; }
        break;
      case 'stagger':
        t.staggerTimer -= dt;
        if (t.staggerTimer <= 0) { t.state = 'recover'; t.recoverTimer = 0.3; }
        break;
      case 'calmed':
        break;
    }
  }
  update(dt: number, ctx?: CombatAIContext): void {
    const c: CombatAIContext = ctx ?? {};
    if (c.calmMode) {
      for (let i = 0; i < this.threatsArr.length; i++) this.threatsArr[i]!.calm('calmMode');
    }
    if (c.pulse) {
      this.applySpiritPulse(c.pulse.x, c.pulse.z, c.pulse.radius ?? 6);
    }
    if (c.spiritPulse) {
      this.applySpiritPulse(c.playerX ?? 0, c.playerZ ?? 0, 6);
    }
    const combatRef = c.combat ?? this.combat;
    if (combatRef && typeof combatRef === 'object') {
      const cr = combatRef as Record<string, unknown>;
      if (typeof cr.consumeSpiritPulse === 'function') {
        const p = (cr.consumeSpiritPulse as () => { x: number; z: number; radius: number } | null)();
        if (p) this.applySpiritPulse(p.x, p.z, p.radius);
      } else if (typeof cr.consumePulse === 'function') {
        const p = (cr.consumePulse as () => { x: number; z: number; radius: number } | null)();
        if (p) this.applySpiritPulse(p.x, p.z, p.radius);
      }
    }
    const step = Math.max(0, dt);
    for (let i = 0; i < this.threatsArr.length; i++) {
      this.updateThreat(this.threatsArr[i]!, step, c);
    }
  }
  getById(id: string): ThreatImpl | undefined { return this.get(id); }
  find(id: string): ThreatImpl | undefined { return this.get(id); }
  getThreat(id: string): ThreatImpl | undefined { return this.get(id); }
  calm(id: string, method?: string): boolean { return this.resolveMercy(id, method ?? "calm"); }
  updateThreats(dt: number, ctx?: CombatAIContext): void { this.update(dt, ctx); }
  dispose(): void {
    this.threatsArr.length = 0;
  }
}