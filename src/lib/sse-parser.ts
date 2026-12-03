// Incremental Server-Sent Events parser (https://html.spec.whatwg.org/multipage/server-sent-events.html).
// Feed it text chunks of any size; it calls `onEvent` once per complete event.
// Chunks can split anywhere, even in the middle of a line or between "\r" and "\n".

export interface SseMessage {
  event: string;
  data: string;
  id?: string;
}

export function createSseParser(onEvent: (message: SseMessage) => void) {
  let buffer = "";
  let eventName = "";
  let dataLines: string[] = [];
  let lastId: string | undefined;

  function dispatch() {
    if (dataLines.length > 0) {
      onEvent({ event: eventName || "message", data: dataLines.join("\n"), id: lastId });
    }
    eventName = "";
    dataLines = [];
  }

  function processLine(line: string) {
    if (line === "") return dispatch();
    if (line.startsWith(":")) return; // comment / heartbeat
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) value = value.slice(1);
    if (field === "event") eventName = value;
    else if (field === "data") dataLines.push(value);
    else if (field === "id") lastId = value;
    // "retry" and unknown fields are ignored.
  }

  return {
    feed(chunk: string) {
      buffer += chunk;
      let start = 0;
      for (let i = 0; i < buffer.length; i++) {
        const ch = buffer[i];
        if (ch !== "\n" && ch !== "\r") continue;
        // A lone "\r" at the very end may be followed by "\n" in the next chunk: wait for it.
        if (ch === "\r" && i === buffer.length - 1) break;
        processLine(buffer.slice(start, i));
        if (ch === "\r" && buffer[i + 1] === "\n") i++;
        start = i + 1;
      }
      buffer = buffer.slice(start);
    },
    /** Call when the stream ends. An unterminated final event is dropped, as the spec says. */
    end() {
      buffer = "";
      eventName = "";
      dataLines = [];
    },
  };
}
