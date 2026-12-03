import type { ChatRequest, StreamEvent } from "@shared/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatError, streamChat } from "./chat-client";

const request: ChatRequest = { model: "m", messages: [{ role: "user", content: "hi" }], maxTokens: 100, effort: "medium", webSearch: false };

/** A fetch that returns an SSE body built from the given chunks, with optional delays. */
function sseFetch(chunks: Array<string | { delay: number }>, init: ResponseInit = {}) {
  return vi.fn(async (_url: string | URL | Request, opts?: RequestInit) => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        opts?.signal?.addEventListener("abort", () => controller.error(new DOMException("aborted", "AbortError")));
        for (const c of chunks) {
          if (typeof c === "string") controller.enqueue(encoder.encode(c));
          else await new Promise((r) => setTimeout(r, c.delay));
        }
        controller.close();
      },
    });
    return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" }, ...init });
  }) as unknown as typeof fetch;
}

const ev = (name: string, data: unknown) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;

async function collect(fetchImpl: typeof fetch, extra: Partial<Parameters<typeof streamChat>[1]> = {}) {
  const events: StreamEvent[] = [];
  await streamChat(request, { fetchImpl, onEvent: (e) => events.push(e), ...extra });
  return events;
}

afterEach(() => vi.useRealTimers());

describe("streamChat", () => {
  it("delivers events in order and resolves on done", async () => {
    const events = await collect(sseFetch([ev("start", { model: "m", mode: "mock" }), ev("text", { text: "Hel" }), ev("text", { text: "lo" }), ev("done", { stopReason: "end_turn" })]));
    expect(events.map((e) => e.type)).toEqual(["start", "text", "text", "done"]);
  });

  it("rejects with 'interrupted' when the stream ends without done", async () => {
    await expect(collect(sseFetch([ev("text", { text: "half" })]))).rejects.toMatchObject({ code: "interrupted", retryable: true });
  });

  it("turns an SSE error event into a typed ChatError", async () => {
    const fetchImpl = sseFetch([ev("text", { text: "a" }), ev("error", { code: "server", message: "boom", retryable: true })]);
    await expect(collect(fetchImpl)).rejects.toMatchObject({ code: "server", message: "boom" });
  });

  it("maps an HTTP 429 with Retry-After to rate_limited", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ error: { code: "rate_limited", message: "slow down", retryable: true } }), { status: 429, headers: { "Retry-After": "7" } })) as unknown as typeof fetch;
    const err = await collect(fetchImpl).catch((e: ChatError) => e);
    expect(err).toBeInstanceOf(ChatError);
    expect(err).toMatchObject({ code: "rate_limited", retryAfterMs: 7000 });
  });

  it("maps a non-JSON 502 to a retryable server error", async () => {
    const fetchImpl = vi.fn(async () => new Response("Bad gateway", { status: 502 })) as unknown as typeof fetch;
    await expect(collect(fetchImpl)).rejects.toMatchObject({ code: "server", retryable: true });
  });

  it("times out when no bytes arrive for too long", async () => {
    const fetchImpl = sseFetch([ev("text", { text: "a" }), { delay: 200 }, ev("done", { stopReason: "end_turn" })]);
    await expect(collect(fetchImpl, { idleTimeoutMs: 50 })).rejects.toMatchObject({ code: "timeout" });
  });

  it("heartbeats keep the stream alive past the idle timeout", async () => {
    const fetchImpl = sseFetch([ev("text", { text: "a" }), { delay: 30 }, ": ping\n\n", { delay: 30 }, ": ping\n\n", { delay: 30 }, ev("done", { stopReason: "end_turn" })]);
    await expect(collect(fetchImpl, { idleTimeoutMs: 50 })).resolves.toHaveLength(2);
  });

  it("rejects with 'aborted' when the user stops", async () => {
    const controller = new AbortController();
    const fetchImpl = sseFetch([ev("text", { text: "a" }), { delay: 200 }, ev("done", { stopReason: "end_turn" })]);
    const promise = collect(fetchImpl, { signal: controller.signal });
    setTimeout(() => controller.abort(), 20);
    await expect(promise).rejects.toMatchObject({ code: "aborted" });
  });

  it("reports a failed fetch as a retryable network error", async () => {
    const fetchImpl = vi.fn(async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
    await expect(collect(fetchImpl)).rejects.toMatchObject({ code: "network", retryable: true });
  });

  it("ignores malformed JSON and unknown event names", async () => {
    const events = await collect(sseFetch(["event: text\ndata: {oops\n\n", ev("mystery", {}), ev("done", { stopReason: "end_turn" })]));
    expect(events.map((e) => e.type)).toEqual(["done"]);
  });
});
