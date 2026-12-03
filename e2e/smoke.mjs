// End-to-end smoke test against the running dev server (npm run dev) in mock mode.
// It only uses roles, labels and visible text, so the same script also checks the React version.
// Usage: node e2e/smoke.mjs [baseUrl]
//   GitHub Pages build: npm run build:pages && npx vite preview --mode pages, then
//   node e2e/smoke.mjs http://localhost:4173/ai-chat-demo/
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const BASE = process.argv[2] ?? "http://localhost:5173";
const SHOTS = fileURLToPath(new URL("./screenshots/", import.meta.url));
mkdirSync(SHOTS, { recursive: true });

let failures = 0;
async function check(name, fn) {
  const started = Date.now();
  try {
    await fn();
    console.log(`  ✓ ${name} (${Date.now() - started} ms)`);
  } catch (err) {
    failures++;
    console.log(`  ✗ ${name}\n    ${String(err?.message ?? err).split("\n").slice(0, 4).join("\n    ")}`);
  }
}
function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
await context.grantPermissions(["clipboard-read", "clipboard-write"]);
const page = await context.newPage();
const consoleErrors = [];
page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
page.on("pageerror", (e) => consoleErrors.push(String(e)));

const input = () => page.getByRole("textbox", { name: "Message" });
const sendBtn = () => page.getByRole("button", { name: "Send message" });
const lastAnswer = () => page.locator("article").last();

async function send(text) {
  await input().fill(text);
  await sendBtn().click();
}
async function waitIdle(timeout = 30_000) {
  await page.getByRole("button", { name: "Send message" }).waitFor({ timeout });
}
/** Runs `action` and returns the JSON body of the /api/chat request it made. Works with the Node
 *  server (network request) and with the GitHub Pages build (answered inside the page). */
async function captureChatRequest(action) {
  const inPage = await page.evaluate(() => Array.isArray(window.__inBrowserRequests));
  if (!inPage) {
    const [req] = await Promise.all([page.waitForRequest((r) => r.url().endsWith("/api/chat")), action()]);
    return req.postDataJSON();
  }
  const before = await page.evaluate(() => window.__inBrowserRequests.length);
  await action();
  await page.waitForFunction((n) => window.__inBrowserRequests.length > n, before);
  return page.evaluate(() => window.__inBrowserRequests.at(-1));
}
async function newChat() {
  await page.getByRole("button", { name: "New chat" }).click();
}

console.log(`E2E smoke test → ${BASE}`);
await page.goto(BASE);
await page.evaluate(() => localStorage.clear());
await page.reload();

await check("empty state shows greeting and prompt templates", async () => {
  await page.getByRole("heading", { name: "How can I help you today?" }).waitFor();
  assert((await page.getByRole("button", { name: /Explain code/ }).count()) === 1, "template card missing");
  assert(await sendBtn().isDisabled(), "send should be disabled for an empty draft");
  await page.screenshot({ path: `${SHOTS}01-empty.png` });
});

await check("icons render (UnoCSS icon set loaded)", async () => {
  const mask = await page.locator(".i-lucide-paperclip").first().evaluate((el) => getComputedStyle(el).maskImage || getComputedStyle(el).webkitMaskImage);
  assert(mask && mask !== "none", `icon has no mask image: ${mask}`);
});

await check("template fills the composer", async () => {
  await page.getByRole("button", { name: /Compare options/ }).click();
  assert((await input().inputValue()).startsWith("Compare SSE"), "template text not inserted");
  await input().fill("");
});

await check("streams a rich answer: thinking, code, table, math, image, sources, usage", async () => {
  await send("How does a streaming chat UI work?");
  await page.getByText("Thinking…").or(page.getByText("Thought process")).first().waitFor({ timeout: 5000 });
  await page.getByRole("button", { name: "Stop generating" }).waitFor({ timeout: 5000 });
  await page.locator(".markdown.is-streaming").waitFor({ timeout: 5000 });
  await page.screenshot({ path: `${SHOTS}02-streaming.png` });
  await waitIdle();
  const answer = lastAnswer();
  assert(await answer.locator(".code-block .hljs-keyword").count(), "no highlighted code");
  assert(await answer.locator(".table-wrap table").count(), "no table");
  assert(await answer.locator(".katex-display").count(), "no KaTeX formula");
  assert(await answer.locator('img[src$="/demo-chart.svg"]').count(), "no image");
  assert((await answer.locator("sup.cite a").count()) >= 3, "citation markers not linked");
  assert((await answer.getByText("Sources").count()) === 1, "no source list");
  assert(/\d+ in · \d+ out/.test(await answer.locator("footer").innerText()), "no usage numbers");
  await page.screenshot({ path: `${SHOTS}03-answer.png`, fullPage: false });
});

await check("copy-code button copies the code", async () => {
  await lastAnswer().locator("[data-copy-code]").first().click();
  const text = await page.evaluate(() => navigator.clipboard.readText());
  assert(text.includes("getReader()"), `clipboard has: ${text.slice(0, 60)}`);
});

await check("multi-turn: the second request sends the history", async () => {
  const body = await captureChatRequest(() => send("And how do I stop it?"));
  assert(body.messages.length === 3, `expected 3 messages, got ${body.messages.length}`);
  assert(body.messages[0].role === "user" && body.messages[1].role === "assistant", "wrong roles");
  await waitIdle();
});

await check("stop generating keeps the partial answer and offers regenerate", async () => {
  await newChat();
  await send("/long");
  await page.locator(".markdown.is-streaming").waitFor();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "Stop generating" }).click();
  await page.getByText("You stopped this answer.").waitFor();
  const partial = await lastAnswer().locator(".markdown").innerText();
  assert(partial.length > 20 && !partial.includes("Paragraph 40"), "partial answer not kept");
  await page.getByRole("button", { name: "Regenerate" }).first().click();
  await page.locator(".markdown.is-streaming").waitFor();
  await page.getByRole("button", { name: "Stop generating" }).click();
});

await check("auto-scroll follows the stream; 'Jump to latest' appears after scrolling up", async () => {
  await newChat();
  await send("/long");
  await page.waitForTimeout(2500);
  const atBottom = await page.locator('[role="log"]').evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 100);
  assert(atBottom, "list did not follow the stream");
  // Scroll up with the mouse wheel while the answer is still growing: the view must stay put.
  await page.locator('[role="log"]').hover();
  await page.mouse.wheel(0, -1500);
  await page.getByRole("button", { name: "Jump to latest" }).waitFor({ timeout: 3000 });
  const top1 = await page.locator('[role="log"]').evaluate((el) => el.scrollTop);
  await page.waitForTimeout(800);
  const top2 = await page.locator('[role="log"]').evaluate((el) => el.scrollTop);
  assert(Math.abs(top2 - top1) < 5, `view was pulled while reading (${top1} → ${top2})`);
  await page.getByRole("button", { name: "Jump to latest" }).click();
  await page.getByRole("button", { name: "Stop generating" }).click();
});

await check("503 overloaded → automatic retry succeeds", async () => {
  await newChat();
  await send("/error 503");
  await page.getByText(/Retrying automatically \(1\/2\)/).waitFor({ timeout: 5000 });
  await page.screenshot({ path: `${SHOTS}04-retrying.png` });
  await waitIdle();
  assert((await lastAnswer().locator(".markdown").count()) === 1, "no answer after retry");
});

await check("connection drop mid-answer → 'cut off' notice, partial kept, regenerate works", async () => {
  await newChat();
  await send("/error drop");
  await page.getByText(/The answer was cut off/).waitFor({ timeout: 15_000 });
  await page.screenshot({ path: `${SHOTS}05-interrupted.png` });
  const [fg, bg] = await page.locator('[role="status"]').filter({ hasText: "cut off" }).evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).backgroundColor]);
  assert(fg !== bg, `notice text is invisible (color ${fg} on ${bg})`);
  assert((await lastAnswer().locator(".markdown").innerText()).length > 10, "partial answer missing");
  assert((await lastAnswer().getByRole("button", { name: "Regenerate" }).count()) === 1, "duplicate Regenerate buttons");
  await page.getByRole("button", { name: "Regenerate" }).first().click();
  await page.getByText(/The answer was cut off/).waitFor({ timeout: 15_000 });
});

await check("error event mid-stream → error shown with the server message", async () => {
  await newChat();
  await send("/error midstream");
  await page.getByText(/upstream model stopped unexpectedly/).waitFor({ timeout: 15_000 });
});

await check("429 rate limit → banner countdown, sending blocked, retry after wait", async () => {
  await newChat();
  await send("/error 429");
  await page.getByText(/Sending is paused for \d+s/).waitFor({ timeout: 5000 });
  await input().fill("hello again");
  assert(await sendBtn().isDisabled(), "send should be blocked during rate limit");
  assert(await page.getByRole("button", { name: "Retry" }).isDisabled(), "retry should wait for the countdown");
  await page.screenshot({ path: `${SHOTS}06-rate-limit.png` });
  await page.getByText(/Sending is paused/).waitFor({ state: "detached", timeout: 15_000 });
  assert(await sendBtn().isEnabled(), "send should be enabled after the countdown");
  await input().fill("");
});

await check("refusal → explained to the user", async () => {
  await newChat();
  await send("/refuse");
  await page.getByText(/The model declined to answer/).waitFor({ timeout: 5000 });
});

await check("fallback model → note shown", async () => {
  await newChat();
  await send("/fallback");
  await page.getByText(/mock-fallback continued this answer/).waitFor({ timeout: 15_000 });
  await waitIdle();
});

await check("max output tokens → truncated notice", async () => {
  await page.getByRole("button", { name: "Settings" }).click();
  await page.locator('input[type="range"]').first().fill("256");
  await page.keyboard.press("Escape");
  await newChat();
  await send("/long");
  await page.getByText(/reached the max output length/).waitFor({ timeout: 20_000 });
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Reset to defaults" }).click();
  await page.getByRole("button", { name: "Close settings" }).click();
});

await check("stalled stream (no bytes) → idle timeout, partial kept", async () => {
  await newChat();
  await send("/stall");
  await page.getByText(/took too long to respond/).waitFor({ timeout: 40_000 });
});

await check("file upload: text file chip, token meter grows, server receives it", async () => {
  await newChat();
  const before = await page.locator('[role="meter"]').getAttribute("aria-valuenow");
  await page.locator('input[type="file"]').setInputFiles({ name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("# Notes\n" + "Some text. ".repeat(300)) });
  await page.getByText("notes.md").waitFor();
  const after = await page.locator('[role="meter"]').getAttribute("aria-valuenow");
  assert(Number(after) > Number(before) + 500, `meter did not grow (${before} → ${after})`);
  const body = await captureChatRequest(() => send("Summarize this"));
  assert(body.messages[0].attachments?.[0]?.name === "notes.md", "attachment not sent");
  await page.getByText(/I received 1 attachment/).waitFor({ timeout: 10_000 });
  await waitIdle();
});

await check("unsupported file type is rejected with a message", async () => {
  await page.locator('input[type="file"]').setInputFiles({ name: "app.exe", mimeType: "application/octet-stream", buffer: Buffer.from([0, 1, 2]) });
  await page.getByText(/only images and text files are supported/).waitFor({ timeout: 3000 });
});

await check("offline → banner, send blocked", async () => {
  await context.setOffline(true);
  await page.getByText(/You are offline/).first().waitFor({ timeout: 3000 });
  await input().fill("test");
  assert(await sendBtn().isDisabled(), "send should be blocked offline");
  await page.screenshot({ path: `${SHOTS}07-offline.png` });
  await context.setOffline(false);
  await input().fill("");
});

await check("sessions: listed, renamed, persisted after reload, deleted", async () => {
  const items = page.locator('nav[aria-label="Chat history"] li');
  const count = await items.count();
  assert(count >= 8, `expected many sessions, got ${count}`);
  await items.first().hover();
  await items.first().getByRole("button", { name: "Rename chat" }).click();
  await page.getByRole("textbox", { name: "Chat title" }).fill("Renamed chat");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(600); // debounced save
  await page.reload();
  await page.getByText("Renamed chat").first().waitFor();
  const first = page.locator('nav[aria-label="Chat history"] li').first();
  await first.hover();
  await first.getByRole("button", { name: "Delete chat" }).click();
  await page.getByRole("button", { name: "Confirm delete" }).click();
  assert((await page.getByText("Renamed chat").count()) === 0, "chat not deleted");
});

await check("search filters the chat list", async () => {
  await page.getByRole("searchbox", { name: "Search chats" }).fill("zzz-no-match");
  await page.getByText("No chats match your search.").waitFor();
  await page.getByRole("searchbox", { name: "Search chats" }).fill("");
});

await check("dark theme", async () => {
  await page.getByRole("button", { name: /Theme:/ }).click(); // system → light
  await page.getByRole("button", { name: /Theme:/ }).click(); // light → dark
  assert(await page.evaluate(() => document.documentElement.classList.contains("dark")), "dark class missing");
  await page.locator('nav[aria-label="Chat history"] li button').filter({ hasText: /How does a streaming/ }).first().click();
  await page.waitForTimeout(400); // let colour transitions finish
  await page.screenshot({ path: `${SHOTS}08-dark.png` });
  await page.getByRole("button", { name: /Theme:/ }).click(); // dark → system
});

await check("mobile layout: drawer sidebar, no horizontal scroll", async () => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  assert(!overflow, "page scrolls horizontally on mobile");
  await page.screenshot({ path: `${SHOTS}09-mobile.png` });
  await page.getByRole("button", { name: "Open chat list" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}10-mobile-drawer.png` });
  await page.getByRole("button", { name: "New chat" }).click();
  await page.setViewportSize({ width: 1280, height: 860 });
});

await check("no console errors", async () => {
  const real = consoleErrors.filter((e) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|status of 429/.test(e));
  assert(real.length === 0, real.join("\n"));
});

await browser.close();
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
