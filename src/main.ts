import "virtual:uno.css";
import "katex/dist/katex.min.css";
import "highlight.js/styles/github-dark.css";
import "./styles/main.css";
import "./styles/markdown.css";
import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";

createApp(App).use(createPinia()).mount("#app");
