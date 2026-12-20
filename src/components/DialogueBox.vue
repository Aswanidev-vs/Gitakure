<script setup lang="ts">
import { computed, ref } from 'vue'
import CharacterPortrait from './CharacterPortrait.vue'
import { useDialogFocus } from '@/composables/useDialogFocus'

type PortraitKind = 'traveler' | 'mika' | 'elder' | 'elderWoman' | 'child' | 'maiden' | 'farmer'

const props = defineProps<{
  open: boolean;
  speaker: string;
  text: string;
}>()

const emit = defineEmits<{ close: [] }>()
const dialogRef = ref<HTMLElement | null>(null)
useDialogFocus(dialogRef, () => props.open)

const portraitKind = computed<PortraitKind>(() => {
  const name = props.speaker.trim().toLowerCase()
  if (name === 'mika') return 'mika'
  if (name === 'hiroshi') return 'elder'
  if (name === 'yuki') return 'elderWoman'
  if (name === 'haru') return 'child'
  if (name === 'devan') return 'farmer'
  if (name === 'you' || name === 'traveler') return 'traveler'
  return 'maiden'
})
</script>

<template>
  <div v-if="open" class="dialogue-overlay" @click="emit('close')">
    <div ref="dialogRef" class="dialogue-stage" role="dialog" aria-label="Conversation" tabindex="-1">
      <div class="dialogue-frame">
        <!-- Speaker bust, sitting on the card's left behind a 1px seam -->
        <div class="speaker-portrait" aria-hidden="true">
          <CharacterPortrait :kind="portraitKind" />
        </div>

        <!-- Player seen from behind in the foreground -->
        <svg class="player-back" viewBox="0 0 200 240" aria-hidden="true">
          <path class="player-cloak" d="M8 240 C8 182 44 158 78 150 L122 150 C156 158 192 182 192 240 Z" />
          <path class="player-collar" d="M78 150 L100 186 L122 150" />
          <path class="player-neck" d="M84 142 L116 142 L116 164 L84 164 Z" />
          <ellipse class="player-head" cx="100" cy="96" rx="56" ry="62" />
          <path class="player-hair" d="M56 92 C56 44 78 28 100 28 C126 28 146 48 144 96 C138 68 122 58 100 58 C78 58 64 70 56 92 Z" />
          <ellipse class="player-ear" cx="52" cy="104" rx="8" ry="13" />
          <ellipse class="player-ear" cx="148" cy="104" rx="8" ry="13" />
        </svg>

        <!-- The cloth-white card: the one place the hem appears at display scale -->
        <div class="dialogue-box">
          <span class="speaker-name">{{ speaker }}</span>
          <p class="dialogue-text">{{ text }}</p>
          <div class="advance-cue">
            <kbd class="advance-key">E</kbd>
            <span class="advance-word">continue</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.dialogue-overlay {
  position: absolute;
  inset: 0;
  pointer-events: auto;
  z-index: 120;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding-bottom: 32px;
  cursor: pointer;
  user-select: none;
}

.dialogue-stage {
  position: relative;
  width: min(760px, 92vw);
}

.dialogue-frame {
  position: relative;
  display: flex;
  align-items: flex-end;
  min-height: 214px;
}

.speaker-portrait {
  position: relative;
  z-index: 3;
  flex: 0 0 196px;
  width: 196px;
  height: 214px;
  margin: 0 0 18px 4px;
  background: var(--n-800);
  border: 1px solid var(--parchment-border);
  border-right: none;
  border-bottom: none;
  border-radius: 6px 0 0 0;
  overflow: hidden;
}

.player-back {
  position: absolute;
  right: -14px;
  bottom: -6px;
  width: 150px;
  height: 180px;
  z-index: 1;
  pointer-events: none;
}

.player-cloak {
  fill: var(--n-950);
}

.player-collar {
  fill: var(--n-800);
}

.player-neck,
.player-ear {
  fill: var(--n-950);
}

.player-head,
.player-hair {
  fill: var(--n-950);
}

.dialogue-box {
  position: relative;
  z-index: 2;
  flex: 1;
  min-height: 112px;
  margin: 0 92px 18px 0;
  padding: 16px 24px 24px 40px;
  background: var(--parchment);
  border: 1px solid var(--parchment-border);
  border-bottom: 3px solid var(--gk-hem);
  border-radius: 6px;
  box-shadow: var(--gk-shadow);
  font-family: var(--font-body);
  color: var(--ink);
}

/* 1px laterite rule directly above the brass hem */
.dialogue-box::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 1px;
  background: var(--gk-hem-under);
}

.speaker-name {
  display: inline-block;
  margin-bottom: 6px;
  color: #b8452c;
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
}

.dialogue-text {
  margin: 0;
  max-width: 60ch;
  font-family: var(--font-body);
  font-size: 16px;
  font-weight: 400;
  line-height: 1.6;
  color: var(--ink);
}

/* Static cue: a keycap and a word. It never moves. */
.advance-cue {
  position: absolute;
  right: 20px;
  bottom: 16px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.advance-key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 3px;
  background: var(--n-600);
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 11px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.advance-word {
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  color: var(--ink);
}

@media (max-width: 640px) {
  .speaker-portrait { flex-basis: 128px; width: 128px; height: 150px; }
  .dialogue-box { margin: 0 58px 12px 0; padding: 12px 16px 20px 28px; }
  .player-back { width: 104px; height: 130px; }
  .dialogue-text { font-size: 15px; }
  .advance-cue { right: 14px; bottom: 12px; }
}
</style>
