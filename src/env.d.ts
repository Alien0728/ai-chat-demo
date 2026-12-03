/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" in the GitHub Pages build: /api/* is answered inside the page. */
  readonly VITE_IN_BROWSER_SERVER?: string;
}
