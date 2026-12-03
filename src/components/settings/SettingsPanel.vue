<script setup lang="ts">
import { computed } from "vue";
import { useConfigStore } from "@/stores/config";
import { useSettingsStore } from "@/stores/settings";

const open = defineModel<boolean>("open", { required: true });

const configStore = useConfigStore();
const settingsStore = useSettingsStore();
const settings = settingsStore.settings;

const model = computed(() => configStore.findModel(settings.model));
const budgetMax = computed(() => Math.min(model.value?.contextWindow ?? 200_000, 1_000_000));

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Math.round(value) || min));
}
</script>

<template>
  <Transition name="drawer">
    <div v-if="open" class="fixed inset-0 z-40 flex justify-end">
      <div class="absolute inset-0 bg-black/30" aria-hidden="true" @click="open = false" />
      <aside class="scroll-thin relative flex h-full w-full max-w-sm flex-col gap-5 overflow-y-auto bg-bg p-5 shadow-xl" role="dialog" aria-modal="true" aria-label="Chat settings" @keydown.esc="open = false">
        <header class="flex items-center justify-between">
          <h2 class="m-0 text-lg font-semibold">Settings</h2>
          <button type="button" class="btn-icon" aria-label="Close settings" @click="open = false"><span class="i-lucide-x" /></button>
        </header>

        <label class="block">
          <span class="mb-1 block text-sm font-medium">Model</span>
          <select v-model="settings.model" class="field">
            <option v-for="m in configStore.models" :key="m.id" :value="m.id">{{ m.label }}</option>
          </select>
          <span class="mt-1 block text-xs text-sub">Context window: {{ model?.contextWindow.toLocaleString() ?? "–" }} tokens</span>
        </label>

        <fieldset v-if="model?.supportsThinking" class="m-0 border-0 p-0">
          <legend class="mb-1 text-sm font-medium">Reasoning effort</legend>
          <div class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
            <label v-for="level in ['low', 'medium', 'high'] as const" :key="level" class="cursor-pointer rounded-md py-1 text-center text-sm capitalize" :class="settings.effort === level ? 'bg-bg shadow-sm' : 'text-sub'">
              <input v-model="settings.effort" type="radio" :value="level" class="sr-only">{{ level }}
            </label>
          </div>
          <span class="mt-1 block text-xs text-sub">Higher effort thinks longer and uses more tokens.</span>
        </fieldset>

        <label v-if="model?.supportsWebSearch" class="flex items-center justify-between gap-3">
          <span>
            <span class="block text-sm font-medium">Web search</span>
            <span class="block text-xs text-sub">Let the model search the web and cite sources.</span>
          </span>
          <input v-model="settings.webSearch" type="checkbox" class="h-4 w-4 accent-[var(--accent)]">
        </label>

        <label class="block">
          <span class="mb-1 block text-sm font-medium">System prompt</span>
          <textarea v-model="settings.systemPrompt" rows="5" class="field resize-y" placeholder="Instructions for every reply…" />
        </label>

        <label class="block">
          <span class="mb-1 flex justify-between text-sm font-medium">Max output tokens <span class="tabular-nums text-sub">{{ settings.maxTokens.toLocaleString() }}</span></span>
          <input v-model.number="settings.maxTokens" type="range" min="256" max="64000" step="256" class="w-full accent-[var(--accent)]" @change="settings.maxTokens = clamp(settings.maxTokens, 256, 64000)">
        </label>

        <label class="block">
          <span class="mb-1 flex justify-between text-sm font-medium">Context budget <span class="tabular-nums text-sub">{{ settings.contextBudget.toLocaleString() }}</span></span>
          <input v-model.number="settings.contextBudget" type="range" min="2000" :max="budgetMax" step="1000" class="w-full accent-[var(--accent)]">
          <span class="mt-1 block text-xs text-sub">Older messages are left out when a request would be larger than this.</span>
        </label>

        <label class="block">
          <span class="mb-1 flex justify-between text-sm font-medium">History messages <span class="tabular-nums text-sub">{{ settings.historyLimit }}</span></span>
          <input v-model.number="settings.historyLimit" type="range" min="1" max="100" step="1" class="w-full accent-[var(--accent)]">
          <span class="mt-1 block text-xs text-sub">How many earlier messages are sent with each question.</span>
        </label>

        <button type="button" class="btn-ghost self-start border border-line" @click="settingsStore.reset()">
          <span class="i-lucide-rotate-ccw" />Reset to defaults
        </button>
      </aside>
    </div>
  </Transition>
</template>

<style scoped>
.drawer-enter-active, .drawer-leave-active { transition: opacity 0.2s; }
.drawer-enter-active aside, .drawer-leave-active aside { transition: transform 0.2s ease; }
.drawer-enter-from, .drawer-leave-to { opacity: 0; }
.drawer-enter-from aside, .drawer-leave-to aside { transform: translateX(100%); }
</style>
