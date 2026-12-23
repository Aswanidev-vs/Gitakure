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
        <!-- Speaker portrait medallion, softly framed in brass -->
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

        <!-- Warm parchment card with ink text and a soft brass hem -->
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
  padding: 0 16px calc(28px + env(safe-area-inset-bottom, 0px));
  background: radial-gradient(
    ellipse at 50% 100%,
    rgba(18, 11, 7, 0.42) 0%,
    rgba(18, 11, 7, 0.16) 46%,
    rgba(18, 11, 7, 0) 74%
  );
  cursor: pointer;
  user-select: none;
}

.dialogue-stage {
  position: relative;
  width: min(780px, 94vw);
}

.dialogue-frame {
  position: relative;
  display: flex;
  align-items: flex-end;
  min-height: 200px;
}

.speaker-portrait {
  position: relative;
  z-index: 3;
  flex: 0 0 172px;
  width: 172px;
  height: 192px;
  margin: 0 0 20px 0;
  border: 2px solid rgba(246, 207, 125, 0.88);
  border-radius: 20px;
  overflow: hidden;
  background: #4a3325;
  box-shadow: 0 14px 30px rgba(12, 8, 5, 0.45), 0 0 0 1px rgba(46, 29, 18, 0.55);
}

.player-back {
  position: absolute;
  right: -8px;
  bottom: 0;
  z-index: 1;
  width: 132px;
  height: 158px;
  opacity: 0.94;
  pointer-events: none;
  filter: drop-shadow(0 8px 14px rgba(10, 7, 4, 0.3));
}

.player-cloak {
  fill: #2b1d14;
}

.player-collar {
  fill: #3b2a1e;
}

.player-neck,
.player-ear {
  fill: #241811;
}

.player-head,
.player-hair {
  fill: #221610;
}

.dialogue-box {
  position: relative;
  z-index: 2;
  flex: 1;
  min-height: 118px;
  margin: 0 70px 16px -12px;
  padding: 18px 26px 36px 34px;
  background: radial-gradient(120% 150% at 12% 0%, #fff7e4 0%, #f7e6c2 48%, #ecd3a6 100%);
  border: 1px solid rgba(255, 234, 196, 0.78);
  border-bottom: 3px solid var(--gk-hem);
  border-radius: 20px;
  box-shadow: 0 16px 38px rgba(12, 8, 5, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.45);
  font-family: var(--font-body);
  color: #2f2218;
}

.speaker-name {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
  color: #9a3f29;
  font-family: var(--font-display);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.25;
}

.speaker-name::before {
  content: '';
  width: 7px;
  height: 7px;
  flex: none;
  border-radius: 50%;
  background: var(--gk-hem);
  box-shadow: 0 0 0 2px rgba(242, 178, 60, 0.22);
}

.dialogue-text {
  margin: 0;
  max-width: 60ch;
  font-family: var(--font-body);
  font-size: 16px;
  font-weight: 400;
  line-height: 1.65;
  color: #33261c;
}

/* Static cue: a warm key bead and a word. It never moves. */
.advance-cue {
  position: absolute;
  right: 20px;
  bottom: 13px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.advance-key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 7px;
  background: linear-gradient(180deg, #4a3526 0%, #33241a 100%);
  color: #fff3dc;
  font-family: var(--font-body);
  font-size: 11px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1;
  box-shadow: inset 0 1px 0 rgba(255, 240, 214, 0.18), 0 1px 2px rgba(40, 24, 14, 0.25);
}

.advance-word {
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  color: #7a5c44;
}

@media (max-width: 640px) {
  .dialogue-overlay {
    padding: 0 10px calc(16px + env(safe-area-inset-bottom, 0px));
  }

  .dialogue-frame {
    min-height: 150px;
  }

  .speaker-portrait {
    flex-basis: 104px;
    width: 104px;
    height: 124px;
    margin-bottom: 14px;
    border-radius: 16px;
  }

  .dialogue-box {
    min-height: 92px;
    margin: 0 34px 10px -10px;
    padding: 13px 16px 34px 24px;
    border-radius: 16px;
  }

  .speaker-name {
    margin-bottom: 4px;
    font-size: 16px;
  }

  .dialogue-text {
    font-size: 14.5px;
    line-height: 1.55;
  }

  .player-back {
    right: -4px;
    bottom: -2px;
    width: 86px;
    height: 108px;
    opacity: 0.86;
  }

  .advance-cue {
    right: 14px;
    bottom: 10px;
  }
}
</style>
