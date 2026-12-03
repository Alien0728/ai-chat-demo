import type { ClientErrorCode } from "@/lib/chat-client";
import type { Effort, Source, StopReason, Usage } from "@shared/protocol";

export type Attachment =
  | {
      id: string;
      kind: "image";
      name: string;
      mediaType: string;
      /** Base64 without the data: prefix. Dropped when saving to storage (too large). */
      data?: string;
      width: number;
      height: number;
      size: number;
    }
  | { id: string; kind: "text"; name: string; text: string; size: number };

export type MessageStatus =
  | "pending" // request sent, nothing received yet
  | "streaming"
  | "retrying" // waiting before an automatic retry
  | "done"
  | "stopped" // the user pressed Stop
  | "interrupted" // connection lost after part of the answer arrived
  | "error";

export interface MessageError {
  code: ClientErrorCode;
  message: string;
  retryable: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: number;
  attachments?: Attachment[];
  // Assistant-only fields:
  status?: MessageStatus;
  thinking?: string;
  sources?: Source[];
  searchStatus?: string;
  model?: string;
  fallback?: { from: string; to: string };
  usage?: Usage;
  stopReason?: StopReason;
  error?: MessageError;
  retryAttempt?: number;
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
}

export interface ChatSettings {
  model: string;
  systemPrompt: string;
  maxTokens: number;
  /** The context budget the user allows for one request (input tokens). */
  contextBudget: number;
  /** How many earlier messages to send at most. */
  historyLimit: number;
  effort: Effort;
  webSearch: boolean;
}

export interface PromptTemplate {
  id: string;
  title: string;
  icon: string;
  prompt: string;
}
