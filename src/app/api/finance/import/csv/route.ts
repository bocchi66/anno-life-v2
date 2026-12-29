import { z } from "zod";
import { fail, handleRouteError, ok, readJson } from "@/lib/api";
import {
  applyImportMappingsToConfig,
  decodeCsvBuffer,
  getFinanceConfigWithUsage,
  importFinanceCsvRows,
  parseFinanceCsv,
  parseFinanceXlsx,
  type FinanceCsvParseResult,
} from "@/lib/finance";
import type { FinanceImportMappingOverride } from "@/lib/finance-config";
import { rejectRevokedSession } from "@/lib/session";
import { getFinanceConfig, saveFinanceConfig } from "@/lib/settings";
import { isXlsxBuffer } from "@/lib/xlsx";

const MAX_BILL_BYTES = 10 * 1024 * 1024;

const overrideMapSchema = z
  .record(
    z.string().max(80),
    z.object({
      mode: z.enum(["map", "create", "fallback"]),
      target: z.string().max(60).optional(),
    }),
  )
  .optional();

function parseOverrideRecord(
  raw: unknown,
): Record<string, FinanceImportMappingOverride> | undefined {
  if (!raw) return undefined;
  let value: unknown = raw;
  if (typeof raw === "string") {
    if (!raw.trim()) return undefined;
    try {
      value = JSON.parse(raw);
    } catch {
      return undefined;
    }
  }
  const parsed = overrideMapSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

export async function POST(request: Request) {
  const revoked = await rejectRevokedSession(request);
  if (revoked) return revoked;

  try {
    const contentType = request.headers.get("content-type") ?? "";
    let dryRun = false;
    let rememberMappings = true;
    let categoryOverrides: Record<string, FinanceImportMappingOverride> | undefined;
    let accountOverrides: Record<string, FinanceImportMappingOverride> | undefined;

    let fileBuffer: Buffer | null = null;
    let fileName = "";
    let csvText = "";

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return fail("VALIDATION_ERROR", "请选择要导入的账单文件（.xlsx 或 .csv）", 400);
      }
      if (file.size > MAX_BILL_BYTES) {
        return fail("VALIDATION_ERROR", "账单文件不能超过 10MB", 400);
      }
      dryRun = form.get("dryRun") === "1";
      const rememberRaw = form.get("rememberMappings");
      rememberMappings = rememberRaw !== "0" && rememberRaw !== "false";
      categoryOverrides = parseOverrideRecord(form.get("categoryOverrides"));
      accountOverrides = parseOverrideRecord(form.get("accountOverrides"));
      fileName = file.name;
      fileBuffer = Buffer.from(await file.arrayBuffer());
    } else {
      const body = await readJson<{
        csvText?: string;
        dryRun?: boolean;
        rememberMappings?: boolean;
        categoryOverrides?: Record<string, FinanceImportMappingOverride>;
        accountOverrides?: Record<string, FinanceImportMappingOverride>;
      }>(request);
      if (typeof body.csvText !== "string" || !body.csvText.trim()) {
        return fail("VALIDATION_ERROR", "缺少账单文本内容", 400);
      }
      csvText = body.csvText;
      dryRun = Boolean(body.dryRun);
      rememberMappings = body.rememberMappings !== false;
      categoryOverrides = parseOverrideRecord(body.categoryOverrides);
      accountOverrides = parseOverrideRecord(body.accountOverrides);
    }

    const config = await getFinanceConfig();
    const parseOpts = { config, categoryOverrides, accountOverrides };

    let parsed: FinanceCsvParseResult;
    if (fileBuffer) {
      if (isXlsxBuffer(fileBuffer, fileName)) {
        parsed = parseFinanceXlsx(fileBuffer, parseOpts);
      } else {
        parsed = parseFinanceCsv(decodeCsvBuffer(fileBuffer), parseOpts);
      }
    } else {
      parsed = parseFinanceCsv(csvText, parseOpts);
    }

    if (dryRun) {
      return ok({
        source: parsed.source,
        fileFormat: parsed.fileFormat,
        totalParsed: parsed.rows.length,
        skippedCount: parsed.skippedCount,
        dateRange: parsed.dateRange,
        unmatchedCategories: parsed.unmatchedCategories,
        unmatchedAccounts: parsed.unmatchedAccounts,
        preview: parsed.rows.slice(0, 12).map((r) => ({
          txType: r.txType,
          amountCents: r.amountCents,
          category: r.category,
          accountName: r.accountName,
          counterparty: r.counterparty,
          note: r.note,
          occurredOn: r.occurredOn,
          rawCategory: r.rawCategory ?? null,
          rawAccount: r.rawAccount ?? null,
        })),
      });
    }

    const hasCreates =
      Object.values(categoryOverrides ?? {}).some((v) => v.mode === "create") ||
      Object.values(accountOverrides ?? {}).some((v) => v.mode === "create");

    if ((rememberMappings && (categoryOverrides || accountOverrides)) || hasCreates) {
      const nextConfig = applyImportMappingsToConfig(
        config,
        categoryOverrides,
        accountOverrides,
        rememberMappings,
      );
      await saveFinanceConfig(nextConfig);
    }

    const result = await importFinanceCsvRows(parsed.rows);
    const configBundle = await getFinanceConfigWithUsage();

    return ok({
      source: parsed.source,
      fileFormat: parsed.fileFormat,
      imported: result.imported,
      duplicates: result.duplicates,
      skipped: parsed.skippedCount,
      dateRange: parsed.dateRange,
      configBundle,
    });
  } catch (error) {
    if (
      error instanceof Error &&
      /未能识别|缺少交易时间|格式|暂不支持|无效的 \.xlsx|XLSX|压缩/.test(error.message)
    ) {
      return fail("VALIDATION_ERROR", error.message, 422);
    }
    return handleRouteError(error);
  }
}
