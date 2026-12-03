import type { ChatRequest, WireAttachment, WireMessage } from "@shared/protocol";
import { estimateImageTokens, estimateTextTokens, MESSAGE_OVERHEAD_TOKENS } from "@shared/tokens";
import type { Attachment, ChatMessage, ChatSettings } from "@/types/chat";

export function attachmentTokens(file: Attachment): number {
  return file.kind === "image" ? estimateImageTokens(file.width, file.height) : estimateTextTokens(file.text) + 10;
}

export function messageTokens(message: Pick<ChatMessage, "content" | "attachments">): number {
  const files = message.attachments ?? [];
  return MESSAGE_OVERHEAD_TOKENS + estimateTextTokens(message.content) + files.reduce((n, f) => n + attachmentTokens(f), 0);
}

/** Only finished, non-empty assistant answers are sent back as history. */
function isUsableHistory(message: ChatMessage): boolean {
  if (message.role === "user") return true;
  return message.content.trim().length > 0 && message.status !== "error";
}

export interface ContextPlan {
  /** Messages that fit in the budget, oldest first. Always ends with the newest user message. */
  included: ChatMessage[];
  /** How many older messages were left out (history limit or token budget). */
  droppedCount: number;
  estimatedInputTokens: number;
  /** The newest message alone does not fit in the budget. */
  overBudget: boolean;
}

/**
 * Picks which messages to send. Walks back from the newest message and stops at the
 * history limit or when the token budget would be exceeded.
 */
export function planContext(history: ChatMessage[], settings: Pick<ChatSettings, "systemPrompt" | "contextBudget" | "historyLimit">): ContextPlan {
  const usable = history.filter(isUsableHistory);
  const systemTokens = estimateTextTokens(settings.systemPrompt);
  let total = systemTokens;
  const included: ChatMessage[] = [];

  for (let i = usable.length - 1; i >= 0; i--) {
    const message = usable[i]!;
    const cost = messageTokens(message);
    const isNewest = included.length === 0;
    if (!isNewest && (included.length >= settings.historyLimit || total + cost > settings.contextBudget)) break;
    included.unshift(message);
    total += cost;
  }

  // The API needs the first message to be from the user.
  while (included.length > 1 && included[0]!.role !== "user") {
    total -= messageTokens(included.shift()!);
  }

  return {
    included,
    droppedCount: usable.length - included.length,
    estimatedInputTokens: total,
    overBudget: total > settings.contextBudget,
  };
}

function toWireAttachment(file: Attachment): WireAttachment | null {
  if (file.kind === "text") return { kind: "text", name: file.name, text: file.text };
  if (!file.data) return null; // image data is not kept after a page reload
  return { kind: "image", name: file.name, mediaType: file.mediaType, data: file.data };
}

export function toWireMessage(message: ChatMessage): WireMessage {
  const attachments = (message.attachments ?? []).map(toWireAttachment).filter((a): a is WireAttachment => a !== null);
  return { role: message.role, content: message.content, ...(attachments.length && { attachments }) };
}

export function buildRequest(plan: ContextPlan, settings: ChatSettings): ChatRequest {
  return {
    model: settings.model,
    system: settings.systemPrompt.trim() || undefined,
    messages: plan.included.map(toWireMessage),
    maxTokens: settings.maxTokens,
    effort: settings.effort,
    webSearch: settings.webSearch,
  };
}
