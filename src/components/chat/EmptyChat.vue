<script setup lang="ts">
import { PROMPT_TEMPLATES } from "@/lib/templates";
import type { PromptTemplate } from "@/types/chat";

defineProps<{ mode: "mock" | "claude" | null }>();
const emit = defineEmits<{ pick: [template: PromptTemplate] }>();
const inBrowser = import.meta.env.VITE_IN_BROWSER_SERVER === "true";
</script>

<template>
  <div class="scroll-thin flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-8">
    <div class="mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-accent-fg">
      <span class="i-lucide-sparkles text-2xl" />
    </div>
    <h1 class="m-0 text-center text-2xl font-semibold">How can I help you today?</h1>
    <p class="mb-6 mt-1 text-center text-sm text-sub">
      <template v-if="mode === 'mock' && inBrowser">Demo mode: the mock server runs inside this page, so no API key or backend is needed. Try /help.</template>
      <template v-else-if="mode === 'mock'">Demo mode: answers come from a mock server, so no API key is needed.</template>
      <template v-else>Ask anything, attach files, or start from a template.</template>
    </p>
    <div class="grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      <button
        v-for="template in PROMPT_TEMPLATES"
        :key="template.id"
        type="button"
        class="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-panel p-3 text-left text-sm transition-colors hover:border-accent"
        @click="emit('pick', template)"
      >
        <span :class="template.icon" class="mt-0.5 shrink-0 text-accent" />
        <span>
          <span class="block font-medium">{{ template.title }}</span>
          <span class="line-clamp-2 text-xs text-sub">{{ template.prompt }}</span>
        </span>
      </button>
    </div>
  </div>
</template>
