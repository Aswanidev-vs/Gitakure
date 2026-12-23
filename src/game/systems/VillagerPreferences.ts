// Who likes what. Pure table lookups kept out of FriendshipSystem so the gift
// handler stays synchronous and save files remain deterministic.
//
// Every item id below is one of FriendshipSystem's six giftable ids
// (flower, orange, mushroom, tea, wood, stone) — anything else can never reach
// the player's hands as a gift.

export type GiftReaction = 'loved' | 'liked' | 'neutral' | 'disliked';

interface PreferenceTable {
  readonly loved: readonly string[];
  readonly liked: readonly string[];
  readonly disliked: readonly string[];
}

// Table notes, from npc.md:
// - Hiroshi (elder) sits over tea with his walking stick; sweet orchard fruit
//   reads as a child's treat to him.
// - Yuki (grandmother) keeps the tea house and forages mushrooms for her pot;
//   river pebbles are dirt in her kitchen.
// - Haru (child) wants sweet citrus; tea is a bitter grown-up drink.
// - Aoi (maiden) tends the flower garden; a plain stone crushes blossoms.
// - Devan (farmer) wants timber for tool handles and fence stakes; flowers are
//   weeds in his rows.
const ENTRIES: ReadonlyArray<{ name: string; table: PreferenceTable }> = [
  { name: 'Hiroshi', table: { loved: ['tea'], liked: ['wood', 'flower', 'mushroom'], disliked: ['orange'] } },
  { name: 'Yuki', table: { loved: ['mushroom'], liked: ['tea', 'flower', 'orange'], disliked: ['stone'] } },
  { name: 'Haru', table: { loved: ['orange'], liked: ['flower', 'mushroom', 'stone'], disliked: ['tea'] } },
  { name: 'Aoi', table: { loved: ['flower'], liked: ['tea', 'orange', 'mushroom'], disliked: ['stone'] } },
  { name: 'Devan', table: { loved: ['wood'], liked: ['stone', 'tea', 'mushroom'], disliked: ['flower'] } },
];

export const VILLAGER_NAMES: readonly string[] = ENTRIES.map((entry) => entry.name);

// A Map rather than an object literal: names arrive sliced out of interaction
// ids, so a name like 'constructor' would hit a prototype member on a plain object.
const TABLES = new Map(ENTRIES.map((entry) => [entry.name.toLowerCase(), entry.table]));

const POINTS: Record<GiftReaction, number> = { loved: 3, liked: 2, neutral: 1, disliked: 0 };

/** Reaction of `villager` to `itemId`. Unknown villager or item -> 'neutral'. */
export function reactionFor(villager: string, itemId: string): GiftReaction {
  const table = TABLES.get(villager.toLowerCase());
  if (!table || !itemId) return 'neutral';
  if (table.loved.includes(itemId)) return 'loved';
  if (table.liked.includes(itemId)) return 'liked';
  if (table.disliked.includes(itemId)) return 'disliked';
  return 'neutral';
}

/** Friendship points for that gift: loved 3, liked 2, neutral 1, disliked 0. */
export function friendshipPoints(villager: string, itemId: string): number {
  return POINTS[reactionFor(villager, itemId)];
}

const RANK: Record<GiftReaction, number> = { loved: 3, liked: 2, neutral: 1, disliked: 0 };

/**
 * Pick the item in `itemIds` this villager would most appreciate, preserving
 * bag order on ties. Returns `null` when the list is empty.
 */
export function pickBestGiftFor(villager: string, itemIds: readonly string[]): string | null {
  if (itemIds.length === 0) return null;
  let best: string = itemIds[0]!;
  let bestRank = RANK[reactionFor(villager, best)];
  for (let i = 1; i < itemIds.length; i++) {
    const id = itemIds[i]!;
    const rank = RANK[reactionFor(villager, id)];
    if (rank > bestRank) {
      bestRank = rank;
      best = id;
    }
  }
  return best;
}
