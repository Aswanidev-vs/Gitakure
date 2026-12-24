<script setup lang="ts">
import { computed, ref } from 'vue';
import GithubModal from './GithubModal.vue';
import { useDialogFocus } from '@/composables/useDialogFocus';

const props = defineProps<{ hasSave: boolean; busy?: boolean }>();
const emit = defineEmits<{ continue: []; newJourney: []; settings: []; github: [] }>();

const saveStatus = computed(() =>
  props.busy ? 'Preparing the valley…' : props.hasSave ? 'Save found on this device' : 'No save on this device yet',
);

const showGithub = ref(false);
const showAbout = ref(false);
const aboutDialog = ref<HTMLElement | null>(null);
useDialogFocus(aboutDialog, () => showAbout.value);
</script>

<template>
  <div class="main-menu-overlay">
    <!-- The indigo field: one opaque leaf of cloth, hemmed on the seam where
         the world begins. -->
    <div class="menu-field">
      <div class="brand-block">
        <svg class="brand-mark" viewBox="0 0 176 64" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <!-- low sun -->
          <circle class="mark-sun" cx="126" cy="22" r="11" />
          <!-- ridge -->
          <path class="mark-ridge" d="M6 52 L40 18 L64 40 L88 20 L116 52 Z" />
          <!-- line work -->
          <g class="mark-line">
            <path d="M40 18 L47 27 L56 24" />
            <path d="M6 52 L40 18 L64 40 L88 20 L116 52" />
            <path d="M0 53 Q28 44 54 52 Q82 44 110 52 Q140 44 176 52" />
          </g>
        </svg>

        <h1 class="wordmark">Gitakure</h1>
        <p class="tagline">A quiet little world where every river, every breeze, every village, and every journey becomes part of its own gentle melody.</p>
      </div>

      <nav class="menu-nav" aria-label="Main menu">
        <button
          v-if="hasSave"
          class="menu-row is-current"
          type="button"
          :disabled="busy"
          aria-current="true"
          @click="emit('continue')"
        >
          Continue
        </button>

        <button
          :class="['menu-row', { 'is-current': !hasSave }]"
          type="button"
          :disabled="busy"
          :aria-current="!hasSave ? 'true' : undefined"
          @click="emit('newJourney')"
        >
          Begin
        </button>

        <button class="menu-row" type="button" @click="emit('settings')">
          Settings
        </button>

        <button class="menu-row" type="button" @click="showGithub = true">
          Winter memories
        </button>

        <button class="menu-row" type="button" @click="showAbout = true">
          About
        </button>
      </nav>

      <div class="menu-footer">
        <span class="version-label">v3.0.0</span>
        <span class="save-status">{{ saveStatus }}</span>
      </div>
    </div>

    <GithubModal :open="showGithub" @close="showGithub = false" @connected="emit('github')" />

    <div v-if="showAbout" class="about-backdrop" @click.self="showAbout = false">
      <div ref="aboutDialog" class="about-modal" role="dialog" aria-modal="true" aria-labelledby="about-title" tabindex="-1">
        <header class="modal-header">
          <h2 id="about-title" class="modal-title">About Gitakure</h2>
          <button class="modal-close" type="button" @click="showAbout = false">Close</button>
        </header>
        <p class="modal-body">
          A quiet countryside blending Japanese and Kerala aesthetics. Step away from a busy screen for a while:
          wander the village, sit on the bench, watch the river in the evening, or spend an hour with your companion cat.
        </p>
        <p class="modal-body">
          Built programmatically with Three.js, Vue 3, Pinia and Dexie. Nature models by Quaternius (CC0).
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.main-menu-overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  pointer-events: none; /* the world stays clickable to the right of the field */
  user-select: none;
  font-family: var(--font-body);
  color: var(--n-50);
}

/* A vignette, not a slab: deep indigo behind the wordmark and the rows, thinning
   to nothing on the right so the world runs under the cloth's edge. */
.menu-field {
  position: relative;
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  width: 460px;
  max-width: 100%;
  height: 100%;
  padding: 40px 32px 24px 40px;
  background: linear-gradient(
    to right,
    rgba(22, 17, 12, 0.92) 0%,
    rgba(22, 17, 12, 0.88) 68%,
    rgba(26, 20, 14, 0.68) 80%,
    rgba(26, 20, 14, 0.32) 91%,
    rgba(26, 20, 14, 0) 100%
  );
}

/* Brand */
.brand-block {
  margin-bottom: 32px;
}

.brand-mark {
  width: 140px;
  height: 52px;
  margin-bottom: 8px;
}

.mark-sun {
  fill: var(--gk-hem);
}

.mark-ridge {
  fill: var(--accent-secondary);
}

.mark-line {
  fill: none;
  stroke: var(--n-50);
  stroke-width: 2.4;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.wordmark {
  margin: 8px 0 0;
  font-family: var(--font-display);
  font-size: clamp(36px, 3.6vw, 44px);
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: 0.01em;
  color: var(--n-50);
}

.tagline {
  margin: 12px 0 0;
  max-width: 36ch;
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 400;
  line-height: 1.45;
  color: var(--n-200);
}

/* Menu rows, not pills */
.menu-nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: auto 0;
  padding: 16px 0;
}

.menu-row {
  position: relative;
  display: flex;
  align-items: center;
  width: 100%;
  max-width: 320px;
  min-height: 44px;
  padding: 10px 14px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 16px;
  font-weight: 500;
  line-height: 1.3;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease);
}

.menu-row:hover {
  background: rgba(235, 176, 77, 0.14);
}

.menu-row.is-current {
  background: linear-gradient(
    90deg,
    rgba(243, 223, 184, 0.22) 0%,
    rgba(235, 176, 77, 0.12) 65%,
    rgba(235, 176, 77, 0) 100%
  );
  color: var(--n-50);
  font-weight: 600;
}

.menu-row.is-current::before {
  content: '';
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 3px;
  border-radius: 2px;
  background: var(--gk-hem);
}

.menu-row:disabled {
  color: var(--n-400);
  cursor: wait;
  background: transparent;
}

.menu-row.is-current:disabled {
  background: rgba(88, 112, 200, 0.42);
  color: var(--n-200);
}

.menu-footer {
  display: flex;
  align-items: baseline;
  gap: 12px;
  padding-top: 16px;
  /* The rule fades out with the cloth instead of ending in mid-air. */
  border-top: 1px solid transparent;
  border-image: linear-gradient(to right, rgba(92, 111, 192, 0.75), rgba(92, 111, 192, 0)) 1;
}

.version-label,
.save-status {
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-400);
}

.version-label {
  font-variant-numeric: tabular-nums;
}

/* About modal */
.about-backdrop {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 500;
  pointer-events: auto;
  background: var(--gk-scrim);
}

.about-modal {
  width: min(560px, 94vw);
  padding: 20px 24px 24px;
  border: 1px solid var(--parchment-border);
  border-radius: 12px;
  background: var(--n-800);
  color: var(--n-50);
  box-shadow: var(--gk-shadow);
}

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--n-600);
}

.modal-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--n-50);
}

.modal-close {
  min-width: 44px;
  min-height: 44px;
  padding: 0 12px;
  border: 1px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--n-200);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: border-color var(--gk-motion-state) var(--gk-ease), color var(--gk-motion-state) var(--gk-ease);
}

.modal-close:hover {
  border-color: var(--parchment-border);
  color: var(--n-50);
}

.modal-body {
  margin: 16px 0 0;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.55;
  color: var(--n-200);
  max-width: 68ch;
}

@media (max-width: 640px) {
  .menu-field {
    width: 100%;
    padding: 32px 20px 20px;
    border-right: none;
    border-bottom: 1px solid var(--parchment-border);
  }

  .menu-field::after,
  .menu-field::before {
    display: none;
  }

  .brand-mark {
    width: 112px;
    height: 42px;
  }
}
</style>
