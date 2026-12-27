"use client";

import { useState } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  KeyRound,
  Loader2,
  Plus,
  ShieldAlert,
  Terminal,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { cn, formatDate, formatRelative } from "@/lib/utils";

export interface PublicApiTokenItem {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

const SCOPE_OPTIONS = [
  { id: "read", label: "read", desc: "读取 Memos 与待办" },
  { id: "memos:write", label: "memos:write", desc: "写入闪念与图片附件" },
  { id: "tasks:write", label: "tasks:write", desc: "写入待办任务" },
] as const;

const EXPIRY_OPTIONS = [
  { value: "never", label: "永不过期" },
  { value: "30", label: "30 天后过期" },
  { value: "90", label: "90 天后过期" },
  { value: "365", label: "365 天后过期" },
];

export function ApiTokensPanel({
  initialTokens,
}: {
  initialTokens: PublicApiTokenItem[];
}) {
  const [tokens, setTokens] = useState<PublicApiTokenItem[]>(initialTokens);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["read", "memos:write", "tasks:write"]);
  const [expiry, setExpiry] = useState<string>("never");
  const [creating, setCreating] = useState(false);
  const [revealedToken, setRevealedToken] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [showExamples, setShowExamples] = useState(false);

  function toggleScope(scopeId: string) {
    setScopes((prev) =>
      prev.includes(scopeId) ? prev.filter((s) => s !== scopeId) : [...prev, scopeId],
    );
  }

  async function createToken(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("请输入 Token 名称");
      return;
    }
    if (scopes.length === 0) {
      toast.error("请至少选择一项权限");
      return;
    }
    setCreating(true);
    try {
      const expiresInDays = expiry === "never" ? null : Number(expiry);
      const data = await apiFetch<{ token: string; record: PublicApiTokenItem }>(
        "/api/settings/tokens",
        {
          method: "POST",
          ...jsonBody({ name: trimmed, scopes, expiresInDays }),
        },
      );
      setTokens((prev) => [data.record, ...prev]);
      setRevealedToken(data.token);
      setName("");
      toast.success("API Token 已创建，请立即复制保存");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建 Token 失败");
    } finally {
      setCreating(false);
    }
  }

  async function revokeToken(id: string) {
    setRevokingId(id);
    try {
      const updated = await apiFetch<PublicApiTokenItem>(
        `/api/settings/tokens/${id}`,
        { method: "DELETE" },
      );
      setTokens((prev) => prev.map((t) => (t.id === id ? updated : t)));
      setConfirmRevokeId(null);
      toast.success("已吊销该 API Token");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "吊销失败");
    } finally {
      setRevokingId(null);
    }
  }

  async function copyText(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      toast.success("已复制到剪贴板");
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      toast.error("复制失败");
    }
  }

  const originHint =
    typeof window !== "undefined" ? window.location.origin : "https://your-domain";
  const memoCurl = `curl -X POST "${originHint}/api/v1/memos" \\
  -H "Authorization: Bearer ${revealedToken ?? "anon_pat_你的密钥"}" \\
  -H "Content-Type: application/json" \\
  -d '{"content":"来自快捷指令的闪念 #灵感"}'`;

  const taskCurl = `curl -X POST "${originHint}/api/v1/tasks" \\
  -H "Authorization: Bearer ${revealedToken ?? "anon_pat_你的密钥"}" \\
  -H "Content-Type: application/json" \\
  -d '{"title":"晚间整理笔记","priority":"p2","dueDate":"${new Date().toISOString().slice(0, 10)}"}'`;

  return (
    <section className="space-y-4">
      <div>
        <h2 className="display flex items-center gap-2 text-2xl">
          <KeyRound className="size-5" /> 个人 API Token（快捷指令 / Raycast）
        </h2>
        <p className="mt-1 text-xs text-muted">
          用于从 iOS 快捷指令、Raycast 或脚本向工作台快速记录 Memo、附件和待办（仅支持{" "}
          <code className="rounded bg-surface-2 px-1 py-0.5 font-mono text-[11px]">/api/v1/*</code>
          ，服务端仅保存 SHA-256 哈希）。
        </p>
      </div>

      {revealedToken ? (
        <div className="rounded-xl border border-[var(--primitive-warning-border)] bg-[var(--primitive-warning-surface)] p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <ShieldAlert className="size-4 text-[var(--apple-orange)]" />
                请立即复制保存新生成的 Token
              </p>
              <p className="mt-0.5 text-xs text-muted">
                出于安全考虑，Token 明文仅展示一次，关闭或刷新页面后无法再次查看。
              </p>
              <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2">
                <code className="min-w-0 flex-1 break-all font-mono text-xs text-ink">
                  {revealedToken}
                </code>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void copyText("new-token", revealedToken)}
                >
                  {copiedId === "new-token" ? (
                    <Check className="size-3.5 text-[var(--primitive-success)]" />
                  ) : (
                    <Copy className="size-3.5" />
                  )}
                  复制
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <form
        onSubmit={createToken}
        className="space-y-4 rounded-xl border border-line bg-surface/40 p-5"
      >
        <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
          <div className="space-y-1.5">
            <Label htmlFor="api-token-name" className="normal-case tracking-normal text-xs font-medium">
              Token 名称
            </Label>
            <Input
              id="api-token-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如：iPhone 快捷指令 / Mac Raycast"
            />
          </div>
          <div className="space-y-1.5">
            <Label className="normal-case tracking-normal text-xs font-medium">有效期</Label>
            <Select
              value={expiry}
              onValueChange={setExpiry}
              options={EXPIRY_OPTIONS}
              aria-label="Token 有效期"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="normal-case tracking-normal text-xs font-medium">权限范围（Scopes）</Label>
          <div className="flex flex-wrap gap-2">
            {SCOPE_OPTIONS.map((opt) => {
              const active = scopes.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleScope(opt.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors",
                    active
                      ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
                      : "border-line bg-surface-2/60 text-muted hover:text-ink",
                  )}
                >
                  <span className="font-mono font-medium">{opt.label}</span>
                  <span className="text-[11px] opacity-80">· {opt.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex justify-end">
          <Button type="submit" size="sm" variant="accent" disabled={creating || !name.trim()}>
            {creating ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
            生成 Token
          </Button>
        </div>
      </form>

      <div className="rounded-xl border border-line bg-surface/40">
        {tokens.length ? (
          <ul className="divide-y divide-line">
            {tokens.map((tok) => {
              const isRevoked = Boolean(tok.revokedAt);
              const isExpired = Boolean(
                !isRevoked && tok.expiresAt && new Date(tok.expiresAt).getTime() <= Date.now(),
              );
              const isConfirming = confirmRevokeId === tok.id;
              const isBusy = revokingId === tok.id;

              return (
                <li key={tok.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-ink">{tok.name}</span>
                      <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-muted">
                        {tok.tokenPrefix}••••
                      </code>
                      <Badge
                        variant={isRevoked || isExpired ? "outline" : "section"}
                        className={cn(
                          isRevoked && "text-[var(--apple-red)]",
                          isExpired && "text-[var(--apple-orange)]",
                        )}
                      >
                        {isRevoked ? "已吊销" : isExpired ? "已过期" : "有效"}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                      <span className="font-mono">{tok.scopes.join(", ")}</span>
                      <span>·</span>
                      <span>
                        最近使用：{tok.lastUsedAt ? formatRelative(tok.lastUsedAt) : "从未使用"}
                      </span>
                      {tok.expiresAt ? (
                        <>
                          <span>·</span>
                          <span>到期：{formatDate(tok.expiresAt)}</span>
                        </>
                      ) : null}
                    </div>
                  </div>

                  {!isRevoked ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isConfirming ? (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => setConfirmRevokeId(null)}
                            className="h-7 px-2 text-[11px]"
                          >
                            取消
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            disabled={isBusy}
                            onClick={() => void revokeToken(tok.id)}
                            className="h-7 px-2.5 text-[11px]"
                          >
                            {isBusy ? <Loader2 className="size-3 animate-spin" /> : null}
                            确认吊销
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setConfirmRevokeId(tok.id)}
                          className="h-7 px-2.5 text-[11px] text-muted hover:text-[var(--apple-red)]"
                        >
                          <Trash2 className="size-3" />
                          吊销
                        </Button>
                      )}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-4 py-6 text-center text-xs text-muted">
            尚未创建个人 API Token。创建后可用于 iOS 快捷指令或 Raycast 一键发送闪念与待办。
          </p>
        )}
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-surface/30">
        <button
          type="button"
          onClick={() => setShowExamples((v) => !v)}
          aria-expanded={showExamples}
          className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-medium text-ink-soft hover:text-ink"
        >
          <span className="inline-flex items-center gap-2">
            <Terminal className="size-3.5 text-[var(--accent)]" />
            快捷指令 / curl 调用示例
          </span>
          <ChevronDown
            className={cn("size-4 text-muted transition-transform", showExamples && "rotate-180")}
          />
        </button>

        {showExamples ? (
          <div className="space-y-3 border-t border-line p-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-soft">发送一条 Memo（POST /api/v1/memos）</span>
                <button
                  type="button"
                  onClick={() => void copyText("memo-curl", memoCurl)}
                  className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
                >
                  {copiedId === "memo-curl" ? <Check className="size-3" /> : <Copy className="size-3" />}
                  复制
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-line bg-surface-2/70 p-3 font-mono text-[11px] leading-relaxed text-ink-soft">
                {memoCurl}
              </pre>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-soft">创建今日待办（POST /api/v1/tasks）</span>
                <button
                  type="button"
                  onClick={() => void copyText("task-curl", taskCurl)}
                  className="inline-flex items-center gap-1 text-xs text-[var(--accent)] hover:underline"
                >
                  {copiedId === "task-curl" ? <Check className="size-3" /> : <Copy className="size-3" />}
                  复制
                </button>
              </div>
              <pre className="overflow-x-auto rounded-lg border border-line bg-surface-2/70 p-3 font-mono text-[11px] leading-relaxed text-ink-soft">
                {taskCurl}
              </pre>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
