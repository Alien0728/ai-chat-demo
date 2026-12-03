# AI Chat Demo

A streaming AI chat front end (Vue 3 + TypeScript) with a small Node server. It is a portfolio piece: the point is to show streaming, unstable connections, and clear loading / error / empty states, so those parts matter more than new features. See README.md for the feature list and the fault-injection commands.

## Stack

- Front end: Vue 3.5 `<script setup lang="ts">`, Pinia (setup stores), Vite 8, UnoCSS (presetWind3 + presetIcons with lucide), markdown-it + highlight.js + KaTeX + DOMPurify.
- Server: Hono + @hono/node-server, run with tsx. `@anthropic-ai/sdk` for Claude mode.
- Tests: Vitest + jsdom (unit and server integration), Playwright script `e2e/smoke.mjs` (browser checks against the mock server).

## Commands

```bash
npm run dev         # server :8787 + Vite :5173 (Vite proxies /api)
npm test            # Vitest
npm run typecheck   # vue-tsc for app and server
npm run e2e         # needs `npm run dev` running; writes e2e/screenshots/
npm run build && npm start   # production build served by the Node server on :8787
npm run build:pages          # static GitHub Pages build (base /ai-chat-demo/, mock server runs in the page)
npx vite preview --mode pages --port 4174   # then: node e2e/smoke.mjs http://localhost:4174/ai-chat-demo/
```

`.env` holds a real `ANTHROPIC_API_KEY`. For tests, force mock mode: `ANTHROPIC_API_KEY= PORT=8787 npm run dev`. Never run the e2e script against Claude mode: it sends dozens of requests.

**GitHub Pages:** https://alien0728.github.io/ai-chat-demo/, deployed by `.github/workflows/pages.yml` on every push to `main`. `src/demo/inBrowserServer.ts` (loaded only when `VITE_IN_BROWSER_SERVER=true`, see `.env.pages`) answers same-origin `/api/*` with `app.fetch()` from `server/app.ts`, ties the response to the request's AbortSignal (otherwise Stop shows "cut off"), and records `/api/chat` bodies in `window.__inBrowserRequests` for the e2e script. The React port (`../ai-chat-demo-react`) shares this layer; keep the two in sync.

Before saying a change is done, run `npm test`, `npm run typecheck` and `npm run e2e`. Unit tests alone have missed real browser bugs here (see Gotchas).

If `npm run dev` exits with EADDRINUSE or "Found another Vite dev process", a dev server is already running. Use it, or stop it (`lsof -nP -i :5173 -i :8787`) before starting another.

## Modes

- **Mock** (default, `ANTHROPIC_API_KEY` empty): `server/providers/mock.ts`. Answers are canned Markdown. Messages such as `/error 429`, `/error drop`, `/stall` inject faults. `/help` lists them.
- **Claude**: set `ANTHROPIC_API_KEY` in `.env`. `server/providers/claude.ts` uses `client.beta.messages.stream` with adaptive thinking, `web_search_20260209` and server-side fallback. **This path is typechecked only and has never been run against the real API.** Running it costs money, so ask first.

## Architecture

- `shared/protocol.ts` is the contract between server and browser: request/response types and the SSE event names (`start`, `thinking`, `text`, `status`, `source`, `fallback`, `usage`, `done`, `error`). Providers turn their output into these events. Change both sides together.
- `server/app.ts`: `POST /api/chat` waits for the provider's first event before it picks the status code. A failure before any output is a normal HTTP error with JSON (and `Retry-After`). A failure after output is an `error` SSE event. Sends a `: ping` heartbeat every 5 s.
- `src/lib/sse-parser.ts`: incremental SSE parser (chunks can split anywhere, including inside CRLF).
- `src/lib/chat-client.ts`: `streamChat()` with a 15 s connect timeout and a 20 s idle timeout (reset on every byte). A stream that ends without `done` is `interrupted`.
- `src/stores/chat.ts`: the stream state machine. Up to 2 automatic retries (1 s, 2 s), but only if nothing has been shown yet. If part of the answer is visible, keep it and offer Regenerate. Rate limits set `rateLimitedUntil` and block sending.
- `src/lib/frame-batcher.ts`: text deltas are applied once per animation frame (100 ms timer when the tab is hidden).
- `src/lib/context.ts`: which history fits the token budget; drives the token meter. Token counts before sending are estimates (`shared/tokens.ts`).
- `src/stores/sessions.ts`: chats in localStorage (debounced). Image data is not saved. Messages left "streaming" by a reload are repaired on load.

## Gotchas found the hard way

- **The project path contains Chinese characters (`自学`).**
  - UnoCSS could not auto-load icon sets, so `uno.config.ts` imports `@iconify-json/lucide/icons.json` explicitly.
  - In Node scripts, build file paths with `fileURLToPath(import.meta.url)`, not `new URL(...).pathname`. The latter is percent-encoded and creates folders like `%E8%87%AA%E5%AD%A6`.
- **KaTeX plugin in the browser:** `@vscode/markdown-it-katex` is CommonJS. Vite hands over `{ default: fn }`, so `markdown.ts` unwraps `.default`. Vitest did not catch this.
- **Theme colours are CSS variables.** UnoCSS opacity modifiers such as `bg-warn/10` do not work on them. Use the custom `bg-mix-<color>-<n>` / `border-mix-<color>-<n>` rules (`color-mix`) in `uno.config.ts`.
- **No preflight is loaded.** `src/styles/main.css` resets borders (`border-width: 0; border-style: solid`). Without it, `border` classes show nothing.
- **Focus outline** is `:where(:focus-visible)`, which keeps its specificity low enough for components to override it (for example the composer textarea).
- **Auto-scroll** (`useAutoScroll`): user intent (wheel up, touch drag, ArrowUp/PageUp/Home) turns following off at once. Otherwise the ResizeObserver pulls the view down while text streams in. The e2e test uses a real mouse wheel.
- **Mock `/error 503`** alternates fail / succeed per (history length, message). This lets every new send show one failure and one automatic retry. A process-wide "failed once" flag only worked the first time.
- **Dark-mode screenshots** need a short wait after toggling, because of the colour transition.

## Conventions

- UI text, README and code comments are in English.
- Keep the README feature and fault tables in sync with `mock.ts` and the UI. Refresh `docs/*.png` from `e2e/screenshots/` when the UI changes visibly.
- Model output is untrusted. Keep `html: false` in markdown-it and sanitize with DOMPurify before `v-html`.
