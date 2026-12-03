import type { ChatRequest, ErrorCode, ModelInfo, StreamEvent, WireError } from "../../shared/protocol.ts";

/** A typed failure that maps straight to the wire error format. */
export class ProviderError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;
  readonly retryAfterMs?: number;
  readonly status: number;

  constructor(init: WireError & { status: number }) {
    super(init.message);
    this.name = "ProviderError";
    this.code = init.code;
    this.retryable = init.retryable;
    this.retryAfterMs = init.retryAfterMs;
    this.status = init.status;
  }

  toWire(): WireError {
    return {
      code: this.code,
      message: this.message,
      retryable: this.retryable,
      ...(this.retryAfterMs !== undefined && { retryAfterMs: this.retryAfterMs }),
    };
  }
}

/**
 * Thrown by the mock provider to simulate the connection dropping mid-stream:
 * the server closes the response without sending `done` or `error`.
 */
export class SimulatedDisconnect extends Error {
  constructor() {
    super("simulated disconnect");
    this.name = "SimulatedDisconnect";
  }
}

/** Internal-only events that change server behaviour and are never sent to the browser. */
export type ControlEvent = { type: "control"; stopHeartbeat: true };

export type ProviderEvent = StreamEvent | ControlEvent;

export interface Provider {
  readonly mode: "mock" | "claude";
  readonly models: ModelInfo[];
  readonly defaultModel: string;
  /**
   * Streams one assistant turn. Errors thrown before the first event become an HTTP error
   * response; errors thrown later become an SSE `error` event.
   */
  stream(request: ChatRequest, signal: AbortSignal): AsyncGenerator<ProviderEvent>;
}

export function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
