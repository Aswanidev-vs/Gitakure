// Cosy village festivals tied to the season and calendar day. A festival is
// active for one day every week and grants a small coin gift when it begins.

export interface Festival {
  id: string;
  name: string;
  description: string;
  reward: number;
}

const BY_SEASON: Record<string, Festival> = {
  spring: { id: 'blossom', name: 'Blossom Viewing', description: 'The village gathers beneath the sakura. Petals drift on the breeze.', reward: 20 },
  summer: { id: 'lantern', name: 'Lantern Night', description: 'Paper lanterns glow along the river all evening.', reward: 25 },
  monsoon: { id: 'rain-song', name: 'Rain Song', description: 'Neighbours share tea while the rain taps on the eaves.', reward: 22 },
  autumn: { id: 'harvest', name: 'Harvest Moon', description: 'The first fruits of the terraces are shared with everyone.', reward: 30 },
  winter: { id: 'quiet', name: 'Quiet Lanterns', description: 'A gentle festival of warm lights and quiet conversations.', reward: 28 },
};

export class FestivalSystem {
  private lastKey = '';

  /** A festival is held every seventh day, keyed by season + week. */
  current(season: string, day: number): Festival | null {
    if (day % 7 !== 3) return null;
    return BY_SEASON[season] ?? null;
  }

  /** Returns a festival only the first time it is observed for a given day. */
  begin(season: string, day: number): Festival | null {
    const festival = this.current(season, day);
    const key = `${season}:${day}`;
    if (!festival || key === this.lastKey) return null;
    this.lastKey = key;
    return festival;
  }

  serialize(): string {
    return this.lastKey;
  }

  load(saved: string | undefined): void {
    this.lastKey = saved ?? '';
  }
}
