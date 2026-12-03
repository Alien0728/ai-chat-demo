// Tokens can arrive every few milliseconds. Writing each one into reactive state would
// re-render the message (and re-parse its Markdown) far more often than the screen refreshes.
// This collects text and applies it at most once per animation frame.

export interface FrameBatcher {
  push(channel: "text" | "thinking", text: string): void;
  /** Apply everything that is still buffered right now. */
  flush(): void;
  dispose(): void;
}

export function createFrameBatcher(apply: (channel: "text" | "thinking", text: string) => void): FrameBatcher {
  const pending = { text: "", thinking: "" };
  let scheduled: number | ReturnType<typeof setTimeout> | null = null;
  let usedTimeout = false;

  function flush() {
    if (scheduled !== null) {
      if (usedTimeout) clearTimeout(scheduled as ReturnType<typeof setTimeout>);
      else cancelAnimationFrame(scheduled as number);
      scheduled = null;
    }
    if (pending.thinking) apply("thinking", pending.thinking);
    if (pending.text) apply("text", pending.text);
    pending.text = "";
    pending.thinking = "";
  }

  function schedule() {
    if (scheduled !== null) return;
    // requestAnimationFrame does not run in background tabs; fall back to a timer there.
    usedTimeout = typeof requestAnimationFrame === "undefined" || document.hidden;
    scheduled = usedTimeout ? setTimeout(flush, 100) : requestAnimationFrame(flush);
  }

  return {
    push(channel, text) {
      pending[channel] += text;
      schedule();
    },
    flush,
    dispose() {
      flush();
    },
  };
}
