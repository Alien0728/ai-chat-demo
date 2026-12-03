<script setup lang="ts">
import { formatBytes } from "@/lib/files";
import type { Attachment } from "@/types/chat";

defineProps<{ files: Attachment[] }>();
const emit = defineEmits<{ remove: [id: string] }>();
</script>

<template>
  <ul class="m-0 flex list-none flex-wrap gap-2 p-0 px-3 pt-3">
    <li v-for="file in files" :key="file.id" class="flex items-center gap-2 rounded-lg border border-line bg-panel py-1 pl-1 pr-1.5 text-sm">
      <img
        v-if="file.kind === 'image' && file.data"
        :src="`data:${file.mediaType};base64,${file.data}`"
        :alt="file.name"
        class="h-8 w-8 rounded-md object-cover"
      >
      <span v-else class="flex h-8 w-8 items-center justify-center rounded-md bg-muted text-sub"><span class="i-lucide-file-text" /></span>
      <span class="max-w-32 truncate">{{ file.name }}</span>
      <span class="text-xs text-sub">{{ formatBytes(file.size) }}</span>
      <button type="button" class="btn-icon h-6 w-6" :aria-label="`Remove ${file.name}`" @click="emit('remove', file.id)">
        <span class="i-lucide-x" />
      </button>
    </li>
  </ul>
</template>
