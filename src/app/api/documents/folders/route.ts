import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import {
  DocFolderError,
  createDocumentFolder,
  listDocumentFolders,
} from "@/lib/doc-folders-server";
import { documentFolderCreateSchema } from "@/lib/validation";

export async function GET() {
  try {
    const folders = await listDocumentFolders();
    return ok(folders, { total: folders.length });
  } catch (error) {
    if (error instanceof DocFolderError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const raw = await readJson<unknown>(request);
    const data = documentFolderCreateSchema.parse(raw);
    const created = await createDocumentFolder({
      name: data.name,
      parentId: data.parentId ?? null,
    });
    return ok(created, null, 201);
  } catch (error) {
    if (error instanceof DocFolderError) {
      return fail(error.code, error.message, error.status);
    }
    return handleRouteError(error);
  }
}
