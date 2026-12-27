import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import {
  decodeCsvBuffer,
  importFinanceCsvRows,
  parseFinanceCsv,
} from "@/lib/finance";

const MAX_CSV_BYTES = 10 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    let csvText = "";
    let dryRun = false;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return fail("VALIDATION_ERROR", "请选择要导入的 CSV 文件", 400);
      }
      if (file.size > MAX_CSV_BYTES) {
        return fail("VALIDATION_ERROR", "CSV 文件不能超过 10MB", 400);
      }
      dryRun = form.get("dryRun") === "1";
      const buf = Buffer.from(await file.arrayBuffer());
      csvText = decodeCsvBuffer(buf);
    } else {
      const body = await readJson<{ csvText?: string; dryRun?: boolean }>(request);
      if (typeof body.csvText !== "string" || !body.csvText.trim()) {
        return fail("VALIDATION_ERROR", "缺少 CSV 文本内容", 400);
      }
      csvText = body.csvText;
      dryRun = Boolean(body.dryRun);
    }

    const parsed = parseFinanceCsv(csvText);
    if (dryRun) {
      return ok({
        source: parsed.source,
        totalParsed: parsed.rows.length,
        skippedCount: parsed.skippedCount,
        preview: parsed.rows.slice(0, 8).map((r) => ({
          txType: r.txType,
          amountCents: r.amountCents,
          category: r.category,
          accountName: r.accountName,
          counterparty: r.counterparty,
          note: r.note,
          occurredOn: r.occurredOn,
        })),
      });
    }

    const result = await importFinanceCsvRows(parsed.rows);
    return ok({
      source: parsed.source,
      imported: result.imported,
      duplicates: result.duplicates,
      skipped: parsed.skippedCount,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      /未能识别|缺少交易时间|格式/.test(error.message)
    ) {
      return fail("VALIDATION_ERROR", error.message, 422);
    }
    return handleRouteError(error);
  }
}
