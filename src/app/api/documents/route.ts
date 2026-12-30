import { getDb, schema } from "@/db";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import {
  DocFolderError,
  resolveDocumentCategoryForFolder,
} from "@/lib/doc-folders-server";
import { listDocuments } from "@/lib/memos";
import { documentCreateSchema } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const category = url.searchParams.get("category") || undefined;
    const q = url.searchParams.get("q") || undefined;
    const archived = url.searchParams.get("archived") === "1";

    const rows = await listDocuments({ category, q, archived });
    return ok(rows, { total: rows.length });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = documentCreateSchema.parse(raw);
    const db = await getDb();

    const folderId = data.folderId !== undefined ? data.folderId : null;
    const category =
      data.folderId !== undefined
        ? await resolveDocumentCategoryForFolder(data.folderId, db)
        : data.category;

    const [created] = await db
      .insert(schema.documents)
      .values({
        title: data.title,
        category,
        folderId,
        content: data.content,
        tags: data.tags,
        pinned: data.pinned,
      })
      .returning();

    return ok(created, null, 201);
  } catch (error) {
    if (error instanceof DocFolderError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}
