import { describe, it, expect } from 'vitest';
import {
  CHILD_NAMES,
  CHILD_POINTS,
  CHILD_SPACING_DAYS,
  ENGAGEMENT_DAYS,
  FamilySystem,
  MAX_CHILDREN,
  MEAL_POINTS,
  MILESTONES,
  PROPOSE_POINTS,
  STAGES,
  TALK_POINTS,
  ageOf,
  arcFor,
  canHaveChild,
  canOfferRing,
  canPropose,
  canWelcomeChild,
  childName,
  childStageFor,
  childStageLabel,
  childTalk,
  daysTogether,
  hintFor,
  householdBeat,
  isMeal,
  milestoneFor,
  milestoneIndex,
  partOfDay,
  refusalReason,
  stageAtLeast,
  stageLabel,
  stageOf,
  thresholdNote,
  type FamilyStage,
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
  setTime(time: number): void;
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
  const world = { day: 1, time: 0.5 };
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
    clock: () => ({ timeOfDay: world.time, day: world.day, season: 'spring' }),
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
    setTime: (time: number) => {
      world.time = time;
    },
    view: () => module.ui() as FamilyUiState,
  };
}

/**
 * The long way round, in one helper: regard to a yes, the ring, the question,
 * then the morning after. Nothing here skips a step of the arc.
 */
function marry(h: Harness, name = 'Aoi', regard = 80, onDay = 1): void {
  h.setDay(onDay);
  h.module.update(0, h.ctx);
  h.friendship.gift(name, 'tea', regard);
  h.inventory.add('ring', 1);
  h.module.action('propose', { name }, h.ctx);
  h.setDay(onDay + ENGAGEMENT_DAYS);
  h.module.update(0, h.ctx);
}

describe('the arc', () => {
  it('walks stranger to courtship on regard alone, at clear thresholds', () => {
    expect(STAGES).toEqual(['stranger', 'acquaintance', 'friend', 'close', 'courtship', 'engaged', 'married']);
    expect(arcFor(0)).toBe('stranger');
    expect(arcFor(9)).toBe('stranger');
    expect(arcFor(10)).toBe('acquaintance');
    expect(arcFor(24)).toBe('acquaintance');
    expect(arcFor(25)).toBe('friend');
    expect(arcFor(44)).toBe('friend');
    expect(arcFor(45)).toBe('close');
    expect(arcFor(54)).toBe('close');
    expect(arcFor(55)).toBe('courtship');
    expect(arcFor(59)).toBe('courtship');
    // Engagement and marriage are moments, never a regard total.
    expect(arcFor(PROPOSE_POINTS)).toBe('courtship');
    expect(arcFor(1000)).toBe('courtship');
  });

  it('treats junk regard as a stranger rather than a partner', () => {
    expect(arcFor(Number.NaN)).toBe('stranger');
    expect(arcFor(-40)).toBe('stranger');
    expect(arcFor(Number.POSITIVE_INFINITY)).toBe('stranger');
  });

  it('spells every step as a word for the panel', () => {
    expect(stageLabel('stranger')).toBe('Stranger');
    expect(stageLabel('close')).toBe('Close friend');
    expect(stageLabel('courtship')).toBe('Courtship');
    expect(stageLabel('engaged')).toBe('Engaged');
    expect(stageLabel('married')).toBe('Married');
  });

  it('words the threshold of every step in plain language', () => {
    expect(thresholdNote('stranger')).toBe('a familiar face at 10 regard');
    expect(thresholdNote('acquaintance')).toBe('a friend at 25 regard');
    expect(thresholdNote('friend')).toBe('a close friend at 45 regard');
    expect(thresholdNote('close')).toBe('courtship at 55 regard');
    expect(thresholdNote('courtship')).toBe('an engagement at 60 regard, with a ring');
    expect(thresholdNote('engaged')).toBe('the wedding morning, after one more night');
    for (const stage of STAGES) {
      expect(thresholdNote(stage).length).toBeGreaterThan(4);
      expect(thresholdNote(stage)).not.toBe(thresholdNote(stage === 'married' ? 'engaged' : 'married'));
    }
  });

  it('orders stages so later steps sit above earlier ones', () => {
    expect(stageAtLeast('courtship', 'close')).toBe(true);
    expect(stageAtLeast('close', 'courtship')).toBe(false);
    expect(stageAtLeast('married', 'married')).toBe(true);
    expect(stageAtLeast('stranger', 'marriage' as unknown as FamilyStage)).toBe(true);
  });

  it('reads engaged and married from the promise, not from regard', () => {
    expect(stageOf(60, 'Aoi', 'Aoi', null)).toBe('married');
    expect(stageOf(60, 'Aoi', null, 'Aoi')).toBe('engaged');
    expect(stageOf(60, 'Aoi', null, null)).toBe('courtship');
    // A promised house keeps its friendships, and no third courtship appears.
    expect(stageOf(60, 'Yuki', 'Aoi', null)).toBe('close');
    expect(stageOf(55, 'Yuki', null, 'Aoi')).toBe('close');
    expect(stageOf(20, 'Yuki', 'Aoi', null)).toBe('acquaintance');
  });
});

describe('the ring', () => {
  it('may be offered from courtship, with one carried and no promise made', () => {
    expect(canOfferRing(54, true)).toBe(false);
    expect(canOfferRing(55, false)).toBe(false);
    expect(canOfferRing(55, true)).toBe(true);
    expect(canOfferRing(60, true, true)).toBe(false);
    expect(canOfferRing(60, true, false, true)).toBe(false);
  });

  it('gets a yes at sixty regard, with a ring and no marriage already standing', () => {
    expect(canPropose(60, false)).toBe(false);
    expect(canPropose(59, true)).toBe(false);
    expect(canPropose(60, true)).toBe(true);
    expect(canPropose(70, true)).toBe(true);
    expect(canPropose(60, true, true)).toBe(false);
    expect(canPropose(Number.NaN, true)).toBe(false);
  });

  it('answers a premature question with a not yet, and a reason in plain words', () => {
    expect(refusalReason('Aoi', 60)).toBeNull();
    expect(refusalReason('Aoi', 200)).toBeNull();
    for (const points of [0, 12, 30, 50, 57]) {
      const reason = refusalReason('Aoi', points);
      expect(reason).not.toBeNull();
      expect(reason).toContain('Aoi');
      expect(reason).toContain('not yet');
      // A reason, not a shrug: the sentence says why.
      expect(reason!.length).toBeGreaterThan(40);
    }
    // Each stage gets its own reason rather than one line for all of them.
    const reasons = new Set([0, 12, 30, 50, 57].map((points) => refusalReason('Aoi', points)));
    expect(reasons.size).toBe(5);
  });
});

describe('ordinary days', () => {
  it('talks once a day for two points, and never takes points away', () => {
    const h = boot();
    expect(h.module.action('talk', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(TALK_POINTS);
    // A second conversation the same day is heard kindly, but grants nothing.
    expect(h.module.action('talk', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(TALK_POINTS);
    expect(h.view().line).toContain('already spoken today');
    // Days apart never decay the ledger: the next day simply offers more to say.
    h.setDay(9);
    h.module.update(0, h.ctx);
    expect(h.friendship.pointsWith('Aoi')).toBe(TALK_POINTS);
    expect(h.module.action('talk', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(TALK_POINTS * 2);
    expect(h.module.action('talk', { name: 'Nobody' }, h.ctx)).toBe(false);
  });

  it('gives a liked gift once a day, and holds a second kindly without cost', () => {
    const h = boot();
    const flowers = h.inventory.count('flower');
    expect(flowers).toBeGreaterThan(1);
    expect(h.module.action('gift', { name: 'Aoi', itemId: 'flower' }, h.ctx)).toBe(true);
    expect(h.inventory.count('flower')).toBe(flowers - 1);
    // Aoi tends the flower garden: a chamomile is loved, three points.
    expect(h.friendship.pointsWith('Aoi')).toBe(3);

    // The second gift of the day is accepted warmly and costs nothing.
    expect(h.module.action('gift', { name: 'Aoi', itemId: 'flower' }, h.ctx)).toBe(true);
    expect(h.inventory.count('flower')).toBe(flowers - 1);
    expect(h.friendship.pointsWith('Aoi')).toBe(3);
    expect(h.view().line).toContain('Tomorrow there will be room');

    // Tomorrow the same gift counts again.
    h.setDay(2);
    h.module.update(0, h.ctx);
    expect(h.module.action('gift', { name: 'Aoi', itemId: 'flower' }, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(6);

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
    // Both flowers are gone, so the pack no longer lists one.
    expect(h.view().gifts.find((gift) => gift.id === 'flower')).toBeUndefined();
  });

  it('reads the gift table: what they dislike earns nothing', () => {
    const h = boot(['Aoi']);
    h.inventory.add('stone', 1);
    h.module.action('gift', { name: 'Aoi', itemId: 'stone' }, h.ctx);
    expect(h.friendship.pointsWith('Aoi')).toBe(0);
    expect(h.view().line).toContain('River Stone');
    h.setDay(2);
    h.module.update(0, h.ctx);
    h.inventory.add('orange', 1);
    h.module.action('gift', { name: 'Aoi', itemId: 'orange' }, h.ctx);
    expect(h.friendship.pointsWith('Aoi')).toBe(2);
  });

  it('shares a meal once a day for three points, and only a real plate', () => {
    const h = boot(['Aoi']);
    expect(isMeal('dish-fish-soup')).toBe(true);
    expect(isMeal('rice')).toBe(true);
    expect(isMeal('tea')).toBe(false);
    expect(isMeal('chili')).toBe(false);
    expect(isMeal('flower')).toBe(false);

    h.inventory.add('dish-fish-soup', 2);
    expect(h.module.action('share', { name: 'Aoi', itemId: 'dish-fish-soup' }, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(MEAL_POINTS);
    expect(h.inventory.count('dish-fish-soup')).toBe(1);
    expect(h.view().line).toContain('Aoi');

    // A second shared plate waits for tomorrow; the dish stays in the pack.
    expect(h.module.action('share', { name: 'Aoi', itemId: 'dish-fish-soup' }, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(MEAL_POINTS);
    expect(h.inventory.count('dish-fish-soup')).toBe(1);
    expect(h.view().line).toContain('already shared a meal');

    // Tea leaves are a gift or a cup, not a plate set down between two people.
    h.inventory.add('tea', 1);
    h.setDay(2);
    h.module.update(0, h.ctx);
    expect(h.module.action('share', { name: 'Aoi', itemId: 'tea' }, h.ctx)).toBe(true);
    expect(h.inventory.has('tea')).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(MEAL_POINTS);

    // Nothing in the pack, nothing shared.
    expect(h.module.action('share', { name: 'Aoi', itemId: 'rice' }, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(MEAL_POINTS);
    expect(h.view().line).toContain('There is no');
  });

  it('reaches courtship on ordinary days, and the yes one day later', () => {
    const h = boot(['Aoi']);
    h.inventory.add('ring', 1);
    // One conversation, one shared plate and one loved gift a day: eight regard,
    // no more clicking than a day holds.
    const day = (n: number): void => {
      h.setDay(n);
      h.module.update(0, h.ctx);
      h.inventory.add('dish-rice-bowl', 1);
      h.inventory.add('flower', 1);
      h.module.action('talk', { name: 'Aoi' }, h.ctx);
      h.module.action('share', { name: 'Aoi', itemId: 'dish-rice-bowl' }, h.ctx);
      h.module.action('gift', { name: 'Aoi', itemId: 'flower' }, h.ctx);
    };
    const stageAfter = (n: number): FamilyStage => {
      day(n);
      return h.view().villagers.find((villager) => villager.name === 'Aoi')!.stage;
    };

    expect(stageAfter(1)).toBe('stranger');
    expect(stageAfter(2)).toBe('acquaintance');
    expect(stageAfter(3)).toBe('acquaintance');
    expect(stageAfter(4)).toBe('friend');
    expect(stageAfter(5)).toBe('friend');
    expect(stageAfter(6)).toBe('close');
    expect(stageAfter(7)).toBe('courtship');
    expect(h.friendship.pointsWith('Aoi')).toBe(56);

    // A ring can be offered now, and a week is not quite enough for a yes.
    const aoi = h.view().villagers.find((villager) => villager.name === 'Aoi')!;
    expect(aoi.canOfferRing).toBe(true);
    expect(aoi.canPropose).toBe(false);
    expect(h.module.action('propose', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.view().engagedTo).toBeNull();
    expect(h.view().spouse).toBeNull();
    expect(h.view().line).toContain('not yet');
    expect(h.inventory.has('ring')).toBe(true);

    // One more ordinary day and the answer changes.
    day(8);
    expect(h.friendship.pointsWith('Aoi')).toBe(64);
    expect(h.view().villagers.find((villager) => villager.name === 'Aoi')!.canPropose).toBe(true);
    expect(h.module.action('propose', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.view().engagedTo).toBe('Aoi');
    expect(h.view().line).toContain('says yes');
    expect(h.inventory.has('ring')).toBe(false);
  });
});

describe('asking, and the answer', () => {
  it('a not yet is gentle: no ring spent, no regard lost, no promise made', () => {
    const h = boot(['Aoi']);
    h.inventory.add('ring', 1);
    h.friendship.gift('Aoi', 'tea', 20);
    expect(h.module.action('propose', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.view().line).toContain('not yet');
    expect(h.view().line).toContain('Aoi');
    expect(h.friendship.pointsWith('Aoi')).toBe(20);
    expect(h.inventory.has('ring')).toBe(true);
    expect(h.view().engagedTo).toBeNull();
    expect(h.view().spouse).toBeNull();

    // The same question later, after the days have done their work.
    h.friendship.gift('Aoi', 'tea', 40);
    expect(h.module.action('propose', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.view().engagedTo).toBe('Aoi');
    expect(h.view().spouse).toBeNull();
    expect(h.inventory.has('ring')).toBe(false);
    expect(h.toasts).toEqual(['Aoi said yes. The wedding morning is close.']);
  });

  it('will not ask without a ring, or twice on one promise', () => {
    const h = boot(['Aoi', 'Yuki']);
    h.friendship.gift('Aoi', 'tea', 90);
    expect(h.module.action('propose', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.view().line).toBe('You have no ring to offer.');
    expect(h.view().engagedTo).toBeNull();

    h.inventory.add('ring', 2);
    expect(h.module.action('propose', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.view().engagedTo).toBe('Aoi');
    h.friendship.gift('Yuki', 'tea', 90);
    expect(h.module.action('propose', { name: 'Yuki' }, h.ctx)).toBe(true);
    expect(h.view().engagedTo).toBe('Aoi');
    expect(h.inventory.count('ring')).toBe(1);

    // After the wedding the same question gets a married answer, kindly.
    h.setDay(2);
    h.module.update(0, h.ctx);
    expect(h.view().spouse).toBe('Aoi');
    expect(h.module.action('propose', { name: 'Aoi' }, h.ctx)).toBe(true);
    expect(h.view().line).toBe('You are already married to Aoi.');
    expect(h.inventory.count('ring')).toBe(1);
    expect(h.module.action('propose', { name: 'Nobody' }, h.ctx)).toBe(false);
  });

  it('weddings happen on the morning after the yes, and the spouse moves in', () => {
    const h = boot(['Aoi', 'Yuki']);
    h.friendship.gift('Aoi', 'tea', 70);
    h.inventory.add('ring', 1);
    h.module.action('propose', { name: 'Aoi' }, h.ctx);
    expect(h.view().engagedTo).toBe('Aoi');
    expect(h.view().spouse).toBeNull();
    expect(h.view().statusWord).toBe('Engaged');
    expect(h.view().rows[0]).toMatchObject({ name: 'Aoi', kind: 'engaged', stageWord: 'Engaged' });

    // The same day is not yet the wedding morning.
    h.module.update(0.016, h.ctx);
    expect(h.view().spouse).toBeNull();

    h.setDay(2);
    h.module.update(0.016, h.ctx);
    expect(h.view().spouse).toBe('Aoi');
    expect(h.view().engagedTo).toBeNull();
    expect(h.toasts).toContain('Aoi and you are married.');
    expect(h.view().daysTogether).toBe(1);
    expect(h.view().statusWord).toBe('Married');
    // The Game mirror reads exactly these two fields.
    expect(h.view().spouse).toBe('Aoi');
    expect(Array.isArray(h.view().children)).toBe(true);
  });
});

describe('the household', () => {
  it('counts the days together from the wedding morning', () => {
    const h = boot(['Aoi']);
    marry(h, 'Aoi', 80, 1);
    expect(h.view().spouse).toBe('Aoi');
    expect(h.view().daysTogether).toBe(1);
    expect(h.view().plate).toEqual({ figure: 1, label: 'days together with Aoi' });
    expect(h.view().rows[0]).toMatchObject({
      name: 'Aoi',
      kind: 'partner',
      stageWord: 'Married',
      detail: '1 day together',
    });

    h.setDay(6);
    h.module.update(0, h.ctx);
    expect(h.view().daysTogether).toBe(5);
    expect(h.view().plate.figure).toBe(5);
    expect(h.view().rows[0]!.detail).toBe('5 days together');
    expect(daysTogether(null, 40)).toBe(0);
    expect(daysTogether(10, 2)).toBe(0);
    expect(daysTogether(Number.NaN, 5)).toBe(0);
  });

  it('keeps a morning and an evening beat that changes with the day and hour', () => {
    expect(partOfDay(0.3)).toBe('morning');
    expect(partOfDay(0.54)).toBe('morning');
    expect(partOfDay(0.55)).toBe('evening');
    expect(partOfDay(0.9)).toBe('evening');
    expect(partOfDay(0.05)).toBe('evening');
    expect(householdBeat('Aoi', 4, 'morning')).toContain('Aoi');
    expect(householdBeat('Aoi', 4, 'evening')).toContain('Aoi');
    expect(householdBeat('Aoi', 4, 'morning')).not.toBe(householdBeat('Aoi', 5, 'morning'));

    const h = boot(['Aoi']);
    marry(h, 'Aoi');
    // A fresh day opens on the household beat, not on yesterday's last words.
    h.setDay(3);
    h.setTime(0.3);
    h.module.update(0, h.ctx);
    const morning = h.view().statusLine;
    expect(morning).toContain('Aoi');
    h.setTime(0.8);
    h.module.update(0, h.ctx);
    expect(h.view().statusLine).toContain('Aoi');
    expect(h.view().statusLine).not.toBe(morning);
  });

  it('sits a while once a day, and sets keepsakes on the shelf', () => {
    const h = boot(['Aoi']);
    // Before the wedding there is no household to sit down in, and no shelf.
    h.module.action('household', undefined, h.ctx);
    expect(h.view().line).toContain('no household yet');
    h.inventory.add('keepsake', 1);
    h.module.action('keep', { itemId: 'keepsake' }, h.ctx);
    expect(h.inventory.has('keepsake')).toBe(true);
    expect(h.view().line).toContain('marriage');

    marry(h, 'Aoi', 60);
    const before = h.friendship.pointsWith('Aoi');
    expect(h.module.action('household', undefined, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(before + 2);
    expect(h.view().line).toContain('Aoi');
    // A second evening in the same day is warm, and asks nothing more.
    expect(h.module.action('household', undefined, h.ctx)).toBe(true);
    expect(h.friendship.pointsWith('Aoi')).toBe(before + 2);
    expect(h.view().line).toContain('already sat a while');

    // Keepsakes: the item leaves the pack and the shelf fills.
    expect(h.module.action('keep', { itemId: 'keepsake' }, h.ctx)).toBe(true);
    expect(h.inventory.has('keepsake')).toBe(false);
    expect(h.view().keepsakes).toBe(1);
    expect(h.toasts).toContain('The keepsake goes on the shelf by the door.');
    h.inventory.add('keepsake', 1);
    h.module.action('keep', { itemId: 'keepsake' }, h.ctx);
    expect(h.view().keepsakes).toBe(2);
    expect(h.module.action('keep', { itemId: 'flower' }, h.ctx)).toBe(true);
    expect(h.view().line).toBe('Only a keepsake goes on that shelf.');
    h.module.action('keep', { itemId: 'keepsake' }, h.ctx);
    expect(h.view().line).toContain('no keepsake in the pack');
  });

  it('asks nothing of friendships outside the marriage, and never shows jealousy', () => {
    const h = boot(['Aoi', 'Yuki']);
    marry(h, 'Aoi', 80, 1);
    const spouseRegard = h.friendship.pointsWith('Aoi');
    h.friendship.gift('Yuki', 'tea', 70);
    h.module.action('talk', { name: 'Yuki' }, h.ctx);
    h.module.action('gift', { name: 'Yuki', itemId: 'flower' }, h.ctx);
    expect(h.friendship.pointsWith('Aoi')).toBe(spouseRegard);

    const yuki = h.view().villagers.find((villager) => villager.name === 'Yuki')!;
    // Yuki's regard is as high as it ever was, and the arc stays at a friendship.
    expect(yuki.points).toBeGreaterThanOrEqual(70);
    expect(yuki.stage).toBe('close');
    expect(yuki.stageWord).toBe('Close friend');
    expect(yuki.canOfferRing).toBe(false);
    expect(yuki.canPropose).toBe(false);
    const yukiRow = h.view().rows.find((row) => row.name === 'Yuki')!;
    expect(yukiRow.detail).toBe('a friend of the house');

    // Days without a word take nothing away from anyone.
    h.setDay(12);
    h.module.update(0, h.ctx);
    expect(h.friendship.pointsWith('Aoi')).toBe(spouseRegard);
    expect(h.friendship.pointsWith('Yuki')).toBe(yuki.points);
    expect(h.toasts.filter((toast) => toast.includes('jealous'))).toEqual([]);
  });
});

describe('children', () => {
  it('only builds a family after the marriage, at eighty regard', () => {
    expect(canHaveChild(false, 200)).toBe(false);
    expect(canHaveChild(true, CHILD_POINTS - 1)).toBe(false);
    expect(canHaveChild(true, CHILD_POINTS)).toBe(true);
    expect(canHaveChild(true, Number.NaN)).toBe(false);

    const h = boot(['Aoi']);
    h.module.action('child', undefined, h.ctx);
    expect(h.view().children).toHaveLength(0);
    expect(h.view().line).toContain('no one to raise a child with yet');

    marry(h, 'Aoi', CHILD_POINTS);
    expect(h.module.action('child', undefined, h.ctx)).toBe(true);
    expect(h.view().children).toHaveLength(1);
  });

  it('names the child, and the name is deterministic for a save', () => {
    expect(childName({ pick: firstPick })).toBe(CHILD_NAMES[0]);
    const first = childName(new Rng(9).fork(1), []);
    const again = childName(new Rng(9).fork(1), []);
    expect(first).toBe(again);
    expect(CHILD_NAMES).toContain(first);
    expect(childName({ pick: firstPick }, ['Nila'])).toBe(CHILD_NAMES[1]);
    const spare = childName({ pick: firstPick }, [...CHILD_NAMES]);
    expect(CHILD_NAMES).not.toContain(spare);
    expect(spare.startsWith(CHILD_NAMES[0]!)).toBe(true);

    const h = boot(['Aoi']);
    marry(h, 'Aoi', CHILD_POINTS, 1);
    h.module.action('child', undefined, h.ctx);
    const born = h.view().children[0]!;
    expect(CHILD_NAMES).toContain(born.name);
    expect(h.toasts).toEqual(['Aoi said yes. The wedding morning is close.', 'Aoi and you are married.', `${born.name} is born.`]);
  });

  it('grows infant, toddler, child on the days since the birth', () => {
    expect(childStageFor(-3)).toBe('infant');
    expect(childStageFor(0)).toBe('infant');
    expect(childStageFor(6)).toBe('infant');
    expect(childStageFor(7)).toBe('toddler');
    expect(childStageFor(29)).toBe('toddler');
    expect(childStageFor(30)).toBe('child');
    expect(childStageFor(400)).toBe('child');
    expect(childStageFor(Number.NaN)).toBe('infant');
    expect(childStageLabel('infant')).toBe('Infant');
    expect(childStageLabel('toddler')).toBe('Toddler');
    expect(childStageLabel('child')).toBe('Child');
    expect(ageOf(3, 3)).toBe(0);
    expect(ageOf(1, 4)).toBe(3);
    expect(ageOf(10, 2)).toBe(0);
    expect(ageOf(Number.NaN, 5)).toBe(0);
  });

  it('ages a child with the clock and changes the stage word and line of talk', () => {
    const h = boot(['Aoi']);
    marry(h, 'Aoi', CHILD_POINTS, 1);
    h.module.action('child', undefined, h.ctx);
    const name = h.view().children[0]!.name;
    expect(h.view().children[0]!.stage).toBe('infant');
    expect(h.view().children[0]!.stageWord).toBe('Infant');
    expect(h.view().children[0]!.talkLine).toContain(name);

    // Day 4: two days old, still an infant, one milestone in.
    h.setDay(4);
    h.module.update(0, h.ctx);
    expect(h.view().children[0]!.ageDays).toBe(2);
    expect(h.view().children[0]!.stage).toBe('infant');
    expect(h.view().children[0]!.milestone).toBe(MILESTONES[0]!.label);

    // Day 9: seven days old, walking. One week on and the line changes.
    h.setDay(9);
    h.module.update(0, h.ctx);
    const toddler = h.view().children[0]!;
    expect(toddler.ageDays).toBe(7);
    expect(toddler.stage).toBe('toddler');
    expect(toddler.stageWord).toBe('Toddler');
    expect(toddler.milestone).toBe(MILESTONES[1]!.label);
    expect(toddler.talkLine).toContain(name);
    expect(childTalk(name, 'toddler', 0)).not.toBe(childTalk(name, 'infant', 0));

    // Day 32: thirty days old, a child with questions.
    h.setDay(32);
    h.module.update(0, h.ctx);
    const child = h.view().children[0]!;
    expect(child.ageDays).toBe(30);
    expect(child.stage).toBe('child');
    expect(child.stageWord).toBe('Child');
    expect(child.milestone).toBe(MILESTONES[2]!.label);
    expect(childTalk(name, 'child', 0)).not.toBe(childTalk(name, 'toddler', 0));
    expect(childTalk(name, 'child', Number.NaN)).toContain(name);

    // Each milestone is announced exactly once. The birth carries a toast of its
    // own, so the milestone list is counted without it.
    const birthToast = `${name} is born.`;
    const announcements = h.toasts.filter((toast) => toast.startsWith(`${name} `) && toast !== birthToast);
    expect(h.toasts.filter((toast) => toast === birthToast)).toHaveLength(1);
    expect(announcements).toEqual([
      `${name} ${MILESTONES[0]!.label}.`,
      `${name} ${MILESTONES[1]!.label}.`,
      `${name} ${MILESTONES[2]!.label}.`,
    ]);
    h.module.update(0, h.ctx);
    expect(h.toasts.filter((toast) => toast.startsWith(`${name} `) && toast !== birthToast)).toHaveLength(3);
    expect(MILESTONES.map((row) => row.day)).toEqual([1, 7, 30]);
    expect(milestoneIndex(0)).toBe(0);
    expect(milestoneFor(0)).toBeNull();
    expect(milestoneFor(9)?.day).toBe(7);
    expect(milestoneFor(400)?.day).toBe(30);
  });

  it('plays with a child and raises affection, in the voice of their stage', () => {
    const h = boot(['Aoi']);
    h.module.action('play', undefined, h.ctx);
    expect(h.view().line).toContain('no child here to play with');

    marry(h, 'Aoi', CHILD_POINTS, 1);
    h.module.action('child', undefined, h.ctx);
    const name = h.view().children[0]!.name;
    expect(h.module.action('play', { name }, h.ctx)).toBe(true);
    expect(h.view().children[0]!.affection).toBe(1);
    expect(h.view().line).toContain(name);
    expect(h.module.action('play', {}, h.ctx)).toBe(true);
    expect(h.view().children[0]!.affection).toBe(2);

    // The same line comes from the toddler pool once the days have moved.
    h.setDay(10);
    h.module.update(0, h.ctx);
    h.module.action('play', { name }, h.ctx);
    expect(h.view().line).toBe(childTalk(name, 'toddler', 2));
  });

  it('leaves room in the days between children, and caps the house', () => {
    expect(MAX_CHILDREN).toBe(4);
    expect(canWelcomeChild(true, 100, null, 0, 1)).toBe(true);
    expect(canWelcomeChild(true, 100, 2, 1, 2 + CHILD_SPACING_DAYS - 1)).toBe(false);
    expect(canWelcomeChild(true, 100, 2, 1, 2 + CHILD_SPACING_DAYS)).toBe(true);
    expect(canWelcomeChild(true, 100, null, MAX_CHILDREN, 1)).toBe(false);
    expect(canWelcomeChild(false, 100, null, 0, 1)).toBe(false);

    const h = boot(['Aoi']);
    marry(h, 'Aoi', CHILD_POINTS, 1);
    h.module.action('child', undefined, h.ctx);
    const spouse = (): { canChild: boolean } => h.view().villagers.find((villager) => villager.name === 'Aoi')!;
    expect(spouse().canChild).toBe(false);
    expect(h.module.action('child', undefined, h.ctx)).toBe(true);
    expect(h.view().children).toHaveLength(1);
    expect(h.view().line).toContain('more days like these');

    h.setDay(2 + CHILD_SPACING_DAYS);
    h.module.update(0, h.ctx);
    expect(spouse().canChild).toBe(true);
    expect(h.module.action('child', undefined, h.ctx)).toBe(true);
    expect(h.view().children).toHaveLength(2);
    // Two children in the house never share a name.
    const names = h.view().children.map((child) => child.name);
    expect(new Set(names).size).toBe(2);
  });
});

describe('the panel slice', () => {
  it('registers exactly one hearth interactable', () => {
    const h = boot(['Aoi', 'Yuki', 'Haru', 'Devan']);
    expect(h.added).toEqual(['village-hearth|Visit the neighbours|1.6']);
  });

  it('opens and closes, and starts on the quiet village', () => {
    const h = boot([]);
    expect(h.module.action('open', undefined, h.ctx)).toBe(true);
    expect(h.view().open).toBe(true);
    expect(h.view().rows).toEqual([]);
    expect(h.view().actions).toEqual([]);
    expect(h.view().footerNote).toBe('The village is quiet today.');
    expect(h.module.action('close', undefined, h.ctx)).toBe(true);
    expect(h.view().open).toBe(false);
    expect(h.module.action('close-panel', undefined, h.ctx)).toBe(true);
  });

  it('lists the partner, the children, then the neighbours with stage words', () => {
    const h = boot(['Aoi', 'Yuki', 'Haru']);
    marry(h, 'Aoi');
    h.module.action('child', undefined, h.ctx);
    const child = h.view().children[0]!;
    h.setDay(9);
    h.module.update(0, h.ctx);

    const rows = h.view().rows;
    expect(rows.map((row) => `${row.kind}:${row.name}`)).toEqual([
      'partner:Aoi',
      `child:${child.name}`,
      'neighbour:Yuki',
      'neighbour:Haru',
    ]);
    expect(rows[0]!.stageWord).toBe('Married');
    expect(rows[1]!.stageWord).toBe('Toddler');
    expect(rows[1]!.detail).toBe('7 days');
    expect(rows[2]!.detail).toBe('a friend of the house');
    // The spouse is the default selection, and only one row is selected.
    expect(rows.filter((row) => row.selected).map((row) => row.name)).toEqual(['Aoi']);
  });

  it('selects a row through the bridge payload, and ignores names it does not hold', () => {
    const h = boot(['Aoi', 'Yuki']);
    h.friendship.gift('Yuki', 'tea', 30);
    h.module.action('select', { name: 'Yuki' }, h.ctx);
    expect(h.view().rows.find((row) => row.selected)?.name).toBe('Yuki');
    expect(h.view().plate).toEqual({ figure: 30, label: "Yuki's regard for you" });
    expect(h.view().statusWord).toBe('Friend');
    expect(h.module.action('select', 'Aoi', h.ctx)).toBe(true);
    expect(h.view().rows.find((row) => row.selected)?.name).toBe('Aoi');
    expect(h.module.action('select', { name: 'Nobody' }, h.ctx)).toBe(false);
    expect(h.module.action('select', {}, h.ctx)).toBe(false);
  });

  it('offers at most one primary and one quiet, and names the exact act', () => {
    const h = boot(['Aoi', 'Yuki']);
    const tones = (): string[] => h.view().actions.map((action) => action.tone);
    const labels = (): string[] => h.view().actions.map((action) => action.label);

    // Nothing in the pack for Aoi: the quiet Talk is all the day offers.
    h.inventory.remove('flower', h.inventory.count('flower'));
    h.inventory.remove('orange', h.inventory.count('orange'));
    h.inventory.remove('mushroom', h.inventory.count('mushroom'));
    h.inventory.remove('tea', h.inventory.count('tea'));
    h.view().actions.filter((action) => action.tone === 'primary').forEach((action) => h.module.action(action.command, action.payload, h.ctx));
    h.inventory.remove('wood', h.inventory.count('wood'));
    h.inventory.remove('stone', h.inventory.count('stone'));
    h.module.action('select', { name: 'Yuki' }, h.ctx);
    expect(labels()).toEqual(['Talk']);
    expect(tones()).toEqual(['quiet']);

    // A cooked dish is offered before a gift.
    h.inventory.add('dish-fish-soup', 1);
    h.inventory.add('flower', 1);
    expect(labels()).toEqual(['Share the River Fish Soup', 'Talk']);
    expect(tones()).toEqual(['primary', 'quiet']);
    const share = h.view().actions[0]!;
    h.module.action(share.command, share.payload, h.ctx);
    expect(h.view().actions.map((action) => action.label)).toEqual(['Give the Chamomile Flower', 'Talk']);

    // Carrying a ring at courtship: the ring becomes the primary.
    h.friendship.gift('Yuki', 'tea', 60);
    h.inventory.add('ring', 1);
    h.module.action('select', { name: 'Yuki' }, h.ctx);
    expect(labels()).toEqual(['Offer the ring', 'Talk']);
    expect(tones()).toEqual(['primary', 'quiet']);
    expect(h.view().actions.filter((action) => action.tone === 'primary')).toHaveLength(1);
    expect(h.view().actions.filter((action) => action.tone === 'quiet')).toHaveLength(1);
  });

  it('gives a married partner the household actions, and a child the play action', () => {
    const h = boot(['Aoi']);
    marry(h, 'Aoi', 60, 1);
    // Clear every giftable the pack holds, so the household's own actions are
    // the only ones left: a carried gift is always the primary when there is one.
    for (const id of ['flower', 'orange', 'mushroom', 'tea', 'wood', 'stone']) {
      h.inventory.remove(id, h.inventory.count(id));
    }
    expect(h.view().actions.map((action) => action.label)).toEqual(['Sit a while']);
    h.inventory.add('keepsake', 1);
    expect(h.view().actions.map((action) => action.label)).toEqual(['Set the keepsake on the shelf', 'Sit a while']);

    // With the regard at eighty the house is ready, and the quiet becomes that.
    h.friendship.gift('Aoi', 'tea', 20);
    h.setDay(2);
    h.module.update(0, h.ctx);
    expect(h.view().actions.map((action) => action.label)).toEqual(['Set the keepsake on the shelf', 'Welcome a child']);
    const welcome = h.view().actions[1]!;
    h.module.action(welcome.command, welcome.payload, h.ctx);
    const child = h.view().children[0]!;

    h.module.action('select', { name: child.name }, h.ctx);
    expect(h.view().actions.map((action) => action.label)).toEqual([`Play with ${child.name}`]);
    expect(h.view().actions[0]!.tone).toBe('primary');
    const play = h.view().actions[0]!;
    h.module.action(play.command, play.payload, h.ctx);
    expect(h.view().children[0]!.affection).toBe(1);
  });

  it('keeps the figure the plate names in step with the house', () => {
    const h = boot(['Aoi', 'Yuki']);
    h.friendship.gift('Aoi', 'tea', 30);
    h.module.action('select', { name: 'Aoi' }, h.ctx);
    expect(h.view().plate).toEqual({ figure: 30, label: "Aoi's regard for you" });
    expect(h.view().gifts.find((gift) => gift.id === 'flower')?.count).toBeGreaterThan(0);

    marry(h, 'Aoi', 80, 1);
    h.module.action('select', { name: 'Aoi' }, h.ctx);
    h.setDay(3);
    h.module.update(0, h.ctx);
    expect(h.view().plate).toEqual({ figure: 2, label: 'days together with Aoi' });
    expect(h.view().gifts.find((gift) => gift.id === 'flower')?.count).toBeGreaterThan(0);
  });

  it('writes a hint for each stage of the house', () => {
    expect(
      hintFor({ hasRing: false, spouse: null, spousePoints: 0, bestName: null, bestStage: 'stranger', children: 0 }),
    ).toContain('village');
    expect(
      hintFor({ hasRing: true, spouse: null, spousePoints: 0, bestName: 'Aoi', bestStage: 'close', children: 0 }),
    ).toContain('Aoi');
    expect(
      hintFor({ hasRing: true, spouse: null, spousePoints: 0, bestName: 'Aoi', bestStage: 'courtship', children: 0 }),
    ).toContain('Aoi');
    expect(
      hintFor({ hasRing: false, spouse: 'Yuki', spousePoints: 20, bestName: null, bestStage: 'stranger', children: 0 }),
    ).toContain('Yuki');
    expect(
      hintFor({ hasRing: false, spouse: 'Yuki', spousePoints: 90, bestName: null, bestStage: 'stranger', children: 2 }),
    ).toContain('house');
  });

  it('ignores commands it does not own', () => {
    const h = boot();
    expect(h.module.action('cast', undefined, h.ctx)).toBe(false);
    expect(h.module.action('', undefined, h.ctx)).toBe(false);
  });
});

describe('persistence', () => {
  it('round-trips the marriage, the children, the keepsakes and the record', () => {
    const a = boot(['Aoi', 'Yuki']);
    a.module.action('talk', { name: 'Aoi' }, a.ctx);
    a.module.action('gift', { name: 'Aoi', itemId: 'flower' }, a.ctx);
    a.module.action('share', { name: 'Aoi', itemId: 'orange' }, a.ctx);
    marry(a, 'Aoi', 80, 1);
    a.module.action('child', undefined, a.ctx);
    a.inventory.add('keepsake', 1);
    a.module.action('keep', { itemId: 'keepsake' }, a.ctx);
    a.module.action('select', { name: 'Aoi' }, a.ctx);
    const saved = a.module.serialize();

    const b = boot(['Aoi', 'Yuki']);
    b.setDay(2);
    b.module.load(saved);
    b.module.init(b.ctx);
    const view = b.view();
    expect(view.spouse).toBe('Aoi');
    expect(view.daysTogether).toBe(1);
    expect(view.keepsakes).toBe(1);
    expect(view.children).toHaveLength(1);
    expect(view.children[0]!.name).toBe(a.view().children[0]!.name);
    expect(view.children[0]!.stageWord).toBe('Infant');
    expect(view.rows.find((row) => row.selected)?.name).toBe('Aoi');
    expect(JSON.parse(JSON.stringify(b.module.serialize()))).toEqual(JSON.parse(JSON.stringify(saved)));
  });

  it('carries an engagement across a save and marries on the next morning', () => {
    const a = boot(['Aoi']);
    a.friendship.gift('Aoi', 'tea', 70);
    a.inventory.add('ring', 1);
    a.module.action('propose', { name: 'Aoi' }, a.ctx);
    const saved = a.module.serialize();
    expect(saved.engagedTo).toBe('Aoi');

    const b = boot(['Aoi']);
    b.module.load(saved);
    b.module.init(b.ctx);
    expect(b.view().engagedTo).toBe('Aoi');
    expect(b.view().spouse).toBeNull();
    // Still the same day: the wedding has not come yet.
    b.module.update(0, b.ctx);
    expect(b.view().spouse).toBeNull();
    b.setDay(2);
    b.module.update(0, b.ctx);
    expect(b.view().spouse).toBe('Aoi');
    expect(b.view().engagedTo).toBeNull();
  });

  it('loads an older save that predates engagement, meals and keepsakes', () => {
    const module = new FamilySystem();
    module.load({
      v: 1,
      open: false,
      spouse: '  Yuki ',
      children: [
        { name: 'Nila', birthDay: 2, affection: 3, seen: 1 },
        { name: '   ' },
        { nope: true },
      ],
      affinity: { Yuki: { talks: 4, gifts: 1, lastTalkDay: 6 }, bad: 'nope' },
    });
    const world = { day: 4, time: 0.5 };
    const ctx = {
      friendship: new FriendshipSystem(),
      inventory: new InventorySystem(),
      rng: new Rng(7),
      benchPosition: at(2, 0, 3),
      villagers: () => [],
      addInteractable: () => undefined,
      removeInteractable: () => undefined,
      toast: () => undefined,
      refreshUi: () => undefined,
      clock: () => ({ timeOfDay: world.time, day: world.day, season: 'spring' }),
    } as unknown as GameplayContext;
    module.init(ctx);
    const view = module.ui() as FamilyUiState;
    expect(view.spouse).toBe('Yuki');
    expect(view.children).toHaveLength(1);
    // The old save never recorded a wedding day, so the house counts from its start.
    expect(view.daysTogether).toBe(4);
    expect(view.keepsakes).toBe(0);
    expect(view.engagedTo).toBeNull();
    expect(module.serialize().affinity.Yuki).toEqual({
      talks: 4,
      gifts: 1,
      meals: 0,
      lastTalkDay: 6,
      lastGiftDay: 0,
      lastMealDay: 0,
    });
  });

  it('survives an empty or malformed save without trusting its shape', () => {
    const module = new FamilySystem();
    for (const junk of [undefined, null, 0, 'nope', [], {}, { spouse: 42, children: 'x', affinity: 7 }]) {
      module.load(junk);
      const view = module.ui() as FamilyUiState;
      expect(view.spouse).toBeNull();
      expect(view.children).toEqual([]);
      expect(view.open).toBe(false);
      expect(view.rows).toEqual([]);
      expect(view.actions).toEqual([]);
      expect(view.keepsakes).toBe(0);
    }

    module.load({
      v: 2,
      spouse: 'Aoi',
      engagedTo: 'Aoi',
      weddingDay: -4,
      engagedDay: 3,
      keepsakes: -9,
      children: [],
      affinity: [],
      selected: 17,
      lastHouseholdDay: 'soon',
    });
    const view = module.ui() as FamilyUiState;
    expect(view.spouse).toBe('Aoi');
    // A stale engagement beside a marriage is dropped: one promise at a time.
    expect(view.engagedTo).toBeNull();
    expect(view.keepsakes).toBe(0);
    // A junk wedding day falls back to the start of the save, not before it.
    expect(view.daysTogether).toBe(1);
    expect(view.rows.find((row) => row.selected)?.name).toBe('Aoi');

    module.load({ spouse: 'Aoi', children: Array.from({ length: 20 }, (_, index) => ({ name: `Child ${index}` })) });
    expect((module.ui() as FamilyUiState).children).toHaveLength(8);

    module.load({ engagedTo: 'Aoi', engagedDay: 5, spouse: null });
    expect(module.serialize().engagedTo).toBe('Aoi');
    expect(module.serialize().engagedDay).toBe(5);
  });
});
