<script setup lang="ts">
import type { SkillView } from '@/game/systems/SkillSystem';

const props = defineProps<{ open: boolean; skills: SkillView[] }>();
const emit = defineEmits<{ close: [] }>();
const label = (id: string): string => id.charAt(0).toUpperCase() + id.slice(1);
const nextXp = (s: SkillView): number => (s.level * 10) - s.xp;
</script>

<template>
  <div v-if="open" class="skills-backdrop" @click.self="emit('close')">
    <div class="skills-card" role="dialog" aria-modal="true" aria-label="Professions">
      <header>
        <h2>Professions</h2>
        <button type="button" aria-label="Close professions" @click="emit('close')">✕</button>
      </header>
      <p class="skills-intro">Everyday work builds skill. Higher levels save energy and add yields.</p>
      <div v-for="s in skills" :key="s.id" class="skill-row">
        <div class="skill-info">
          <strong>{{ label(s.id) }}</strong>
          <small>Level {{ s.level }} · {{ nextXp(s) }} XP to next</small>
          <div class="xp-track"><div :style="{ width: Math.min(100, ((s.xp % 10) / 10) * 100) + '%' }"></div></div>
        </div>
        <span class="skill-xp">{{ s.xp }} XP</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.skills-backdrop { position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; background: rgba(24,18,12,.55); backdrop-filter: blur(3px); }
.skills-card { width: min(480px, 92vw); max-height: 86vh; overflow: auto; background: #f6ecd9; color: #2b211a; border: 2px solid #8a6b43; border-radius: 16px; padding: 24px; box-shadow: 0 18px 50px rgba(0,0,0,.35); }
.skills-card header { display: flex; align-items: center; border-bottom: 1px solid rgba(90,60,30,.25); padding-bottom: 12px; }
.skills-card h2 { font-family: Georgia, serif; font-size: 22px; margin: 0; flex: 1; }
.skills-card header button { font: inherit; border: none; background: transparent; cursor: pointer; }
.skills-intro { color: #6a553d; font-size: 13px; }
.skill-row { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px dashed rgba(90,60,30,.2); }
.skill-info { flex: 1; display: flex; flex-direction: column; gap: 4px; }
.skill-info small { color: #6a553d; }
.xp-track { width: 100%; height: 5px; border-radius: 3px; background: rgba(90,60,30,.18); overflow: hidden; }
.xp-track div { height: 100%; background: #6b9a52; }
.skill-xp { font-variant-numeric: tabular-nums; color: #6a553d; }
</style>
