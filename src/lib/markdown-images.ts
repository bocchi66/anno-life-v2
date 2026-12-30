import type { MemoAttachment } from "@/features/memos/types";

export async function uploadImageFile(
  file: File,
  entityType?: string,
  entityId?: string,
): Promise<MemoAttachment> {
  const form = new FormData();
  form.append("file", file);
  if (entityType) form.append("entityType", entityType);
  if (entityId) form.append("entityId", entityId);

  const response = await fetch("/api/uploads", { method: "POST", body: form });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.error) {
    throw new Error(payload?.error?.message ?? "图片上传失败");
  }
  return payload.data as MemoAttachment;
}

export async function uploadMarkdownImages(
  files: File[],
  entityType?: string,
  entityId?: string,
): Promise<MemoAttachment[]> {
  const images = files.filter((file) => file.type.startsWith("image/"));
  if (images.length === 0) return [];
  return Promise.all(images.map((file) => uploadImageFile(file, entityType, entityId)));
}

export function extractImageFilesFromDataTransfer(dt: DataTransfer | null | undefined): File[] {
  if (!dt) return [];

  if (dt.items && dt.items.length > 0) {
    const fromItems = Array.from(dt.items)
      .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
      .map((item) => item.getAsFile())
      .filter((file): file is File => Boolean(file));
    if (fromItems.length > 0) return fromItems;
  }

  return Array.from(dt.files ?? []).filter((file) => file.type.startsWith("image/"));
}

function sanitizeMarkdownAlt(filename: string): string {
  const cleaned = (filename || "image").replace(/[\r\n[\]]+/g, " ").trim();
  return cleaned || "image";
}

export function insertMarkdownImagesAtCursor(
  value: string,
  start: number,
  end: number,
  items: ReadonlyArray<{ filename: string; url: string }>,
): { nextValue: string; nextCursor: number } {
  const safeStart = Math.max(0, Math.min(value.length, start));
  const safeEnd = Math.max(safeStart, Math.min(value.length, end));
  if (items.length === 0) {
    return { nextValue: value, nextCursor: safeEnd };
  }

  const before = value.slice(0, safeStart);
  const after = value.slice(safeEnd);
  const snippetBody = items
    .map((item) => `![${sanitizeMarkdownAlt(item.filename)}](${item.url})`)
    .join("\n");

  const lead = before.length > 0 && !before.endsWith("\n") ? "\n" : "";
  const trail = after.length > 0 && !after.startsWith("\n") ? "\n" : "";
  const inserted = `${lead}${snippetBody}${trail}`;

  return {
    nextValue: `${before}${inserted}${after}`,
    nextCursor: before.length + inserted.length,
  };
}
