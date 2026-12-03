// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderMarkdown } from "./markdown";

describe("renderMarkdown", () => {
  it("highlights fenced code and adds a copy button", () => {
    const html = renderMarkdown("```ts\nconst a: number = 1;\n```");
    expect(html).toContain('class="code-lang">ts<');
    expect(html).toContain("data-copy-code");
    expect(html).toContain("hljs-keyword");
  });

  it("removes scripts and event handlers from model output", () => {
    const html = renderMarkdown('<img src=x onerror="alert(1)"><script>alert(2)</script> [x](javascript:alert(3))');
    // Raw HTML is escaped to text, so no real tag or handler survives.
    expect(html).not.toMatch(/<script|<img[^>]*onerror|href="javascript:/);
    expect(html).toContain("&lt;script&gt;");
  });

  it("renders math with KaTeX", () => {
    expect(renderMarkdown("$$\nE = mc^2\n$$")).toContain("katex");
  });

  it("wraps tables so they can scroll", () => {
    expect(renderMarkdown("| a | b |\n| - | - |\n| 1 | 2 |")).toContain('<div class="table-wrap"><table>');
  });

  it("links citation markers only when the source is known", () => {
    const sources = [{ index: 1, url: "https://example.com/a", title: "A" }];
    const html = renderMarkdown("Fact [1] and [2].", { sources });
    expect(html).toContain('<sup class="cite"><a href="https://example.com/a"');
    expect(html).toContain("[2]");
  });

  it("opens links in a new tab safely", () => {
    expect(renderMarkdown("[site](https://example.com)")).toContain('rel="noopener noreferrer"');
  });

  it("renders an unfinished code fence while streaming without crashing", () => {
    expect(renderMarkdown("Text\n```js\nconst x =")).toContain("code-block");
  });
});
