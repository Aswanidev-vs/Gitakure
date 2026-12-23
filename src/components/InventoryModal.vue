<script setup lang="ts">
import { ref, computed } from 'vue';
import ItemGlyph from './ItemGlyph.vue';
import { useDialogFocus } from '@/composables/useDialogFocus';
import type { InventoryItem } from '@/types';

const props = defineProps<{ open: boolean; items: InventoryItem[] }>();
const emit = defineEmits<{ close: []; useItem: [id: string]; dropItem: [id: string] }>();

const dialogRef = ref<HTMLElement | null>(null);
useDialogFocus(dialogRef, () => props.open);

const activeCategory = ref<'all' | 'food' | 'tools' | 'materials'>('all');

const items = computed(() => props.items);

const selectedItemId = ref<string>('bamboo');

const filteredItems = computed(() => {
  if (activeCategory.value === 'all') return items.value;
  return items.value.filter((i) => i.category === activeCategory.value);
});

const selectedItem = computed(() => {
  const list = filteredItems.value;
  return list.find((i) => i.id === selectedItemId.value) || list[0] || null;
});

function selectItem(id: string) {
  selectedItemId.value = id;
}

function handleUse() {
  if (selectedItem.value) emit('useItem', selectedItem.value.id);
}

function handleDrop() {
  if (selectedItem.value && selectedItem.value.count > 0) emit('dropItem', selectedItem.value.id);
}
</script>

<template>
  <div v-if="open" class="inventory-backdrop" @click.self="emit('close')">
    <div ref="dialogRef" class="inventory-card" role="dialog" aria-modal="true" aria-label="Inventory" tabindex="-1">
      <header class="inventory-header">
        <h2 class="inventory-title">Inventory</h2>
        <button class="text-close" type="button" @click="emit('close')">Close</button>
      </header>

      <div class="inventory-layout">
        <div class="inventory-main">
          <div class="category-tabs" role="group" aria-label="Item categories">
            <button
              :class="['tab-row', { 'is-active': activeCategory === 'all' }]"
              type="button"
              :aria-current="activeCategory === 'all' ? 'true' : undefined"
              @click="activeCategory = 'all'"
            >
              All
            </button>
            <button
              :class="['tab-row', { 'is-active': activeCategory === 'food' }]"
              type="button"
              :aria-current="activeCategory === 'food' ? 'true' : undefined"
              @click="activeCategory = 'food'"
            >
              Food
            </button>
            <button
              :class="['tab-row', { 'is-active': activeCategory === 'tools' }]"
              type="button"
              :aria-current="activeCategory === 'tools' ? 'true' : undefined"
              @click="activeCategory = 'tools'"
            >
              Tools
            </button>
            <button
              :class="['tab-row', { 'is-active': activeCategory === 'materials' }]"
              type="button"
              :aria-current="activeCategory === 'materials' ? 'true' : undefined"
              @click="activeCategory = 'materials'"
            >
              Materials
            </button>
          </div>

          <div v-if="filteredItems.length" class="item-grid">
            <button
              v-for="item in filteredItems"
              :key="item.id"
              :class="['item-slot', { 'is-selected': selectedItem?.id === item.id }]"
              type="button"
              :aria-current="selectedItem?.id === item.id ? 'true' : undefined"
              :aria-label="item.name"
              @click="selectItem(item.id)"
            >
              <ItemGlyph :kind="item.icon" class="slot-icon" />
              <span class="slot-count">{{ item.count }}</span>
            </button>
          </div>
          <p v-else class="empty-pocket">Nothing in this pocket yet.</p>
        </div>

        <div v-if="selectedItem" class="item-details">
          <div class="detail-glyph">
            <ItemGlyph :kind="selectedItem.icon" class="detail-large-icon" />
          </div>

          <h3 class="detail-name">{{ selectedItem.name }}</h3>
          <p class="detail-desc">{{ selectedItem.description }}</p>

          <div class="detail-actions">
            <button class="quiet-btn" type="button" @click="handleDrop">Drop</button>
            <button class="primary-btn" type="button" @click="handleUse">Use</button>
          </div>
        </div>
        <div v-else class="item-details empty-details">
          <p class="detail-desc">Walk the village or tend a bed and the bag will fill.</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.inventory-backdrop {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 400;
  background: var(--gk-scrim);
  font-family: var(--font-body);
  user-select: none;
}

.inventory-card {
  display: flex;
  flex-direction: column;
  width: min(780px, 94vw);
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

.inventory-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px 12px;
  border-bottom: 1px solid var(--n-600);
}

.inventory-title {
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

.inventory-layout {
  display: grid;
  grid-template-columns: 1.4fr 1fr;
  gap: 24px;
  align-items: start;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 16px 20px 20px;
}

.inventory-main {
  min-width: 0;
}

/* Category rows */
.category-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 16px;
}

.tab-row {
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

.tab-row:hover {
  background: var(--n-600);
  color: var(--n-50);
}

.tab-row.is-active {
  border-color: var(--n-600);
  background: var(--n-600);
  color: var(--n-50);
}

.tab-row.is-active::before {
  content: '';
  position: absolute;
  left: 0;
  top: 10px;
  bottom: 10px;
  width: 3px;
  border-radius: 2px;
  background: var(--gk-hem);
}

/* Item slots */
.item-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
}

.item-slot {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 1;
  min-height: 44px;
  border: 1px solid var(--n-600);
  border-radius: 4px;
  background: transparent;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease), border-color var(--gk-motion-state) var(--gk-ease);
}

.item-slot:hover {
  background: var(--n-600);
  border-color: var(--parchment-border);
}

.item-slot.is-selected {
  background: var(--n-600);
  border-color: var(--n-200);
  border-bottom: 2px solid var(--gk-hem);
}

.slot-icon {
  width: 32px;
  height: 32px;
  color: var(--n-200);
}

.item-slot.is-selected .slot-icon,
.item-slot:hover .slot-icon {
  color: var(--n-50);
}

.slot-count {
  position: absolute;
  right: 6px;
  bottom: 4px;
  font-size: 12px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1.2;
  color: var(--n-50);
}

.empty-pocket {
  margin: 0;
  padding: 12px 0;
  font-size: 14px;
  line-height: 1.45;
  color: var(--n-400);
}

/* Details column: controls, not a card */
.item-details {
  display: flex;
  flex-direction: column;
  border-left: 1px solid var(--n-600);
  padding-left: 20px;
  min-width: 0;
}

.empty-details {
  min-height: 200px;
  justify-content: center;
}

.detail-glyph {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 84px;
  height: 84px;
  margin-bottom: 14px;
  border: 1px solid var(--n-600);
  border-radius: 4px;
  background: var(--n-600);
}

.detail-large-icon {
  width: 52px;
  height: 52px;
  color: var(--n-50);
}

.detail-name {
  margin: 0 0 8px;
  font-family: var(--font-display);
  font-size: 17px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--n-50);
}

.detail-desc {
  margin: 0 0 20px;
  min-height: 44px;
  max-width: 68ch;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.45;
  color: var(--n-200);
}

.detail-actions {
  display: flex;
  gap: 8px;
  width: 100%;
}

.quiet-btn,
.primary-btn {
  flex: 1;
  min-height: 44px;
  padding: 0 16px;
  border-radius: 4px;
  font-family: var(--font-body);
  font-size: 14px;
  font-weight: 500;
  line-height: 1.3;
  cursor: pointer;
  transition: background-color var(--gk-motion-state) var(--gk-ease);
}

.quiet-btn {
  border: 1px solid var(--parchment-border);
  background: transparent;
  color: var(--n-50);
}

.quiet-btn:hover {
  background: var(--n-600);
}

.primary-btn {
  border: none;
  border-bottom: 2px solid var(--gk-hem);
  background: var(--parchment);
  color: var(--ink);
}

.primary-btn:hover {
  background: var(--n-100);
}

@media (max-width: 680px) {
  .inventory-layout {
    grid-template-columns: 1fr;
    padding: 12px;
  }

  .inventory-header {
    padding: 12px;
  }

  .item-details {
    border-left: none;
    border-top: 1px solid var(--n-600);
    padding-left: 0;
    padding-top: 16px;
  }
}
</style>
