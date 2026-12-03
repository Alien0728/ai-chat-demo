// Static hosting (GitHub Pages) has no backend. For that build, the same Hono app that runs on
// the Node server (server/app.ts + the mock provider) runs inside the page instead: `fetch` calls
// to /api/* are answered by `app.fetch()`, which returns a real streaming Response. The client code
// (chat-client, SSE parser, timeouts, retries, abort) is unchanged and still reads an SSE stream.
import { createApp } from "../../server/app.ts";
import { createMockProvider } from "../../server/providers/mock.ts";

declare global {
  interface Window {
    /** Bodies of the /api/chat requests answered in the page (read by the e2e script). */
    __inBrowserRequests?: unknown[];
  }
}

const abortError = () => new DOMException("The operation was aborted.", "AbortError");

/**
 * A real network fetch rejects when its signal aborts, and an aborted response body errors on the
 * next read. A Response made in the page has neither behaviour, so add both: without this, Stop
 * and the idle timeout would look like a server that closed the stream normally.
 */
function bindToSignal(response: Response, signal: AbortSignal): Response {
  if (!response.body) return response;
  const reader = response.body.getReader();
  let aborted = false;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      signal.addEventListener(
        "abort",
        () => {
          aborted = true;
          controller.error(abortError());
          reader.cancel().catch(() => {});
        },
        { once: true },
      );
    },
    async pull(controller) {
      const chunk = await reader.read().catch((): ReadableStreamReadDoneResult<Uint8Array> => ({ done: true, value: undefined }));
      if (aborted) return;
      if (chunk.done) controller.close();
      else controller.enqueue(chunk.value);
    },
    cancel(reason) {
      return reader.cancel(reason);
    },
  });
  return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
}

export function installInBrowserServer(): void {
  const app = createApp(createMockProvider({ assetBase: import.meta.env.BASE_URL }));
  const networkFetch = window.fetch.bind(window);
  window.__inBrowserRequests = [];

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== window.location.origin || !url.pathname.startsWith("/api/")) return networkFetch(input, init);

    const request = new Request(url, init);
    const signal = request.signal;
    if (signal.aborted) throw abortError();
    if (url.pathname === "/api/chat") window.__inBrowserRequests!.push(await request.clone().json().catch(() => null));

    // The app also sees `signal` (c.req.raw.signal), so an abort stops the mock provider.
    const response = await new Promise<Response>((resolve, reject) => {
      signal.addEventListener("abort", () => reject(abortError()), { once: true });
      Promise.resolve(app.fetch(request)).then(resolve, reject);
    });
    return bindToSignal(response, signal);
  };
}
