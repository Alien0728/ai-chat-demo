import type { PromptTemplate } from "@/types/chat";

export const PROMPT_TEMPLATES: PromptTemplate[] = [
  {
    id: "explain-code",
    title: "Explain code",
    icon: "i-lucide-code-2",
    prompt: "Explain what this code does, step by step, and point out any bugs:\n\n```\n\n```",
  },
  {
    id: "summarize",
    title: "Summarize a document",
    icon: "i-lucide-file-text",
    prompt: "Summarize the attached document in 5 bullet points, then list 3 open questions.",
  },
  {
    id: "compare",
    title: "Compare options",
    icon: "i-lucide-table",
    prompt: "Compare SSE, WebSocket and fetch streaming for an AI chat app. Use a table and give a recommendation.",
  },
  {
    id: "rewrite",
    title: "Improve my writing",
    icon: "i-lucide-pen-line",
    prompt: "Rewrite the text below so it is clear and friendly. Keep the meaning.\n\nText:\n",
  },
  {
    id: "math",
    title: "Solve a math problem",
    icon: "i-lucide-sigma",
    prompt: "Solve this step by step and write the formulas in LaTeX: ",
  },
  {
    id: "faults",
    title: "Try the error states",
    icon: "i-lucide-bug",
    prompt: "/help",
  },
];
