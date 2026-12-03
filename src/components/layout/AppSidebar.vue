<script setup lang="ts">
import { computed, shallowRef } from "vue";
import type { ChatSession } from "@/types/chat";
import SessionItem from "./SessionItem.vue";

const props = defineProps<{
  sessions: ChatSession[];
  activeId: string | null;
  streamingSessionId: string | null;
  mode: "mock" | "claude" | null;
}>();
const emit = defineEmits<{
  new: [];
  select: [id: string];
  rename: [id: string, title: string];
  remove: [id: string];
}>();

const query = shallowRef("");
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  const withMessages = props.sessions.filter((s) => s.messages.length > 0 || s.id === props.activeId);
  return q ? withMessages.filter((s) => s.title.toLowerCase().includes(q)) : withMessages;
});
</script>

<template>
  <nav class="flex h-full w-full flex-col bg-panel" aria-label="Chat history">
    <div class="flex items-center gap-2 p-3">
      <button type="button" class="btn-primary flex-1" @click="emit('new')">
        <span class="i-lucide-plus" />New chat
      </button>
    </div>
    <div class="px-3 pb-2">
      <label class="relative block">
        <span class="i-lucide-search pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sub text-sm" />
        <input v-model="query" type="search" class="field h-8 pl-8 text-sm" placeholder="Search chats" aria-label="Search chats">
      </label>
    </div>

    <ul v-if="filtered.length" class="scroll-thin m-0 flex-1 list-none space-y-0.5 overflow-y-auto px-2 pb-2">
      <SessionItem
        v-for="session in filtered"
        :key="session.id"
        :session="session"
        :active="session.id === activeId"
        :streaming="session.id === streamingSessionId"
        @select="emit('select', session.id)"
        @rename="(title) => emit('rename', session.id, title)"
        @remove="emit('remove', session.id)"
      />
    </ul>
    <div v-else class="flex flex-1 flex-col items-center justify-center gap-1 px-6 text-center text-sm text-sub">
      <span class="i-lucide-messages-square text-2xl" />
      <span>{{ query ? "No chats match your search." : "No chats yet. Your conversations will appear here." }}</span>
    </div>

    <div class="border-t border-line px-3 py-2.5 text-xs text-sub">
      <span class="inline-flex items-center gap-1.5">
        <span class="h-2 w-2 rounded-full" :class="mode === 'claude' ? 'bg-ok' : mode === 'mock' ? 'bg-warn' : 'bg-danger'" />
        {{ mode === "claude" ? "Connected to Claude API" : mode === "mock" ? "Mock server (demo mode)" : "Server not connected" }}
      </span>
    </div>
  </nav>
</template>
