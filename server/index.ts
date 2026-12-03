import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { createApp } from "./app.ts";
import { createClaudeProvider } from "./providers/claude.ts";
import { createMockProvider } from "./providers/mock.ts";

const useClaude = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
const provider = useClaude ? createClaudeProvider() : createMockProvider();
const app = createApp(provider);

// In production the same server also serves the built front end from dist/.
if (process.env.NODE_ENV === "production") {
  app.use("/*", serveStatic({ root: "./dist" }));
  app.get("*", serveStatic({ path: "./dist/index.html" }));
}

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => {
  console.log(`[server] http://localhost:${port}  mode=${provider.mode}`);
});
