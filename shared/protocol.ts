// Wire protocol shared by the server (server/) and the browser client (src/).
// The server speaks Server-Sent Events: every event has a name (`event:`) and a JSON body (`data:`).

export type ProviderMode = "mock" | "claude";

export type Effort = "low" | "medium" | "high";

export interface ModelInfo {
  id: string;
  label: string;
  /** Maximum context window of the model, in tokens. */
  contextWindow: number;
  supportsThinking: boolean;
  supportsWebSearch: boolean;
  supportsImages: boolean;
}

export interface ServerConfig {
  mode: ProviderMode;
  models: ModelInfo[];
  defaultModel: string;
}

export type WireAttachment =
  | { kind: "image"; name: string; mediaType: string; data: string }
  | { kind: "text"; name: string; text: string };

export interface WireMessage {
  role: "user" | "assistant";
  content: string;
  attachments?: WireAttachment[];
}

export interface ChatRequest {
  model: string;
  system?: string;
  messages: WireMessage[];
  maxTokens: number;
  effort: Effort;
  webSearch: boolean;
}

export type ErrorCode =
  | "rate_limited"
  | "overloaded"
  | "auth"
  | "bad_request"
  | "context_too_long"
  | "server"
  | "upstream_network";

export interface WireError {
  code: ErrorCode;
  message: string;
  retryable: boolean;
  /** Present for rate limits: how long the client should wait before trying again. */
  retryAfterMs?: number;
}

export interface Source {
  index: number;
  url: string;
  title: string;
  snippet?: string;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
}

export type StopReason = "end_turn" | "max_tokens" | "refusal" | "pause_turn" | "stop_sequence" | "tool_use" | string;

/** Every SSE event the server can send, keyed by event name. */
export interface StreamEventMap {
  start: { model: string; mode: ProviderMode };
  thinking: { text: string };
  text: { text: string };
  status: { kind: "searching" | "search_done"; detail?: string };
  source: Source;
  fallback: { from: string; to: string };
  usage: Usage;
  done: { stopReason: StopReason; refusalCategory?: string | null };
  error: WireError;
}

export type StreamEventName = keyof StreamEventMap;

export type StreamEvent = {
  [K in StreamEventName]: { type: K; data: StreamEventMap[K] };
}[StreamEventName];

export const STREAM_EVENT_NAMES: readonly StreamEventName[] = [
  "start",
  "thinking",
  "text",
  "status",
  "source",
  "fallback",
  "usage",
  "done",
  "error",
];

/** Server sends an SSE comment this often so idle connections are not cut by proxies. */
export const HEARTBEAT_INTERVAL_MS = 5_000;
