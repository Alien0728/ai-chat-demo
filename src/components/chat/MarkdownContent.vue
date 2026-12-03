<script setup lang="ts">
import type { Source } from "@shared/protocol";
import { computed } from "vue";
import { renderMarkdown } from "@/lib/markdown";

const props = defineProps<{
  content: string;
  sources?: Source[];
  streaming?: boolean;
}>();

// Sanitized by DOMPurify inside renderMarkdown, so it is safe for v-html.
const html = computed(() => renderMarkdown(props.content, { sources: props.sources }));

async function onClick(event: MouseEvent) {
  const button = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-copy-code]");
  if (!button) return;
  const code = button.closest(".code-block")?.querySelector("code")?.textContent ?? "";
  try {
    await navigator.clipboard.writeText(code);
    button.textContent = "Copied";
  } catch {
    button.textContent = "Copy failed";
  }
  setTimeout(() => (button.textContent = "Copy"), 1500);
}

// `error` does not bubble, so listen in the capture phase to hide broken images.
function onError(event: Event) {
  const target = event.target as HTMLElement;
  if (target.tagName === "IMG") target.classList.add("img-broken");
}
</script>

<template>
  <div
    class="markdown"
    :class="{ 'is-streaming': streaming }"
    @click="onClick"
    @error.capture="onError"
    v-html="html"
  />
</template>
