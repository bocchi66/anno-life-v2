"use client";

import { useMemo, useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import type { FinanceTxType } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { apiFetch } from "@/lib/client-api";
import { buildCategoryMappingKey, type FinanceConfig, type FinanceImportMappingOverride } from "@/lib/finance-config";
import { TX_TYPE_META, formatYuan, type FinanceConfigBundle } from "./types";

interface BillPreviewResponse {
  source: "wechat_csv" | "alipay_csv" | "wechat_xlsx" | "alipay_xlsx";
  fileFormat: "csv" | "xlsx";
  totalParsed: number;
  skippedCount: number;
  dateRange: { minDate: string; maxDate: string } | null;
  unmatchedCategories: Array<{
    key: string;
    txType: FinanceTxType;
    rawCategory: string;
    count: number;
    suggestedCategory: string;
  }>;
  unmatchedAccounts: Array<{
    rawAccount: string;
    count: number;
    suggestedAccount: string;
  }>;
  preview: Array<{
    txType: FinanceTxType;
    amountCents: number;
    category: string;
    accountName: string;
    counterparty: string | null;
    note: string | null;
    occurredOn: string;
    rawCategory: string | null;
    rawAccount: string | null;
  }>;
}

export interface FinanceImportResult {
  source: string;
  fileFormat: "csv" | "xlsx";
  imported: number;
  duplicates: number;
  skipped: number;
  dateRange: { minDate: string; maxDate: string } | null;
  configBundle: FinanceConfigBundle;
}

const CREATE_SENTINEL = "__create__";

function encodeOverrideValue(ov: FinanceImportMappingOverride | undefined, fallbackTarget: string): string {
  if (!ov) return fallbackTarget;
  if (ov.mode === "create") return CREATE_SENTINEL;
  return ov.target ?? fallbackTarget;
}

export function FinanceImportDialog({
  open,
  onOpenChange,
  config,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: FinanceConfig;
  onImported: (result: FinanceImportResult) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [billFile, setBillFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<BillPreviewResponse | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const [rememberMappings, setRememberMappings] = useState(true);
  const [categoryOverrides, setCategoryOverrides] = useState<
    Record<string, FinanceImportMappingOverride>
  >({});
  const [accountOverrides, setAccountOverrides] = useState<
    Record<string, FinanceImportMappingOverride>
  >({});

  function resetAll() {
    setBillFile(null);
    setPreview(null);
    setCategoryOverrides({});
    setAccountOverrides({});
  }

  async function handleSelectFile(file: File) {
    setBillFile(file);
    setPreview(null);
    setPreviewBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("dryRun", "1");
      const data = await apiFetch<BillPreviewResponse>("/api/finance/import/csv", {
        method: "POST",
        body: form,
      });
      const initCat: Record<string, FinanceImportMappingOverride> = {};
      for (const item of data.unmatchedCategories) {
        initCat[item.key] = { mode: "fallback", target: item.suggestedCategory };
      }
      const initAcc: Record<string, FinanceImportMappingOverride> = {};
      for (const item of data.unmatchedAccounts) {
        initAcc[item.rawAccount] = { mode: "map", target: item.suggestedAccount };
      }
      setCategoryOverrides(initCat);
      setAccountOverrides(initAcc);
      setPreview(data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "账单解析失败");
      setBillFile(null);
    } finally {
      setPreviewBusy(false);
    }
  }

  async function confirmImport() {
    if (!billFile) return;
    setImportBusy(true);
    try {
      const form = new FormData();
      form.append("file", billFile);
      form.append("rememberMappings", rememberMappings ? "1" : "0");
      form.append("categoryOverrides", JSON.stringify(categoryOverrides));
      form.append("accountOverrides", JSON.stringify(accountOverrides));

      const res = await apiFetch<FinanceImportResult>("/api/finance/import/csv", {
        method: "POST",
        body: form,
      });
      toast.success(
        `导入完成：新增 ${res.imported} 条，去重 ${res.duplicates} 条，跳过 ${res.skipped} 条`,
      );
      resetAll();
      onOpenChange(false);
      onImported(res);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "导入失败");
    } finally {
      setImportBusy(false);
    }
  }

  const resolvedPreviewRows = useMemo(() => {
    if (!preview) return [];
    return preview.preview.map((row) => {
      let category = row.category;
      if (row.rawCategory) {
        const key = buildCategoryMappingKey(row.txType, row.rawCategory);
        const ov = categoryOverrides[key];
        if (ov?.mode === "create") category = row.rawCategory.slice(0, 40);
        else if (ov?.target) category = ov.target;
      }

      let accountName = row.accountName;
      if (row.rawAccount) {
        const ov = accountOverrides[row.rawAccount];
        if (ov?.mode === "create") accountName = row.rawAccount.slice(0, 50);
        else if (ov?.target) accountName = ov.target;
      }

      return { ...row, category, accountName };
    });
  }, [accountOverrides, categoryOverrides, preview]);

  const sourceLabel = preview
    ? preview.source === "wechat_xlsx"
      ? "微信支付账单 (.xlsx)"
      : preview.source === "wechat_csv"
        ? "微信支付账单 (.csv)"
        : preview.source === "alipay_xlsx"
          ? "支付宝账单 (.xlsx)"
          : "支付宝账单 (.csv)"
    : "";

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        onOpenChange(nextOpen);
        if (!nextOpen && !importBusy) resetAll();
      }}
    >
      <DialogContent title="导入微信支付 / 支付宝账单" className="max-w-2xl">
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-muted">
            支持微信支付与支付宝导出的 <strong className="text-ink">.xlsx</strong> 与{" "}
            <strong className="text-ink">.csv</strong> 原始账单。系统会自动跳过表头说明、过滤退款/关闭订单并按交易指纹去重（微信若下载为加密压缩包，请先解压后再上传其中的 .xlsx 文件）。
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void handleSelectFile(file);
            }}
          />

          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={previewBusy || importBusy}
            onClick={() => fileInputRef.current?.click()}
          >
            {previewBusy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            {billFile ? `已选：${billFile.name}` : "选择 .xlsx / .csv 账单文件并预览"}
          </Button>

          {preview ? (
            <div className="space-y-3.5 rounded-xl border border-line bg-surface-2/40 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-ink">识别平台：{sourceLabel}</span>
                <span className="font-mono text-muted">
                  有效 {preview.totalParsed} 条 · 跳过 {preview.skippedCount} 条
                  {preview.dateRange
                    ? ` · ${preview.dateRange.minDate} ~ ${preview.dateRange.maxDate}`
                    : ""}
                </span>
              </div>

              {preview.unmatchedCategories.length > 0 ? (
                <div className="space-y-2 rounded-lg border border-line bg-surface p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-ink">
                      外部分类映射（{preview.unmatchedCategories.length} 项未自动命中）
                    </p>
                    <span className="text-[11px] text-muted">可归入已有分类或新增为自定义分类</span>
                  </div>
                  <ul className="max-h-44 space-y-2 overflow-y-auto pr-1">
                    {preview.unmatchedCategories.map((item) => {
                      const existingCats = config.categories[item.txType];
                      const currentOv = categoryOverrides[item.key];
                      const value = encodeOverrideValue(currentOv, item.suggestedCategory);
                      const typeLabel = TX_TYPE_META[item.txType].label;
                      return (
                        <li
                          key={item.key}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">
                              {typeLabel}
                            </span>
                            <span className="ml-1.5 font-medium text-ink">{item.rawCategory}</span>
                            <span className="ml-1.5 font-mono text-[11px] text-muted">
                              ({item.count} 笔)
                            </span>
                          </div>
                          <Select
                            value={value}
                            onChange={(nextVal) => {
                              setCategoryOverrides((prev) => ({
                                ...prev,
                                [item.key]:
                                  nextVal === CREATE_SENTINEL
                                    ? { mode: "create" }
                                    : nextVal === item.suggestedCategory
                                      ? { mode: "fallback", target: nextVal }
                                      : { mode: "map", target: nextVal },
                              }));
                            }}
                            size="sm"
                            className="w-[190px]"
                            options={[
                              ...existingCats.map((c) => ({
                                value: c,
                                label: c === item.suggestedCategory ? `归入：${c}（默认）` : `归入：${c}`,
                              })),
                              ...(!existingCats.includes(item.rawCategory)
                                ? [
                                    {
                                      value: CREATE_SENTINEL,
                                      label: `+ 新增分类「${item.rawCategory}」`,
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {preview.unmatchedAccounts.length > 0 ? (
                <div className="space-y-2 rounded-lg border border-line bg-surface p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-ink">
                      外部支付方式映射（{preview.unmatchedAccounts.length} 项）
                    </p>
                    <span className="text-[11px] text-muted">归入已有账户或新增独立账户</span>
                  </div>
                  <ul className="max-h-36 space-y-2 overflow-y-auto pr-1">
                    {preview.unmatchedAccounts.map((item) => {
                      const currentOv = accountOverrides[item.rawAccount];
                      const value = encodeOverrideValue(currentOv, item.suggestedAccount);
                      return (
                        <li
                          key={item.rawAccount}
                          className="flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 flex-1 truncate">
                            <span className="font-medium text-ink">{item.rawAccount}</span>
                            <span className="ml-1.5 font-mono text-[11px] text-muted">
                              ({item.count} 笔)
                            </span>
                          </div>
                          <Select
                            value={value}
                            onChange={(nextVal) => {
                              setAccountOverrides((prev) => ({
                                ...prev,
                                [item.rawAccount]:
                                  nextVal === CREATE_SENTINEL
                                    ? { mode: "create" }
                                    : { mode: "map", target: nextVal },
                              }));
                            }}
                            size="sm"
                            className="w-[190px]"
                            options={[
                              ...config.accounts.map((acc) => ({
                                value: acc,
                                label: `归入：${acc}`,
                              })),
                              ...(!config.accounts.includes(item.rawAccount)
                                ? [
                                    {
                                      value: CREATE_SENTINEL,
                                      label: `+ 新增账户「${item.rawAccount}」`,
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}

              {preview.unmatchedCategories.length > 0 || preview.unmatchedAccounts.length > 0 ? (
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2 text-xs">
                  <span className="text-ink-soft">记住以上映射规则，下次导入自动套用</span>
                  <Switch checked={rememberMappings} onCheckedChange={setRememberMappings} />
                </label>
              ) : null}

              <ul className="max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface">
                {resolvedPreviewRows.map((row, idx) => (
                  <li key={idx} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">
                        {row.counterparty || row.note || row.category}
                      </p>
                      <p className="font-mono text-[11px] text-muted">
                        {row.occurredOn} · {row.category} · {row.accountName}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono font-medium tabular-nums">
                      {TX_TYPE_META[row.txType].sign}
                      {formatYuan(row.amountCents)}
                    </span>
                  </li>
                ))}
              </ul>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={importBusy}
                  onClick={resetAll}
                >
                  重选
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="accent"
                  loading={importBusy}
                  disabled={preview.totalParsed === 0}
                  onClick={() => void confirmImport()}
                >
                  确认导入 {preview.totalParsed} 条
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
