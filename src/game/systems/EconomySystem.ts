// Simple village economy: earn coins by selling forage, spend them on seeds
// and useful goods. Pure logic, serializable with the save.

export const SHOP: Array<{ id: string; label: string; price: number; description: string }> = [
  { id: 'seed', label: 'Sakura Seeds', price: 10, description: 'Grow blossoms in the farm plot.' },
  { id: 'orange', label: 'Citrus Fruit', price: 8, description: 'A sweet, refreshing snack.' },
  { id: 'tea', label: 'Green Tea Leaves', price: 12, description: 'Brew a calming cup.' },
];

export const SELL_PRICES: Record<string, number> = {
  flower: 3, mushroom: 5, fish: 9, stone: 2, wood: 3, bamboo: 4, ore: 12,
};


export class EconomySystem {
  coins = 50;

  buy(id: string, give: (id: string) => void): boolean {
    const item = SHOP.find((entry) => entry.id === id);
    if (!item || this.coins < item.price) return false;
    this.coins -= item.price;
    give(id);
    return true;
  }

  sell(id: string, take: (id: string) => boolean, giveCoins: (amount: number) => void): boolean {
    const price = SELL_PRICES[id];
    if (!price || !take(id)) return false;
    this.coins += price;
    giveCoins(price);
    return true;
  }

  serialize(): number {
    return this.coins;
  }

  load(saved: number | undefined): void {
    if (typeof saved === 'number' && Number.isFinite(saved)) this.coins = Math.max(0, saved);
  }
}
