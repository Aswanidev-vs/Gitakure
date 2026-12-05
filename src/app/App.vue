<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch, nextTick } from 'vue';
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
import type { FieldNoteEntry } from '@/game/core/GameBridge';
import type { StickMove } from '@/utils/virtualStick';
import '@/styles.css';

const settingsStore = useSettingsStore();
const settings: GameSettings = settingsStore.settings;

const container = ref<HTMLDivElement | null>(null);
const game = ref<Game | null>(null);
const cameraMode = ref<CameraMode>(settings.camera.mode);
const fps = ref(0);
const drawCalls = ref(0);
const timeOfDay = ref(0.74);
const day = ref(1);
const season = ref('spring');
const weather = ref('clear');
const characterGender = ref<'female' | 'male'>('female');
const prompt = ref<string | null>(null);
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
const hasSave = ref(false);
const gameError = ref<string | null>(null);

const offSnapshot = gameBridge.on('snapshot', (e) => {
  fps.value = e.snapshot.fps;
  drawCalls.value = e.snapshot.drawCalls;
  timeOfDay.value = e.snapshot.time;
  day.value = e.snapshot.day;
  season.value = e.snapshot.season;
  weather.value = e.snapshot.weather;
});
const offInteraction = gameBridge.on('interaction', (e) => {
  prompt.value = e.prompt;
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

function toggleCamera() {
  const next: CameraMode = cameraMode.value === 'thirdPerson' ? 'firstPerson' : 'thirdPerson';
  cameraMode.value = next;
  gameBridge.emit({ type: 'setCameraMode', mode: next });
}

function togglePause() {
  paused.value = !paused.value;
  gameBridge.emit({ type: 'setPaused', paused: paused.value });
}

// Opening a panel should stop the world, not leave the player walking blind
// behind it. Remember whether the pause came from a panel so closing it does
// not override a deliberate P pause.
let pausedByModal = false;
watch([showSettings, showInventory, showMap, showNotes], ([settings, inventory, map, notes]) => {
  const open = settings || inventory || map || notes;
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
}

async function startGame(fresh: boolean) {
  if (fresh) {
    try {
      await gameStateRepo.save({ position: [0, 0, 0], rotation: 0 }, { time: 0.725, day: 1, season: 'spring', weather: 'clear' });
      // The engine is already alive behind the menu. Recreate it after writing
      // the fresh save so a new journey cannot inherit the old in-memory run.
      if (game.value && container.value) {
        game.value.dispose();
        const nextGame = new Game(container.value, settings);
        game.value = nextGame;
        await nextGame.start();
      }
    } catch {
      // ignore
    }
  }
  started.value = true;
  gameBridge.emit({ type: 'setMenuMode', isMenu: false });
}

function returnToMenu() {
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
  if (!started.value) return;
  if ((e.code === 'KeyM') && !e.repeat) {
    e.preventDefault();
    showMap.value = !showMap.value;
    return;
  }
  if (e.code === 'KeyJ' && !e.repeat) {
    e.preventDefault();
    showNotes.value = !showNotes.value;
    return;
  }
  if ((e.code === 'KeyI' || e.code === 'Tab') && !e.repeat) {
    e.preventDefault();
    showInventory.value = !showInventory.value;
    return;
  }
  if (e.code === 'KeyV' && !e.repeat) {
    toggleCamera();
  } else if (e.code === 'KeyP' && !e.repeat) {
    e.preventDefault();
    togglePause();
  }
}

watch(
  () => settings.camera.followDistance,
  (d) => gameBridge.emit({ type: 'setFollowDistance', distance: d }),
);
watch(
  () => settings.graphics.quality,
  (q) => gameBridge.emit({ type: 'setQuality', settings: { ...settings.graphics, quality: q } }),
);

onMounted(async () => {
  window.addEventListener('keydown', onKey);
  try {
    hasSave.value = (await gameStateRepo.load()) !== null;
    const saved = await settingsRepo.load();
    if (saved) {
      Object.assign(settings, plainSettings(saved));
      settingsStore.settings = plainSettings(saved);
    }
  } catch {
    // fresh
  }

  // Boot Three.js 3D engine immediately on page load in menu mode
  await nextTick();
  if (container.value && !game.value) {
    try {
      const g = new Game(container.value, settings);
      game.value = g;
      await g.start();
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
  offInteraction();
  offInventory();
  offNotes();
  offDialogue();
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
      @open-settings="showSettings = true"
    />

    <TouchControls
      v-if="started"
      :disabled="showSettings || showInventory || showMap || dialogueOpen"
      @move="onTouchMove"
      @jump="gameBridge.emit({ type: 'jump' })"
      @interact="gameBridge.emit({ type: 'interact' })"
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
      @character-model="characterGender = $event"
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
.hud {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  padding: 0.75rem 1rem;
  pointer-events: none;
  z-index: 10;
}
.hud-left,
.hud-right {
  display: flex;
  gap: 0.5rem;
  pointer-events: auto;
}
.hud-btn {
  background: rgba(15, 26, 23, 0.6);
  border: 1px solid rgba(180, 200, 190, 0.25);
  color: #e8f0ea;
  padding: 0.4rem 0.8rem;
  border-radius: 6px;
  font-size: 0.85rem;
  cursor: pointer;
  backdrop-filter: blur(6px);
  transition: background 0.2s;
}
.hud-btn:hover {
  background: rgba(40, 60, 55, 0.8);
}
.stat {
  font-size: 0.75rem;
  opacity: 0.7;
  background: rgba(15, 26, 23, 0.5);
  padding: 0.3rem 0.6rem;
  border-radius: 6px;
}
.interaction-pill {
  position: absolute;
  bottom: 2rem;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(15, 26, 23, 0.75);
  border: 1px solid rgba(180, 200, 190, 0.3);
  padding: 0.5rem 1rem;
  border-radius: 999px;
  font-size: 0.9rem;
  z-index: 10;
  backdrop-filter: blur(6px);
}
</style>
