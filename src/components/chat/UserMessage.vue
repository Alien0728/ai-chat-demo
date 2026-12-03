<script setup lang="ts">
import { formatBytes } from "@/lib/files";
import type { ChatMessage } from "@/types/chat";

defineProps<{ message: ChatMessage }>();
</script>

<template>
  <div class="flex flex-col items-end gap-2">
    <ul v-if="message.attachments?.length" class="m-0 flex list-none flex-wrap justify-end gap-2 p-0">
      <li v-for="file in message.attachments" :key="file.id">
        <img
          v-if="file.kind === 'image' && file.data"
          :src="`data:${file.mediaType};base64,${file.data}`"
          :alt="file.name"
          class="block max-h-40 max-w-56 rounded-lg border border-line object-cover"
        >
        <span v-else class="flex items-center gap-2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-sm">
          <span :class="file.kind === 'image' ? 'i-lucide-image' : 'i-lucide-file-text'" class="text-sub" />
          <span class="max-w-40 truncate">{{ file.name }}</span>
          <span class="text-xs text-sub">{{ formatBytes(file.size) }}</span>
        </span>
      </li>
    </ul>
    <p v-if="message.content" class="m-0 max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[var(--bubble)] px-4 py-2.5">{{ message.content }}</p>
  </div>
</template>
