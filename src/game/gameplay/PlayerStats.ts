import type { PlayerStatsState } from '@/types/gameplay';

// Stamina and health: the one resource every life-sim verb spends.
// Deliberately slow-moving — this is a cozy game, so exertion should be a
// gentle nudge toward resting, cooking or heading home, never a fail state.

const MAX_STAMINA = 130;
/** Health keeps its original scale — only stamina was too low. */
const MAX_HEALTH = 100;
/** Stamina spent per second while sprinting. A full bar now lasts ~37s of running. */
const RUN_DRAIN = 3.5;
/** Stamina spent per second while swimming. */
const SWIM_DRAIN = 2.4;
/** Passive recovery per second while walking. */
const WALK_REGEN = 4.5;
/** Recovery per second while standing still. */
const REST_REGEN = 10;
/** Health lost per second once stamina is fully spent — a gentle nudge, not a fail state. */
const EXHAUSTION_DAMAGE = 0.5;
/** Fraction of the bar below which the walk starts to slow. */
const SLOW_THRESHOLD = 0.2;
/** Slowest the walk gets when fully exhausted (was 0.55 — that felt punishing). */
const MIN_SPEED_FACTOR = 0.7;
/** Health recovered per second while sleeping. */
const SLEEP_HEAL = 12;

export interface StatsFeed {
  running: boolean;
  swimming: boolean;
  sitting: boolean;
  /** True while a sleep/rest interaction owns the player. */
  sleeping?: boolean;
}

export class PlayerStats {
  stamina = MAX_STAMINA;
  maxStamina = MAX_STAMINA;
  health = MAX_HEALTH;
  maxHealth = MAX_HEALTH;
  /** Gentle daily-blessing modifiers (1 = default, zero harsh gating). */
  drainMultiplier = 1;
  restoreMultiplier = 1;
  regenMultiplier = 1;

  get exhausted(): boolean {
    return this.stamina <= 1;
  }

  /** Spend stamina for an action; returns false when there was not enough. */
  spend(amount: number): boolean {
    if (amount <= 0) return true;
    if (this.stamina < amount) return false;
    this.stamina -= amount;
    return true;
  }

  restore(amount: number): void {
    const scaled = Math.max(0, amount) * this.restoreMultiplier;
    this.stamina = Math.min(this.maxStamina, this.stamina + scaled);
  }

  heal(amount: number): void {
    this.health = Math.min(this.maxHealth, this.health + Math.max(0, amount));
  }

  damage(amount: number): void {
    this.health = Math.max(0, this.health - Math.max(0, amount));
  }

  /** Recover fully — used by sleeping a night through. */
  sleep(): void {
    this.stamina = this.maxStamina;
    this.health = this.maxHealth;
  }

  update(dt: number, feed: StatsFeed): void {
    if (feed.sleeping) {
      this.heal(SLEEP_HEAL * dt);
      this.restore(SLEEP_HEAL * dt);
      return;
    }
    // Exhaustion is judged on the state entering this tick: a player who was
    // spent and keeps walking takes damage, even though the walk also starts
    // the slow recovery.
    const exhausted = this.stamina <= 1;

    if (feed.swimming) this.stamina -= SWIM_DRAIN * this.drainMultiplier * dt;
    else if (feed.running) this.stamina -= RUN_DRAIN * this.drainMultiplier * dt;
    else if (feed.sitting) this.stamina += REST_REGEN * this.regenMultiplier * dt;
    else this.stamina += WALK_REGEN * this.regenMultiplier * dt;

    this.stamina = Math.max(0, Math.min(this.maxStamina, this.stamina));
    if (exhausted && !feed.sitting) this.health = Math.max(0, this.health - EXHAUSTION_DAMAGE * dt);
    else this.health = Math.min(this.maxHealth, this.health + 0.15 * dt);
  }

  /** 0.7..1 multiplier: exhaustion slows the walk gently, never stopping it. */
  get speedFactor(): number {
    const threshold = this.maxStamina * SLOW_THRESHOLD;
    if (this.stamina >= threshold) return 1;
    return MIN_SPEED_FACTOR + (this.stamina / threshold) * (1 - MIN_SPEED_FACTOR);
  }

  state(): PlayerStatsState {
    return {
      stamina: Math.round(this.stamina),
      maxStamina: this.maxStamina,
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
    };
  }

  serialize(): PlayerStatsState {
    return this.state();
  }

  load(saved: PlayerStatsState | undefined): void {
    if (!saved) return;
    if (Number.isFinite(saved.stamina)) this.stamina = Math.max(0, Math.min(this.maxStamina, saved.stamina));
    if (Number.isFinite(saved.health)) this.health = Math.max(0, Math.min(this.maxHealth, saved.health));
  }
}
