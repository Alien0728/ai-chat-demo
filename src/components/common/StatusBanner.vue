<script setup lang="ts">
defineProps<{ tone: "warn" | "danger" | "info"; icon: string }>();
</script>

<template>
  <div
    class="flex items-center gap-2 px-4 py-2 text-sm"
    :class="{
      'bg-mix-warn-10 text-warn': tone === 'warn',
      'bg-mix-danger-10 text-danger': tone === 'danger',
      'bg-muted text-sub': tone === 'info',
    }"
    role="status"
  >
    <span :class="icon" class="shrink-0" />
    <span class="min-w-0 flex-1"><slot /></span>
    <slot name="action" />
  </div>
</template>
