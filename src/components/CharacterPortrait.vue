<script setup lang="ts">
/**
 * Code-drawn storybook bust portraits. Built from layered SVG shapes with a
 * warm golden-hour backdrop and soft painterly shading, so the game ships no
 * external illustration assets. The figure is framed so it crops cleanly into
 * the circular HUD medallion as well as the rectangular dialogue frame.
 */
import { computed, useId } from 'vue'

type PortraitKind = 'traveler' | 'mika' | 'elder' | 'elderWoman' | 'child' | 'maiden' | 'farmer'

const props = withDefaults(defineProps<{ kind?: PortraitKind }>(), { kind: 'traveler' })

const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '')

const palette = computed(() => {
  switch (props.kind) {
    case 'mika':
      return { skin: '#f0c39c', skinShade: '#dca77f', hair: '#33262a', hairLight: '#52404a', cloth: '#b25b3c', clothDark: '#8e3f2f', trim: '#ede7d6', accent: '#d9a441', eye: '#4a2f2a' }
    case 'elder':
      return { skin: '#e6b994', skinShade: '#c99874', hair: '#d8d3c9', hairLight: '#f4f0e6', cloth: '#2e4a6e', clothDark: '#1f3550', trim: '#e8dfc9', accent: '#ede7d6', eye: '#4a3a2e' }
    case 'elderWoman':
      return { skin: '#e8bd99', skinShade: '#c99a76', hair: '#cfc9c2', hairLight: '#efeae2', cloth: '#7a3b34', clothDark: '#5a2a26', trim: '#e8dfc9', accent: '#d9a441', eye: '#4a332e' }
    case 'child':
      return { skin: '#f1c7a6', skinShade: '#dcaa86', hair: '#3b2c27', hairLight: '#5b453b', cloth: '#5f6b3e', clothDark: '#44502d', trim: '#e8dfc9', accent: '#d9a441', eye: '#3f2b25' }
    case 'maiden':
      return { skin: '#efc3a1', skinShade: '#d9a582', hair: '#2e2523', hairLight: '#4d3b36', cloth: '#ede7d6', clothDark: '#cdc3a8', trim: '#2e4a6e', accent: '#b25b3c', eye: '#402c26' }
    case 'farmer':
      return { skin: '#dfae87', skinShade: '#bf906d', hair: '#4a382c', hairLight: '#6b5240', cloth: '#8e8a7e', clothDark: '#6e6a5e', trim: '#ede7d6', accent: '#d9a441', eye: '#433026' }
    default:
      return { skin: '#edc09a', skinShade: '#d3a077', hair: '#3a2b26', hairLight: '#5c463b', cloth: '#ede7d6', clothDark: '#cdc3a8', trim: '#2e4a6e', accent: '#d9a441', eye: '#4a332a' }
  }
})
</script>

<template>
  <svg class="character-portrait" viewBox="0 0 240 290" preserveAspectRatio="xMidYMid slice" role="img" :aria-label="`Portrait of ${kind}`">
    <defs>
      <radialGradient :id="`${uid}-bg`" cx="50%" cy="32%" r="82%">
        <stop offset="0%" stop-color="#ffe9b8" />
        <stop offset="34%" stop-color="#efb56c" />
        <stop offset="68%" stop-color="#b46b4c" />
        <stop offset="100%" stop-color="#553330" />
      </radialGradient>
      <radialGradient :id="`${uid}-halo`" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#fff4d4" stop-opacity="0.78" />
        <stop offset="100%" stop-color="#fff4d4" stop-opacity="0" />
      </radialGradient>
      <linearGradient :id="`${uid}-cloth`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" :stop-color="palette.cloth" />
        <stop offset="100%" :stop-color="palette.clothDark" />
      </linearGradient>
      <linearGradient :id="`${uid}-skin`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" :stop-color="palette.skin" />
        <stop offset="70%" :stop-color="palette.skin" />
        <stop offset="100%" :stop-color="palette.skinShade" />
      </linearGradient>
      <linearGradient :id="`${uid}-hair`" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" :stop-color="palette.hairLight" />
        <stop offset="45%" :stop-color="palette.hair" />
        <stop offset="100%" :stop-color="palette.hair" />
      </linearGradient>
      <radialGradient :id="`${uid}-vignette`" cx="50%" cy="42%" r="72%">
        <stop offset="55%" stop-color="#1e120d" stop-opacity="0" />
        <stop offset="100%" stop-color="#1e120d" stop-opacity="0.42" />
      </radialGradient>
    </defs>

    <!-- warm golden-hour backdrop -->
    <rect width="240" height="290" :fill="`url(#${uid}-bg)`" />
    <path d="M0 234 Q42 212 86 226 T164 220 T240 232 V290 H0Z" fill="#4a3026" opacity="0.36" />
    <path d="M0 256 Q54 240 110 252 T240 246 V290 H0Z" fill="#2b1c18" opacity="0.42" />
    <circle cx="120" cy="108" r="90" :fill="`url(#${uid}-halo)`" />
    <circle cx="38" cy="62" r="2.2" fill="#ffeec4" opacity="0.55" />
    <circle cx="204" cy="86" r="1.6" fill="#ffeec4" opacity="0.45" />
    <circle cx="190" cy="40" r="2.6" fill="#ffeec4" opacity="0.3" />

    <!-- back hair -->
    <path
      d="M56 108 C56 46 88 26 120 26 C152 26 184 46 184 108 L184 158 C184 182 168 196 150 196 L90 196 C72 196 56 182 56 158 Z"
      :fill="`url(#${uid}-hair)`"
    />
    <path d="M74 88 C78 58 98 42 124 38" :stroke="palette.hairLight" stroke-width="5" stroke-linecap="round" fill="none" opacity="0.5" />

    <!-- shoulders / garment -->
    <path
      d="M24 290 C24 226 62 196 100 188 L140 188 C178 196 216 226 216 290 Z"
      :fill="`url(#${uid}-cloth)`"
      stroke="#2c1a12"
      stroke-opacity="0.25"
      stroke-width="1.2"
    />

    <!-- garment details -->
    <template v-if="kind === 'mika' || kind === 'elderWoman' || kind === 'maiden'">
      <path d="M100 188 L120 226 L89 268 L70 240 Z" :fill="palette.trim" />
      <path d="M140 188 L120 226 L151 268 L170 240 Z" :fill="palette.trim" />
      <path d="M120 226 L120 290" :stroke="palette.clothDark" stroke-width="3" />
      <circle cx="160" cy="252" r="4" :fill="palette.accent" opacity="0.8" />
      <circle cx="176" cy="268" r="3" :fill="palette.accent" opacity="0.7" />
      <circle cx="70" cy="262" r="3.5" :fill="palette.accent" opacity="0.7" />
    </template>
    <template v-else-if="kind === 'traveler'">
      <path d="M98 188 L120 232 L102 290 L82 290 L86 220 Z" :fill="palette.trim" opacity="0.6" />
      <path d="M142 188 L120 232 L138 290 L158 290 L154 220 Z" :fill="palette.trim" opacity="0.6" />
      <rect x="86" y="238" width="68" height="14" rx="7" :fill="palette.trim" />
      <circle cx="120" cy="245" r="4.5" :fill="palette.accent" />
    </template>
    <template v-else>
      <path d="M98 188 L120 226 L142 188 L134 290 L106 290 Z" :fill="palette.trim" opacity="0.5" />
    </template>

    <!-- soft folds and shoulder rim light -->
    <path d="M64 244 C74 262 82 276 86 290" :stroke="palette.clothDark" stroke-width="4" fill="none" stroke-linecap="round" opacity="0.45" />
    <path d="M176 244 C166 262 158 276 154 290" :stroke="palette.clothDark" stroke-width="4" fill="none" stroke-linecap="round" opacity="0.45" />
    <path d="M34 252 C40 224 66 200 98 191" stroke="#ffe7bb" stroke-width="2.2" fill="none" stroke-linecap="round" opacity="0.32" />
    <path d="M154 191 C182 200 204 222 210 250" stroke="#ffe7bb" stroke-width="2.2" fill="none" stroke-linecap="round" opacity="0.24" />

    <!-- neck with a soft shadow under the chin -->
    <path d="M104 164 L136 164 L136 200 L104 200 Z" :fill="palette.skinShade" />
    <ellipse cx="120" cy="180" rx="17" ry="9" fill="#3a1f15" opacity="0.28" />

    <!-- face -->
    <path
      d="M120 52 C156 52 174 74 174 108 C174 146 152 178 120 178 C88 178 66 146 66 108 C66 74 84 52 120 52 Z"
      :fill="`url(#${uid}-skin)`"
      stroke="#3a2318"
      stroke-opacity="0.18"
      stroke-width="1.2"
    />
    <!-- jaw shade + forehead light + warm rim -->
    <path d="M88 160 Q120 184 152 160 Q142 176 120 179 Q98 176 88 160 Z" :fill="palette.skinShade" opacity="0.45" />
    <ellipse cx="112" cy="74" rx="26" ry="11" fill="#fff6e0" opacity="0.22" />
    <path d="M164 102 C171 120 167 142 153 156" stroke="#ffe6b8" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.32" />
    <ellipse cx="64" cy="118" rx="9" ry="14" :fill="palette.skinShade" />
    <ellipse cx="176" cy="118" rx="9" ry="14" :fill="palette.skinShade" />

    <!-- cheeks -->
    <ellipse cx="88" cy="142" rx="14" ry="8" :fill="palette.accent" opacity="0.32" />
    <ellipse cx="152" cy="142" rx="14" ry="8" :fill="palette.accent" opacity="0.32" />

    <!-- eyes -->
    <g>
      <path d="M82 116 Q94 103 108 116 Q94 127 82 116 Z" fill="#fffaf0" />
      <path d="M132 116 Q146 103 158 116 Q146 127 132 116 Z" fill="#fffaf0" />
      <ellipse cx="95" cy="116" rx="6.5" ry="7.5" :fill="palette.eye" />
      <ellipse cx="145" cy="116" rx="6.5" ry="7.5" :fill="palette.eye" />
      <ellipse cx="95" cy="116" rx="3.2" ry="4" fill="#1d120e" opacity="0.45" />
      <ellipse cx="145" cy="116" rx="3.2" ry="4" fill="#1d120e" opacity="0.45" />
      <circle cx="97" cy="113" r="2.4" fill="#fff" />
      <circle cx="147" cy="113" r="2.4" fill="#fff" />
      <circle cx="93" cy="119.5" r="1.1" fill="#ffd9a8" opacity="0.8" />
      <circle cx="143" cy="119.5" r="1.1" fill="#ffd9a8" opacity="0.8" />
    </g>
    <path d="M80 106 Q94 97 110 105" :stroke="palette.hair" stroke-width="3.5" fill="none" stroke-linecap="round" />
    <path d="M130 106 Q146 97 160 105" :stroke="palette.hair" stroke-width="3.5" fill="none" stroke-linecap="round" />

    <!-- nose + smile -->
    <path d="M120 128 L116 140 L122 141" :stroke="palette.skinShade" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round" />
    <path d="M107 152 Q120 164 133 152" stroke="#9a5548" stroke-width="2.6" fill="none" stroke-linecap="round" />
    <path d="M113 161 Q120 165 127 161" stroke="#e7a48e" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.55" />

    <!-- front hair: variant silhouettes -->
    <template v-if="kind === 'mika' || kind === 'maiden' || kind === 'elderWoman'">
      <path
        :d="kind === 'elderWoman'
          ? 'M62 104 C60 50 92 34 120 34 C148 34 180 50 178 104 C166 82 150 70 134 68 C120 90 96 96 62 104 Z'
          : 'M62 108 C58 48 92 32 120 32 C150 32 182 50 178 108 C168 80 152 66 138 64 C124 92 96 100 62 108 Z'"
        :fill="`url(#${uid}-hair)`"
      />
      <path d="M150 60 C170 70 180 92 176 124 L166 116 C168 88 160 74 150 60 Z" :fill="palette.hair" />
      <path d="M88 80 C98 58 116 46 136 42" :stroke="palette.hairLight" stroke-width="4" fill="none" stroke-linecap="round" opacity="0.5" />
    </template>
    <template v-else-if="kind === 'farmer'">
      <path d="M62 100 C62 58 90 42 120 42 C150 42 178 58 178 100 C162 78 140 70 120 70 C96 70 78 82 62 100 Z" :fill="`url(#${uid}-hair)`" />
      <path d="M90 70 C100 56 114 48 130 46" :stroke="palette.hairLight" stroke-width="3.5" fill="none" stroke-linecap="round" opacity="0.45" />
    </template>
    <template v-else-if="kind === 'child'">
      <path d="M60 110 C56 52 90 34 120 34 C150 34 184 52 180 110 C170 80 152 62 138 60 C118 84 92 96 60 110 Z" :fill="`url(#${uid}-hair)`" />
      <circle cx="66" cy="78" r="16" :fill="palette.hair" />
      <circle cx="174" cy="78" r="16" :fill="palette.hair" />
      <path d="M90 76 C100 56 116 46 134 42" :stroke="palette.hairLight" stroke-width="4" fill="none" stroke-linecap="round" opacity="0.5" />
    </template>
    <template v-else>
      <path
        d="M60 112 C56 48 92 30 120 30 C150 30 184 48 180 112 C170 86 154 72 138 70 C132 88 112 98 92 96 C78 94 68 100 60 112 Z"
        :fill="`url(#${uid}-hair)`"
      />
      <path d="M140 66 C162 72 176 92 172 126 L162 118 C164 92 156 76 140 66 Z" :fill="palette.hair" />
      <path d="M88 78 C98 56 116 44 136 40" :stroke="palette.hairLight" stroke-width="4" fill="none" stroke-linecap="round" opacity="0.5" />
    </template>

    <!-- signature accessories -->
    <g v-if="kind === 'mika'" transform="translate(158 66)">
      <ellipse cx="0" cy="-9" rx="5" ry="9" :fill="palette.accent" />
      <ellipse cx="9" cy="0" rx="9" ry="5" :fill="palette.accent" />
      <ellipse cx="0" cy="9" rx="5" ry="9" :fill="palette.accent" />
      <ellipse cx="-9" cy="0" rx="9" ry="5" :fill="palette.accent" />
      <circle cx="0" cy="0" r="4" fill="#f6d27a" />
      <circle cx="-1.2" cy="-1.2" r="1.4" fill="#fff6d8" opacity="0.85" />
    </g>
    <g v-if="kind === 'farmer'">
      <ellipse cx="120" cy="62" rx="92" ry="20" :fill="palette.accent" />
      <path d="M78 60 Q120 20 162 60 Z" :fill="palette.accent" />
      <path d="M78 60 Q120 46 162 60" :stroke="palette.clothDark" stroke-width="4" fill="none" />
      <path d="M42 62 Q120 45 198 62" stroke="#fff0c8" stroke-width="2" fill="none" opacity="0.35" />
      <path d="M88 42 Q120 27 152 42" stroke="#fff0c8" stroke-width="2" fill="none" opacity="0.3" />
    </g>
    <g v-if="kind === 'maiden'">
      <path d="M62 108 Q70 132 78 150" :stroke="palette.hair" stroke-width="10" fill="none" stroke-linecap="round" />
      <path d="M63 110 Q70 130 76 146" :stroke="palette.hairLight" stroke-width="2.5" fill="none" stroke-linecap="round" opacity="0.4" />
    </g>

    <!-- gentle edge vignette so the bust sits inside circular crops -->
    <rect width="240" height="290" :fill="`url(#${uid}-vignette)`" pointer-events="none" />
  </svg>
</template>

<style scoped>
.character-portrait {
  display: block;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
</style>
