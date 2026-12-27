import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { getDb, schema, type DB } from "@/db";
import type { Attachment } from "@/db/schema";
import { isUuid } from "@/lib/validation";

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function getUploadsDir(): string {
  const configured = process.env.UPLOADS_DIR?.trim();
  return configured ? path.resolve(configured) : path.resolve(process.cwd(), ".data/uploads");
}

export interface DetectedImageType {
  mimeType: "image/jpeg" | "image/png" | "image/gif" | "image/webp" | "image/avif";
  ext: "jpg" | "png" | "gif" | "webp" | "avif";
}

/**
 * Validate uploaded image binary magic bytes. Rejects SVG/HTML and non-image payloads.
 */
export function detectImageMime(buffer: Buffer): DetectedImageType | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: "image/jpeg", ext: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: "image/png", ext: "png" };
  }

  // GIF: GIF87a / GIF89a
  const gifSig = buffer.subarray(0, 6).toString("ascii");
  if (gifSig === "GIF87a" || gifSig === "GIF89a") {
    return { mimeType: "image/gif", ext: "gif" };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mimeType: "image/webp", ext: "webp" };
  }

  // AVIF: ....ftypavif or ....ftypavis
  if (buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const brand = buffer.subarray(8, 12).toString("ascii");
    if (brand === "avif" || brand === "avis") {
      return { mimeType: "image/avif", ext: "avif" };
    }
  }

  return null;
}

/**
 * Resolve a relative storage path strictly inside `getUploadsDir()`.
 */
export function resolveSafeUploadPath(storagePath: string): string {
  if (!storagePath || storagePath.includes("\0") || path.isAbsolute(storagePath)) {
    throw new Error("非法的附件存储路径");
  }
  const normalized = path.posix.normalize(storagePath.replace(/\\/g, "/"));
  if (normalized.startsWith("..") || normalized.includes("/../") || normalized.startsWith("/")) {
    throw new Error("非法的附件存储路径");
  }
  const root = path.resolve(getUploadsDir());
  const resolved = path.resolve(root, normalized);
  if (!resolved.startsWith(`${root}${path.sep}`)) {
    throw new Error("附件路径越界");
  }
  return resolved;
}

export async function saveUploadedBuffer({
  buffer,
  filename,
  entityType,
  entityId,
  db: dbOverride,
}: {
  buffer: Buffer;
  filename: string;
  entityType?: string | null;
  entityId?: string | null;
  db?: DB;
}): Promise<Attachment> {
  if (buffer.length === 0) {
    throw new Error("上传文件为空");
  }
  if (buffer.length > MAX_UPLOAD_BYTES) {
    throw new Error("文件大小超过 10MB 上限");
  }

  const detected = detectImageMime(buffer);
  if (!detected) {
    throw new Error("仅支持 JPG、PNG、WebP、GIF、AVIF 图片格式");
  }

  const now = new Date();
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  const storagePath = `${year}/${month}/${randomUUID()}.${detected.ext}`;
  const diskPath = resolveSafeUploadPath(storagePath);

  await fs.mkdir(path.dirname(diskPath), { recursive: true });
  await fs.writeFile(diskPath, buffer);

  try {
    const db = dbOverride ?? (await getDb());
    const safeName = path.basename(filename || `image.${detected.ext}`).slice(0, 200);
    const [row] = await db
      .insert(schema.attachments)
      .values({
        filename: safeName,
        mimeType: detected.mimeType,
        sizeBytes: buffer.length,
        storagePath,
        entityType: entityType ?? null,
        entityId: entityId ?? null,
      })
      .returning();
    if (!row) throw new Error("保存附件元数据失败");
    return row;
  } catch (error) {
    await fs.unlink(diskPath).catch(() => {});
    throw error;
  }
}

export async function deleteUploadById(id: string, dbOverride?: DB): Promise<boolean> {
  const db = dbOverride ?? (await getDb());
  const [deleted] = await db
    .delete(schema.attachments)
    .where(eq(schema.attachments.id, id))
    .returning();

  if (!deleted) return false;

  try {
    const diskPath = resolveSafeUploadPath(deleted.storagePath);
    await fs.unlink(diskPath).catch((err: NodeJS.ErrnoException) => {
      if (err?.code !== "ENOENT") throw err;
    });
  } catch {
    // Ignore file-system cleanup error once DB row is removed
  }
  return true;
}

/**
 * Delete attachment metadata rows and disk files for IDs no longer referenced by any memo.
 */
export async function cleanupUnreferencedUploads(
  ids: string[],
  dbOverride?: DB,
): Promise<number> {
  const candidates = [...new Set(ids.filter((id) => isUuid(id)))];
  if (candidates.length === 0) return 0;

  const db = dbOverride ?? (await getDb());
  const stillUsed = new Set<string>();
  const rows = await db
    .select({ attachmentIds: schema.memos.attachmentIds })
    .from(schema.memos)
    .where(sql`cardinality(${schema.memos.attachmentIds}) > 0`);

  for (const row of rows) {
    for (const aid of row.attachmentIds ?? []) {
      stillUsed.add(aid);
    }
  }

  let removedCount = 0;
  for (const id of candidates) {
    if (stillUsed.has(id)) continue;
    const ok = await deleteUploadById(id, db);
    if (ok) removedCount += 1;
  }
  return removedCount;
}
