import type { ToastTone } from '@/types/gameplay';

// One seam for the five senses an action can answer with. A gameplay verb calls
// `play` once; the engine decides which port actually produces the response.

export type FeedbackCue =
  | 'talk' | 'gather' | 'deliver' | 'rest'
  | 'bite' | 'catch' | 'splash' | 'till' | 'water' | 'pet' | 'feed';

export interface FeedbackPorts {
  sound(cue: FeedbackCue): void;
  pose(cue: FeedbackCue): void;
  ripple(x: number, z: number): void;
  text(message: string, tone: ToastTone): void;
  fx?(cue: FeedbackCue, x: number, z: number): void;
}

export class FeedbackSystem {
  constructor(private readonly ports: FeedbackPorts) {}

  play(cue: FeedbackCue, at?: { x: number; z: number }, text?: string, tone: ToastTone = 'info'): void {
    this.ports.sound(cue);
    this.ports.pose(cue);
    if (at) {
      this.ports.ripple(at.x, at.z);
      this.ports.fx?.(cue, at.x, at.z);
    }
    if (text) this.ports.text(text, tone);
  }
}
