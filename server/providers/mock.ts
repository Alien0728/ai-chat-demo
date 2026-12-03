import type { ChatRequest, ModelInfo, Source } from "../../shared/protocol.ts";
import { estimateTextTokens, MESSAGE_OVERHEAD_TOKENS } from "../../shared/tokens.ts";
import { ProviderError, SimulatedDisconnect, sleep, type Provider, type ProviderEvent } from "./types.ts";

// A provider that needs no API key. It streams realistic Markdown answers and can inject faults,
// so every loading / error / retry state in the UI can be shown and tested offline.

const MODELS: ModelInfo[] = [
  {
    id: "mock-chat",
    label: "Mock model (no API key)",
    contextWindow: 200_000,
    supportsThinking: true,
    supportsWebSearch: true,
    supportsImages: true,
  },
];

const SOURCES: Source[] = [
  {
    index: 1,
    url: "https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events",
    title: "Using server-sent events - MDN",
    snippet: "Each message is a block of text terminated by a pair of newlines.",
  },
  {
    index: 2,
    url: "https://developer.mozilla.org/en-US/docs/Web/API/Streams_API",
    title: "Streams API - MDN",
    snippet: "The Streams API allows JavaScript to programmatically access streams of data received over the network.",
  },
  {
    index: 3,
    url: "https://vuejs.org/guide/best-practices/performance",
    title: "Performance | Vue.js",
    snippet: "Avoid unnecessary component updates and keep reactive state minimal.",
  },
];

const SHOWCASE = `Here is a short overview of how a streaming chat UI works.

### 1. Transport

The server answers with **Server-Sent Events** over a normal HTTP response [1]. The browser reads the body with \`fetch()\` and a \`ReadableStream\` [2], so it can send a POST body and cancel with an \`AbortController\`.

| Option | Direction | Works with POST | Auto reconnect |
| --- | --- | --- | --- |
| \`EventSource\` | server → client | No | Yes |
| \`fetch\` + stream | server → client | Yes | No (do it yourself) |
| WebSocket | both ways | n/a | No (do it yourself) |

### 2. Parsing the stream

\`\`\`ts
const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
let buffer = "";
while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  buffer += value;
  let end: number;
  while ((end = buffer.indexOf("\\n\\n")) !== -1) {
    handleEvent(buffer.slice(0, end));
    buffer = buffer.slice(end + 2);
  }
}
\`\`\`

### 3. Rendering

Tokens can arrive every few milliseconds. Batching them into one update per animation frame keeps the page smooth [3]. The cost of re-rendering grows with the answer length $n$, so the total work for a full answer is roughly:

$$
T(n) = \\sum_{k=1}^{n/b} k \\cdot b \\approx \\frac{n^2}{2b}
$$

where $b$ is the batch size. Bigger batches mean fewer renders.

![Tokens per second chart](/demo-chart.svg)

> Tip: type \`/help\` to see the fault-injection commands of this mock server.`;

const HELP = `**Mock server commands** (type one as your message):

| Command | What happens |
| --- | --- |
| \`/error 429\` | Rate limit before the stream starts (retry after 10 s) |
| \`/error 503\` | Server overloaded; the client retries automatically |
| \`/error drop\` | The connection drops in the middle of the answer |
| \`/error midstream\` | The server sends an \`error\` event mid-answer |
| \`/slow\` | Response headers take 20 s (connect timeout) |
| \`/stall\` | The stream stops sending anything (idle timeout) |
| \`/refuse\` | The model declines (\`stop_reason: refusal\`) |
| \`/fallback\` | A fallback model takes over mid-answer |
| \`/long\` | A long answer, good for testing **Stop** and auto-scroll |

Anything else gets a demo answer with code, a table, a formula, an image and sources.`;

const LONG = Array.from({ length: 40 }, (_, i) =>
  `${i + 1}. Paragraph ${i + 1}: streaming keeps the user informed while the model is still working. ` +
  `The UI must stay responsive, keep the scroll position stable and let the user stop at any time.`,
).join("\n\n");

/**
 * Counts calls per (conversation length, command). "/error 503" fails on every first call and
 * succeeds on the retry that follows, so each new send shows one failure + one automatic retry.
 */
const overloadCalls = new Map<string, number>();

function chunk(text: string): string[] {
  // Split into small pieces (1-3 words) to imitate token-by-token output.
  const words = text.split(/(?<=\s)/);
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    const n = 1 + Math.floor(Math.random() * 3);
    out.push(words.slice(i, i + n).join(""));
    i += n;
  }
  return out;
}

function inputTokens(req: ChatRequest): number {
  let total = estimateTextTokens(req.system ?? "");
  for (const m of req.messages) {
    total += MESSAGE_OVERHEAD_TOKENS + estimateTextTokens(m.content);
    for (const a of m.attachments ?? []) {
      total += a.kind === "text" ? estimateTextTokens(a.text) : 1_200;
    }
  }
  return total;
}

function describeAttachments(req: ChatRequest): string {
  const last = req.messages.at(-1);
  const files = last?.attachments ?? [];
  if (!files.length) return "";
  const lines = files.map((f) =>
    f.kind === "image"
      ? `- 🖼️ **${f.name}** (${f.mediaType}, ${Math.round((f.data.length * 3) / 4 / 1024)} KB)`
      : `- 📄 **${f.name}** (${f.text.length.toLocaleString()} characters, ~${estimateTextTokens(f.text).toLocaleString()} tokens)`,
  );
  return `I received ${files.length} attachment${files.length > 1 ? "s" : ""}:\n\n${lines.join("\n")}\n\n` +
    "*(The mock model does not read file contents. Connect a real API key to analyse them.)*\n\n---\n\n";
}

export interface MockOptions {
  /** URL prefix for files in public/ (the demo chart). "/" on the Node server, the Vite base on GitHub Pages. */
  assetBase?: string;
}

export function createMockProvider({ assetBase = "/" }: MockOptions = {}): Provider {
  const showcase = SHOWCASE.replace("](/demo-chart.svg)", `](${assetBase}demo-chart.svg)`);
  return {
    mode: "mock",
    models: MODELS,
    defaultModel: MODELS[0]!.id,
    async *stream(req, signal): AsyncGenerator<ProviderEvent> {
      const last = req.messages.at(-1)?.content.trim() ?? "";
      const command = last.toLowerCase();
      const key = `${req.messages.length}:${command}`;

      if (command === "/error 429") {
        throw new ProviderError({
          status: 429,
          code: "rate_limited",
          message: "Too many requests. Please wait before sending again.",
          retryable: true,
          retryAfterMs: 10_000,
        });
      }
      if (command === "/error 503") {
        const calls = overloadCalls.get(key) ?? 0;
        overloadCalls.set(key, calls + 1);
        if (calls % 2 === 0) throw new ProviderError({ status: 503, code: "overloaded", message: "The model is overloaded.", retryable: true });
      }
      if (command === "/slow") await sleep(20_000, signal);

      yield { type: "start", data: { model: req.model, mode: "mock" } };

      if (command === "/refuse") {
        await sleep(400, signal);
        yield { type: "usage", data: { inputTokens: inputTokens(req), outputTokens: 0 } };
        yield { type: "done", data: { stopReason: "refusal", refusalCategory: "demo" } };
        return;
      }

      // Thinking summary first, like a reasoning model.
      for (const piece of chunk("The user wants a clear answer. I will explain it step by step, then add an example and a short summary.")) {
        await sleep(30, signal);
        yield { type: "thinking", data: { text: piece } };
      }

      if (req.webSearch) {
        yield { type: "status", data: { kind: "searching", detail: last.slice(0, 60) } };
        await sleep(900, signal);
        yield { type: "status", data: { kind: "search_done", detail: `${SOURCES.length} results` } };
      }

      let body: string;
      if (command === "/help") body = HELP;
      else if (command === "/long") body = LONG;
      else body = describeAttachments(req) + showcase;

      const pieces = chunk(body);
      let sent = 0;
      let output = "";
      let truncated = false;
      const breakAt = Math.floor(pieces.length * 0.4);

      for (const piece of pieces) {
        if (estimateTextTokens(output + piece) > req.maxTokens) {
          truncated = true;
          break;
        }
        if (sent === breakAt) {
          if (command === "/error drop") throw new SimulatedDisconnect();
          if (command === "/error midstream") {
            throw new ProviderError({ status: 500, code: "server", message: "The upstream model stopped unexpectedly.", retryable: true });
          }
          if (command === "/stall") {
            yield { type: "control", stopHeartbeat: true };
            await sleep(120_000, signal);
          }
          if (command === "/fallback") {
            yield { type: "fallback", data: { from: req.model, to: "mock-fallback" } };
          }
        }
        await sleep(command === "/long" ? 12 : 22, signal);
        output += piece;
        sent++;
        yield { type: "text", data: { text: piece } };
      }

      if (!truncated && body.endsWith(showcase)) {
        for (const source of SOURCES) yield { type: "source", data: source };
      }

      yield { type: "usage", data: { inputTokens: inputTokens(req), outputTokens: estimateTextTokens(output) } };
      yield { type: "done", data: { stopReason: truncated ? "max_tokens" : "end_turn" } };
    },
  };
}
