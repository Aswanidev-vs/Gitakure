<script setup lang="ts">
import type { InventoryItem, ItemIcon } from '@/types';
import { SHOP, SELL_PRICES } from '@/game/systems/EconomySystem';
import ItemGlyph from './ItemGlyph.vue';

const props = defineProps<{ open: boolean; coins: number; items: InventoryItem[] }>();
const emit = defineEmits<{ close: []; buy: [id: string]; sell: [id: string] }>();

const sellable = (): InventoryItem[] => props.items.filter((i) => SELL_PRICES[i.id] !== undefined && i.count > 0);
const glyphFor = (id: string): ItemIcon => id === 'seed' ? 'flower' : (id as ItemIcon);
</script>

<template>
  <div v-if="open" class="shop-backdrop" @click.self="emit('close')">
    <div class="shop-card" role="dialog" aria-modal="true" aria-label="Village Shop">
      <header class="shop-header">
        <h2>Village Store</h2>
        <span class="coin-purse" aria-label="Coins">{{ coins }} coins</span>
        <button class="close-btn" type="button" aria-label="Close shop" @click="emit('close')">✕</button>
      </header>
      <div class="shop-columns">
        <section>
          <h3>Buy</h3>
          <div v-for="item in SHOP" :key="item.id" class="shop-row">
            <ItemGlyph :kind="glyphFor(item.id)" class="shop-glyph" />
            <div class="row-info"><strong>{{ item.label }}</strong><small>{{ item.description }}</small></div>
            <button type="button" :disabled="coins < item.price" @click="emit('buy', item.id)">{{ item.price }}c</button>
          </div>
        </section>
        <section>
          <h3>Sell</h3>
          <div v-if="sellable().length === 0" class="empty-note">Forage in the village to sell goods.</div>
          <div v-for="item in sellable()" :key="item.id" class="shop-row">
            <ItemGlyph :kind="item.icon" class="shop-glyph" />
            <div class="row-info"><strong>{{ item.name }}</strong><small>{{ item.count }} carried</small></div>
            <button type="button" @click="emit('sell', item.id)">+{{ SELL_PRICES[item.id] }}c</button>
          </div>
        </section>
      </div>
      <footer class="shop-footer">Press B to close · Earn coins by selling forage and fish</footer>
    </div>
  </div>
</template>

<style scoped>
.shop-backdrop { position: fixed; inset: 0; z-index: 40; display: grid; place-items: center; background: rgba(24, 18, 12, 0.55); backdrop-filter: blur(3px); }
.shop-card { width: min(720px, 92vw); max-height: 86vh; overflow: auto; background: #f6ecd9; color: #2b211a; border: 2px solid #8a6b43; border-radius: 16px; padding: 24px; box-shadow: 0 18px 50px rgba(0,0,0,.35); }
.shop-header { display: flex; align-items: center; gap: 16px; border-bottom: 1px solid rgba(90,60,30,.25); padding-bottom: 12px; }
.shop-header h2 { font-family: Georgia, serif; font-size: 22px; margin: 0; flex: 1; }
.coin-purse { font-weight: 700; color: #7a5a20; }
.close-btn, .shop-row button { font: inherit; border: 1px solid #9a7a4e; border-radius: 8px; background: #efe0c2; color: #33251a; padding: 4px 10px; cursor: pointer; }
.close-btn { background: transparent; }
.shop-row button:disabled { opacity: .45; cursor: default; }
.shop-columns { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-top: 16px; }
.shop-columns h3 { font-family: Georgia, serif; font-size: 16px; margin: 0 0 8px; }
.shop-row { display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px dashed rgba(90,60,30,.2); }
.shop-glyph { width: 26px; height: 26px; color: #7a5a33; }
.row-info { flex: 1; display: flex; flex-direction: column; }
.row-info small { color: #6a553d; }
.empty-note { color: #6a553d; font-size: 13px; }
.shop-footer { margin-top: 16px; color: #6a553d; font-size: 12px; }
@media (max-width: 640px) { .shop-columns { grid-template-columns: 1fr; } }
</style>
