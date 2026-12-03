import "virtual:uno.css";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github-dark.css";
import "./styles/main.css";
import "./styles/markdown.css";
import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";

// GitHub Pages build only: answer /api/* inside the page (see src/demo/inBrowserServer.ts).
// The condition is static, so the normal build does not include the server code.
if (import.meta.env.VITE_IN_BROWSER_SERVER === "true") {
  const { installInBrowserServer } = await import("./demo/inBrowserServer");
  installInBrowserServer();
}

createApp(App).use(createPinia()).mount("#app");
