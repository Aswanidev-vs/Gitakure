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
import SkillsModal from '@/components/SkillsModal.vue';
import CookingModal from '@/components/CookingModal.vue';
import JournalModal, { type QuestView } from '@/components/JournalModal.vue';
import ShopModal from '@/components/ShopModal.vue';
import WorldMapModal from '@/components/WorldMapModal.vue';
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
const energy = ref(100);
const fishing = ref<{ phase: string; progress: number }>({ phase: 'idle', progress: 0 });
const inventoryItems = ref<InventoryItem[]>([]);
const itemCounts = computed(() => Object.fromEntries(inventoryItems.value.map((i) => [i.id, i.count])));
const paused = ref(false);
const showSettings = ref(false);
const showInventory = ref(false);
const showMap = ref(false);
const showShop = ref(false);
const coins = ref(0);
const shopItems = ref<InventoryItem[]>([]);
const quests = ref<QuestView[]>([]);
const showJournal = ref(false);
const showCooking = ref(false);
const showSkills = ref(false);
const skillList = ref<Array<{ id: 'foraging' | 'farming' | 'fishing' | 'mining' | 'social'; xp: number; level: number }>>([]);
const festival = ref<string | null>(null);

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
const offEnergy = gameBridge.on('energy', (e) => {
  energy.value = Math.round((e.current / e.max) * 100);
});
const offFishing = gameBridge.on('fishing', (e) => {
  fishing.value = { phase: e.phase, progress: e.progress };
});
const offShop = gameBridge.on('shop', (e) => {
  coins.value = e.coins;
  shopItems.value = e.items;
});
const offQuests = gameBridge.on('quests', (e) => {
  quests.value = e.quests as QuestView[];
});
const offSkills = gameBridge.on('skills', (e) => {
  skillList.value = e.skills as typeof skillList.value;
});
const offFestival = gameBridge.on('festival', (e) => {
  festival.value = e.name;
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
    return;
  }
  if (e.code === 'Escape') {
    if (showMap.value) {
      showMap.value = false;
    } else if (showInventory.value) {
      showInventory.value = false;
    } else if (showShop.value) {
      showShop.value = false;
    } else if (showJournal.value) {
      showJournal.value = false;
    } else if (showCooking.value) {
      showCooking.value = false;
    } else if (showSkills.value) {
      showSkills.value = false;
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
  if ((e.code === 'KeyI' || e.code === 'Tab') && !e.repeat) {
    e.preventDefault();
    showInventory.value = !showInventory.value;
    return;
  }
  if (e.code === 'KeyB' && !e.repeat) {
    showShop.value = !showShop.value;
    return;
  }
  if (e.code === 'KeyJ' && !e.repeat) {
    showJournal.value = !showJournal.value;
    return;
  }
  if (e.code === 'KeyC' && !e.repeat) {
    showCooking.value = !showCooking.value;
    return;
  }
  if (e.code === 'KeyK' && !e.repeat) {
    showSkills.value = !showSkills.value;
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
  offEnergy();
  offFishing();
  offShop();
  offQuests();
  offSkills();
  offFestival();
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
      :fps="fps"
      :draw-calls="drawCalls"
      :time-of-day="timeOfDay"
      :day="day"
      :season="season"
      :weather="weather"
      :camera-mode="cameraMode"
      :prompt="prompt"
      :character-gender="characterGender"
      :energy="energy"
      :fishing="fishing"
      :festival="festival"
      :show-time="settings.showTime"
      :show-fps="settings.showFps"
      @toggle-camera="toggleCamera"
      @toggle-pause="togglePause"
      @open-settings="showSettings = true"
      @open-inventory="showInventory = true"
      @open-map="showMap = true"
      @return-to-menu="returnToMenu"
    />

    <InventoryModal
      :open="showInventory"
      :items="inventoryItems"
      @close="showInventory = false"
      @use-item="gameBridge.emit({ type: 'useItem', id: $event })"
      @drop-item="gameBridge.emit({ type: 'dropItem', id: $event })"
    />

    <SkillsModal
      :open="showSkills"
      :skills="skillList"
      @close="showSkills = false"
    />

    <CookingModal
      :open="showCooking"
      :counts="itemCounts"
      @close="showCooking = false"
      @cook="gameBridge.emit({ type: 'cookItem', id: $event })"
    />

    <JournalModal
      :open="showJournal"
      :quests="quests"
      @close="showJournal = false"
      @claim="gameBridge.emit({ type: 'claimQuest', id: $event })"
    />

    <ShopModal
      :open="showShop"
      :coins="coins"
      :items="shopItems"
      @close="showShop = false"
      @buy="gameBridge.emit({ type: 'buyItem', id: $event })"
      @sell="gameBridge.emit({ type: 'sellItem', id: $event })"
    />

    <WorldMapModal
      :open="showMap"
      @close="showMap = false"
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
