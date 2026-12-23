<script setup lang="ts">
import { ref } from 'vue';
import { gameBridge } from '@/game/core/GameBridge';
import { useGithubStore } from '@/stores/githubStore';
import { useDialogFocus } from '@/composables/useDialogFocus';

const props = defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: []; connected: [] }>();

const dialogRef = ref<HTMLElement | null>(null);
useDialogFocus(dialogRef, () => props.open);

const github = useGithubStore();
const username = ref('');
const token = ref('');
const error = ref<string | null>(null);

async function connect() {
  if (!username.value.trim()) {
    error.value = 'Enter a GitHub username.';
    return;
  }
  error.value = null;
  await github.connect(username.value.trim(), token.value.trim() || undefined);
  if (github.error) {
    error.value = github.error;
  } else {
    gameBridge.emit({ type: 'connectGithub', username: username.value.trim(), token: token.value.trim() || undefined });
    emit('connected');
    emit('close');
  }
}

function disconnect() {
  gameBridge.emit({ type: 'disconnectGithub' });
  void github.disconnect();
}
</script>

<template>
  <div v-if="open" class="modal-backdrop" @click.self="emit('close')">
    <div ref="dialogRef" class="modal" role="dialog" aria-modal="true" aria-labelledby="github-title" tabindex="-1">
      <header class="modal-header">
        <h2 id="github-title" class="modal-title">GitHub connection</h2>
        <button class="text-close" type="button" @click="emit('close')">Close</button>
      </header>

      <p class="lead">
        Your GitHub history becomes quiet memories in the valley. Public data only — no token is stored.
        Exploration gives you time to discover them; there are no rankings or penalties.
      </p>

      <div v-if="!github.connected" class="form">
        <label class="row">
          <span class="row-label">Username</span>
          <input v-model="username" placeholder="octocat" @keyup.enter="connect" />
        </label>
        <label class="row">
          <span class="row-label">Token, for private repositories</span>
          <input v-model="token" type="password" placeholder="ghp_..." />
        </label>
        <p v-if="error" class="error">{{ error }}</p>
        <div class="actions">
          <button class="quiet-btn" type="button" @click="emit('close')">Cancel</button>
          <button class="primary-btn" type="button" :disabled="github.loading" @click="connect">
            {{ github.loading ? 'Connecting…' : 'Connect' }}
          </button>
        </div>
      </div>

      <div v-else class="form">
        <p class="connected">
          Connected as <strong>{{ github.username }}</strong>.
          {{ github.pendingCount }} keepsakes waiting to be discovered.
        </p>
        <div class="actions">
          <button class="quiet-btn" type="button" @click="disconnect">Disconnect</button>
          <button class="primary-btn" type="button" @click="emit('close')">Done</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* The Leaf at modal scale: opaque indigo, 1px boundary, one shadow. */
.modal-backdrop {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 500;
  background: var(--gk-scrim);
  font-family: var(--font-body);
}

.modal {
  display: flex;
  flex-direction: column;
  width: min(560px, 94vw);
  max-height: min(88vh, 640px);
  overflow-y: auto;
  overscroll-behavior: contain;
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

.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 16px 20px 12px;
  border-bottom: 1px solid var(--n-600);
}

.modal-title {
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

.lead {
  margin: 16px 20px 0;
  max-width: 68ch;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.45;
  color: var(--n-200);
}

.form {
  display: flex;
  flex-direction: column;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 44px;
  margin: 0 20px;
  padding: 4px 0;
}

.row + .row {
  border-top: 1px solid var(--n-600);
}

.row-label {
  font-size: 14px;
  font-weight: 500;
  line-height: 1.45;
  color: var(--n-50);
}

.row input {
  flex: 1;
  max-width: 220px;
  min-height: 36px;
  padding: 0 10px;
  border: 1px solid var(--n-600);
  border-radius: 4px;
  background: var(--n-600);
  color: var(--n-50);
  font-family: var(--font-body);
  font-size: 13px;
  font-weight: 500;
  line-height: 1.2;
}

.row input::placeholder {
  color: var(--n-200);
}

.error {
  margin: 12px 20px 0;
  font-size: 12px;
  font-weight: 400;
  line-height: 1.35;
  color: var(--gk-status-error);
}

.connected {
  margin: 16px 20px 0;
  max-width: 68ch;
  font-size: 14px;
  font-weight: 400;
  line-height: 1.45;
  color: var(--n-200);
}

.connected strong {
  color: var(--n-50);
  font-weight: 500;
}

/* One primary, one quiet; both share the row. */
.actions {
  display: flex;
  gap: 8px;
  margin: 16px 20px 20px;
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

.primary-btn:disabled {
  border-bottom-color: var(--n-600);
  background: var(--n-600);
  color: var(--n-200);
  cursor: wait;
}

@media (max-width: 520px) {
  .lead,
  .row,
  .error,
  .connected,
  .actions {
    margin-left: 12px;
    margin-right: 12px;
  }

  .modal-header {
    padding-left: 12px;
    padding-right: 12px;
  }

  .row {
    flex-direction: column;
    align-items: stretch;
    gap: 6px;
    padding: 8px 0;
  }

  .row input {
    max-width: none;
  }
}
</style>