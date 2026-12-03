<script setup lang="ts">
import { computed, onMounted, shallowRef, watch } from "vue";
import ChatView from "@/components/chat/ChatView.vue";
import AppSidebar from "@/components/layout/AppSidebar.vue";
import ChatHeader from "@/components/layout/ChatHeader.vue";
import SettingsPanel from "@/components/settings/SettingsPanel.vue";
import { useChatStore } from "@/stores/chat";
import { useConfigStore } from "@/stores/config";
import { useSessionsStore } from "@/stores/sessions";
import { useSettingsStore } from "@/stores/settings";

const configStore = useConfigStore();
const sessionsStore = useSessionsStore();
const chat = useChatStore();
const { settings } = useSettingsStore();

const sidebarOpen = shallowRef(false);
const settingsOpen = shallowRef(false);

const title = computed(() => sessionsStore.active?.title ?? "New chat");
const modelLabel = computed(() => configStore.findModel(settings.model)?.label ?? (configStore.loading ? "Connecting…" : "No model"));

onMounted(() => {
  void configStore.load();
  if (!sessionsStore.active) sessionsStore.startNew();
});

// On phones the chat list is a drawer: close it after picking a chat.
watch(() => sessionsStore.activeId, () => (sidebarOpen.value = false));

function onNew() {
  sessionsStore.startNew();
  sidebarOpen.value = false;
}
</script>

<template>
  <div class="flex h-full">
    <!-- Sidebar: fixed column on desktop, slide-in drawer on small screens. -->
    <div
      v-if="sidebarOpen"
      class="fixed inset-0 z-30 bg-black/30 md:hidden"
      aria-hidden="true"
      @click="sidebarOpen = false"
    />
    <aside
      class="fixed inset-y-0 left-0 z-30 w-72 border-r border-line transition-transform md:static md:z-auto md:w-64 md:translate-x-0"
      :class="sidebarOpen ? 'translate-x-0' : '-translate-x-full'"
    >
      <AppSidebar
        :sessions="sessionsStore.sorted"
        :active-id="sessionsStore.activeId"
        :streaming-session-id="chat.run?.sessionId ?? null"
        :mode="configStore.mode"
        @new="onNew"
        @select="sessionsStore.select"
        @rename="sessionsStore.rename"
        @remove="sessionsStore.remove"
      />
    </aside>

    <main class="flex min-w-0 flex-1 flex-col">
      <ChatHeader :title="title" :model-label="modelLabel" @toggle-sidebar="sidebarOpen = true" @open-settings="settingsOpen = true" />

      <div v-if="configStore.error" class="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
        <span class="i-lucide-server-off text-4xl text-danger" />
        <p class="m-0 font-medium">{{ configStore.error }}</p>
        <p class="m-0 text-sm text-sub">Start it with <code>npm run dev</code>, then try again.</p>
        <button type="button" class="btn-primary" :disabled="configStore.loading" @click="configStore.load()">
          <span class="i-lucide-rotate-ccw" :class="{ 'animate-spin': configStore.loading }" />Try again
        </button>
      </div>
      <div v-else-if="!configStore.config" class="flex flex-1 items-center justify-center text-sub">
        <span class="i-lucide-loader-circle mr-2 animate-spin" />Connecting to the server…
      </div>
      <ChatView v-else />
    </main>

    <SettingsPanel v-model:open="settingsOpen" />
  </div>
</template>
