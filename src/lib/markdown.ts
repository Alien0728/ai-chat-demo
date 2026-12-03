import katexModule from "@vscode/markdown-it-katex";
import DOMPurify from "dompurify";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import css from "highlight.js/lib/languages/css";
import go from "highlight.js/lib/languages/go";
import java from "highlight.js/lib/languages/java";
import javascript from "highlight.js/lib/languages/javascript";
import json from "highlight.js/lib/languages/json";
import markdown from "highlight.js/lib/languages/markdown";
import php from "highlight.js/lib/languages/php";
import python from "highlight.js/lib/languages/python";
import sql from "highlight.js/lib/languages/sql";
import typescript from "highlight.js/lib/languages/typescript";
import xml from "highlight.js/lib/languages/xml";
import yaml from "highlight.js/lib/languages/yaml";
import MarkdownIt from "markdown-it";
import type { Source } from "@shared/protocol";

// Register only the languages we need so the bundle stays small.
const LANGUAGES = { bash, css, go, java, javascript, json, markdown, php, python, sql, typescript, xml, yaml };
for (const [name, lang] of Object.entries(LANGUAGES)) hljs.registerLanguage(name, lang);
hljs.registerAliases(["sh", "shell", "zsh"], { languageName: "bash" });
hljs.registerAliases(["ts", "tsx"], { languageName: "typescript" });
hljs.registerAliases(["js", "jsx", "mjs"], { languageName: "javascript" });
hljs.registerAliases(["html", "vue", "svg"], { languageName: "xml" });
hljs.registerAliases(["py"], { languageName: "python" });
hljs.registerAliases(["yml"], { languageName: "yaml" });
hljs.registerAliases(["md"], { languageName: "markdown" });

export interface RenderEnv {
  sources?: Source[];
}

const md = new MarkdownIt({ html: false, linkify: true, breaks: false, typographer: false });
// This package is CommonJS with `exports.default`. Depending on the bundler's interop the
// default import is either the plugin or the whole module object, so unwrap it.
type KatexPlugin = typeof katexModule;
const katexPlugin: KatexPlugin = (katexModule as unknown as { default?: KatexPlugin }).default ?? katexModule;
md.use(katexPlugin, { throwOnError: false });

function escapeHtml(text: string): string {
  return md.utils.escapeHtml(text);
}

// Code blocks: highlighted body plus a header with the language and a copy button.
md.renderer.rules.fence = (tokens, idx) => {
  const token = tokens[idx]!;
  const lang = token.info.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  const code = token.content;
  const body = lang && hljs.getLanguage(lang)
    ? hljs.highlight(code, { language: lang, ignoreIllegals: true }).value
    : escapeHtml(code);
  return (
    `<div class="code-block">` +
    `<div class="code-head"><span class="code-lang">${escapeHtml(lang || "text")}</span>` +
    `<button type="button" class="code-copy" data-copy-code aria-label="Copy code">Copy</button></div>` +
    `<pre><code class="hljs">${body}</code></pre></div>`
  );
};

// Tables can be wider than the chat column: wrap them so they scroll sideways.
md.renderer.rules.table_open = () => '<div class="table-wrap"><table>';
md.renderer.rules.table_close = () => "</table></div>";

// Citation markers like "[2]" become links to the matching source.
md.inline.ruler.before("link", "citation", (state, silent) => {
  const match = /^\[(\d{1,2})\](?![([:])/.exec(state.src.slice(state.pos));
  if (!match) return false;
  const index = Number(match[1]);
  const source = (state.env as RenderEnv).sources?.find((s) => s.index === index);
  if (!source) return false;
  if (!silent) {
    const token = state.push("citation", "", 0);
    token.meta = { source };
  }
  state.pos += match[0].length;
  return true;
});
md.renderer.rules.citation = (tokens, idx) => {
  const { source } = tokens[idx]!.meta as { source: Source };
  return `<sup class="cite"><a href="${escapeHtml(source.url)}" title="${escapeHtml(source.title)}">${source.index}</a></sup>`;
};

// Open links in a new tab, safely.
DOMPurify.addHook("afterSanitizeAttributes", (node) => {
  if (node.tagName === "A" && node.getAttribute("href")) {
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", "noopener noreferrer");
  }
  if (node.tagName === "IMG") {
    node.setAttribute("loading", "lazy");
  }
});

/**
 * Renders model output to sanitized HTML. Model output is untrusted, so the HTML always
 * goes through DOMPurify before it reaches v-html.
 */
export function renderMarkdown(text: string, env: RenderEnv = {}): string {
  const html = md.render(text, { ...env });
  return DOMPurify.sanitize(html, { ADD_ATTR: ["target"] });
}
