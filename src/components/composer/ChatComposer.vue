<script setup lang="ts">
import { computed, nextTick, shallowRef, useTemplateRef, watch } from "vue";
import { planContext } from "@/lib/context";
import { AttachmentError, MAX_ATTACHMENTS, readAttachment } from "@/lib/files";
import type { Attachment, ChatMessage, ChatSettings, PromptTemplate } from "@/types/chat";
import AttachmentList from "./AttachmentList.vue";
import TemplateMenu from "./TemplateMenu.vue";
import TokenMeter from "./TokenMeter.vue";

const MAX_CHARS = 20_000;

const props = defineProps<{
  history: ChatMessage[];
  settings: ChatSettings;
  busy: boolean;
  /** Why sending is blocked right now (offline, rate limit, …), or null. */
  blockedReason: string | null;
  supportsImages: boolean;
}>();
const emit = defineEmits<{ send: [text: string, files: Attachment[]]; stop: [] }>();

const draft = defineModel<string>({ required: true });
const files = shallowRef<Attachment[]>([]);
const fileError = shallowRef("");
const dragging = shallowRef(false);
const textarea = useTemplateRef<HTMLTextAreaElement>("textarea");
const fileInput = useTemplateRef<HTMLInputElement>("fileInput");

const charCount = computed(() => draft.value.length);
const tooLong = computed(() => charCount.value > MAX_CHARS);
const isEmpty = computed(() => !draft.value.trim() && files.value.length === 0);

// Context estimate for the request that "Send" would make right now.
const plan = computed(() =>
  planContext(
    [...props.history, { id: "draft", role: "user", content: draft.value, attachments: files.value, createdAt: 0 }],
    props.settings,
  ),
);
const overBudget = computed(() => plan.value.overBudget);

const sendDisabled = computed(() => isEmpty.value || tooLong.value || overBudget.value || props.blockedReason !== null);
const hint = computed(() => {
  if (props.blockedReason) return props.blockedReason;
  if (tooLong.value) return `Message is too long (${charCount.value.toLocaleString()} / ${MAX_CHARS.toLocaleString()} characters).`;
  if (overBudget.value) return "This message is larger than your context budget. Remove files or raise the budget in Settings.";
  return "";
});

function autosize() {
  const el = textarea.value;
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, 240)}px`;
}
watch(draft, () => nextTick(autosize));

function showFileError(message: string) {
  fileError.value = message;
  setTimeout(() => {
    if (fileError.value === message) fileError.value = "";
  }, 5000);
}

async function addFiles(list: FileList | File[]) {
  for (const file of Array.from(list)) {
    if (files.value.length >= MAX_ATTACHMENTS) {
      showFileError(`You can attach up to ${MAX_ATTACHMENTS} files.`);
      break;
    }
    if (file.type.startsWith("image/") && !props.supportsImages) {
      showFileError("The selected model does not accept images.");
      continue;
    }
    try {
      const attachment = await readAttachment(file);
      files.value = [...files.value, attachment];
    } catch (err) {
      showFileError(err instanceof AttachmentError ? err.message : `Could not add ${file.name}.`);
    }
  }
}

function onPick(event: Event) {
  const input = event.target as HTMLInputElement;
  if (input.files) void addFiles(input.files);
  input.value = "";
}

function onPaste(event: ClipboardEvent) {
  const pasted = event.clipboardData?.files;
  if (pasted?.length) {
    event.preventDefault();
    void addFiles(pasted);
  }
}

function onDrop(event: DragEvent) {
  dragging.value = false;
  if (event.dataTransfer?.files.length) void addFiles(event.dataTransfer.files);
}

function removeFile(id: string) {
  files.value = files.value.filter((f) => f.id !== id);
}

function submit() {
  if (props.busy || sendDisabled.value) return;
  emit("send", draft.value, files.value);
  draft.value = "";
  files.value = [];
}

function onKeydown(event: KeyboardEvent) {
  // Enter sends, Shift+Enter adds a line. Ignore Enter while an IME (e.g. Chinese input) is composing.
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  submit();
}

function applyTemplate(template: PromptTemplate) {
  draft.value = template.prompt;
  void nextTick(() => {
    textarea.value?.focus();
    const cursor = draft.value.indexOf("\n\n```") >= 0 ? draft.value.indexOf("\n\n```") + 5 : draft.value.length;
    textarea.value?.setSelectionRange(cursor, cursor);
  });
}

function focus() {
  textarea.value?.focus();
}

defineExpose({ focus, applyTemplate });
</script>

<template>
  <div class="mx-auto w-full max-w-3xl px-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-6">
    <div
      class="relative rounded-2xl border bg-bg shadow-sm transition-colors"
      :class="dragging ? 'border-accent border-dashed' : 'border-line focus-within:border-accent'"
      @dragover.prevent="dragging = true"
      @dragleave.self="dragging = false"
      @drop.prevent="onDrop"
    >
      <AttachmentList v-if="files.length" :files="files" @remove="removeFile" />

      <textarea
        ref="textarea"
        v-model="draft"
        rows="1"
        class="scroll-thin block max-h-60 w-full resize-none border-0 bg-transparent px-4 pb-1 pt-3 outline-none"
        placeholder="Message the assistant…"
        title="Enter to send, Shift+Enter for a new line"
        aria-label="Message"
        @keydown="onKeydown"
        @paste="onPaste"
      />

      <div class="flex items-center gap-1 px-2 pb-2">
        <button type="button" class="btn-icon" aria-label="Attach files" title="Attach images or text files" @click="fileInput?.click()">
          <span class="i-lucide-paperclip" />
        </button>
        <input ref="fileInput" type="file" multiple class="hidden" accept="image/png,image/jpeg,image/webp,image/gif,text/*,.md,.json,.csv,.ts,.js,.vue,.py,.go,.java,.php,.sql,.yaml,.yml" @change="onPick">
        <TemplateMenu @pick="applyTemplate" />

        <TokenMeter
          class="ml-1 min-w-0"
          :used="plan.estimatedInputTokens"
          :budget="settings.contextBudget"
          :max-output="settings.maxTokens"
          :dropped="plan.droppedCount"
          :messages-sent="plan.included.length"
        />

        <span v-if="charCount > MAX_CHARS * 0.8" class="ml-auto whitespace-nowrap text-xs tabular-nums" :class="tooLong ? 'text-danger' : 'text-sub'">
          {{ charCount.toLocaleString() }} / {{ MAX_CHARS.toLocaleString() }}
        </span>

        <button
          v-if="busy"
          type="button"
          class="btn-primary ml-auto h-9 w-9 rounded-full px-0"
          :class="{ 'ml-2': charCount > MAX_CHARS * 0.8 }"
          aria-label="Stop generating"
          title="Stop generating"
          @click="emit('stop')"
        >
          <span class="i-lucide-square text-sm" />
        </button>
        <button
          v-else
          type="button"
          class="btn-primary ml-auto h-9 w-9 rounded-full px-0"
          :class="{ 'ml-2': charCount > MAX_CHARS * 0.8 }"
          :disabled="sendDisabled"
          aria-label="Send message"
          title="Send"
          @click="submit"
        >
          <span class="i-lucide-arrow-up" />
        </button>
      </div>

      <div v-if="dragging" class="pointer-events-none absolute inset-0 flex items-center justify-center rounded-2xl bg-mix-bg-85 text-sm text-accent">
        Drop images or text files here
      </div>
    </div>
    <p v-if="fileError || hint" class="mb-0 mt-1.5 px-2 text-xs" :class="fileError ? 'text-danger' : 'text-sub'" role="alert">
      {{ fileError || hint }}
    </p>
  </div>
</template>
