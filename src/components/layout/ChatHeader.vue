<script setup lang="ts">
import { computed } from "vue";
import { useTheme } from "@/composables/useTheme";

defineProps<{ title: string; modelLabel: string }>();
const emit = defineEmits<{ toggleSidebar: []; openSettings: [] }>();

const { mode, cycle } = useTheme();
const themeIcon = computed(() => ({ system: "i-lucide-monitor", light: "i-lucide-sun", dark: "i-lucide-moon" })[mode.value]);
</script>

<template>
  <header class="flex h-13 shrink-0 items-center gap-2 border-b border-line px-3">
    <button type="button" class="btn-icon md:hidden" aria-label="Open chat list" @click="emit('toggleSidebar')">
      <span class="i-lucide-panel-left" />
    </button>
    <div class="min-w-0 flex-1">
      <h1 class="m-0 truncate text-sm font-semibold">{{ title }}</h1>
      <p class="m-0 truncate text-xs text-sub">{{ modelLabel }}</p>
    </div>
    <button type="button" class="btn-icon" :aria-label="`Theme: ${mode}`" :title="`Theme: ${mode}`" @click="cycle">
      <span :class="themeIcon" />
    </button>
    <button type="button" class="btn-icon" aria-label="Settings" title="Settings" @click="emit('openSettings')">
      <span class="i-lucide-settings-2" />
    </button>
  </header>
</template>
