import { describe, expect, it } from "vitest";
import { createSseParser, type SseMessage } from "./sse-parser";

function parseAll(chunks: string[]) {
  const out: SseMessage[] = [];
  const parser = createSseParser((m) => out.push(m));
  for (const c of chunks) parser.feed(c);
  parser.end();
  return out;
}

describe("createSseParser", () => {
  it("parses named events with JSON data", () => {
    const out = parseAll(['event: text\ndata: {"text":"Hi"}\n\n']);
    expect(out).toEqual([{ event: "text", data: '{"text":"Hi"}', id: undefined }]);
  });

  it("handles chunks split at any position, including inside CRLF", () => {
    const raw = "event: a\r\ndata: one\r\n\r\nevent: b\r\ndata: two\r\n\r\n";
    for (let size = 1; size <= raw.length; size++) {
      const chunks = raw.match(new RegExp(`[\\s\\S]{1,${size}}`, "g"))!;
      const out = parseAll(chunks);
      expect(out.map((m) => [m.event, m.data])).toEqual([["a", "one"], ["b", "two"]]);
    }
  });

  it("ignores comments (heartbeats) and joins multi-line data", () => {
    const out = parseAll([": ping\n\n", "data: line 1\ndata: line 2\n\n"]);
    expect(out).toEqual([{ event: "message", data: "line 1\nline 2", id: undefined }]);
  });

  it("drops an unterminated final event", () => {
    expect(parseAll(["event: text\ndata: partial"])).toEqual([]);
  });

  it("keeps a value without the optional space and keeps later colons", () => {
    expect(parseAll(["data:a:b\n\n"])[0]?.data).toBe("a:b");
  });
});
