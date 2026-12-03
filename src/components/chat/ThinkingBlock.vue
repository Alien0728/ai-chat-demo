<script setup lang="ts">
import { shallowRef } from "vue";

defineProps<{ text: string; active: boolean }>();
const open = shallowRef(false);
</script>

<template>
  <div class="mb-3 rounded-lg border border-line bg-panel text-sm">
    <button
      type="button"
      class="flex w-full items-center gap-2 px-3 py-2 text-sub hover:text-fg cursor-pointer"
      :aria-expanded="open"
      @click="open = !open"
    >
      <span class="i-lucide-brain" :class="{ 'animate-pulse text-accent': active }" />
      <span>{{ active ? "Thinking…" : "Thought process" }}</span>
      <span class="ml-auto i-lucide-chevron-down transition-transform" :class="{ 'rotate-180': open }" />
    </button>
    <p v-show="open" class="m-0 whitespace-pre-wrap border-t border-line px-3 py-2 text-sub">{{ text }}</p>
  </div>
</template>
