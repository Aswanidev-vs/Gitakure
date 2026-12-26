<script setup lang="ts">
import { ref } from 'vue';
import { useDialogFocus } from '@/composables/useDialogFocus';
import { gameBridge } from '@/game/core/GameBridge';
import WorkOrdersPanel from './gameplay/WorkOrdersPanel.vue';
import type { WorkOrder, WorkerDef, CompletedProject } from '@/game/gameplay/WorkOrderSystem';

const props = defineProps<{
  open: boolean;
  orders: WorkOrder[];
  workers: WorkerDef[];
  completed: CompletedProject[];
  shells: number;
  available: string[];
}>();

const emit = defineEmits<{ close: [] }>();
const dialogRef = ref<HTMLElement | null>(null);
useDialogFocus(dialogRef, () => props.open);

function place(payload: { projectId: string; workerId: string; compensation: string }): void {
  gameBridge.emit({ type: 'playAction', action: 'work.place', payload });
}
function cancel(id: string): void {
  gameBridge.emit({ type: 'playAction', action: 'work.cancel', payload: { id } });
}
</script>

<template>
  <div v-if="open" class="wo-backdrop" @click.self="emit('close')">
    <div ref="dialogRef" tabindex="-1" class="wo-modal-host">
      <WorkOrdersPanel
        :orders="orders"
        :workers="workers"
        :completed="completed"
        :shells="shells"
        :available="available"
        @place="place"
        @cancel="cancel"
        @close="emit('close')"
      />
    </div>
  </div>
</template>

<style scoped>
.wo-backdrop {
  position: fixed;
  inset: 0;
  z-index: 58;
  display: grid;
  place-items: center;
  padding: 16px;
  background: var(--gk-scrim);
  font-family: var(--font-body);
}

.wo-modal-host {
  max-height: min(86vh, 720px);
  overflow-y: auto;
  outline: none;
}
</style>
