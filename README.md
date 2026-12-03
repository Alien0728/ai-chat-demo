# AI Chat Demo

A streaming AI chat front end built with **Vue 3 + TypeScript**. It focuses on the parts that are hard to get right in a real AI product: streaming output, unstable connections, and clear loading, error and empty states.

It runs in two modes:

- **Mock mode** (default, no API key): a local server streams realistic answers and can inject faults on purpose, so every state can be seen and tested.
- **Claude mode**: set `ANTHROPIC_API_KEY` and the same UI talks to the Claude API (thinking, web search with citations, refusal fallback).

**Live demo: https://alien0728.github.io/ai-chat-demo/** (mock mode; type `/help` to see the fault-injection commands)

There is also a **React 19 version** of this app with the same features and the same end-to-end checks: [ai-chat-demo-react](https://github.com/Alien0728/ai-chat-demo-react) ([live demo](https://alien0728.github.io/ai-chat-demo-react/)).

![Answer with code, table, formula and sources](docs/answer.png)

| Connection dropped mid-answer | Rate limit countdown | Dark theme | Phone |
| --- | --- | --- | --- |
| ![Cut-off answer with Regenerate](docs/interrupted.png) | ![Rate limit banner](docs/rate-limit.png) | ![Dark theme](docs/dark.png) | ![Phone layout](docs/mobile.png) |

## Quick start

```bash
npm install
npm run dev          # API on :8787 + Vite on :5173 → open http://localhost:5173
```

To use the real Claude API, copy `.env.example` to `.env` and set `ANTHROPIC_API_KEY`. The key stays on the server and never reaches the browser.

Type `/help` in the chat to see the fault-injection commands.

## Features

| Area | What it does |
| --- | --- |
| Conversations | Multi-turn chat, chat history in the sidebar (search, rename, delete), saved in `localStorage` |
| Streaming | SSE over `fetch` + `ReadableStream` with a hand-written incremental parser; **Stop** (AbortController) and **Regenerate** |
| Rendering | Markdown, highlighted code with a copy button, tables, KaTeX formulas, images, citation links `[1]` and a source list, a collapsible "thinking" section |
| Reliability | Connect timeout, idle timeout (server heartbeats keep it alive), automatic retry with backoff when nothing was shown yet, "cut off" state that keeps the partial answer, offline detection |
| Error states | Rate limit with `Retry-After` countdown, overload, auth, bad request, refusal, max-tokens cut-off, fallback model note, server not reachable |
| Input | Auto-growing text box, Enter / Shift+Enter (safe with Chinese IME), prompt templates, file upload by button, paste or drag and drop (images + text files, size and type checks) |
| Context | Settings for model, reasoning effort, web search, system prompt, max output tokens, context budget and history length; older messages are left out to fit the budget |
| Tokens | Live estimate of the next request (system + history + draft + files) against the context budget, with a colour-coded meter; real usage per answer from the API |
| UI | Responsive (sidebar becomes a drawer on phones), light / dark / system theme, keyboard and screen-reader friendly controls |

## Fault injection (mock mode)

| Message | What happens |
| --- | --- |
| `/error 429` | Rate limit before streaming (10 s countdown, sending is blocked) |
| `/error 503` | Overloaded once, then the automatic retry succeeds |
| `/error drop` | The connection drops mid-answer (no `done` event) |
| `/error midstream` | The server sends an `error` event mid-answer |
| `/slow` | Headers take 20 s (connect timeout) |
| `/stall` | The stream goes silent, heartbeats stop (idle timeout) |
| `/refuse` | The model declines (`stop_reason: refusal`) |
| `/fallback` | A fallback model takes over mid-answer |
| `/long` | A long answer, for testing Stop and auto-scroll |

## How it works

```
Browser (Vue)                                   Node server (Hono)                 Model
─────────────                                   ──────────────────                 ─────
ChatComposer ─ send ─▶ chat store ─ fetch POST /api/chat ─▶ validate ─▶ provider.stream() ─▶ Claude API / mock
                         │                                     │
MessageList ◀─ rAF batch ◀─ SSE parser ◀── text/event-stream ◀─┘  events: start, thinking, text,
                                                                  status, source, fallback, usage,
                                                                  done, error  + ": ping" heartbeats
```

- **One protocol, two providers.** `shared/protocol.ts` defines the SSE events. The server turns Claude's stream events (or the mock) into this small, stable protocol, so the UI does not depend on one vendor's format.
- **HTTP errors vs stream errors.** The server waits for the first event before it chooses the status code. Failures before any output (429, 401, 503) are normal HTTP errors with JSON; failures later become an `error` event.
- **Timeouts.** The client aborts if the headers do not arrive in 15 s, or if no bytes arrive for 20 s. The server sends a heartbeat comment every 5 s, so a slow model is not mistaken for a dead connection.
- **Retries.** If an error is retryable and nothing has been shown yet, the client retries up to 2 times (1 s, 2 s). If part of the answer was shown, it keeps it and offers **Regenerate** instead of silently replacing text the user is reading.
- **Rendering performance.** Text arrives every few milliseconds. `createFrameBatcher` collects it and updates the message once per animation frame (a timer in background tabs), so Markdown is parsed far less often.
- **Safety.** Model output is untrusted: raw HTML is disabled in markdown-it and the result is sanitized with DOMPurify before `v-html`. Links open with `rel="noopener noreferrer"`.

## Live demo on GitHub Pages

GitHub Pages only serves static files, so `npm run build:pages` builds a version where the **same Hono app and mock provider run inside the page** (`src/demo/inBrowserServer.ts`): `fetch("/api/...")` is answered by `app.fetch()`, which returns a real streaming `Response`. The client code (SSE parser, timeouts, retries, Stop) is unchanged. The wrapper also makes an aborted request behave like a real network fetch (the body errors on abort), so Stop and the idle timeout work the same way. The e2e script passes against this build too. Claude mode needs the Node server, because the API key must never reach the browser.

Every push to `main` runs the typecheck and tests in GitHub Actions, then deploys the build (`.github/workflows/pages.yml`).

## Project structure

```
shared/          protocol types + token estimate, used by both sides
server/          Hono app, mock provider (fault injection), Claude provider
src/lib/         sse-parser, chat-client, markdown, context planning, files, frame batcher
src/stores/      Pinia: config, settings, sessions, chat (stream state machine)
src/components/  chat/, composer/, layout/, settings/, common/
e2e/smoke.mjs    Playwright end-to-end checks against the mock server
```

## Scripts

| Command | |
| --- | --- |
| `npm run dev` | Server + Vite with hot reload |
| `npm test` | Unit and integration tests (Vitest) |
| `npm run e2e` | Browser checks of every state (needs `npm run dev` running) |
| `npm run typecheck` | `vue-tsc` for the app and the server |
| `npm run build && npm start` | Production build served by the Node server on :8787 |
| `npm run build:pages` | Static build for GitHub Pages (mock server inside the page) |

## Not included (yet)

- Exact token counts before sending (the meter is an estimate; exact numbers come back after each answer).
- PDF upload, editing earlier messages, and branching conversations.
- Server-side storage: history lives in the browser, and image data is not kept after a reload.
