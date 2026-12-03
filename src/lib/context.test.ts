import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@/types/chat";
import { buildRequest, planContext } from "./context";

let n = 0;
const msg = (role: "user" | "assistant", content: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: String(n++), role, content, createdAt: 0, ...(role === "assistant" && { status: "done" }), ...extra,
});

const base = { systemPrompt: "", contextBudget: 10_000, historyLimit: 20 };

describe("planContext", () => {
  it("keeps everything when it fits", () => {
    const history = [msg("user", "a"), msg("assistant", "b"), msg("user", "c")];
    const plan = planContext(history, base);
    expect(plan.included).toHaveLength(3);
    expect(plan.droppedCount).toBe(0);
  });

  it("drops the oldest messages first when over the history limit, and starts with a user message", () => {
    const history = [msg("user", "1"), msg("assistant", "2"), msg("user", "3"), msg("assistant", "4"), msg("user", "5")];
    const plan = planContext(history, { ...base, historyLimit: 4 });
    expect(plan.included.map((m) => m.content)).toEqual(["3", "4", "5"]);
    expect(plan.included[0]!.role).toBe("user");
    expect(plan.droppedCount).toBe(2);
  });

  it("drops old messages to fit the token budget", () => {
    const long = "word ".repeat(400); // ~500 tokens
    const history = [msg("user", long), msg("assistant", long), msg("user", "short")];
    const plan = planContext(history, { ...base, contextBudget: 600 });
    expect(plan.included.map((m) => m.content)).toEqual(["short"]);
  });

  it("skips failed and empty assistant answers", () => {
    const history = [msg("user", "q1"), msg("assistant", "", { status: "error" }), msg("user", "q2")];
    expect(planContext(history, base).included.map((m) => m.content)).toEqual(["q1", "q2"]);
  });

  it("flags a single message that is larger than the budget", () => {
    const plan = planContext([msg("user", "x".repeat(8000))], { ...base, contextBudget: 1000 });
    expect(plan.overBudget).toBe(true);
    expect(plan.included).toHaveLength(1);
  });

  it("counts image attachments by size", () => {
    const image = { id: "i", kind: "image" as const, name: "a.png", mediaType: "image/png", data: "AAAA", width: 1000, height: 1000, size: 4 };
    const plan = planContext([msg("user", "look", { attachments: [image] })], base);
    expect(plan.estimatedInputTokens).toBeGreaterThan(1300);
  });
});

describe("buildRequest", () => {
  it("drops image data that is no longer available (after a reload)", () => {
    const image = { id: "i", kind: "image" as const, name: "a.png", mediaType: "image/png", width: 10, height: 10, size: 4 };
    const plan = planContext([msg("user", "look", { attachments: [image] })], base);
    const req = buildRequest(plan, { model: "m", systemPrompt: " ", maxTokens: 100, contextBudget: 1000, historyLimit: 5, effort: "low", webSearch: false });
    expect(req.messages[0]).toEqual({ role: "user", content: "look" });
    expect(req.system).toBeUndefined();
  });
});
