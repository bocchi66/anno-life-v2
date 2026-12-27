"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  AlertCircle,
  Check,
  Database,
  Download,
  Loader2,
  RefreshCw,
  Upload,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { imageSrc } from "@/lib/images";
import { formatRelative } from "@/lib/utils";

interface RunRow {
  id: string;
  kind: string;
  status: string;
  startedAt?: string | null;
  finishedAt?: string | null;
  stats?: Record<string, unknown> | null;
  error?: string | null;
  log?: string | null;
  createdAt: string;
}

interface Account {
  externalUserId: string;
  displayName?: string | null;
  avatarUrl?: string | null;
  lastSyncedAt?: string | null;
}

const STATUS_TONE: Record<string, string> = {
  queued: "text-muted",
  running: "text-sky-300",
  success: "text-emerald-300",
  partial: "text-amber-300",
  failed: "text-rose-300",
};

export function ImportCenter({
  steamAccount,
  bangumiAccount,
  hasSteamKey,
  recentRuns,
}: {
  steamAccount: Account | null;
  bangumiAccount: Account | null;
  hasSteamKey: boolean;
  recentRuns: RunRow[];
}) {
  const router = useRouter();
  const [steamInput, setSteamInput] = useState("");
  const [bangumiName, setBangumiName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [activeRun, setActiveRun] = useState<RunRow | null>(null);
  const [runs, setRuns] = useState<RunRow[]>(recentRuns);
  const [csvFormat, setCsvFormat] = useState("anonlife");
  const [csvResult, setCsvResult] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!activeRun || ["success", "partial", "failed"].includes(activeRun.status)) return;
    pollTimer.current = setInterval(async () => {
      try {
        const run = await apiFetch<RunRow>(`/api/sync-runs/${activeRun.id}`);
        setActiveRun(run);
        setRuns((list) => [run, ...list.filter((item) => item.id !== run.id)]);
        if (["success", "partial", "failed"].includes(run.status)) {
          if (pollTimer.current) clearInterval(pollTimer.current);
          toast.success("任务完成");
          router.refresh();
        }
      } catch {
        // keep polling
      }
    }, 1500);
    return () => {
      if (pollTimer.current) clearInterval(pollTimer.current);
    };
  }, [activeRun, router]);

  async function connectSteam() {
    setBusy("connect");
    try {
      const player = await apiFetch<{ personaname: string }>("/api/accounts/steam", {
        method: "POST",
        ...jsonBody({ steamIdOrUrl: steamInput }),
      });
      toast.success(`已关联 ${player.personaname}`);
      setSteamInput("");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "关联失败");
    } finally {
      setBusy(null);
    }
  }

  async function startSteamImport() {
    setBusy("steam");
    try {
      const result = await apiFetch<{ syncRunId: string }>("/api/import/steam", {
        method: "POST",
        ...jsonBody({ importRule: { skipNoPlaytime: false } }),
      });
      toast.success("导入任务已启动");
      setActiveRun({
        id: result.syncRunId,
        kind: "steam.import",
        status: "running",
        createdAt: new Date().toISOString(),
        log: "正在准备…",
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "启动失败");
    } finally {
      setBusy(null);
    }
  }

  async function startBangumiImport() {
    if (!bangumiName.trim()) return;
    setBusy("bangumi");
    try {
      const result = await apiFetch<{ syncRunId: string }>("/api/import/bangumi", {
        method: "POST",
        ...jsonBody({ username: bangumiName.trim() }),
      });
      toast.success("Bangumi 导入已启动");
      setActiveRun({
        id: result.syncRunId,
        kind: "bangumi.import",
        status: "running",
        createdAt: new Date().toISOString(),
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "启动失败");
    } finally {
      setBusy(null);
    }
  }

  async function uploadCsv(file: File) {
    setBusy("csv");
    setCsvResult(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("format", csvFormat);
      const result = await apiFetch<{ created: number; skipped: number; failed: number }>("/api/import/csv", {
        method: "POST",
        body: form,
      });
      setCsvResult(`导入完成：新增 ${result.created}，跳过 ${result.skipped}，失败 ${result.failed}`);
      toast.success("CSV 导入完成");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "导入失败");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fade-up space-y-8">
      <header className="border-b border-line pb-6">
        <p className="eyebrow">IMPORT</p>
        <h1 className="display mt-1.5 text-3xl leading-[1.1] sm:text-[2.5rem]">导入中心</h1>
        <p className="mt-2 max-w-xl text-[15px] text-muted">
          把已有的游戏、动画与书籍收藏搬进来。导入只会补全缺失数据，不会覆盖你手动设置的状态与评分。
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="flex flex-col rounded-2xl border border-line bg-surface/40 p-5">
          <div className="flex items-center justify-between">
            <Badge variant="outline">STEAM</Badge>
            <span className={`font-mono text-xs ${hasSteamKey ? "text-emerald-300" : "text-amber-300"}`}>
              {hasSteamKey ? "API Key 已配置" : "需要 API Key"}
            </span>
          </div>
          <h2 className="display mt-4 text-xl sm:text-2xl">Steam 游戏库</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
            导入游戏清单与累计时长，每日同步。请在 Steam 隐私设置中将「游戏详情」设为公开。
          </p>

          {steamAccount ? (
            <div className="mt-4 flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageSrc(steamAccount.avatarUrl ?? "")}
                alt=""
                width={36}
                height={36}
                loading="lazy"
                decoding="async"
                className="size-9 rounded-full border border-line bg-surface-2"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{steamAccount.displayName}</p>
                <p className="font-mono text-xs text-muted">
                  {steamAccount.lastSyncedAt ? `同步于 ${formatRelative(steamAccount.lastSyncedAt)}` : "尚未同步"}
                </p>
              </div>
            </div>
          ) : null}

          <div className="mt-auto space-y-2 pt-4">
            {!steamAccount || !hasSteamKey ? (
              <>
                <Input
                  value={steamInput}
                  onChange={(event) => setSteamInput(event.target.value)}
                  placeholder="SteamID64 / 个人主页链接"
                  className="h-8 text-xs"
                />
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  onClick={connectSteam}
                  disabled={!hasSteamKey || !steamInput.trim() || busy === "connect"}
                >
                  {busy === "connect" ? <Loader2 className="size-3.5 animate-spin" /> : <UserRound className="size-3.5" />}
                  关联账号
                </Button>
              </>
            ) : null}
            <Button
              size="sm"
              variant="accent"
              className="w-full"
              onClick={startSteamImport}
              disabled={!hasSteamKey || !steamAccount || busy === "steam"}
            >
              {busy === "steam" ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
              开始全量导入
            </Button>
            {!hasSteamKey ? (
              <Link href="/settings" className="block text-center text-xs text-muted underline underline-offset-2">
                先去设置页填写 Steam Web API Key
              </Link>
            ) : null}
          </div>
        </section>

        <section className="flex flex-col rounded-2xl border border-line bg-surface/40 p-5">
          <div className="flex items-center justify-between">
            <Badge variant="outline">BANGUMI</Badge>
            {bangumiAccount ? (
              <span className="font-mono text-xs text-emerald-300">已关联</span>
            ) : null}
          </div>
          <h2 className="display mt-4 text-xl sm:text-2xl">Bangumi 收藏</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
            导入你在 Bangumi 上的动画收藏、评分与观看进度。需要用户名（不是昵称）。
          </p>
          <div className="mt-auto space-y-2 pt-4">
            <Input
              value={bangumiName}
              onChange={(event) => setBangumiName(event.target.value)}
              placeholder="Bangumi 用户名"
              className="h-8 text-xs"
            />
            <Button
              size="sm"
              variant="outline"
              className="w-full"
              onClick={startBangumiImport}
              disabled={!bangumiName.trim() || busy === "bangumi"}
            >
              {busy === "bangumi" ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
              导入动画收藏
            </Button>
            <p className="text-xs text-muted/80">只导入公开收藏；私有收藏需要登录态，暂不支持。</p>
          </div>
        </section>

        <section className="flex flex-col rounded-2xl border border-line bg-surface/40 p-5">
          <div className="flex items-center justify-between">
            <Badge variant="outline">CSV</Badge>
            <span className="font-mono text-xs text-muted">≤ 8MB</span>
          </div>
          <h2 className="display mt-4 text-xl sm:text-2xl">CSV 导入</h2>
          <p className="mt-1.5 text-[13px] leading-relaxed text-muted">
            支持 Anon Life 自身格式、Goodreads 导出，以及通用模板（title,type,year,status,rating）。
          </p>
          <div className="mt-auto space-y-2 pt-4">
            <Select
              value={csvFormat}
              onChange={(value) => setCsvFormat(value)}
              size="sm"
              aria-label="CSV 格式"
              options={[
                { value: "anonlife", label: "Anon Life 格式" },
                { value: "goodreads", label: "Goodreads 导出" },
                { value: "generic", label: "通用模板" },
              ]}
            />
            <label className="block">
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void uploadCsv(file);
                  event.target.value = "";
                }}
              />
              <Button size="sm" variant="outline" className="w-full" asChild disabled={busy === "csv"}>
                <span>
                  {busy === "csv" ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
                  选择 CSV 文件
                </span>
              </Button>
            </label>
            {csvResult ? <p className="text-xs text-emerald-300">{csvResult}</p> : null}
          </div>
        </section>
      </div>

      {activeRun ? (
        <section className="rounded-2xl border border-line bg-surface/40 p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {["success", "partial", "failed"].includes(activeRun.status) ? (
                <Check className={`size-4 ${STATUS_TONE[activeRun.status]}`} />
              ) : (
                <RefreshCw className="size-4 animate-spin text-sky-300" />
              )}
              <h2 className="text-sm font-medium">进行中的任务</h2>
              <span className={`font-mono text-xs uppercase ${STATUS_TONE[activeRun.status] ?? "text-muted"}`}>
                {activeRun.status}
              </span>
            </div>
            <span className="font-mono text-xs text-muted">{activeRun.log ?? ""}</span>
          </div>
          {activeRun.stats ? (
            <pre className="mt-3 overflow-x-auto rounded-lg bg-surface-2 p-3 font-mono text-xs leading-relaxed text-muted">
              {JSON.stringify(activeRun.stats, null, 2)}
            </pre>
          ) : null}
        </section>
      ) : null}

      <section>
        <div className="flex items-center justify-between border-b border-line pb-3">
          <h2 className="display text-xl sm:text-2xl">最近任务</h2>
          <span className="font-mono text-xs text-muted">{runs.length} 条</span>
        </div>
        {runs.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted">还没有导入记录。</p>
        ) : (
          <ul className="divide-y divide-line">
            {runs.map((run) => (
              <li key={run.id} className="flex items-center gap-4 py-3">
                <Database className="size-3.5 shrink-0 text-muted/60" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{run.kind}</p>
                  <p className="truncate font-mono text-xs text-muted">
                    {run.log ?? run.error ?? "—"}
                  </p>
                </div>
                <span className={`font-mono text-xs ${STATUS_TONE[run.status] ?? "text-muted"}`}>
                  {run.status}
                </span>
                <span className="w-20 shrink-0 text-right font-mono text-xs text-muted/75">
                  {formatRelative(run.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex items-start gap-2 rounded-xl border border-line bg-surface/30 px-4 py-3 text-xs leading-relaxed text-muted">
        <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
        <p>
          Steam 的 <code className="font-mono">appdetails</code> 接口限流较严（约 200 次 / 5 分钟），
          因此批量导入只写入名称、AppID 与封面，详细信息可在条目页点击「刷新元数据」按需拉取。
        </p>
      </div>
    </div>
  );
}
