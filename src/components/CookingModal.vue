<script setup lang="ts">
import { RECIPES } from '@/game/systems/CookingSystem';

const props = defineProps<{ open: boolean; counts: Record<string, number> }>();
const emit = defineEmits<{ close: []; cook: [id: string] }>();

const canMake = (id: string): boolean => {
  const r = RECIPES.find((x) => x.id === id)!;
  return Object.entries(r.ingredients).every(([item, n]) => (props.counts[item] ?? 0) >= n);
};
const ingredientText = (r: (typeof RECIPES)[number]): string =>
  Object.entries(r.ingredients).map(([item, n]) => `${n}× ${item.replace('dish-', '')}`).join(' + ');
</script>

<template>
  <div v-if="open" class="cook-backdrop" @click.self="emit('close')">
    <div class="cook-card" role="dialog" aria-modal="true" aria-label="Campfire Cooking">
      <header>
        <h2>Campfire Cooking</h2>
        <button type="button" aria-label="Close cooking" @click="emit('close')">✕</button>
      </header>
      <p class="cook-intro">Combine ingredients into meals. Eating restores energy.</p>
      <div v-for="r in RECIPES" :key="r.id" class="recipe-row">
        <div class="recipe-info">
          <strong>{{ r.name }}</strong>
          <small>{{ ingredientText(r) }}</small>
        </div>
        <button type="button" :disabled="!canMake(r.id)" @click="emit('cook', r.id)">Cook</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cook-backdrop { position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; background: rgba(24,18,12,.55); backdrop-filter: blur(3px); }
.cook-card { width: min(520px, 92vw); max-height: 86vh; overflow: auto; background: #f6ecd9; color: #2b211a; border: 2px solid #8a6b43; border-radius: 16px; padding: 24px; box-shadow: 0 18px 50px rgba(0,0,0,.35); }
.cook-card header { display: flex; align-items: center; border-bottom: 1px solid rgba(90,60,30,.25); padding-bottom: 12px; }
.cook-card h2 { font-family: Georgia, serif; font-size: 22px; margin: 0; flex: 1; }
.cook-card header button { font: inherit; border: none; background: transparent; cursor: pointer; }
.cook-intro { color: #6a553d; font-size: 13px; }
.recipe-row { display: flex; align-items: center; gap: 12px; padding: 10px 0; border-bottom: 1px dashed rgba(90,60,30,.2); }
.recipe-info { flex: 1; display: flex; flex-direction: column; }
.recipe-info small { color: #6a553d; }
.recipe-row button { font: inherit; border: 1px solid #9a7a4e; border-radius: 8px; background: #e9d6a8; padding: 4px 12px; cursor: pointer; }
.recipe-row button:disabled { opacity: .45; cursor: default; }
</style>
