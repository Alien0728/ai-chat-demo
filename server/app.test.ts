import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { createMockProvider } from "./providers/mock.ts";
import { createSseParser } from "../src/lib/sse-parser.ts";

const app = createApp(createMockProvider());

function post(body: unknown) {
  return app.request("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}
const chat = (content: string, extra = {}) => post({ model: "mock-chat", messages: [{ role: "user", content }], maxTokens: 4000, effort: "low", webSearch: false, ...extra });

async function readEvents(res: Response) {
  const events: Array<{ event: string; data: string }> = [];
  const parser = createSseParser((m) => events.push(m));
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parser.feed(value);
  }
  return events;
}

describe("POST /api/chat (mock provider)", () => {
  it("streams start → thinking → text → source → usage → done", async () => {
    const res = await chat("hello");
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const names = [...new Set((await readEvents(res)).map((e) => e.event))];
    expect(names).toEqual(["start", "thinking", "text", "source", "usage", "done"]);
  }, 20_000);

  it("returns 429 with Retry-After before streaming", async () => {
    const res = await chat("/error 429");
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("10");
    expect(await res.json()).toMatchObject({ error: { code: "rate_limited", retryable: true } });
  });

  it("503 fails on each new send and succeeds on the retry", async () => {
    expect((await chat("/error 503")).status).toBe(503);
    const retry = await chat("/error 503");
    expect(retry.status).toBe(200);
    await retry.body?.cancel();
    expect((await chat("/error 503")).status).toBe(503);
  });

  it("sends an error event mid-stream", async () => {
    const events = await readEvents(await chat("/error midstream"));
    expect(events.at(-1)?.event).toBe("error");
    expect(events.some((e) => e.event === "text")).toBe(true);
  }, 20_000);

  it("ends the stream without done on a simulated disconnect", async () => {
    const events = await readEvents(await chat("/error drop"));
    expect(events.some((e) => e.event === "done" || e.event === "error")).toBe(false);
  }, 20_000);

  it("stops at maxTokens with stop reason max_tokens", async () => {
    const events = await readEvents(await chat("hello", { maxTokens: 20 }));
    expect(JSON.parse(events.at(-1)!.data)).toEqual({ stopReason: "max_tokens" });
  }, 20_000);

  it("rejects invalid requests with 400", async () => {
    expect((await post({ model: "nope", messages: [{ role: "user", content: "x" }], maxTokens: 10 })).status).toBe(400);
    expect((await post({ model: "mock-chat", messages: [], maxTokens: 10 })).status).toBe(400);
    expect((await post({ model: "mock-chat", messages: [{ role: "assistant", content: "x" }], maxTokens: 10 })).status).toBe(400);
  });
});
