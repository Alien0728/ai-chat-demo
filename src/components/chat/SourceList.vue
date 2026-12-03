<script setup lang="ts">
import type { Source } from "@shared/protocol";
import { computed } from "vue";

const props = defineProps<{ sources: Source[] }>();
const ordered = computed(() => [...props.sources].sort((a, b) => a.index - b.index));

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
</script>

<template>
  <div class="mt-3">
    <div class="mb-1.5 text-xs font-medium uppercase tracking-wide text-sub">Sources</div>
    <ol class="m-0 grid list-none gap-2 p-0 sm:grid-cols-2">
      <li v-for="source in ordered" :key="source.index">
        <a
          :href="source.url"
          target="_blank"
          rel="noopener noreferrer"
          class="flex h-full gap-2 rounded-lg border border-line bg-panel p-2.5 text-sm no-underline text-fg hover:border-accent"
          :title="source.snippet"
        >
          <span class="shrink-0 rounded-md bg-muted px-1.5 text-xs leading-5 text-sub">{{ source.index }}</span>
          <span class="min-w-0">
            <span class="block truncate font-medium">{{ source.title }}</span>
            <span class="block truncate text-xs text-sub">{{ host(source.url) }}</span>
          </span>
        </a>
      </li>
    </ol>
  </div>
</template>
