import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import type { ChatRequest, ServerConfig, StreamEvent, WireError } from "../shared/protocol.ts";
import { HEARTBEAT_INTERVAL_MS } from "../shared/protocol.ts";
import { ProviderError, SimulatedDisconnect, type Provider, type ProviderEvent } from "./providers/types.ts";

const MAX_BODY_BYTES = 20 * 1024 * 1024;

function validate(body: unknown, provider: Provider): ChatRequest | string {
  if (!body || typeof body !== "object") return "Body must be a JSON object.";
  const b = body as Partial<ChatRequest>;
  if (!Array.isArray(b.messages) || b.messages.length === 0) return "`messages` must be a non-empty array.";
  if (b.messages.at(-1)?.role !== "user") return "The last message must be from the user.";
  if (!provider.models.some((m) => m.id === b.model)) return `Unknown model: ${String(b.model)}`;
  const maxTokens = Number(b.maxTokens);
  if (!Number.isInteger(maxTokens) || maxTokens < 1 || maxTokens > 64_000) return "`maxTokens` must be 1-64000.";
  return {
    model: b.model!,
    system: typeof b.system === "string" ? b.system : undefined,
    messages: b.messages,
    maxTokens,
    effort: b.effort === "low" || b.effort === "high" ? b.effort : "medium",
    webSearch: Boolean(b.webSearch),
  };
}

function errorResponse(error: WireError, status: number) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (error.retryAfterMs) headers["Retry-After"] = String(Math.ceil(error.retryAfterMs / 1000));
  return new Response(JSON.stringify({ error }), { status, headers });
}

export function createApp(provider: Provider) {
  const app = new Hono();

  app.get("/api/config", (c) => {
    const config: ServerConfig = { mode: provider.mode, models: provider.models, defaultModel: provider.defaultModel };
    return c.json(config);
  });

  app.post("/api/chat", async (c) => {
    if (Number(c.req.header("content-length") ?? 0) > MAX_BODY_BYTES) {
      return errorResponse({ code: "bad_request", message: "Request is too large (max 20 MB).", retryable: false }, 413);
    }
    const parsed = validate(await c.req.json().catch(() => null), provider);
    if (typeof parsed === "string") {
      return errorResponse({ code: "bad_request", message: parsed, retryable: false }, 400);
    }

    const abort = new AbortController();
    c.req.raw.signal.addEventListener("abort", () => abort.abort(), { once: true });
    const events = provider.stream(parsed, abort.signal);

    // Wait for the first event before choosing the HTTP status: failures that happen before
    // any output (rate limit, auth, overload) are returned as normal HTTP errors.
    let first: IteratorResult<ProviderEvent>;
    try {
      first = await events.next();
    } catch (err) {
      if (abort.signal.aborted) return new Response(null, { status: 499 });
      const e = err instanceof ProviderError ? err : new ProviderError({ status: 500, code: "server", message: "Unexpected server error.", retryable: true });
      return errorResponse(e.toWire(), e.status);
    }

    c.header("Cache-Control", "no-cache, no-transform");
    c.header("X-Accel-Buffering", "no");

    return streamSSE(c, async (stream) => {
      stream.onAbort(() => abort.abort());

      let heartbeat: ReturnType<typeof setInterval> | undefined = setInterval(() => {
        void stream.write(": ping\n\n");
      }, HEARTBEAT_INTERVAL_MS);
      const stopHeartbeat = () => {
        clearInterval(heartbeat);
        heartbeat = undefined;
      };

      const send = (event: StreamEvent) => stream.writeSSE({ event: event.type, data: JSON.stringify(event.data) });

      try {
        let next = first;
        while (!next.done) {
          const event = next.value;
          if (event.type === "control") stopHeartbeat();
          else await send(event);
          next = await events.next();
        }
      } catch (err) {
        if (err instanceof SimulatedDisconnect || abort.signal.aborted) {
          // End the response with no `done` event: the client sees an interrupted stream.
        } else {
          const e = err instanceof ProviderError ? err : new ProviderError({ status: 500, code: "server", message: "The stream failed.", retryable: true });
          await send({ type: "error", data: e.toWire() });
        }
      } finally {
        stopHeartbeat();
      }
    });
  });

  return app;
}
