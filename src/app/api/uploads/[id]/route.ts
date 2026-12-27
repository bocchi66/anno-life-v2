import fs from "node:fs/promises";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok } from "@/lib/api";
import { authenticateV1Request } from "@/lib/api-tokens";
import { rejectRevokedSession } from "@/lib/session";
import { deleteUploadById, resolveSafeUploadPath } from "@/lib/uploads";
import { isUuid } from "@/lib/validation";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await authenticateV1Request(request, "read");
  if (!auth.ok) return auth.response;

  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "附件不存在", 404);

    const db = await getDb();
    const [row] = await db
      .select()
      .from(schema.attachments)
      .where(eq(schema.attachments.id, id))
      .limit(1);

    if (!row) return fail("NOT_FOUND", "附件不存在", 404);

    const diskPath = resolveSafeUploadPath(row.storagePath);
    const buffer = await fs.readFile(diskPath).catch(() => null);
    if (!buffer) return fail("NOT_FOUND", "附件文件丢失", 404);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "content-type": row.mimeType,
        "x-content-type-options": "nosniff",
        "cache-control": "private, max-age=31536000, immutable",
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const { id } = await context.params;
    if (!isUuid(id)) return fail("NOT_FOUND", "附件不存在", 404);
    const deleted = await deleteUploadById(id);
    if (!deleted) return fail("NOT_FOUND", "附件不存在", 404);
    return ok({ deleted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
