import Anthropic from "@anthropic-ai/sdk";
import type {
  BetaContentBlockParam,
  BetaMessageParam,
  BetaMessageStreamParams,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { ChatRequest, ModelInfo, WireMessage } from "../../shared/protocol.ts";
import { ProviderError, type Provider, type ProviderEvent } from "./types.ts";

const MODELS: ModelInfo[] = [
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", contextWindow: 1_000_000, supportsThinking: true, supportsWebSearch: true, supportsImages: true },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", contextWindow: 1_000_000, supportsThinking: true, supportsWebSearch: true, supportsImages: true },
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", contextWindow: 1_000_000, supportsThinking: true, supportsWebSearch: false, supportsImages: true },
];

/** Models that accept the server-side refusal fallback (`fallbacks: "default"`). */
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5"]);

type ImageMediaType = "image/jpeg" | "image/png" | "image/gif" | "image/webp";
const IMAGE_TYPES = new Set<string>(["image/jpeg", "image/png", "image/gif", "image/webp"]);

function toContent(message: WireMessage): string | BetaContentBlockParam[] {
  if (message.role === "assistant" || !message.attachments?.length) return message.content;
  const blocks: BetaContentBlockParam[] = [];
  for (const file of message.attachments) {
    if (file.kind === "image") {
      if (!IMAGE_TYPES.has(file.mediaType)) continue;
      blocks.push({
        type: "image",
        source: { type: "base64", media_type: file.mediaType as ImageMediaType, data: file.data },
      });
    } else {
      blocks.push({ type: "text", text: `<file name="${file.name}">\n${file.text}\n</file>` });
    }
  }
  blocks.push({ type: "text", text: message.content || "(see attached files)" });
  return blocks;
}

function toProviderError(err: unknown): ProviderError {
  if (err instanceof ProviderError) return err;
  if (err instanceof Anthropic.RateLimitError) {
    const seconds = Number(err.headers?.get("retry-after"));
    return new ProviderError({
      status: 429,
      code: "rate_limited",
      message: "Rate limit reached. Please wait a moment.",
      retryable: true,
      retryAfterMs: Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : 15_000,
    });
  }
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    return new ProviderError({ status: 401, code: "auth", message: "The server's API key is invalid or has no access.", retryable: false });
  }
  if (err instanceof Anthropic.BadRequestError) {
    return new ProviderError({ status: 400, code: "bad_request", message: err.message, retryable: false });
  }
  if (err instanceof Anthropic.InternalServerError) {
    const overloaded = err.status === 529;
    return new ProviderError({
      status: 503,
      code: overloaded ? "overloaded" : "server",
      message: overloaded ? "The model is overloaded. Retrying usually helps." : "The model service had an error.",
      retryable: true,
    });
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new ProviderError({ status: 502, code: "upstream_network", message: "Could not reach the model service.", retryable: true });
  }
  if (err instanceof Anthropic.APIError) {
    return new ProviderError({ status: 502, code: "server", message: err.message, retryable: (err.status ?? 500) >= 500 });
  }
  return new ProviderError({ status: 500, code: "server", message: "Unexpected server error.", retryable: true });
}

export function createClaudeProvider(): Provider {
  // Credentials come from ANTHROPIC_API_KEY (or another SDK-supported source) on the server only.
  const client = new Anthropic({ maxRetries: 1 });

  return {
    mode: "claude",
    models: MODELS,
    defaultModel: "claude-opus-5-5",
    async *stream(req: ChatRequest, signal: AbortSignal): AsyncGenerator<ProviderEvent> {
      const model = MODELS.find((m) => m.id === req.model) ?? MODELS[0]!;
      const messages: BetaMessageParam[] = req.messages.map((m) => ({ role: m.role, content: toContent(m) }));

      const params: BetaMessageStreamParams = {
        model: model.id,
        max_tokens: req.maxTokens,
        messages,
        thinking: { type: "adaptive", display: "summarized" },
        output_config: { effort: req.effort },
        ...(req.system?.trim() && { system: req.system }),
        ...(req.webSearch && model.supportsWebSearch && {
          tools: [{ type: "web_search_20260209", name: "web_search", max_uses: 3 }],
        }),
        ...(FALLBACK_MODELS.has(model.id) && {
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        }),
      };

      // Citations arrive on a text block; we add "[n]" markers when that block ends.
      const sourceIndex = new Map<string, number>();
      const pendingMarkers = new Map<number, Set<number>>();

      try {
        const stream = client.beta.messages.stream(params, { signal });

        for await (const event of stream) {
          switch (event.type) {
            case "message_start":
              yield { type: "start", data: { model: event.message.model, mode: "claude" } };
              break;
            case "content_block_start": {
              const block = event.content_block;
              if (block.type === "server_tool_use" && block.name === "web_search") {
                yield { type: "status", data: { kind: "searching" } };
              } else if (block.type === "web_search_tool_result") {
                const count = Array.isArray(block.content) ? block.content.length : 0;
                yield { type: "status", data: { kind: "search_done", detail: `${count} results` } };
              } else if (block.type === "fallback") {
                yield { type: "fallback", data: { from: block.from.model, to: block.to.model } };
              }
              break;
            }
            case "content_block_delta": {
              const delta = event.delta;
              if (delta.type === "text_delta") {
                yield { type: "text", data: { text: delta.text } };
              } else if (delta.type === "thinking_delta") {
                yield { type: "thinking", data: { text: delta.thinking } };
              } else if (delta.type === "citations_delta" && delta.citation.type === "web_search_result_location") {
                const { url, title, cited_text } = delta.citation;
                let index = sourceIndex.get(url);
                if (index === undefined) {
                  index = sourceIndex.size + 1;
                  sourceIndex.set(url, index);
                  yield { type: "source", data: { index, url, title: title ?? url, snippet: cited_text } };
                }
                const markers = pendingMarkers.get(event.index) ?? new Set<number>();
                markers.add(index);
                pendingMarkers.set(event.index, markers);
              }
              break;
            }
            case "content_block_stop": {
              const markers = pendingMarkers.get(event.index);
              if (markers?.size) {
                yield { type: "text", data: { text: ` ${[...markers].map((n) => `[${n}]`).join("")}` } };
                pendingMarkers.delete(event.index);
              }
              break;
            }
            default:
              break;
          }
        }

        const final = await stream.finalMessage();
        yield {
          type: "usage",
          data: {
            inputTokens: final.usage.input_tokens,
            outputTokens: final.usage.output_tokens,
            cacheReadTokens: final.usage.cache_read_input_tokens ?? 0,
          },
        };
        yield {
          type: "done",
          data: {
            stopReason: final.stop_reason ?? "end_turn",
            refusalCategory: final.stop_reason === "refusal" ? (final.stop_details?.category ?? null) : undefined,
          },
        };
      } catch (err) {
        if (err instanceof Anthropic.APIUserAbortError || signal.aborted) return;
        throw toProviderError(err);
      }
    },
  };
}
