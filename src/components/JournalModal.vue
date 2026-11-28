<script setup lang="ts">
export interface QuestView {
  id: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  done: boolean;
  claimed: boolean;
}

const props = defineProps<{ open: boolean; quests: QuestView[] }>();
const emit = defineEmits<{ close: []; claim: [id: string] }>();
const completed = () => props.quests.filter((q) => q.done && !q.claimed).length;
</script>

<template>
  <div v-if="open" class="journal-backdrop" @click.self="emit('close')">
    <div class="journal-card" role="dialog" aria-modal="true" aria-label="Journal">
      <header>
        <h2>Journal</h2>
        <span class="quest-count">{{ completed() }} ready to claim</span>
        <button type="button" aria-label="Close journal" @click="emit('close')">✕</button>
      </header>
      <p class="journal-intro">Small goals for a quiet life in the village. Progress saves automatically.</p>
      <ul class="quest-list">
        <li v-for="q in quests" :key="q.id" :class="{ done: q.done }">
          <div class="quest-info">
            <strong>{{ q.title }}</strong>
            <small>{{ q.description }}</small>
            <div class="quest-track"><div :style="{ width: Math.min(100, (q.progress / q.target) * 100) + '%' }"></div></div>
          </div>
          <span class="quest-progress">{{ q.progress }}/{{ q.target }}</span>
          <button v-if="q.done && !q.claimed" type="button" @click="emit('claim', q.id)">Claim +10c</button>
          <span v-else-if="q.claimed" class="claimed">Claimed</span>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.journal-backdrop { position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; background: rgba(24, 18, 12, 0.55); backdrop-filter: blur(3px); }
.journal-card { width: min(620px, 92vw); max-height: 86vh; overflow: auto; background: #f6ecd9; color: #2b211a; border: 2px solid #8a6b43; border-radius: 16px; padding: 24px; box-shadow: 0 18px 50px rgba(0,0,0,.35); }
.journal-card header { display: flex; align-items: center; gap: 12px; border-bottom: 1px solid rgba(90,60,30,.25); padding-bottom: 12px; }
.journal-card h2 { font-family: Georgia, serif; margin: 0; font-size: 22px; flex: 1; }
.quest-count { color: #7a5a20; font-size: 13px; }
.journal-card header button { font: inherit; border: none; background: transparent; cursor: pointer; }
.journal-intro { color: #6a553d; font-size: 13px; }
.quest-list { list-style: none; margin: 0; padding: 0; }
.quest-list li { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px dashed rgba(90,60,30,.2); }
.quest-info { flex: 1; display: flex; flex-direction: column; gap: 4px; }
.quest-info small { color: #6a553d; }
.quest-track { width: 100%; height: 5px; border-radius: 3px; background: rgba(90,60,30,.18); overflow: hidden; }
.quest-track div { height: 100%; background: #6b9a52; }
.quest-list li.done .quest-track div { background: #c9993f; }
.quest-progress { font-variant-numeric: tabular-nums; color: #6a553d; }
.quest-list button { font: inherit; border: 1px solid #9a7a4e; border-radius: 8px; background: #e9d6a8; padding: 4px 10px; cursor: pointer; }
.claimed { color: #7a8a5a; font-size: 12px; }
</style>
