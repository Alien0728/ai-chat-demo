import type { ModelInfo, ServerConfig } from "@shared/protocol";
import { defineStore } from "pinia";
import { computed, shallowRef } from "vue";

export const useConfigStore = defineStore("config", () => {
  const config = shallowRef<ServerConfig | null>(null);
  const loading = shallowRef(false);
  const error = shallowRef<string | null>(null);

  const models = computed<ModelInfo[]>(() => config.value?.models ?? []);
  const mode = computed(() => config.value?.mode ?? null);

  function findModel(id: string): ModelInfo | undefined {
    return models.value.find((m) => m.id === id);
  }

  async function load() {
    loading.value = true;
    error.value = null;
    try {
      const res = await fetch("/api/config");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      config.value = (await res.json()) as ServerConfig;
    } catch {
      error.value = "Cannot reach the server. Is it running?";
    } finally {
      loading.value = false;
    }
  }

  return { config, loading, error, models, mode, findModel, load };
});
