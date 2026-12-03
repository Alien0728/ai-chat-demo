import { defineConfig, presetIcons, presetWind3 } from "unocss";

export default defineConfig({
  presets: [presetWind3({ dark: "class" }), presetIcons({
      scale: 1.1,
      extraProperties: { display: "inline-block", "vertical-align": "middle" },
      // Load the icon set explicitly: the automatic lookup fails when the project path has non-ASCII characters.
      collections: { lucide: () => import("@iconify-json/lucide/icons.json", { with: { type: "json" } }).then((m) => m.default as any) },
    })],
  theme: {
    colors: {
      bg: "var(--bg)",
      panel: "var(--panel)",
      muted: "var(--muted)",
      line: "var(--line)",
      fg: "var(--fg)",
      sub: "var(--sub)",
      accent: "var(--accent)",
      "accent-fg": "var(--accent-fg)",
      warn: "var(--warn)",
      danger: "var(--danger)",
      ok: "var(--ok)",
    },
  },
  // Theme colors are CSS variables, so "bg-warn/10" opacity modifiers do not work.
  // These rules mix a theme color with transparency instead: bg-mix-warn-10, border-mix-danger-40.
  rules: [
    [/^bg-mix-([a-z]+)-(\d+)$/, ([, color, amount]) => ({ "background-color": `color-mix(in srgb, var(--${color}) ${amount}%, transparent)` })],
    [/^border-mix-([a-z]+)-(\d+)$/, ([, color, amount]) => ({ "border-color": `color-mix(in srgb, var(--${color}) ${amount}%, transparent)` })],
  ],
  shortcuts: {
    "btn": "inline-flex items-center justify-center gap-1.5 rounded-lg px-3 h-9 text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer select-none",
    "btn-primary": "btn bg-accent text-accent-fg hover:opacity-90",
    "btn-ghost": "btn text-sub hover:bg-muted hover:text-fg",
    "btn-icon": "inline-flex items-center justify-center w-8 h-8 rounded-lg text-sub hover:bg-muted hover:text-fg transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed",
    "field": "w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-fg outline-none focus:border-accent",
  },
  safelist: ["i-lucide-file-text", "i-lucide-image", "i-lucide-file-code"],
});
