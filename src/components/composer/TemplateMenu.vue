<script setup lang="ts">
import { onBeforeUnmount, onMounted, shallowRef, useTemplateRef } from "vue";
import { PROMPT_TEMPLATES } from "@/lib/templates";
import type { PromptTemplate } from "@/types/chat";

const emit = defineEmits<{ pick: [template: PromptTemplate] }>();
const open = shallowRef(false);
const root = useTemplateRef<HTMLElement>("root");

function choose(template: PromptTemplate) {
  open.value = false;
  emit("pick", template);
}
function onDocClick(event: MouseEvent) {
  if (open.value && root.value && !root.value.contains(event.target as Node)) open.value = false;
}
function onKey(event: KeyboardEvent) {
  if (event.key === "Escape") open.value = false;
}
onMounted(() => {
  document.addEventListener("click", onDocClick);
  document.addEventListener("keydown", onKey);
});
onBeforeUnmount(() => {
  document.removeEventListener("click", onDocClick);
  document.removeEventListener("keydown", onKey);
});
</script>

<template>
  <div ref="root" class="relative">
    <button type="button" class="btn-icon" aria-label="Prompt templates" title="Prompt templates" :aria-expanded="open" @click="open = !open">
      <span class="i-lucide-layout-template" />
    </button>
    <div v-if="open" class="absolute bottom-10 left-0 z-20 w-64 rounded-xl border border-line bg-bg p-1 shadow-lg" role="menu">
      <button
        v-for="template in PROMPT_TEMPLATES"
        :key="template.id"
        type="button"
        role="menuitem"
        class="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-muted"
        @click="choose(template)"
      >
        <span :class="template.icon" class="text-accent" />{{ template.title }}
      </button>
    </div>
  </div>
</template>
