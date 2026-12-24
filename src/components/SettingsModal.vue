<script setup lang="ts">
import { ref, reactive, watch } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import { useDialogFocus } from '@/composables/useDialogFocus';
import { plainSettings, type GameSettings, type GraphicsQuality } from '@/types';

const props = defineProps<{ settings: GameSettings; open: boolean }>();
const emit = defineEmits<{ close: []; change: [settings: GameSettings]; characterModel: [model: 'female' | 'male']; returnToMenu: [] }>();

const dialogRef = ref<HTMLElement | null>(null);
useDialogFocus(dialogRef, () => props.open);

const activeTab = ref<'graphics' | 'audio' | 'controls' | 'accessibility' | 'github'>('graphics');

const draft = reactive<GameSettings>(plainSettings(props.settings));
const selectedCharacterModel = ref<'female' | 'male'>('female');

watch(
  () => props.open,
  (open) => {
    if (open) {
      Object.assign(draft, plainSettings(props.settings));
      selectedCharacterModel.value = props.settings.characterModel ?? 'female';
    }
  },
);

function setQuality(q: GraphicsQuality) {
  draft.graphics.quality = q;
  draft.graphics.shadows = q !== 'low';
}

function setCharacter(model: 'female' | 'male') {
  selectedCharacterModel.value = model;
  draft.characterModel = model;
  emit('characterModel', model);
  gameBridge.emit({ type: 'setCharacterModel', model });
}

function resetDefaults() {
  setQuality('medium');
  draft.camera.mode = 'thirdPerson';
  draft.camera.followDistance = 5;
  draft.camera.fov = 50;
  draft.characterModel = 'female';
  draft.audio.master = 0.8;
  draft.audio.ambience = 0.7;
  draft.audio.sfx = 0.8;
  draft.audio.music = false;
  draft.reducedMotion = false;
  draft.showTime = true;
  draft.showWeather = true;
  draft.showFps = false;
  draft.calmMode = false;
}

function apply() {
  gameBridge.emit({ type: 'setQuality', settings: draft.graphics });
  gameBridge.emit({ type: 'setAudio', settings: draft.audio });
  gameBridge.emit({ type: 'setCameraMode', mode: draft.camera.mode });
  gameBridge.emit({ type: 'setFollowDistance', distance: draft.camera.followDistance });
  gameBridge.emit({ type: 'setFov', fov: draft.camera.fov });
  gameBridge.emit({ type: 'setReducedMotion', value: draft.reducedMotion });
  gameBridge.emit({ type: 'setCalmMode', value: draft.calmMode });
  emit('change', plainSettings(draft));
  emit('close');
}
</script>

<template>
  <div v-if="open" class="settings-backdrop" @click.self="emit('close')">
    <div ref="dialogRef" class="settings-leaf" role="dialog" aria-modal="true" aria-label="Settings" tabindex="-1">
      <header class="settings-header">
        <h2 class="settings-title">Settings</h2>
        <button class="text-close" type="button" @click="emit('close')">Close</button>
      </header>

      <div class="settings-body">
        <nav class="settings-rail" aria-label="Settings categories">
          <button
            :class="['rail-row', { 'is-active': activeTab === 'graphics' }]"
            type="button"
            :aria-current="activeTab === 'graphics' ? 'true' : undefined"
            @click="activeTab = 'graphics'"
          >
            Graphics
          </button>

          <button
            :class="['rail-row', { 'is-active': activeTab === 'audio' }]"
            type="button"
            :aria-current="activeTab === 'audio' ? 'true' : undefined"
            @click="activeTab = 'audio'"
          >
            Audio
          </button>

          <button
            :class="['rail-row', { 'is-active': activeTab === 'controls' }]"
            type="button"
            :aria-current="activeTab === 'controls' ? 'true' : undefined"
            @click="activeTab = 'controls'"
          >
            Controls
          </button>

          <button
            :class="['rail-row', { 'is-active': activeTab === 'accessibility' }]"
            type="button"
            :aria-current="activeTab === 'accessibility' ? 'true' : undefined"
            @click="activeTab = 'accessibility'"
          >
            Gameplay
          </button>

          <button
            :class="['rail-row', { 'is-active': activeTab === 'github' }]"
            type="button"
            :aria-current="activeTab === 'github' ? 'true' : undefined"
            @click="activeTab = 'github'"
          >
            GitHub
          </button>
        </nav>

        <!-- The right column holds controls, not cards. -->
        <div class="settings-panel">
          <template v-if="activeTab === 'graphics'">
            <div class="control-row">
              <span class="row-label">Graphics quality</span>
              <div class="choices" role="group" aria-label="Graphics quality">
                <button
                  :class="['choice', { 'is-active': draft.graphics.quality === 'low' }]"
                  type="button"
                  :aria-pressed="draft.graphics.quality === 'low'"
                  @click="setQuality('low')"
                >
                  Low
                </button>
                <button
                  :class="['choice', { 'is-active': draft.graphics.quality === 'medium' }]"
                  type="button"
                  :aria-pressed="draft.graphics.quality === 'medium'"
                  @click="setQuality('medium')"
                >
                  Medium
                </button>
                <button
                  :class="['choice', { 'is-active': draft.graphics.quality === 'high' }]"
                  type="button"
                  :aria-pressed="draft.graphics.quality === 'high'"
                  @click="setQuality('high')"
                >
                  High
                </button>
              </div>
            </div>

            <div class="control-row">
              <span class="row-label">Character model</span>
              <div class="choices" role="group" aria-label="Character model">
                <button
                  :class="['choice', { 'is-active': selectedCharacterModel === 'female' }]"
                  type="button"
                  :aria-pressed="selectedCharacterModel === 'female'"
                  @click="setCharacter('female')"
                >
                  Mika
                </button>
                <button
                  :class="['choice', { 'is-active': selectedCharacterModel === 'male' }]"
                  type="button"
                  :aria-pressed="selectedCharacterModel === 'male'"
                  @click="setCharacter('male')"
                >
                  Traveler
                </button>
              </div>
            </div>

            <div class="control-row">
              <span class="row-label">Shadow quality</span>
              <div class="choices" role="group" aria-label="Shadow quality">
                <button
                  :class="['choice', { 'is-active': !draft.graphics.shadows }]"
                  type="button"
                  :aria-pressed="!draft.graphics.shadows"
                  @click="draft.graphics.shadows = false"
                >
                  Off
                </button>
                <button
                  :class="['choice', { 'is-active': draft.graphics.shadows }]"
                  type="button"
                  :aria-pressed="draft.graphics.shadows"
                  @click="draft.graphics.shadows = true"
                >
                  High
                </button>
              </div>
            </div>
          </template>

          <template v-else-if="activeTab === 'audio'">
            <div class="control-row">
              <span class="row-label">Master volume</span>
              <div class="slider-wrap">
                <input
                  v-model.number="draft.audio.master"
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  class="thread-slider"
                  aria-label="Master volume"
                />
                <span class="slider-val">{{ Math.round(draft.audio.master * 100) }}%</span>
              </div>
            </div>

            <div class="control-row">
              <span class="row-label">Ambience (wind and river)</span>
              <div class="slider-wrap">
                <input
                  v-model.number="draft.audio.ambience"
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  class="thread-slider"
                  aria-label="Ambience"
                />
                <span class="slider-val">{{ Math.round(draft.audio.ambience * 100) }}%</span>
              </div>
            </div>

            <div class="control-row">
              <span class="row-label">Sound effects (steps and fire)</span>
              <div class="slider-wrap">
                <input
                  v-model.number="draft.audio.sfx"
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  class="thread-slider"
                  aria-label="Sound effects"
                />
                <span class="slider-val">{{ Math.round(draft.audio.sfx * 100) }}%</span>
              </div>
            </div>

            <div class="control-row">
              <span class="row-label">Music</span>
              <label class="switch">
                <input v-model="draft.audio.music" type="checkbox" aria-label="Music" />
                <span class="switch-track" aria-hidden="true"><span class="switch-knob"></span></span>
                <span class="switch-word">{{ draft.audio.music ? 'On' : 'Off' }}</span>
              </label>
            </div>
          </template>

          <template v-else-if="activeTab === 'controls'">
            <div class="control-row">
              <span class="row-label">Camera perspective</span>
              <div class="choices" role="group" aria-label="Camera perspective">
                <button
                  :class="['choice', { 'is-active': draft.camera.mode === 'thirdPerson' }]"
                  type="button"
                  :aria-pressed="draft.camera.mode === 'thirdPerson'"
                  @click="draft.camera.mode = 'thirdPerson'"
                >
                  Third-person
                </button>
                <button
                  :class="['choice', { 'is-active': draft.camera.mode === 'firstPerson' }]"
                  type="button"
                  :aria-pressed="draft.camera.mode === 'firstPerson'"
                  @click="draft.camera.mode = 'firstPerson'"
                >
                  First-person
                </button>
              </div>
            </div>

            <div class="control-row">
              <span class="row-label">Camera distance</span>
              <div class="slider-wrap">
                <input
                  v-model.number="draft.camera.followDistance"
                  type="range"
                  min="3"
                  max="14"
                  step="0.5"
                  class="thread-slider"
                  aria-label="Camera distance"
                />
                <span class="slider-val">{{ draft.camera.followDistance }} m</span>
              </div>
            </div>

            <div class="control-row">
              <span class="row-label">Field of view</span>
              <div class="slider-wrap">
                <input
                  v-model.number="draft.camera.fov"
                  type="range"
                  min="40"
                  max="70"
                  step="1"
                  class="thread-slider"
                  aria-label="Field of view"
                />
                <span class="slider-val">{{ draft.camera.fov }}°</span>
              </div>
            </div>

            <section class="guide" aria-label="Keyboard shortcuts">
              <h3 class="guide-title">Keyboard shortcuts</h3>
              <ul class="guide-list">
                <li><kbd>W A S D</kbd> Walk, <kbd>Shift</kbd> to run</li>
                <li><kbd>Space</kbd> Jump</li>
                <li><kbd>E</kbd> or <kbd>F</kbd> Interact, talk, sit</li>
                <li><kbd>G</kbd> Give a gift to a villager</li>
                <li><kbd>Tab</kbd> or <kbd>I</kbd> Open the bag</li>
                <li><kbd>J</kbd> Field notes</li>
                <li><kbd>M</kbd> Valley map</li>
                <li><kbd>V</kbd> Switch camera view</li>
                <li><kbd>P</kbd> Pause</li>
                <li><kbd>Esc</kbd> Open settings</li>
                <li><kbd>Mouse</kbd> Drag to look around</li>
                <li><kbd>Touch</kbd> On-screen stick and actions</li>
              </ul>
            </section>
          </template>

          <template v-else-if="activeTab === 'accessibility'">
            <div class="control-row">
              <span class="row-label">Reduced motion</span>
              <label class="switch">
                <input v-model="draft.reducedMotion" type="checkbox" aria-label="Reduced motion" />
                <span class="switch-track" aria-hidden="true"><span class="switch-knob"></span></span>
                <span class="switch-word">{{ draft.reducedMotion ? 'On' : 'Off' }}</span>
              </label>
            </div>
            <div class="control-row">
              <span class="row-label">Always show time of day</span>
              <label class="switch">
                <input v-model="draft.showTime" type="checkbox" aria-label="Always show time of day" />
                <span class="switch-track" aria-hidden="true"><span class="switch-knob"></span></span>
                <span class="switch-word">{{ draft.showTime ? 'On' : 'Off' }}</span>
              </label>
            </div>
            <div class="control-row">
              <span class="row-label">Show weather</span>
              <label class="switch">
                <input v-model="draft.showWeather" type="checkbox" aria-label="Show weather" />
                <span class="switch-track" aria-hidden="true"><span class="switch-knob"></span></span>
                <span class="switch-word">{{ draft.showWeather ? 'On' : 'Off' }}</span>
              </label>
            </div>
            <div class="control-row">
              <span class="row-label">Show FPS counter</span>
              <label class="switch">
                <input v-model="draft.showFps" type="checkbox" aria-label="Show FPS counter" />
                <span class="switch-track" aria-hidden="true"><span class="switch-knob"></span></span>
                <span class="switch-word">{{ draft.showFps ? 'On' : 'Off' }}</span>
              </label>
            </div>
            <div class="control-row">
              <span class="row-label">Calm Mode (removes hostile threats)</span>
              <label class="switch">
                <input v-model="draft.calmMode" type="checkbox" aria-label="Calm Mode" />
                <span class="switch-track" aria-hidden="true"><span class="switch-knob"></span></span>
                <span class="switch-word">{{ draft.calmMode ? 'On' : 'Off' }}</span>
              </label>
            </div>
          </template>

          <template v-else>
            <h3 class="section-title">GitHub keepsakes</h3>
            <p class="section-body">
              Gitakure reads your public GitHub history and lets quiet keepsakes appear around the village:
              lanterns, saplings and small stone markers. Nothing here asks you to compete or to keep a streak.
            </p>
            <p class="section-meta">Public data only. No token leaves this device.</p>
          </template>
        </div>
      </div>

      <footer class="settings-footer">
        <button class="quiet-text" type="button" @click="emit('returnToMenu')">Return to menu</button>
        <div class="footer-actions">
          <button class="quiet-btn" type="button" @click="resetDefaults">Reset to defaults</button>
          <button class="primary-btn" type="button" @click="apply">Apply</button>
        </div>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.settings-backdrop {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 450;
  background: var(--gk-scrim);
  font-family: var(--font-body);
  user-select: none;
}

/* The Leaf at modal scale */
.settings-leaf {
  display: flex;
  flex-direction: column;
  width: min(720px, 94vw);
  max-height: min(88vh, 720px);
  border: 1px solid var(--parchment-border);
  border-radius: 12px;
  background: var(--n-800);
  color: var(--n-50);
  box-shadow: var(--gk-shadow);
  animation: leaf-in var(--gk-motion-modal) var(--gk-ease);
}

@keyframes leaf-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }
}

.settings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px 12px;
  border-bottom: 1px solid var(--n-600);
}

.settings-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.2;
  color: var(--n-50);
}

.text-close {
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

.text-close:hover {
  border-color: var(--parchment-border);
  color: var(--n-50);
}

.settings-body {
  display: grid;
  grid-template-columns: 176px minmax(0, 1fr);
  flex: 1;
  min-height: 0;
}

/* Left rail: section rows, the brass thread on the active one */
.settings-rail {
  display: flex;
  flex-direction: column;
  padding: 8px;
  /* One step darker than the panel: the rail reads as its own strip, not a
     seam drawn on a flat sheet. */
  background: var(--n-950);
  border-right: 1px solid var(--n-600);
}

.rail-row {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 44px;
  padding: 0 12px;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--n-100);
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease), color var(--gk-motion-state) var(--gk-ease);
}

.rail-row:hover,
.rail-row.is-active {
  background: var(--n-600);
  color: var(--n-50);
}

.rail-row.is-active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 8px;
  bottom: 8px;
  width: 3px;
  border-radius: 2px;
  background: var(--gk-hem);
}

.settings-panel {
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px 20px 16px;
}

.control-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 52px;
  padding: 4px 0;
}

.control-row + .control-row {
  border-top: 1px solid var(--n-600);
}

.row-label {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.45;
  color: var(--n-50);
}

/* Choice rows, not pill groups */
.choices {
  display: flex;
  gap: 4px;
}

.choice {
  position: relative;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--parchment-border);
  border-radius: 4px;
  background: transparent;
  color: var(--n-200);
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease), color var(--gk-motion-state) var(--gk-ease);
}

.choice:hover {
  background: var(--n-600);
  color: var(--n-50);
}

.choice.is-active {
  border-color: var(--n-600);
  background: var(--n-600);
  color: var(--n-50);
}

.choice.is-active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 2px;
  background: var(--gk-hem);
}

/* Slider: a 4px thread with a 14px brass knob inside a 2px indigo ring */
.slider-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}

.thread-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 168px;
  height: 24px;
  margin: 0;
  background: transparent;
  accent-color: var(--gk-accent);
  cursor: pointer;
}

.thread-slider::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 2px;
  background: var(--n-600);
}

.thread-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  margin-top: -5px;
  border: 2px solid var(--n-800);
  border-radius: 3px;
  background: var(--accent-primary);
}

.thread-slider::-moz-range-track {
  height: 4px;
  border-radius: 2px;
  background: var(--n-600);
}

.thread-slider::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border: 2px solid var(--n-800);
  border-radius: 3px;
  background: var(--accent-primary);
}

.slider-val {
  min-width: 48px;
  font-size: 13px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  color: var(--n-50);
  text-align: right;
}

/* Switch: 44x24 track, a square knob, and the word beside it */
.switch {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  cursor: pointer;
}

.switch input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}

.switch-track {
  position: relative;
  display: block;
  width: 44px;
  height: 24px;
  border: 1px solid var(--parchment-border);
  border-radius: 4px;
  background: var(--n-600);
  transition: border-color var(--gk-motion-state) var(--gk-ease);
}

.switch-knob {
  position: absolute;
  left: 3px;
  top: 3px;
  width: 16px;
  height: 16px;
  border-radius: 3px;
  background: var(--n-50);
  transition: transform var(--gk-motion-state) var(--gk-ease);
}

.switch input:checked + .switch-track {
  border-color: var(--n-200);
}

.switch input:checked + .switch-track .switch-knob {
  transform: translateX(18px);
}

.switch input:focus-visible + .switch-track {
  outline: 2px solid var(--gk-focus);
  outline-offset: 2px;
}

.switch-word {
  min-width: 26px;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.3;
  color: var(--n-400);
}

/* Shortcut ledger */
.guide {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--n-600);
}

.guide-title {
  margin: 0 0 8px;
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  letter-spacing: 0.02em;
  color: var(--n-400);
}

.guide-list {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 16px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13px;
  line-height: 1.45;
  color: var(--n-200);
}

.guide-list kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 3px;
  background: var(--n-600);
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 11px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.section-title {
  margin: 12px 0 8px;
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--n-50);
}

.section-body {
  margin: 0;
  max-width: 68ch;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.55;
  color: var(--n-200);
}

.section-meta {
  margin: 12px 0 0;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--n-400);
}

/* Footer: one primary, two quiet */
.settings-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 20px;
  border-top: 1px solid var(--n-600);
}

.footer-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.quiet-text {
  min-height: 44px;
  padding: 0 4px;
  border: none;
  background: transparent;
  color: var(--n-200);
  font-family: var(--font-body);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: color var(--gk-motion-state) var(--gk-ease);
}

.quiet-text:hover {
  color: var(--n-50);
}

.quiet-btn {
  min-height: 44px;
  padding: 0 16px;
  border: 1px solid var(--parchment-border);
  border-radius: 4px;
  background: transparent;
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease);
}

.quiet-btn:hover {
  background: var(--n-600);
}

.primary-btn {
  min-height: 44px;
  padding: 0 20px;
  border: none;
  border-bottom: 2px solid var(--gk-hem);
  border-radius: 4px;
  background: var(--parchment);
  color: var(--ink);
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease);
}

.primary-btn:hover {
  background: var(--n-100);
}

@media (max-width: 680px) {
  .settings-body {
    grid-template-columns: 1fr;
  }

  .settings-rail {
    flex-direction: row;
    gap: 4px;
    overflow-x: auto;
    padding: 8px 12px;
    border-right: none;
    border-bottom: 1px solid var(--n-600);
  }

  .rail-row.is-active::before {
    top: auto;
    bottom: 0;
    left: 8px;
    right: 8px;
    width: auto;
    height: 3px;
  }

  .settings-panel {
    padding: 8px 12px 12px;
  }

  .settings-header,
  .settings-footer {
    padding-left: 12px;
    padding-right: 12px;
  }

  .settings-footer,
  .footer-actions {
    flex-direction: column-reverse;
    align-items: stretch;
  }

  .quiet-btn,
  .primary-btn {
    width: 100%;
  }
}
</style>
