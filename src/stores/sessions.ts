import { defineStore } from "pinia";
import { computed, ref, shallowRef, watch } from "vue";
import { createId } from "@/lib/files";
import { loadJson, saveJson } from "@/lib/storage";
import type { ChatMessage, ChatSession } from "@/types/chat";

const KEY = "ai-chat-demo:sessions";
const ACTIVE_KEY = "ai-chat-demo:active-session";
const SAVE_DELAY_MS = 400;

/** Image data is too big for localStorage; keep only its metadata. */
function forStorage(sessions: ChatSession[]): ChatSession[] {
  return sessions.map((s) => ({
    ...s,
    messages: s.messages.map((m) => ({
      ...m,
      attachments: m.attachments?.map((a) => (a.kind === "image" ? { ...a, data: undefined } : a)),
    })),
  }));
}

/** A page reload kills any open stream: mark those answers as interrupted. */
function repairLoaded(sessions: ChatSession[]): ChatSession[] {
  for (const s of sessions) {
    for (const m of s.messages) {
      if (m.role === "assistant" && (m.status === "pending" || m.status === "streaming" || m.status === "retrying")) {
        m.status = m.content ? "interrupted" : "error";
        m.error = { code: "interrupted", message: "The page was reloaded before the answer finished.", retryable: true };
      }
    }
  }
  return sessions;
}

export function titleFrom(text: string): string {
  const line = text.trim().split("\n")[0] ?? "";
  return line.length > 40 ? `${line.slice(0, 40)}…` : line || "New chat";
}

export const useSessionsStore = defineStore("sessions", () => {
  const sessions = ref<ChatSession[]>(repairLoaded(loadJson<ChatSession[]>(KEY, [])));
  const activeId = shallowRef<string | null>(loadJson<string | null>(ACTIVE_KEY, null));
  const saveFailed = shallowRef(false);

  const sorted = computed(() => [...sessions.value].sort((a, b) => b.updatedAt - a.updatedAt));
  const active = computed(() => sessions.value.find((s) => s.id === activeId.value) ?? null);

  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  watch(
    sessions,
    () => {
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveFailed.value = !saveJson(KEY, forStorage(sessions.value));
      }, SAVE_DELAY_MS);
    },
    { deep: true },
  );
  watch(activeId, (id) => saveJson(ACTIVE_KEY, id));

  function create(): ChatSession {
    const now = Date.now();
    const session: ChatSession = { id: createId(), title: "New chat", createdAt: now, updatedAt: now, messages: [] };
    sessions.value.push(session);
    activeId.value = session.id;
    // Return the reactive proxy, not the raw object, so later mutations are tracked.
    return sessions.value.at(-1)!;
  }

  /** Reuses the current chat if it is still empty, so "New chat" does not pile up blank sessions. */
  function startNew() {
    if (active.value && active.value.messages.length === 0) return active.value;
    return create();
  }

  function select(id: string) {
    if (sessions.value.some((s) => s.id === id)) activeId.value = id;
  }

  function rename(id: string, title: string) {
    const session = sessions.value.find((s) => s.id === id);
    if (session && title.trim()) session.title = title.trim().slice(0, 80);
  }

  function remove(id: string) {
    sessions.value = sessions.value.filter((s) => s.id !== id);
    if (activeId.value === id) activeId.value = sorted.value[0]?.id ?? null;
  }

  function addMessage(session: ChatSession, message: ChatMessage): ChatMessage {
    session.messages.push(message);
    session.updatedAt = Date.now();
    if (session.title === "New chat" && message.role === "user") session.title = titleFrom(message.content || message.attachments?.[0]?.name || "");
    return session.messages.at(-1)!;
  }

  function find(sessionId: string) {
    return sessions.value.find((s) => s.id === sessionId) ?? null;
  }

  return { sessions, sorted, active, activeId, saveFailed, create, startNew, select, rename, remove, addMessage, find };
});
