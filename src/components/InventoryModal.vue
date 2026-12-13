<script setup lang="ts">
import { ref, computed } from 'vue';
import ItemGlyph from './ItemGlyph.vue';
import type { InventoryItem } from '@/types';

const props = defineProps<{ open: boolean; items: InventoryItem[] }>();
const emit = defineEmits<{ close: []; useItem: [id: string]; dropItem: [id: string] }>();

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
    <div class="parchment-inventory" role="dialog" aria-modal="true" aria-label="Inventory">
      <!-- Header -->
      <div class="inventory-header">
        <div class="header-title-wrap">
          <svg class="bag-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/>
            <path d="M3 6h18"/>
            <path d="M16 10a4 4 0 0 1-8 0"/>
          </svg>
          <h2 class="inventory-title">Inventory</h2>
        </div>
        <button class="close-x-btn" type="button" aria-label="Close" @click="emit('close')">✕</button>
      </div>

      <!-- Main Layout: Grid on left, Item details on right -->
      <div class="inventory-layout">
        <!-- Left: Category tabs + Item Slots -->
        <div class="inventory-main">
          <!-- Category Tabs -->
          <div class="category-tabs">
            <button
              :class="['tab-pill', { active: activeCategory === 'all' }]"
              type="button"
              @click="activeCategory = 'all'"
            >
              All
            </button>
            <button
              :class="['tab-pill', { active: activeCategory === 'food' }]"
              type="button"
              @click="activeCategory = 'food'"
            >
              Food
            </button>
            <button
              :class="['tab-pill', { active: activeCategory === 'tools' }]"
              type="button"
              @click="activeCategory = 'tools'"
            >
              Tools
            </button>
            <button
              :class="['tab-pill', { active: activeCategory === 'materials' }]"
              type="button"
              @click="activeCategory = 'materials'"
            >
              Materials
            </button>
          </div>

          <!-- Item Slots Grid -->
          <div v-if="filteredItems.length" class="item-grid">
            <button
              v-for="item in filteredItems"
              :key="item.id"
              :class="['item-slot', { selected: selectedItem?.id === item.id }]"
              type="button"
              @click="selectItem(item.id)"
            >
              <ItemGlyph :kind="item.icon" class="slot-icon" />
              <span class="slot-count">{{ item.count }}</span>
            </button>
          </div>
          <p v-else class="empty-pocket">Nothing in this pocket yet</p>
        </div>

        <!-- Right: Selected Item Details Card -->
        <div v-if="selectedItem" class="item-details-card">
          <div class="detail-icon-box">
            <ItemGlyph :kind="selectedItem.icon" class="detail-large-icon" />
          </div>

          <h3 class="detail-name">{{ selectedItem.name }}</h3>
          <p class="detail-desc">{{ selectedItem.description }}</p>

          <div class="detail-actions">
            <button class="btn-drop" type="button" @click="handleDrop">
              <span>Drop</span>
            </button>
            <button class="btn-use" type="button" @click="handleUse">
              <span>Use</span>
            </button>
          </div>
        </div>
        <div v-else class="item-details-card empty-details">
          <p class="detail-desc">Explore the village or tend your crops to fill your bag</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.inventory-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(15, 13, 11, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 400;
  padding: 16px;
  font-family: 'Zen Kaku Gothic New', system-ui, sans-serif;
  user-select: none;
}

.parchment-inventory {
  width: min(780px, 94vw);
  background: #f6eee2;
  border: 1px solid rgba(43, 33, 26, 0.32);
  border-radius: 12px;
  padding: 24px 28px 28px;
  box-shadow: 0 20px 56px rgba(0, 0, 0, 0.48);
  color: #2b231d;
  animation: popIn 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);
}

@keyframes popIn {
  from { opacity: 0; transform: translateY(8px); }
  to { opacity: 1; transform: translateY(0); }
}

.inventory-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20px;
  border-bottom: 1px solid rgba(43, 33, 26, 0.18);
  padding-bottom: 12px;
}

.header-title-wrap {
  display: flex;
  align-items: center;
  gap: 10px;
}

.bag-icon {
  width: 22px;
  height: 22px;
  color: #43362a;
}

.inventory-title {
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

/* Layout */
.inventory-layout {
  display: grid;
  grid-template-columns: 1.4fr 1fr;
  gap: 24px;
  align-items: start;
}

/* Category Tabs */
.category-tabs {
  display: flex;
  gap: 8px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.tab-pill {
  min-height: 40px;
  padding: 8px 16px;
  border-radius: 8px;
  border: 1px solid rgba(43, 33, 26, 0.18);
  background: #ece0cd;
  font-size: 13.5px;
  font-weight: 500;
  color: #4e3f32;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease;
}

.tab-pill:hover {
  background: #e3d3bd;
}

/* DESIGN.md §3a: amber marks the selected tab. */
.tab-pill.active {
  background: #d6923e;
  border-color: #8a6330;
  color: #2b211a;
  font-weight: 600;
}

/* Item Grid (5x2 slots) */
.item-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 10px;
}

.item-slot {
  position: relative;
  aspect-ratio: 1;
  background: #ece0cd;
  border: 1px solid rgba(43, 33, 26, 0.22);
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 160ms ease, border-color 160ms ease;
}

.item-slot:hover {
  background: #f2e9dc;
  border-color: #9e7849;
}

.item-slot.selected {
  background: #fbf5ed;
  border-color: #8c673b;
  box-shadow: 0 0 0 2px rgba(214, 146, 62, 0.45);
}

.item-slot:focus-visible,
.tab-pill:focus-visible,
.close-x-btn:focus-visible,
.btn-drop:focus-visible,
.btn-use:focus-visible {
  outline: 2px solid #d6923e;
  outline-offset: 2px;
}

.slot-icon {
  width: 34px;
  height: 34px;
  color: #6a4e31;
}

.slot-count {
  position: absolute;
  right: 6px;
  bottom: 4px;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  color: #3d3126;
}

.empty-pocket {
  margin: 24px 0;
  font-size: 14px;
  color: #6a5747;
}

/* Detail Card (Right side) */
.item-details-card {
  background: #efe3cf;
  border: 1px solid rgba(43, 33, 26, 0.18);
  border-radius: 10px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.empty-details {
  min-height: 200px;
  justify-content: center;
}

.detail-icon-box {
  width: 84px;
  height: 84px;
  border-radius: 8px;
  background: #f8f1e5;
  border: 1px solid rgba(43, 33, 26, 0.16);
  display: flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 14px;
}

.detail-large-icon {
  width: 54px;
  height: 54px;
  color: #7a5a36;
}

.detail-name {
  font-family: Georgia, 'Shippori Mincho', serif;
  font-size: 22px;
  font-weight: 600;
  color: #271f18;
  margin: 0 0 8px;
}

.detail-desc {
  font-size: 13.5px;
  line-height: 1.55;
  color: #544538;
  margin: 0 0 20px;
  min-height: 44px;
}

.detail-actions {
  display: flex;
  gap: 8px;
  width: 100%;
}

.btn-drop {
  flex: 1;
  min-height: 44px;
  padding: 10px;
  border: 1px solid rgba(43, 33, 26, 0.24);
  border-radius: 8px;
  background: #e2d2bb;
  color: #2b211a;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 160ms ease;
}

.btn-drop:hover {
  background: #d5c3aa;
}

.btn-use {
  flex: 1;
  min-height: 44px;
  padding: 10px;
  border: none;
  border-radius: 8px;
  background: #4e784a;
  color: #ffffff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 160ms ease;
}

.btn-use:hover {
  background: #41663d;
}

@media (max-width: 680px) {
  .inventory-layout {
    grid-template-columns: 1fr;
  }
}

@media (prefers-reduced-motion: reduce) {
  .parchment-inventory,
  .item-slot,
  .tab-pill,
  .btn-drop,
  .btn-use {
    animation: none;
    transition: none;
  }
}
</style>
