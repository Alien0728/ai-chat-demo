import { defineStore } from "pinia";
import { reactive, watch } from "vue";
import { loadJson, saveJson } from "@/lib/storage";
import type { ChatSettings } from "@/types/chat";
import { useConfigStore } from "./config";

const KEY = "ai-chat-demo:settings";

export const DEFAULT_SETTINGS: ChatSettings = {
  model: "",
  systemPrompt: "You are a helpful assistant. Answer in clear, simple language and use Markdown when it helps.",
  maxTokens: 4_000,
  contextBudget: 32_000,
  historyLimit: 20,
  effort: "medium",
  webSearch: false,
};

export const useSettingsStore = defineStore("settings", () => {
  const settings = reactive<ChatSettings>({ ...DEFAULT_SETTINGS, ...loadJson<Partial<ChatSettings>>(KEY, {}) });
  const configStore = useConfigStore();

  watch(settings, (value) => saveJson(KEY, value), { deep: true });

  // When the server's model list arrives, make sure the chosen model exists.
  watch(
    () => configStore.config,
    (config) => {
      if (config && !config.models.some((m) => m.id === settings.model)) settings.model = config.defaultModel;
    },
    { immediate: true },
  );

  function reset() {
    Object.assign(settings, DEFAULT_SETTINGS, { model: configStore.config?.defaultModel ?? "" });
  }

  return { settings, reset };
});
