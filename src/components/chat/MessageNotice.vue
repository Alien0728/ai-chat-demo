<script setup lang="ts">
import { computed } from "vue";
import { useCountdown } from "@/composables/useCountdown";
import { useChatStore } from "@/stores/chat";
import type { ChatMessage } from "@/types/chat";

const props = defineProps<{ message: ChatMessage; canRetry: boolean }>();
const emit = defineEmits<{ retry: [] }>();

const chat = useChatStore();
const waitSeconds = useCountdown(() => chat.rateLimitedUntil);

type Tone = "info" | "warn" | "danger";
interface Notice {
  tone: Tone;
  icon: string;
  text: string;
  action?: string;
}

const notice = computed<Notice | null>(() => {
  const m = props.message;
  if (m.status === "retrying") {
    return { tone: "warn", icon: "i-lucide-refresh-cw animate-spin", text: `Connection problem. Retrying automatically (${m.retryAttempt}/2)…` };
  }
  if (m.status === "stopped") return { tone: "info", icon: "i-lucide-square", text: "You stopped this answer.", action: "Regenerate" };
  if (m.status === "interrupted") {
    return { tone: "warn", icon: "i-lucide-unplug", text: `The answer was cut off. ${m.error?.message ?? ""}`, action: "Regenerate" };
  }
  if (m.status === "error" && m.error) {
    if (m.error.code === "rate_limited") {
      return {
        tone: "warn",
        icon: "i-lucide-timer",
        text: waitSeconds.value > 0 ? `Rate limit reached. You can try again in ${waitSeconds.value}s.` : "Rate limit is over. You can try again now.",
        action: "Retry",
      };
    }
    const icon = m.error.code === "offline" || m.error.code === "network" ? "i-lucide-wifi-off" : "i-lucide-circle-alert";
    return { tone: "danger", icon, text: m.error.message, action: m.error.retryable ? "Retry" : undefined };
  }
  if (m.status === "done" && m.stopReason === "refusal") {
    return { tone: "warn", icon: "i-lucide-shield-alert", text: "The model declined to answer this request. Try asking in a different way.", action: "Regenerate" };
  }
  if (m.status === "done" && m.stopReason === "max_tokens") {
    return { tone: "info", icon: "i-lucide-scissors", text: "The answer reached the max output length. Raise “Max output tokens” in Settings to get longer answers.", action: "Regenerate" };
  }
  return null;
});

const retryDisabled = computed(() => chat.isBusy || waitSeconds.value > 0);
const toneClass: Record<Tone, string> = {
  info: "border-line bg-panel text-sub",
  warn: "border-mix-warn-40 bg-mix-warn-8 text-warn",
  danger: "border-mix-danger-40 bg-mix-danger-8 text-danger",
};
</script>

<template>
  <div
    v-if="notice"
    class="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-sm"
    :class="toneClass[notice.tone]"
    role="status"
  >
    <span :class="notice.icon" class="shrink-0" />
    <span class="min-w-0 flex-1">{{ notice.text }}</span>
    <button
      v-if="notice.action && canRetry"
      type="button"
      class="btn h-7 border border-current px-2.5 text-xs"
      :disabled="retryDisabled"
      @click="emit('retry')"
    >
      <span class="i-lucide-rotate-ccw" />{{ notice.action }}
    </button>
  </div>
</template>
