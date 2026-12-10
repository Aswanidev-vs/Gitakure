<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch, nextTick, computed } from 'vue';
import { Game } from '@/game/core/Game';
import { gameBridge } from '@/game/core/GameBridge';
import type { CameraMode, GameSettings, InventoryItem } from '@/types';
import { plainSettings } from '@/types';
import { useSettingsStore } from '@/stores/settingsStore';
import { gameStateRepo, settingsRepo } from '@/database/repositories';
import MainMenu from '@/components/MainMenu.vue';
import SettingsModal from '@/components/SettingsModal.vue';
import InventoryModal from '@/components/InventoryModal.vue';
import GameplayHUD from '@/components/GameplayHUD.vue';
import DialogueBox from '@/components/DialogueBox.vue';
import WorldMapModal from '@/components/WorldMapModal.vue';
import FieldNotesModal from '@/components/FieldNotesModal.vue';
import TouchControls from '@/components/TouchControls.vue';
import ToastLine from '@/components/gameplay/ToastLine.vue';
import GameplayOverlay from '@/components/gameplay/GameplayOverlay.vue';
import type { FieldNoteEntry } from '@/game/core/GameBridge';
import { STATIC_MAP_MARKERS, type MapMarker } from '@/game/map/mapData';
import type { StickMove } from '@/utils/virtualStick';
import { useGameplayStore } from '@/stores/gameplayStore';
import '@/styles.css';

const settingsStore = useSettingsStore();
const settings: GameSettings = settingsStore.settings;
const gameplay = useGameplayStore();

const container = ref<HTMLDivElement | null>(null);
const game = ref<Game | null>(null);
const cameraMode = ref<CameraMode>(settings.camera.mode);
const mapMarkers = ref<MapMarker[]>([...STATIC_MAP_MARKERS]);
const fps = ref(0);
const drawCalls = ref(0);
const timeOfDay = ref(0.25);
const day = ref(1);
const season = ref('spring');
const weather = ref('clear');
const characterGender = ref<'female' | 'male'>(settings.characterModel ?? 'female');
const inventoryItems = ref<InventoryItem[]>([]);
const notesEntries = ref<FieldNoteEntry[]>([]);
const paused = ref(false);
const showSettings = ref(false);
const showInventory = ref(false);
const showMap = ref(false);
const showNotes = ref(false);

const dialogueOpen = ref(false);
const dialogueSpeaker = ref('');
const dialogueText = ref('');

const started = ref(false);
const starting = ref(false);
const hasSave = ref(false);
const gameError = ref<string | null>(null);

const offSnapshot = gameBridge.on('snapshot', (e) => {
  mapMarkers.value = e.snapshot.mapMarkers;
  fps.value = e.snapshot.fps;
  drawCalls.value = e.snapshot.drawCalls;
  timeOfDay.value = e.snapshot.time;
  day.value = e.snapshot.day;
  season.value = e.snapshot.season;
  weather.value = e.snapshot.weather;
});
const offInventory = gameBridge.on('inventory', (e) => {
  inventoryItems.value = e.items;
});
const offNotes = gameBridge.on('notes', (e) => {
  notesEntries.value = e.entries;
});
const offDialogue = gameBridge.on('dialogue', (e) => {
  dialogueSpeaker.value = e.speaker;
  dialogueText.value = e.text;
  dialogueOpen.value = true;
});
const offPlayState = gameBridge.on('playState', (e) => {
  gameplay.set(e.state);
});

const vitals = computed(() => gameplay.state.stats);
const currentGoal = computed(() => gameplay.state.goal);
const daySummary = computed(() => gameplay.state.daySummary);

// Secondary path to the gameplay panels. The primary path is diegetic: walk up
// to the bank, the pen, the hearth, the beds or the square and press F.
const PANEL_KEYS: Record<string, string> = {
  Digit1: 'fishing',
  Digit2: 'farming',
  Digit3: 'animals',
  Digit4: 'hunting',
  Digit5: 'cooking',
  Digit6: 'family',
};

function toggleCamera() {
  const next: CameraMode = cameraMode.value === 'thirdPerson' ? 'firstPerson' : 'thirdPerson';
  cameraMode.value = next;
  gameBridge.emit({ type: 'setCameraMode', mode: next });
}

function togglePause() {
  paused.value = !paused.value;
  gameBridge.emit({ type: 'setPaused', paused: paused.value });
}

// One owner for every surface that takes focus: a panel, a dialogue or a
// modal. The world pauses and the engine's F/G/jump keys stand down while it
// holds. Remember whether the pause came from here so closing does not undo a
// deliberate P pause.
const gameplayFocus = computed(() => gameplay.state.focus);
const uiOwnsInput = computed(() =>
  showSettings.value || showInventory.value || showMap.value || showNotes.value ||
  dialogueOpen.value || !!gameplayFocus.value,
);

let pausedByModal = false;
watch(uiOwnsInput, (open) => {
  gameBridge.emit({ type: 'setInputContext', owner: 'ui', active: open });
  if (open && !paused.value) {
    paused.value = true;
    pausedByModal = true;
    gameBridge.emit({ type: 'setPaused', paused: true });
  } else if (!open && pausedByModal) {
    pausedByModal = false;
    paused.value = false;
    gameBridge.emit({ type: 'setPaused', paused: false });
  }
});

function onTouchMove(move: StickMove) {
  gameBridge.emit({ type: 'moveInput', x: move.x, z: move.z, run: move.run });
}

function onSettingsChange(next: GameSettings) {
  Object.assign(settings, plainSettings(next));
  settingsStore.settings = plainSettings(next);
  // Settings can change camera mode outside the V key, so keep the toggle's
  // source of truth in sync.
  cameraMode.value = next.camera.mode;
  characterGender.value = next.characterModel ?? characterGender.value;
  // The modal is the only writer of settings; persist them here or every
  // change is lost on reload.
  void settingsRepo.save(plainSettings(next)).catch(() => {});
}

/** Wear the chosen rig immediately and remember it for the next boot. */
function onCharacterModel(model: 'female' | 'male') {
  characterGender.value = model;
  settings.characterModel = model;
  void settingsRepo.save(plainSettings(settings)).catch(() => {});
}

/** A freshly built Game always starts as Mika; re-apply the saved choice. */
function applyCharacterModel(): void {
  if (settings.characterModel) {
    gameBridge.emit({ type: 'setCharacterModel', model: settings.characterModel });
  }
}

async function startGame(fresh: boolean) {
  if (starting.value) return;
  starting.value = true;
  try {
    if (fresh) {
      // Keep the old save in memory: a failed rebuild must not destroy the
      // journey. The fresh state has to be on disk before the new Game starts,
      // because Game.start() loads its state from Dexie.
      const backup = await gameStateRepo.load();
      await gameStateRepo.save(
        { position: [0, 0, 0], rotation: 0 },
        { time: 0.25, day: 1, season: 'spring', weather: 'clear' },
      );
      try {
        game.value?.dispose();
        game.value = null;
        if (container.value) {
          const nextGame = new Game(container.value, plainSettings(settings));
          game.value = nextGame;
          await nextGame.start();
          applyCharacterModel();
        }
      } catch (err) {
        game.value?.dispose();
        game.value = null;
        if (backup) {
          await gameStateRepo.save(
            backup.player,
            backup.world,
            backup.inventory,
            backup.friendships,
            backup.discoveredLandmarks,
            backup.gameplay,
          );
        }
        throw err;
      }
      hasSave.value = true;
    } else if (!game.value && container.value) {
      // A previous boot failed: let Continue retry instead of doing nothing.
      const g = new Game(container.value, plainSettings(settings));
      game.value = g;
      await g.start();
      applyCharacterModel();
    }
    started.value = true;
    gameBridge.emit({ type: 'setMenuMode', isMenu: false });
  } catch {
    gameError.value = 'The countryside could not open this journey.';
  } finally {
    starting.value = false;
  }
}

function returnToMenu() {
  showSettings.value = false;
  started.value = false;
  gameBridge.emit({ type: 'setMenuMode', isMenu: true });
}

function onKey(e: KeyboardEvent) {
  if (dialogueOpen.value && (e.code === 'KeyF' || e.code === 'KeyE' || e.code === 'Space' || e.code === 'Escape')) {
    dialogueOpen.value = false;
    // The game's own interact listener is on window too; without this the same
    // keypress that dismisses the dialogue would immediately reopen it.
    e.stopImmediatePropagation();
    return;
  }
  if (e.code === 'Escape') {
    // A gameplay panel owns Escape before the settings menu does.
    const focus = gameplay.state.focus;
    if (focus) {
      gameBridge.emit({ type: 'playAction', action: `${focus}.close` });
      e.stopImmediatePropagation();
      return;
    }
    if (showNotes.value) {
      showNotes.value = false;
    } else if (showMap.value) {
      showMap.value = false;
    } else if (showInventory.value) {
      showInventory.value = false;
    } else if (showSettings.value) {
      showSettings.value = false;
    } else if (started.value) {
      showSettings.value = true;
    }
    return;
  }
  if (!started.value || !e.code || e.repeat) return;
  // The key that opened a surface also closes it; while anything owns focus,
  // no other shortcut reaches the world underneath.
  if (e.code === 'KeyM' && (showMap.value || !uiOwnsInput.value)) {
    e.preventDefault();
    showMap.value = !showMap.value;
    return;
  }
  if (e.code === 'KeyJ' && (showNotes.value || !uiOwnsInput.value)) {
    e.preventDefault();
    showNotes.value = !showNotes.value;
    return;
  }
  if ((e.code === 'KeyI' || e.code === 'Tab') && (showInventory.value || !uiOwnsInput.value)) {
    e.preventDefault();
    showInventory.value = !showInventory.value;
    return;
  }
  if (uiOwnsInput.value) return;
  const panel = PANEL_KEYS[e.code];
  if (panel && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    gameBridge.emit({ type: 'playAction', action: `${panel}.open` });
    return;
  }
  if (e.code === 'KeyV' && !e.repeat) {
    toggleCamera();
  } else if (e.code === 'KeyP' && !e.repeat) {
    e.preventDefault();
    togglePause();
  }
}

onMounted(async () => {
  window.addEventListener('keydown', onKey);
  // Two independent IndexedDB reads; one failure must not skip the other.
  const [saveResult, settingsResult] = await Promise.allSettled([
    gameStateRepo.load(),
    settingsRepo.load(),
  ]);
  if (saveResult.status === 'fulfilled') hasSave.value = saveResult.value !== null;
  if (settingsResult.status === 'fulfilled' && settingsResult.value) {
    Object.assign(settings, plainSettings(settingsResult.value));
    settingsStore.settings = plainSettings(settingsResult.value);
  }

  // Boot Three.js 3D engine immediately on page load in menu mode
  await nextTick();
  if (container.value && !game.value) {
    try {
      const g = new Game(container.value, plainSettings(settings));
      game.value = g;
      await g.start();
      applyCharacterModel();
    } catch {
      game.value?.dispose();
      game.value = null;
      gameError.value = 'Gitakure needs WebGL enabled to open its living countryside.';
    }
  }
});

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey);
  offSnapshot();
  offInventory();
  offNotes();
  offDialogue();
  offPlayState();
  game.value?.dispose();
});
</script>

<template>
  <div class="gitakure-root">
    <div ref="container" class="game-canvas"></div>

    <div v-if="gameError" class="game-error" role="alert">
      <strong>The countryside could not open</strong>
      <span>{{ gameError }}</span>
    </div>

    <MainMenu
      v-if="!started"
      :has-save="hasSave"
      @continue="startGame(false)"
      @new-journey="startGame(true)"
      @settings="showSettings = true"
      @github="startGame(false)"
    />

    <GameplayHUD
      v-if="started"
      :time-of-day="timeOfDay"
      :day="day"
      :season="season"
      :weather="weather"
      :fps="fps"
      :show-time="settings.showTime"
      :show-fps="settings.showFps"
      :paused="paused && !showSettings && !showInventory && !showMap && !dialogueOpen"
      :stamina="vitals.stamina"
      :max-stamina="vitals.maxStamina"
      :health="vitals.health"
      :max-health="vitals.maxHealth"
      :camera-mode="cameraMode"
      :map-markers="mapMarkers"
      :goal="currentGoal"
      :day-summary="daySummary"
      @open-settings="showSettings = true"
      @open-map="showMap = true"
      @open-inventory="showInventory = true"
      @open-notes="showNotes = true"
      @toggle-camera="toggleCamera"
    />

    <ToastLine v-if="started" :toast="gameplay.state.toast" />
    <GameplayOverlay v-if="started" />

    <TouchControls
      v-if="started"
      :disabled="showSettings || showInventory || showMap || dialogueOpen || !!gameplayFocus"
      @move="onTouchMove"
      @jump="gameBridge.emit({ type: 'jump' })"
      @interact="gameBridge.emit({ type: 'interact' })"
      @map="showMap = true"
    />

    <InventoryModal
      :open="showInventory"
      :items="inventoryItems"
      @close="showInventory = false"
      @use-item="gameBridge.emit({ type: 'useItem', id: $event })"
      @drop-item="gameBridge.emit({ type: 'dropItem', id: $event })"
    />

    <WorldMapModal
      :open="showMap"
      :markers="mapMarkers"
      @close="showMap = false"
    />

    <FieldNotesModal
      :open="showNotes"
      :entries="notesEntries"
      @close="showNotes = false"
    />

    <DialogueBox
      :open="dialogueOpen"
      :speaker="dialogueSpeaker"
      :text="dialogueText"
      @close="dialogueOpen = false"
    />

    <SettingsModal
      :settings="settings"
      :open="showSettings"
      @close="showSettings = false"
      @change="onSettingsChange"
      @character-model="onCharacterModel"
      @return-to-menu="returnToMenu"
    />
  </div>
</template>

<style scoped>
.gitakure-root {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background: #0f1a17;
  font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
  color: #e8f0ea;
}
.game-canvas {
  position: absolute;
  inset: 0;
}

.game-canvas :deep(canvas) {
  display: block;
  width: 100%;
  height: 100%;
}
.game-error {
  position: absolute;
  inset: 50% auto auto 50%;
  transform: translate(-50%, -50%);
  display: grid;
  gap: 8px;
  width: min(420px, calc(100% - 32px));
  padding: 24px;
  border: 1px solid rgba(223, 207, 184, 0.75);
  border-radius: 8px;
  background: rgba(43, 33, 26, 0.94);
  color: #f6eee2;
  line-height: 1.5;
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.34);
}
.game-error span { color: #d8d2bd; }
</style>
