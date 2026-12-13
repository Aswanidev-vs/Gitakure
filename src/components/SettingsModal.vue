<script setup lang="ts">
import { ref, reactive, watch } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import { plainSettings, type GameSettings, type GraphicsQuality } from '@/types';

const props = defineProps<{ settings: GameSettings; open: boolean }>();
const emit = defineEmits<{ close: []; change: [settings: GameSettings]; characterModel: [model: 'female' | 'male']; returnToMenu: [] }>();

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
}

function apply() {
  gameBridge.emit({ type: 'setQuality', settings: draft.graphics });
  gameBridge.emit({ type: 'setAudio', settings: draft.audio });
  gameBridge.emit({ type: 'setCameraMode', mode: draft.camera.mode });
  gameBridge.emit({ type: 'setFollowDistance', distance: draft.camera.followDistance });
  gameBridge.emit({ type: 'setFov', fov: draft.camera.fov });
  gameBridge.emit({ type: 'setReducedMotion', value: draft.reducedMotion });
  emit('change', plainSettings(draft));
  emit('close');
}
</script>

<template>
  <div v-if="open" class="settings-backdrop" @click.self="emit('close')">
    <div class="parchment-settings-modal" role="dialog" aria-modal="true" aria-label="Settings">
      <!-- Header -->
      <div class="settings-header">
        <div class="header-left">
          <svg class="header-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/>
            <circle cx="12" cy="12" r="3"/>
          </svg>
          <h2 class="header-title">Settings</h2>
        </div>
        <button class="close-x-btn" type="button" aria-label="Close" @click="emit('close')">✕</button>
      </div>

      <!-- Main Layout -->
      <div class="settings-body">
        <!-- Sidebar Navigation -->
        <nav class="settings-sidebar" aria-label="Settings categories">
          <button
            :class="['sidebar-item', { active: activeTab === 'graphics' }]"
            type="button"
            @click="activeTab = 'graphics'"
          >
            <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <rect width="20" height="14" x="2" y="3" rx="2"/>
              <line x1="8" x2="16" y1="21" y2="21"/>
              <line x1="12" x2="12" y1="17" y2="21"/>
            </svg>
            <span>Graphics</span>
          </button>

          <button
            :class="['sidebar-item', { active: activeTab === 'audio' }]"
            type="button"
            @click="activeTab = 'audio'"
          >
            <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>
            </svg>
            <span>Audio</span>
          </button>

          <button
            :class="['sidebar-item', { active: activeTab === 'controls' }]"
            type="button"
            @click="activeTab = 'controls'"
          >
            <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="6" x2="10" y1="12" y2="12"/>
              <line x1="8" x2="8" y1="10" y2="14"/>
              <line x1="15" x2="15.01" y1="13" y2="13"/>
              <line x1="18" x2="18.01" y1="11" y2="11"/>
              <rect width="20" height="12" x="2" y="6" rx="6"/>
            </svg>
            <span>Controls</span>
          </button>

          <button
            :class="['sidebar-item', { active: activeTab === 'accessibility' }]"
            type="button"
            @click="activeTab = 'accessibility'"
          >
            <svg class="tab-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="4" r="1"/>
              <path d="m18 19 1-7-6 1"/>
              <path d="m5 8 3-3 5.5 3-2.36 3.5"/>
              <path d="M4.24 14.5a5 5 0 0 0 6.88 6"/>
              <path d="M13.76 17.5a5 5 0 0 0-4-7.6"/>
            </svg>
            <span>Gameplay</span>
          </button>

          <button
            :class="['sidebar-item', { active: activeTab === 'github' }]"
            type="button"
            @click="activeTab = 'github'"
          >
            <svg class="tab-icon" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z"/>
            </svg>
            <span>GitHub</span>
          </button>
        </nav>

        <!-- Right Content Section -->
        <div class="settings-content">
          <!-- 1. Graphics (Matches Image 3 & 10) -->
          <div v-if="activeTab === 'graphics'" class="settings-panel">
            <!-- Graphics Quality -->
            <div class="form-row">
              <span class="row-label">Graphics Quality</span>
              <div class="pill-group">
                <button
                  :class="['option-pill', { active: draft.graphics.quality === 'low' }]"
                  type="button"
                  @click="setQuality('low')"
                >
                  Low
                </button>
                <button
                  :class="['option-pill', { active: draft.graphics.quality === 'medium' }]"
                  type="button"
                  @click="setQuality('medium')"
                >
                  Medium
                </button>
                <button
                  :class="['option-pill', { active: draft.graphics.quality === 'high' }]"
                  type="button"
                  @click="setQuality('high')"
                >
                  High
                </button>
              </div>
            </div>

            <!-- Character Model Archetype (Image 2) -->
            <div class="form-row">
              <span class="row-label">Character Model</span>
              <div class="pill-group">
                <button
                  :class="['option-pill', { active: selectedCharacterModel === 'female' }]"
                  type="button"
                  @click="setCharacter('female')"
                >
                  Female (Mika)
                </button>
                <button
                  :class="['option-pill', { active: selectedCharacterModel === 'male' }]"
                  type="button"
                  @click="setCharacter('male')"
                >
                  Male (Traveler)
                </button>
              </div>
            </div>

            <!-- Shadow Quality -->
            <div class="form-row">
              <span class="row-label">Shadow Quality</span>
              <div class="pill-group">
                <button
                  :class="['option-pill', { active: !draft.graphics.shadows }]"
                  type="button"
                  @click="draft.graphics.shadows = false"
                >
                  Off
                </button>
                <button
                  :class="['option-pill', { active: draft.graphics.shadows }]"
                  type="button"
                  @click="draft.graphics.shadows = true"
                >
                  High
                </button>
              </div>
            </div>
          </div>

          <!-- 2. Audio -->
          <div v-else-if="activeTab === 'audio'" class="settings-panel">
            <div class="form-row">
              <span class="row-label">Master Volume</span>
              <div class="slider-wrap">
                <input v-model.number="draft.audio.master" type="range" min="0" max="1" step="0.05" class="custom-slider" />
                <span class="slider-val">{{ Math.round(draft.audio.master * 100) }}%</span>
              </div>
            </div>

            <div class="form-row">
              <span class="row-label">Ambience (Wind &amp; River)</span>
              <div class="slider-wrap">
                <input v-model.number="draft.audio.ambience" type="range" min="0" max="1" step="0.05" class="custom-slider" />
                <span class="slider-val">{{ Math.round(draft.audio.ambience * 100) }}%</span>
              </div>
            </div>

            <div class="form-row">
              <span class="row-label">Sound Effects (Steps &amp; Fire)</span>
              <div class="slider-wrap">
                <input v-model.number="draft.audio.sfx" type="range" min="0" max="1" step="0.05" class="custom-slider" />
                <span class="slider-val">{{ Math.round(draft.audio.sfx * 100) }}%</span>
              </div>
            </div>

            <div class="form-row">
              <span class="row-label">Music</span>
              <label class="toggle-switch">
                <input v-model="draft.audio.music" type="checkbox" />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>

          <!-- 3. Controls -->
          <div v-else-if="activeTab === 'controls'" class="settings-panel">
            <div class="form-row">
              <span class="row-label">Camera Perspective</span>
              <div class="pill-group">
                <button
                  :class="['option-pill', { active: draft.camera.mode === 'thirdPerson' }]"
                  type="button"
                  @click="draft.camera.mode = 'thirdPerson'"
                >
                  Third-person
                </button>
                <button
                  :class="['option-pill', { active: draft.camera.mode === 'firstPerson' }]"
                  type="button"
                  @click="draft.camera.mode = 'firstPerson'"
                >
                  First-person
                </button>
              </div>
            </div>

            <div class="form-row">
              <span class="row-label">Camera Distance</span>
              <div class="slider-wrap">
                <input v-model.number="draft.camera.followDistance" type="range" min="3" max="14" step="0.5" class="custom-slider" />
                <span class="slider-val">{{ draft.camera.followDistance }}m</span>
              </div>
            </div>

            <div class="form-row">
              <span class="row-label">Field of View</span>
              <div class="slider-wrap">
                <input v-model.number="draft.camera.fov" type="range" min="40" max="70" step="1" class="custom-slider" />
                <span class="slider-val">{{ draft.camera.fov }}°</span>
              </div>
            </div>

            <div class="controls-guide">
              <h4 class="guide-title">Keyboard Shortcuts</h4>
              <ul class="guide-list">
                <li><kbd>W A S D</kbd> Move (<kbd>Shift</kbd> to run)</li>
                <li><kbd>Space</kbd> Jump</li>
                <li><kbd>E</kbd> / <kbd>F</kbd> Interact, talk, sit</li>
                <li><kbd>G</kbd> Give a gift to a villager</li>
                <li><kbd>Tab</kbd> / <kbd>I</kbd> Open Bag</li>
                <li><kbd>J</kbd> Field Notes</li>
                <li><kbd>M</kbd> Valley Map</li>
                <li><kbd>V</kbd> Switch camera view</li>
                <li><kbd>P</kbd> Pause game</li>
                <li><kbd>Esc</kbd> Open Settings</li>
                <li><kbd>Mouse</kbd> Drag to look around (up/down/360)</li>
                <li><kbd>Touch</kbd> On-screen stick & action buttons</li>
              </ul>
            </div>
          </div>

          <!-- 4. Accessibility -->
          <div v-else-if="activeTab === 'accessibility'" class="settings-panel">
            <div class="form-row">
              <span class="row-label">Reduced Motion</span>
              <label class="toggle-switch">
                <input v-model="draft.reducedMotion" type="checkbox" />
                <span class="switch-slider"></span>
              </label>
            </div>
            <div class="form-row">
              <span class="row-label">Always Show Time of Day</span>
              <label class="toggle-switch">
                <input v-model="draft.showTime" type="checkbox" />
                <span class="switch-slider"></span>
              </label>
            </div>
            <div class="form-row">
              <span class="row-label">Show Weather</span>
              <label class="toggle-switch">
                <input v-model="draft.showWeather" type="checkbox" />
                <span class="switch-slider"></span>
              </label>
            </div>
            <div class="form-row">
              <span class="row-label">Show FPS counter</span>
              <label class="toggle-switch">
                <input v-model="draft.showFps" type="checkbox" />
                <span class="switch-slider"></span>
              </label>
            </div>
          </div>

          <!-- 5. GitHub -->
          <div v-else class="settings-panel">
            <h4 class="github-title">GitHub Memories Integration</h4>
            <p class="github-note">
              Gitakure honors your personal coding milestones without competition. Your commits and repositories subtly sprout quiet keepsakes, lanterns, and saplings around the village.
            </p>
            <p class="github-privacy">
              ✦ Public data only. No tokens or private data stored on any server.
            </p>
          </div>
        </div>
      </div>

      <!-- Footer Buttons (Matches Image 3 & 10) -->
      <div class="settings-footer">
        <button class="btn-reset" type="button" @click="emit('returnToMenu')">Return to menu</button>
        <button class="btn-reset" type="button" @click="resetDefaults">Reset to Default</button>
        <button class="btn-apply" type="button" @click="apply">Apply</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.settings-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 13, 11, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 450;
  padding: 16px;
  font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
  user-select: none;
}

.parchment-settings-modal {
  width: min(720px, 94vw);
  background: #f6eee2;
  border: 1px solid rgba(43, 33, 26, 0.32);
  border-radius: 12px;
  padding: 24px 28px 24px;
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.48);
  color: #2b231d;
  animation: popIn 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

@keyframes popIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

.settings-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
  border-bottom: 1px solid rgba(43, 33, 26, 0.18);
  padding-bottom: 12px;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.header-icon {
  width: 22px;
  height: 22px;
  color: #48392d;
}

.header-title {
  margin: 0;
  font-family: Georgia, 'Shippori Mincho', serif;
  font-size: 26px;
  font-weight: 600;
  color: #2b221a;
  line-height: 1.1;
}

.close-x-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  margin: -8px -8px 0 0;
  background: transparent;
  border: none;
  font-size: 18px;
  color: #6a5747;
  cursor: pointer;
  border-radius: 8px;
  transition: background-color 160ms ease, color 160ms ease;
}

.close-x-btn:hover {
  background: rgba(43, 33, 26, 0.08);
  color: #1a1410;
}

/* Body: Sidebar + Content */
.settings-body {
  display: grid;
  grid-template-columns: 188px 1fr;
  gap: 24px;
  min-height: 312px;
}

.settings-sidebar {
  display: flex;
  flex-direction: column;
  gap: 4px;
  border-right: 1px solid rgba(43, 33, 26, 0.16);
  padding-right: 14px;
}

.sidebar-item {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 44px;
  padding: 10px 12px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: #554435;
  font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: background-color 160ms ease, color 160ms ease;
}

.sidebar-item:hover {
  background: #ece0ce;
}

.sidebar-item.active {
  background: #2b211a;
  color: #f6eee2;
  font-weight: 600;
}

.sidebar-item:focus-visible,
.close-x-btn:focus-visible,
.option-pill:focus-visible,
.btn-reset:focus-visible,
.btn-apply:focus-visible {
  outline: 2px solid #d6923e;
  outline-offset: 2px;
}

.tab-icon {
  width: 18px;
  height: 18px;
  flex-shrink: 0;
}

/* Right Content */
.settings-content {
  padding: 4px 4px;
}

.settings-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 40px;
}

.row-label {
  font-size: 14px;
  font-weight: 600;
  color: #382c22;
}

/* Pill Selectors */
.pill-group {
  display: flex;
  gap: 4px;
  background: #ebdcc8;
  padding: 4px;
  border-radius: 8px;
  border: 1px solid rgba(43, 33, 26, 0.16);
}

.option-pill {
  min-height: 32px;
  padding: 4px 12px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: #5d4d3d;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 160ms ease, color 160ms ease;
}

.option-pill:hover {
  color: #271f18;
}

.option-pill.active {
  background: #fbf5ed;
  color: #1f1812;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.1);
}

/* Custom Slider */
.slider-wrap {
  display: flex;
  align-items: center;
  gap: 12px;
}

.custom-slider {
  accent-color: #3f3126;
  width: 140px;
  cursor: pointer;
}

.slider-val {
  font-size: 13px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: #4d3d30;
  min-width: 40px;
  text-align: right;
}

/* Toggle Switch (Image 3 green toggle) */
.toggle-switch {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
}

.toggle-switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.switch-slider {
  position: absolute;
  cursor: pointer;
  inset: 0;
  background-color: #c9bbaa;
  transition: 0.25s;
  border-radius: 24px;
}

.switch-slider:before {
  position: absolute;
  content: "";
  height: 18px;
  width: 18px;
  left: 3px;
  bottom: 3px;
  background-color: white;
  transition: 0.25s;
  border-radius: 50%;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
}

input:checked + .switch-slider {
  background-color: #5d8b58;
}

input:checked + .switch-slider:before {
  transform: translateX(20px);
}

/* Footer Action Buttons */
.settings-footer {
  display: flex;
  justify-content: flex-end;
  gap: 14px;
  margin-top: 22px;
  padding-top: 14px;
  border-top: 2px solid #ecdcc8;
}

.btn-reset {
  min-height: 44px;
  padding: 9px 20px;
  border: 1px solid rgba(43, 33, 26, 0.24);
  background: #eadecd;
  color: #2b211a;
  border-radius: 8px;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 160ms ease;
}

.btn-reset:hover {
  background: #ded0bc;
}

.btn-apply {
  min-height: 44px;
  padding: 9px 24px;
  border: none;
  background: #4e784a;
  color: #ffffff;
  border-radius: 8px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 160ms ease;
}

.btn-apply:hover {
  background: #41663d;
}

/* Controls Guide */
.controls-guide {
  background: #efe4d3;
  border: 1px solid #d8c7b0;
  border-radius: 12px;
  padding: 14px 16px;
  margin-top: 4px;
}

.guide-title {
  font-size: 14px;
  font-weight: 700;
  color: #2b221a;
  margin-bottom: 8px;
}

.guide-list {
  list-style: none;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px 12px;
  font-size: 12.5px;
  color: #524235;
}

.guide-list kbd {
  background: #ffffff;
  border: 1px solid #caa885;
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 11px;
  font-weight: 700;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
  color: #221c17;
}

.github-title {
  font-family: Georgia, 'Shippori Mincho', serif;
  font-size: 26px;
  margin-bottom: 8px;
}

.github-note {
  font-size: 14px;
  line-height: 1.6;
  color: #4b3e32;
  margin-bottom: 12px;
}

.github-privacy {
  font-size: 13px;
  color: #5d8b58;
  font-weight: 600;
}

@media (max-width: 680px) {
  .settings-body {
    grid-template-columns: 1fr;
  }
  .settings-sidebar {
    border-right: none;
    border-bottom: 2px solid #ecdcc8;
    padding-bottom: 12px;
    flex-direction: row;
    overflow-x: auto;
  }
}
</style>
