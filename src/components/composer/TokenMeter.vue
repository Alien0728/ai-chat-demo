<script setup lang="ts">
import { computed } from "vue";

const props = defineProps<{
  /** Estimated input tokens of the next request (system + history + draft + files). */
  used: number;
  /** The user's context budget for one request. */
  budget: number;
  maxOutput: number;
  /** Older messages left out to fit the budget or history limit. */
  dropped: number;
  messagesSent: number;
}>();

const ratio = computed(() => Math.min(1, props.used / props.budget));
const level = computed(() => (ratio.value >= 0.9 ? "danger" : ratio.value >= 0.7 ? "warn" : "ok"));
const barColor = computed(() => ({ ok: "bg-accent", warn: "bg-warn", danger: "bg-danger" })[level.value]);
const textColor = computed(() => ({ ok: "text-sub", warn: "text-warn", danger: "text-danger" })[level.value]);

function compact(n: number) {
  return n >= 10_000 ? `${(n / 1000).toFixed(n >= 100_000 ? 0 : 1)}k` : n.toLocaleString();
}

const tooltip = computed(() =>
  [
    `Estimated input: ~${props.used.toLocaleString()} tokens`,
    `Context budget: ${props.budget.toLocaleString()} tokens`,
    `Max output: ${props.maxOutput.toLocaleString()} tokens`,
    `Messages sent: ${props.messagesSent}${props.dropped ? ` (${props.dropped} older left out)` : ""}`,
  ].join("\n"),
);
</script>

<template>
  <div class="flex items-center gap-2 text-xs" :class="textColor" :title="tooltip">
    <div
      class="h-1.5 w-16 overflow-hidden rounded-full bg-muted sm:w-24"
      role="meter"
      aria-label="Context usage"
      :aria-valuenow="used"
      :aria-valuemax="budget"
    >
      <div class="h-full rounded-full transition-all" :class="barColor" :style="{ width: `${Math.max(2, ratio * 100)}%` }" />
    </div>
    <span class="whitespace-nowrap tabular-nums">~{{ compact(used) }} / {{ compact(budget) }}</span>
    <span v-if="dropped" class="hidden whitespace-nowrap sm:inline">· {{ dropped }} older not sent</span>
  </div>
</template>
