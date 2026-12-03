import type { ChatRequest, ErrorCode, StreamEvent, StreamEventName, WireError } from "@shared/protocol";
import { STREAM_EVENT_NAMES } from "@shared/protocol";
import { createSseParser } from "./sse-parser";

export type ClientErrorCode =
  | ErrorCode
  | "network" // fetch failed (DNS, CORS, server down)
  | "offline" // browser reports no network
  | "timeout" // no response headers / no bytes for too long
  | "interrupted" // the stream ended without a `done` event
  | "aborted"; // the user pressed Stop

export class ChatError extends Error {
  readonly code: ClientErrorCode;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;

  constructor(code: ClientErrorCode, message: string, options: { retryable?: boolean; retryAfterMs?: number } = {}) {
    super(message);
    this.name = "ChatError";
    this.code = code;
    this.retryable = options.retryable ?? false;
    this.retryAfterMs = options.retryAfterMs;
  }
}

export interface StreamChatOptions {
  signal?: AbortSignal;
  onEvent: (event: StreamEvent) => void;
  /** Max wait for the response headers. */
  connectTimeoutMs?: number;
  /** Max silence (no bytes at all, heartbeats included) once the stream is open. */
  idleTimeoutMs?: number;
  fetchImpl?: typeof fetch;
  url?: string;
}

const EVENT_NAMES = new Set<string>(STREAM_EVENT_NAMES);

function errorFromStatus(status: number, body: Partial<WireError> | undefined, retryAfterHeader: string | null): ChatError {
  const headerMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : undefined;
  const retryAfterMs = body?.retryAfterMs ?? (Number.isFinite(headerMs) ? headerMs : undefined);
  const code: ClientErrorCode =
    body?.code ??
    (status === 429 ? "rate_limited" : status === 401 || status === 403 ? "auth" : status >= 500 ? "server" : "bad_request");
  const retryable = body?.retryable ?? (status === 429 || status >= 500);
  return new ChatError(code, body?.message ?? `Request failed with status ${status}.`, { retryable, retryAfterMs });
}

/**
 * POSTs a chat request and reads the SSE answer with fetch + ReadableStream.
 * Resolves when a `done` event arrives; rejects with a typed ChatError otherwise.
 */
export async function streamChat(request: ChatRequest, options: StreamChatOptions): Promise<void> {
  const {
    signal,
    onEvent,
    connectTimeoutMs = 15_000,
    idleTimeoutMs = 20_000,
    fetchImpl = fetch,
    url = "/api/chat",
  } = options;

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new ChatError("offline", "You are offline. Check your connection and try again.", { retryable: true });
  }

  const controller = new AbortController();
  let timedOut = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, ms);
  };
  const onUserAbort = () => controller.abort();
  if (signal?.aborted) throw new ChatError("aborted", "Stopped.");
  signal?.addEventListener("abort", onUserAbort, { once: true });

  const fail = (err: unknown): ChatError => {
    if (err instanceof ChatError) return err;
    if (timedOut) return new ChatError("timeout", "The server took too long to respond.", { retryable: true });
    if (signal?.aborted) return new ChatError("aborted", "Stopped.");
    return new ChatError("network", "Network error. The connection to the server failed.", { retryable: true });
  };

  try {
    arm(connectTimeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify(request),
        signal: controller.signal,
      });
    } catch (err) {
      throw fail(err);
    }

    if (!response.ok) {
      const body = (await response.json().catch(() => undefined)) as { error?: Partial<WireError> } | undefined;
      throw errorFromStatus(response.status, body?.error, response.headers.get("Retry-After"));
    }
    if (!response.body) throw new ChatError("server", "The server sent an empty response.", { retryable: true });

    let finished = false;
    let streamError: ChatError | undefined;
    const parser = createSseParser(({ event, data }) => {
      if (!EVENT_NAMES.has(event) || finished || streamError) return;
      let payload: unknown;
      try {
        payload = JSON.parse(data);
      } catch {
        return; // ignore malformed events instead of breaking the whole answer
      }
      if (event === "error") {
        const e = payload as WireError;
        streamError = new ChatError(e.code, e.message, { retryable: e.retryable, retryAfterMs: e.retryAfterMs });
        return;
      }
      onEvent({ type: event as StreamEventName, data: payload } as StreamEvent);
      if (event === "done") finished = true;
    });

    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    try {
      arm(idleTimeoutMs);
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        arm(idleTimeoutMs); // any byte, heartbeat included, proves the connection is alive
        parser.feed(value);
        if (finished || streamError) break;
      }
    } catch (err) {
      throw fail(err);
    } finally {
      parser.end();
      reader.cancel().catch(() => {});
    }

    if (streamError) throw streamError;
    if (!finished) {
      throw new ChatError("interrupted", "The connection closed before the answer was complete.", { retryable: true });
    }
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onUserAbort);
  }
}
