import type { Attachment } from "@/types/chat";

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_TEXT_BYTES = 200 * 1024;
export const MAX_ATTACHMENTS = 5;

const TEXT_EXTENSIONS = /\.(txt|md|markdown|json|csv|tsv|log|ya?ml|xml|html?|css|scss|js|jsx|ts|tsx|vue|py|go|java|php|rb|rs|c|cc|cpp|h|sql|sh|toml|ini|env)$/i;

export class AttachmentError extends Error {}

export function createId(): string {
  return crypto.randomUUID();
}

function readAs<T extends "text" | "dataUrl">(file: File, kind: T): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new AttachmentError(`Could not read ${file.name}.`));
    if (kind === "text") reader.readAsText(file);
    else reader.readAsDataURL(file);
  });
}

function imageSize(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new AttachmentError("This image could not be opened."));
    img.src = dataUrl;
  });
}

export function isSupportedFile(file: File): boolean {
  return IMAGE_TYPES.includes(file.type) || file.type.startsWith("text/") || TEXT_EXTENSIONS.test(file.name);
}

/** Validates and reads one file. Throws AttachmentError with a message for the user. */
export async function readAttachment(file: File): Promise<Attachment> {
  if (IMAGE_TYPES.includes(file.type)) {
    if (file.size > MAX_IMAGE_BYTES) throw new AttachmentError(`${file.name} is larger than 5 MB.`);
    const dataUrl = await readAs(file, "dataUrl");
    const { width, height } = await imageSize(dataUrl);
    return {
      id: createId(),
      kind: "image",
      name: file.name,
      mediaType: file.type,
      data: dataUrl.slice(dataUrl.indexOf(",") + 1),
      width,
      height,
      size: file.size,
    };
  }
  if (!isSupportedFile(file)) throw new AttachmentError(`${file.name}: only images and text files are supported.`);
  if (file.size > MAX_TEXT_BYTES) throw new AttachmentError(`${file.name} is larger than 200 KB.`);
  const text = await readAs(file, "text");
  if (text.includes("\u0000")) throw new AttachmentError(`${file.name} looks like a binary file.`);
  return { id: createId(), kind: "text", name: file.name, text, size: file.size };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
