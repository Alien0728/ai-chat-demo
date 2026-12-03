<script setup lang="ts">
import { useTemplateRef } from "vue";
import { useAutoScroll } from "@/composables/useAutoScroll";
import type { ChatMessage } from "@/types/chat";
import AssistantMessage from "./AssistantMessage.vue";
import UserMessage from "./UserMessage.vue";

const props = defineProps<{ messages: ChatMessage[]; busy: boolean }>();
const emit = defineEmits<{ retry: [messageId: string] }>();

const scroller = useTemplateRef<HTMLElement>("scroller");
const content = useTemplateRef<HTMLElement>("content");
const { following, scrollToBottom } = useAutoScroll(scroller, content);

function isLast(message: ChatMessage) {
  return props.messages.at(-1)?.id === message.id;
}

defineExpose({ scrollToBottom });
</script>

<template>
  <div class="relative min-h-0 flex-1">
    <div ref="scroller" class="scroll-thin h-full overflow-y-auto" role="log" aria-live="polite">
      <div ref="content" class="mx-auto flex max-w-3xl flex-col gap-6 px-4 pb-6 pt-4 sm:px-6">
        <template v-for="message in messages" :key="message.id">
          <UserMessage v-if="message.role === 'user'" :message="message" />
          <AssistantMessage
            v-else
            :message="message"
            :is-last="isLast(message)"
            :busy="busy"
            @retry="emit('retry', message.id)"
          />
        </template>
      </div>
    </div>
    <Transition name="fade">
      <button
        v-if="!following"
        type="button"
        class="absolute bottom-3 left-1/2 -translate-x-1/2 btn h-8 rounded-full border border-line bg-bg px-3 text-xs shadow-md"
        @click="scrollToBottom(true)"
      >
        <span class="i-lucide-arrow-down" />Jump to latest
      </button>
    </Transition>
  </div>
</template>

<style scoped>
.fade-enter-active, .fade-leave-active { transition: opacity 0.15s; }
.fade-enter-from, .fade-leave-to { opacity: 0; }
</style>
