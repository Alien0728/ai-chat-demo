import { shallowRef, watchEffect } from "vue";
import { loadJson, saveJson } from "@/lib/storage";

export type ThemeMode = "system" | "light" | "dark";
const KEY = "ai-chat-demo:theme";
const ORDER: ThemeMode[] = ["system", "light", "dark"];

const mode = shallowRef<ThemeMode>(loadJson<ThemeMode>(KEY, "system"));
const media = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const systemDark = shallowRef(media?.matches ?? false);
media?.addEventListener("change", (e) => (systemDark.value = e.matches));

watchEffect(() => {
  const dark = mode.value === "dark" || (mode.value === "system" && systemDark.value);
  document.documentElement.classList.toggle("dark", dark);
  saveJson(KEY, mode.value);
});

export function useTheme() {
  function cycle() {
    mode.value = ORDER[(ORDER.indexOf(mode.value) + 1) % ORDER.length]!;
  }
  return { mode, cycle };
}
