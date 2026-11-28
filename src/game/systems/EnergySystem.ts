// Daily stamina, Stardew-style: actions spend energy, rest restores it, and
// running on empty slows the player. Pure logic so it is trivially testable.

export const MAX_ENERGY = 100;

export class EnergySystem {
  current = MAX_ENERGY;

  get ratio(): number {
    return Math.max(0, Math.min(1, this.current / MAX_ENERGY));
  }

  get exhausted(): boolean {
    return this.current <= 0;
  }

  /** Spend energy; returns false when there isn't enough to perform the action. */
  spend(amount: number): boolean {
    if (amount < 0 || this.current < amount) return false;
    this.current -= amount;
    return true;
  }

  restore(amount: number): void {
    this.current = Math.min(MAX_ENERGY, this.current + Math.max(0, amount));
  }

  /** Sleeping through the night fully restores energy. */
  rest(): void {
    this.current = MAX_ENERGY;
  }

  /** Gentle passive recovery while standing still, e.g. beside the campfire. */
  tick(dt: number, resting = false): void {
    this.restore(dt * (resting ? 4 : 0.25));
  }

  serialize(): number {
    return this.current;
  }

  load(saved: number | undefined): void {
    if (typeof saved === 'number' && Number.isFinite(saved)) {
      this.current = Math.max(0, Math.min(MAX_ENERGY, saved));
    }
  }
}
