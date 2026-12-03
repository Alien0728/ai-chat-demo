<script setup lang="ts">
import { computed, shallowRef } from "vue";
import type { ChatMessage } from "@/types/chat";
import MarkdownContent from "./MarkdownContent.vue";
import MessageNotice from "./MessageNotice.vue";
import SourceList from "./SourceList.vue";
import ThinkingBlock from "./ThinkingBlock.vue";
import TypingDots from "./TypingDots.vue";

const props = defineProps<{ message: ChatMessage; isLast: boolean; busy: boolean }>();
const emit = defineEmits<{ retry: [] }>();

const isStreaming = computed(() => props.message.status === "streaming");
const isWaiting = computed(() => props.message.status === "pending" && !props.message.content && !props.message.thinking);
const isFinal = computed(() => !["pending", "streaming", "retrying"].includes(props.message.status ?? ""));
// When a notice is shown (stopped, cut off, refusal, max tokens) it has its own Regenerate button.
const showFooterRegenerate = computed(
  () => props.isLast && props.message.status === "done" && !["refusal", "max_tokens"].includes(props.message.stopReason ?? ""),
);
const usageText = computed(() => {
  const u = props.message.usage;
  if (!u) return "";
  return `${u.inputTokens.toLocaleString()} in · ${u.outputTokens.toLocaleString()} out`;
});

const copied = shallowRef(false);
async function copyAnswer() {
  try {
    await navigator.clipboard.writeText(props.message.content);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  } catch {
    /* clipboard blocked: ignore */
  }
}
</script>

<template>
  <article class="group" :aria-busy="!isFinal">
    <ThinkingBlock v-if="message.thinking" :text="message.thinking" :active="isStreaming && !message.content" />

    <div v-if="message.searchStatus" class="mb-2 flex items-center gap-2 text-sm text-sub">
      <span class="i-lucide-globe" :class="{ 'animate-pulse': isStreaming }" />{{ message.searchStatus }}
    </div>

    <div v-if="message.fallback" class="mb-2 flex items-center gap-2 text-xs text-sub">
      <span class="i-lucide-shuffle" />
      {{ message.fallback.from }} declined, so {{ message.fallback.to }} continued this answer.
    </div>

    <TypingDots v-if="isWaiting" />
    <MarkdownContent v-if="message.content" :content="message.content" :sources="message.sources" :streaming="isStreaming" />

    <SourceList v-if="message.sources?.length && isFinal" :sources="message.sources" />

    <MessageNotice :message="message" :can-retry="isLast && !busy" @retry="emit('retry')" />

    <footer v-if="isFinal && message.content" class="mt-2 flex items-center gap-1 text-xs text-sub">
      <button type="button" class="btn-icon" :aria-label="copied ? 'Copied' : 'Copy answer'" :title="copied ? 'Copied' : 'Copy'" @click="copyAnswer">
        <span :class="copied ? 'i-lucide-check text-ok' : 'i-lucide-copy'" />
      </button>
      <button v-if="showFooterRegenerate" type="button" class="btn-icon" aria-label="Regenerate" title="Regenerate" :disabled="busy" @click="emit('retry')">
        <span class="i-lucide-rotate-ccw" />
      </button>
      <span v-if="usageText" class="ml-1" title="Tokens used by this request">{{ usageText }}</span>
      <span v-if="message.model" class="ml-auto hidden sm:inline opacity-0 transition-opacity group-hover:opacity-100">{{ message.model }}</span>
    </footer>
  </article>
</template>
