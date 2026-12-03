<script setup lang="ts">
import { nextTick, shallowRef, useTemplateRef } from "vue";
import type { ChatSession } from "@/types/chat";

const props = defineProps<{ session: ChatSession; active: boolean; streaming: boolean }>();
const emit = defineEmits<{ select: []; rename: [title: string]; remove: [] }>();

const editing = shallowRef(false);
const confirming = shallowRef(false);
const title = shallowRef("");
const input = useTemplateRef<HTMLInputElement>("input");

function startEdit() {
  title.value = props.session.title;
  editing.value = true;
  void nextTick(() => input.value?.select());
}
function commit() {
  if (!editing.value) return;
  editing.value = false;
  if (title.value.trim() && title.value !== props.session.title) emit("rename", title.value);
}
</script>

<template>
  <li
    class="group relative flex items-center rounded-lg text-sm"
    :class="active ? 'bg-muted text-fg' : 'text-sub hover:bg-mix-muted-60 hover:text-fg'"
  >
    <input
      v-if="editing"
      ref="input"
      v-model="title"
      class="field mx-1 my-0.5 h-8 py-1"
      aria-label="Chat title"
      maxlength="80"
      @keydown.enter="commit"
      @keydown.esc="editing = false"
      @blur="commit"
    >
    <template v-else-if="confirming">
      <span class="flex-1 truncate px-3 py-2 text-danger">Delete this chat?</span>
      <button type="button" class="btn-icon text-danger" aria-label="Confirm delete" @click="emit('remove')"><span class="i-lucide-check" /></button>
      <button type="button" class="btn-icon" aria-label="Cancel delete" @click="confirming = false"><span class="i-lucide-x" /></button>
    </template>
    <template v-else>
      <button type="button" class="min-w-0 flex-1 cursor-pointer truncate px-3 py-2 text-left" :aria-current="active ? 'page' : undefined" @click="emit('select')">
        <span v-if="streaming" class="i-lucide-loader-circle mr-1.5 animate-spin text-accent" />{{ session.title }}
      </button>
      <div class="flex shrink-0 pr-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
        <button type="button" class="btn-icon h-7 w-7" aria-label="Rename chat" title="Rename" @click="startEdit"><span class="i-lucide-pencil text-xs" /></button>
        <button type="button" class="btn-icon h-7 w-7" aria-label="Delete chat" title="Delete" :disabled="streaming" @click="confirming = true"><span class="i-lucide-trash-2 text-xs" /></button>
      </div>
    </template>
  </li>
</template>
