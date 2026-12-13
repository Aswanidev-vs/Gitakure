import { describe, it, expect } from 'vitest';
import {
  CHILD_NAMES,
  FamilySystem,
  MILESTONES,
  TALK_POINTS,
  ageOf,
  canHaveChild,
  canPropose,
  childName,
  hintFor,
  milestoneFor,
  milestoneIndex,
  tierFor,
  tierLabel,
  type FamilyUiState,
} from '@/game/gameplay/family/FamilySystem';
import { FriendshipSystem } from '@/game/systems/FriendshipSystem';
import { InventorySystem } from '@/game/systems/InventorySystem';
import type { GameplayContext } from '@/game/gameplay/types';
import { Rng } from '@/utils/rng';

// A NameSource stub: always the first free option, so assertions can reason
// about the pool's order instead of luck.
function firstPick<T>(items: readonly T[]): T {
  return items[0]!;
}

interface Harness {
  ctx: GameplayContext;
  module: FamilySystem;
  friendship: FriendshipSystem;
  inventory: InventorySystem;
  toasts: string[];
  added: string[];
  setDay(day: number): void;
  view(): FamilyUiState;
}

const at = (x: number, y: number, z: number) => ({ x, y, z });

// The module only reads a handful of context members, so the rest are stand-ins
// and the suite stays headless: no renderer, no canvas, no Three.js.
function boot(names: string[] = ['Aoi', 'Yuki', 'Haru']): Harness {
  const friendship = new FriendshipSystem();
  const inventory = new InventorySystem();
  const toasts: string[] = [];
  const added: string[] = [];
  const world = { day: 1 };
  const module = new FamilySystem();

  const ctx = {
    friendship,
    inventory,
    rng: new Rng(4242),
    campfirePosition: at(0, 0, 0),
    benchPosition: at(2, 0, 3),
    villagers: () => names.map((name) => ({ name, position: at(0, 0, 0) })),
    addInteractable: (item: { id: string; label: string; radius: number }) => {
      added.push(`${item.id}|${item.label}|${item.radius}`);
    },
    removeInteractable: () => undefined,
    toast: (text: string) => {
      toasts.push(text);
    },
    refreshUi: () => undefined,
    clock: () => ({ timeOfDay: 0.5, day: world.day, season: 'spring' }),
  } as unknown as GameplayContext;

  module.init(ctx);
  return {
    ctx,
    module,
    friendship,
    inventory,
    toasts,
    added,
    setDay: (day: number) => {
      world.day = day;
    },
    view: () => module.ui() as FamilyUiState,
  };
}

describe('tiers', () => {
  it('maps points onto the five tiers at their boundaries', () => {
    expect(tierFor(0)).toBe('stranger');
    expect(tierFor(9)).toBe('stranger');
    expect(tierFor(10)).toBe('acquaintance');
    expect(tierFor(24)).toBe('acquaintance');
    expect(tierFor(25)).toBe('friend');
    expect(tierFor(44)).toBe('friend');
    expect(tierFor(45)).toBe('close');
    expect(tierFor(69)).toBe('close');
    expect(tierFor(70)).toBe('partner');
    expect(tierFor(1000)).toBe('partner');
  });

  it('treats junk points as a stranger rather than a partner', () => {
    expect(tierFor(Number.NaN)).toBe('stranger');
    expect(tierFor(-40)).toBe('stranger');
    expect(tierFor(Number.POSITIVE_INFINITY)).toBe('stranger');
  });

  it('spells tiers as words for the panel', () => {
    expect(tierLabel('close')).toBe('Close friend');
    expect(tierLabel('partner')).toBe('Partner');
    expect(tierLabel('stranger')).toBe('Stranger');
  });
});

describe('proposals and children', () => {
  it('needs a ring, sixty points and a close tier', () => {
    expect(canPropose(60, false)).toBe(false);
    expect(canPropose(59, true)).toBe(false);
    expect(canPropose(60, true)).toBe(true);
    expect(canPropose(70, true)).toBe(true);
    expect(canPropose(60, true, true)).toBe(false);
  });

  it('only builds a family after the marriage, at eighty points', () => {
    expect(canHaveChild(false, 200)).toBe(false);
    expect(canHaveChild(true, 79)).toBe(false);
    expect(canHaveChild(true, 80)).toBe(true);
    expect(canHaveChild(true, Number.NaN)).toBe(false);
  });

  it('counts days from the birth day and clamps a future birth', () => {
    expect(ageOf(3, 3)).toBe(0);
    expect(ageOf(1, 4)).toBe(3);
    expect(ageOf(10, 2)).toBe(0);
    expect(ageOf(Number.NaN, 5)).toBe(0);
  });

  it('reaches the three milestones in order', () => {
    expect(MILESTONES.map((row) => row.day)).toEqual([1, 7, 30]);
    expect(milestoneIndex(0)).toBe(0);
    expect(milestoneIndex(1)).toBe(1);
    expect(milestoneIndex(6)).toBe(1);
    expect(milestoneIndex(7)).toBe(2);
    expect(milestoneIndex(30)).toBe(3);
    expect(milestoneFor(0)).toBeNull();
    expect(milestoneFor(9)?.day).toBe(7);
    expect(milestoneFor(400)?.day).toBe(30);
  });
});

describe('child naming and hints', () => {
  it('draws a deterministic name from the pool', () => {
    expect(childName({ pick: firstPick })).toBe(CHILD_NAMES[0]);
    const first = childName(new Rng(9).fork(1), []);
    const again = childName(new Rng(9).fork(1), []);
    expect(first).toBe(again);
    expect(CHILD_NAMES).toContain(first);
  });

  it('skips names the house already uses', () => {
    expect(childName({ pick: firstPick }, ['Nila'])).toBe(CHILD_NAMES[1]);
    const spare = childName({ pick: firstPick }, [...CHILD_NAMES]);
    expect(CHILD_NAMES).not.toContain(spare);
    expect(spare.startsWith(CHILD_NAMES[0]!)).toBe(true);
  });

  it('writes a hint for each stage of the house', () => {
    expect(
      hintFor({ hasRing: false, spouse: null, spousePoints: 0, bestName: null, bestTier: 'stranger', children: 0 }),
    ).toContain('village');
    expect(
      hintFor({ hasRing: true, spouse: null, spousePoints: 0, bestName: 'Aoi', bestTier: 'close', children: 0 }),
    ).toContain('Aoi');
    expect(
      hintFor({ hasRing: false, spouse: 'Yuki', spousePoints: 20, bestName: null, bestTier: 'stranger', children: 0 }),
    ).toContain('Yuki');
    expect(
      hintFor({ hasRing: false, spouse: 'Yuki', spousePoints: 90, bestName: null, bestTier: 'stranger', children: 2 }),
    ).toContain('house');
  });
});

describe('FamilySystem commands', () => {
  it('registers exactly one hearth interactable', () => {
    const h = boot(['Aoi', 'Yuki', 'Haru', 'Devan']);
    expect(h.added).toEqual(['village-hearth|Visit the neighbours|1.6']);
  });

  it('opens, talks for two points once a day, and closes', () => {
    const h = boot();
    expect(h.module.action('open', undefined, h.ctx)).toBe(true);
    expect(h.view().open).toBe(true);

    expect(h.module.action('talk', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(TALK_POINTS);
    // A second conversation the same day is heard kindly, but grants nothing:
    // relationships are not a rapid-click counter.
    expect(h.module.action('talk', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(TALK_POINTS);
    expect(h.view().line).toContain('already spoken today');
    expect(h.view().villagers.find((villager) => villager.name === 'Aoi')?.points).toBe(TALK_POINTS);

    expect(h.module.action('talk', { name: 'Nobody' }, h.ctx)).toBe(false);
    expect(h.module.action('close', undefined, h.ctx)).toBe(true);
    expect(h.view().open).toBe(false);
    expect(h.module.action('close-panel', undefined, h.ctx)).toBe(true);
  });

  it('gifts through the shared ledger and consumes the item', () => {
    const h = boot();
    const flowers = h.inventory.count('flower');
    expect(flowers).toBeGreaterThan(0);
    expect(h.module.action('gift', { name: 'Aoi', itemId: 'flower' }, h.ctx)).toBe(true);
    expect(h.inventory.count('flower')).toBe(flowers - 1);
    expect(h.friendship.pointsWith('Aoi')).toBeGreaterThan(0);
    expect(h.view().gifts.find((gift) => gift.id === 'flower')?.count).toBe(flowers - 1);

    // Something the ledger will not accept is refused without spending it.
    h.inventory.add('book', 1);
    expect(h.module.action('gift', { name: 'Aoi', itemId: 'book' }, h.ctx)).toBe(true);
    expect(h.inventory.has('book')).toBe(true);
    expect(h.module.action('gift', { name: 'Aoi' }, h.ctx)).toBe(false);

    // An item the pack does not hold is never credited out of nothing.
    h.inventory.remove('mushroom', h.inventory.count('mushroom'));
    const earned = h.friendship.pointsWith('Aoi');
    expect(h.module.action('gift', { name: 'Aoi', itemId: 'mushroom' }, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(earned);
  });

  it('refuses a proposal without a ring and accepts one with it', () => {
    const h = boot();
    expect(h.module.action('propose', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.view().spouse).toBeNull();

    h.inventory.add('ring', 1);
    h.friendship.gift('Aoi', 'tea', 60);
    expect(h.view().hasRing).toBe(true);
    expect(h.view().villagers.find((villager) => villager.name === 'Aoi')?.canPropose).toBe(true);
    expect(h.module.action('propose', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.view().spouse).toBe('Aoi');
    expect(h.inventory.has('ring')).toBe(false);

    // A second promise is not offered while the first stands.
    h.inventory.add('ring', 1);
    h.friendship.gift('Haru', 'orange', 90);
    expect(h.module.action('propose', { name: 'Haru' }, h.ctx)).toBe(true);
    expect(h.view().spouse).toBe('Aoi');
    expect(h.inventory.has('ring')).toBe(true);
  });

  it('grows the family only once married, then ages the child with the clock', () => {
    const h = boot();
    expect(h.module.action('child', undefined, h.ctx)).toBe(true);
    expect(h.view().children).toHaveLength(0);

    h.inventory.add('ring', 1);
    h.friendship.gift('Yuki', 'mushroom', 80);
    h.module.action('propose', { name: 'Yuki' }, h.ctx);
    expect(h.module.action('child', undefined, h.ctx)).toBe(true);

    const born = h.view().children[0]!;
    expect(h.view().children).toHaveLength(1);
    expect(born.ageDays).toBe(0);
    expect(born.milestone).toBeNull();
    expect(CHILD_NAMES).toContain(born.name);
    expect(h.toasts).toEqual(['Yuki and you are married.', `${born.name} is born.`]);

    // Ten days later the child has passed the first two milestones, each
    // announced once even though the tick keeps running.
    h.setDay(11);
    h.module.update(0.016, h.ctx);
    h.module.update(0.016, h.ctx);
    const grown = h.view().children[0]!;
    expect(grown.ageDays).toBe(10);
    expect(grown.milestone).toBe(MILESTONES[1]!.label);
    expect(h.toasts).toEqual([
      'Yuki and you are married.',
      `${born.name} is born.`,
      `${born.name} ${MILESTONES[0]!.label}.`,
      `${born.name} ${MILESTONES[1]!.label}.`,
    ]);
    expect(h.view().villagers.find((villager) => villager.name === 'Yuki')?.canChild).toBe(true);
  });

  it('plays with a child and raises affection', () => {
    const h = boot();
    h.inventory.add('ring', 1);
    h.friendship.gift('Aoi', 'tea', 80);
    h.module.action('propose', { name: 'Aoi' }, h.ctx);
    h.module.action('child', undefined, h.ctx);
    const name = h.view().children[0]!.name;

    expect(h.module.action('play', { name }, h.ctx)).toBe(true);
    expect(h.view().children[0]!.affection).toBe(1);
    expect(h.module.action('play', {}, h.ctx)).toBe(true);
    expect(h.view().children[0]!.affection).toBe(2);
    expect(h.view().line).toContain(name);
  });

  it('ignores commands it does not own', () => {
    const h = boot();
    expect(h.module.action('cast', undefined, h.ctx)).toBe(false);
    expect(h.module.action('', undefined, h.ctx)).toBe(false);
  });
});

describe('persistence', () => {
  it('round-trips the spouse, the children and the talk record', () => {
    const a = boot();
    a.inventory.add('ring', 1);
    a.friendship.gift('Aoi', 'flower', 80);
    a.module.action('talk', { name: 'Aoi' }, a.ctx);
    a.module.action('propose', { name: 'Aoi' }, a.ctx);
    a.module.action('child', undefined, a.ctx);
    const saved = a.module.serialize();

    const b = boot();
    b.module.load(saved);
    b.module.init(b.ctx);
    const view = b.view();
    expect(view.spouse).toBe('Aoi');
    expect(view.children).toHaveLength(1);
    expect(view.children[0]!.name).toBe(a.view().children[0]!.name);
    expect(JSON.parse(JSON.stringify(b.module.serialize()))).toEqual(JSON.parse(JSON.stringify(saved)));
  });

  it('survives an empty or malformed save', () => {
    const module = new FamilySystem();
    for (const junk of [undefined, null, 0, 'nope', [], {}, { spouse: 42, children: 'x', affinity: 7 }]) {
      module.load(junk);
      const view = module.ui() as FamilyUiState;
      expect(view.spouse).toBeNull();
      expect(view.children).toEqual([]);
      expect(view.open).toBe(false);
    }

    module.load({
      spouse: '  Yuki ',
      children: [
        { name: 'Nila', birthDay: 2, affection: 3, seen: 1 },
        { name: '   ' },
        { nope: true },
      ],
      affinity: { Yuki: { talks: 4, gifts: 1, lastTalkDay: 6 }, bad: 'nope' },
    });
    const view = module.ui() as FamilyUiState;
    expect(view.spouse).toBe('Yuki');
    expect(view.children).toHaveLength(1);
    expect(module.serialize().affinity.Yuki).toEqual({ talks: 4, gifts: 1, lastTalkDay: 6 });
  });
});
