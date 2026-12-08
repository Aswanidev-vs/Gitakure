import type { PlayerStatsState } from '@/types/gameplay';

// Stamina and health: the one resource every life-sim verb spends.
// Deliberately slow-moving — this is a cozy game, so exertion should be a
// gentle nudge toward resting, cooking or heading home, never a fail state.

const MAX = 100;
/** Stamina spent per second while sprinting. */
const RUN_DRAIN = 7;
/** Stamina spent per second while swimming. */
const SWIM_DRAIN = 4.5;
/** Passive recovery per second while walking. */
const WALK_REGEN = 2.2;
/** Recovery per second while standing still. */
const REST_REGEN = 6.5;
/** Health lost per second once stamina is fully spent. */
const EXHAUSTION_DAMAGE = 1.2;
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
  stamina = MAX;
  maxStamina = MAX;
  health = MAX;
  maxHealth = MAX;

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
    this.stamina = Math.min(this.maxStamina, this.stamina + Math.max(0, amount));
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

    if (feed.swimming) this.stamina -= SWIM_DRAIN * dt;
    else if (feed.running) this.stamina -= RUN_DRAIN * dt;
    else if (feed.sitting) this.stamina += REST_REGEN * dt;
    else this.stamina += WALK_REGEN * dt;

    this.stamina = Math.max(0, Math.min(this.maxStamina, this.stamina));
    if (exhausted && !feed.sitting) this.health = Math.max(0, this.health - EXHAUSTION_DAMAGE * dt);
    else this.health = Math.min(this.maxHealth, this.health + 0.15 * dt);
  }

  /** 0.4..1 multiplier: exhaustion slows the walk without stopping it. */
  get speedFactor(): number {
    if (this.stamina > 25) return 1;
    return 0.55 + (this.stamina / 25) * 0.45;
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
