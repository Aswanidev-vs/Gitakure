import { defineStore } from 'pinia';
import { DEFAULT_SETTINGS, type GameSettings } from '@/types';
import { resolveGraphics } from '@/game/core/GameConfig';

export const useSettingsStore = defineStore('settings', {
  state: () => ({
    settings: structuredClone(DEFAULT_SETTINGS) as GameSettings,
  }),
  actions: {
    setCameraMode(mode: GameSettings['camera']['mode']) {
      this.settings.camera.mode = mode;
    },
    setFollowDistance(d: number) {
      this.settings.camera.followDistance = d;
    },
    setQuality(q: GameSettings['graphics']['quality']) {
      // Preset-coherent fields (Game re-resolves authoritatively via
      // resolveGraphics when the setQuality command lands, so only the
      // shadow toggle in the command payload may override the preset).
      this.settings.graphics = resolveGraphics(q);
    },
  },
});
