import type { StreamEvent } from "@shared/protocol";
import { defineStore } from "pinia";
import { computed, shallowRef } from "vue";
import { ChatError, streamChat } from "@/lib/chat-client";
import { buildRequest, planContext } from "@/lib/context";
import { createId } from "@/lib/files";
import { createFrameBatcher } from "@/lib/frame-batcher";
import type { Attachment, ChatMessage, ChatSession } from "@/types/chat";
import { useSessionsStore } from "./sessions";
import { useSettingsStore } from "./settings";

const MAX_AUTO_RETRIES = 2;
const RETRY_BASE_DELAY_MS = 1_000;

interface ActiveRun {
  sessionId: string;
  messageId: string;
  controller: AbortController;
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new ChatError("aborted", "Stopped."));
    }, { once: true });
  });
}

export const useChatStore = defineStore("chat", () => {
  const sessionsStore = useSessionsStore();
  const settingsStore = useSettingsStore();

  const run = shallowRef<ActiveRun | null>(null);
  /** Epoch ms until which sending is blocked by a rate limit. */
  const rateLimitedUntil = shallowRef(0);

  const isBusy = computed(() => run.value !== null);

  function applyEvent(message: ChatMessage, event: StreamEvent, batcher: ReturnType<typeof createFrameBatcher>) {
    switch (event.type) {
      case "start":
        message.status = "streaming";
        message.model = event.data.model;
        break;
      case "thinking":
        message.status = "streaming";
        batcher.push("thinking", event.data.text);
        break;
      case "text":
        message.status = "streaming";
        message.searchStatus = undefined;
        batcher.push("text", event.data.text);
        break;
      case "status":
        message.searchStatus = event.data.kind === "searching"
          ? `Searching the web${event.data.detail ? `: “${event.data.detail}”` : "…"}`
          : `Search finished (${event.data.detail ?? "done"})`;
        break;
      case "source":
        message.sources = [...(message.sources ?? []).filter((s) => s.index !== event.data.index), event.data];
        break;
      case "fallback":
        batcher.flush();
        message.fallback = event.data;
        break;
      case "usage":
        message.usage = event.data;
        break;
      case "done":
        batcher.flush();
        message.stopReason = event.data.stopReason;
        break;
      case "error":
        break; // turned into a ChatError by streamChat
    }
  }

  async function execute(session: ChatSession, message: ChatMessage) {
    const index = session.messages.indexOf(message);
    const history = session.messages.slice(0, index);
    const settings = { ...settingsStore.settings };
    const request = buildRequest(planContext(history, settings), settings);

    const controller = new AbortController();
    run.value = { sessionId: session.id, messageId: message.id, controller };

    const batcher = createFrameBatcher((channel, text) => {
      if (channel === "text") message.content += text;
      else message.thinking = (message.thinking ?? "") + text;
    });

    for (let attempt = 0; ; attempt++) {
      message.status = attempt === 0 ? "pending" : "retrying";
      message.retryAttempt = attempt || undefined;
      message.error = undefined;
      try {
        if (attempt > 0) {
          await wait(RETRY_BASE_DELAY_MS * 2 ** (attempt - 1), controller.signal);
          message.status = "pending";
        }
        await streamChat(request, {
          signal: controller.signal,
          onEvent: (event) => applyEvent(message, event, batcher),
        });
        batcher.flush();
        message.status = "done";
        message.retryAttempt = undefined;
        break;
      } catch (err) {
        batcher.flush();
        const error = err instanceof ChatError ? err : new ChatError("server", "Something went wrong.", { retryable: true });
        const gotOutput = message.content.length > 0;

        if (error.code === "aborted") {
          message.status = "stopped";
          break;
        }
        if (error.code === "rate_limited") {
          rateLimitedUntil.value = Date.now() + (error.retryAfterMs ?? 15_000);
        } else if (error.retryable && !gotOutput && attempt < MAX_AUTO_RETRIES) {
          // Nothing was shown yet, so retrying is invisible to the user apart from a short note.
          message.thinking = undefined;
          continue;
        }
        message.status = gotOutput ? "interrupted" : "error";
        message.error = { code: error.code, message: error.message, retryable: error.retryable };
        break;
      }
    }

    batcher.dispose();
    session.updatedAt = Date.now();
    if (run.value?.messageId === message.id) run.value = null;
  }

  function send(text: string, attachments: Attachment[] = []) {
    if (isBusy.value || Date.now() < rateLimitedUntil.value) return;
    const session = sessionsStore.active ?? sessionsStore.create();
    sessionsStore.addMessage(session, {
      id: createId(),
      role: "user",
      content: text.trim(),
      attachments: attachments.length ? attachments : undefined,
      createdAt: Date.now(),
    });
    const assistant = sessionsStore.addMessage(session, {
      id: createId(),
      role: "assistant",
      content: "",
      status: "pending",
      createdAt: Date.now(),
    });
    void execute(session, assistant);
  }

  function stop() {
    run.value?.controller.abort();
  }

  /** Regenerates an assistant answer. Only the last answer of a chat can be regenerated. */
  function retry(sessionId: string, messageId: string) {
    if (isBusy.value || Date.now() < rateLimitedUntil.value) return;
    const session = sessionsStore.find(sessionId);
    const message = session?.messages.at(-1);
    if (!session || !message || message.id !== messageId || message.role !== "assistant") return;
    Object.assign(message, {
      content: "",
      thinking: undefined,
      sources: undefined,
      searchStatus: undefined,
      usage: undefined,
      stopReason: undefined,
      fallback: undefined,
      error: undefined,
      createdAt: Date.now(),
    });
    void execute(session, message);
  }

  return { run, isBusy, rateLimitedUntil, send, stop, retry };
});
