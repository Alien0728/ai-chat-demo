<script setup lang="ts">
import { computed, shallowRef, useTemplateRef, watch } from "vue";
import ChatComposer from "@/components/composer/ChatComposer.vue";
import StatusBanner from "@/components/common/StatusBanner.vue";
import { useCountdown } from "@/composables/useCountdown";
import { useOnline } from "@/composables/useOnline";
import { useChatStore } from "@/stores/chat";
import { useConfigStore } from "@/stores/config";
import { useSessionsStore } from "@/stores/sessions";
import { useSettingsStore } from "@/stores/settings";
import type { Attachment, PromptTemplate } from "@/types/chat";
import EmptyChat from "./EmptyChat.vue";
import MessageList from "./MessageList.vue";

const chat = useChatStore();
const sessionsStore = useSessionsStore();
const configStore = useConfigStore();
const { settings } = useSettingsStore();

const online = useOnline();
const rateLimitSeconds = useCountdown(() => chat.rateLimitedUntil);
const draft = shallowRef("");
const composer = useTemplateRef<InstanceType<typeof ChatComposer>>("composer");

const session = computed(() => sessionsStore.active);
const messages = computed(() => session.value?.messages ?? []);
const model = computed(() => configStore.findModel(settings.model));

const blockedReason = computed(() => {
  if (!configStore.config) return "Not connected to the server.";
  if (!online.value) return "You are offline. Messages can be sent again when the connection is back.";
  if (rateLimitSeconds.value > 0) return `Rate limited. You can send again in ${rateLimitSeconds.value}s.`;
  return null;
});

// The draft belongs to the chat it was typed in: clear it when switching chats.
watch(() => sessionsStore.activeId, () => (draft.value = ""));

function onSend(text: string, files: Attachment[]) {
  chat.send(text, files);
}

function onRetry(messageId: string) {
  if (session.value) chat.retry(session.value.id, messageId);
}

function onPickTemplate(template: PromptTemplate) {
  composer.value?.applyTemplate(template);
}
</script>

<template>
  <section class="flex min-h-0 flex-1 flex-col">
    <StatusBanner v-if="!online" tone="danger" icon="i-lucide-wifi-off">You are offline. Check your internet connection.</StatusBanner>
    <StatusBanner v-else-if="rateLimitSeconds > 0" tone="warn" icon="i-lucide-timer">
      Too many requests. Sending is paused for {{ rateLimitSeconds }}s.
    </StatusBanner>
    <StatusBanner v-if="sessionsStore.saveFailed" tone="info" icon="i-lucide-hard-drive">
      Chat history could not be saved in this browser (storage is full or blocked).
    </StatusBanner>

    <EmptyChat v-if="messages.length === 0" :mode="configStore.mode" @pick="onPickTemplate" />
    <MessageList v-else :key="session?.id" :messages="messages" :busy="chat.isBusy" @retry="onRetry" />

    <ChatComposer
      ref="composer"
      v-model="draft"
      :history="messages"
      :settings="settings"
      :busy="chat.isBusy"
      :blocked-reason="blockedReason"
      :supports-images="model?.supportsImages ?? false"
      @send="onSend"
      @stop="chat.stop()"
    />
  </section>
</template>
