"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, LockKeyhole } from "lucide-react";
import { safeNextPath } from "@/lib/utils";

export function LoginForm({
  next,
  defaultHome = "/",
  hint,
}: {
  next?: string;
  defaultHome?: string;
  hint: string | null;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const payload = await response.json();
      if (!response.ok) {
        setError(payload?.error?.message ?? "登录失败");
        setLoading(false);
        return;
      }
      router.replace(next ? safeNextPath(next) : safeNextPath(defaultHome));
      router.refresh();
    } catch {
      setError("网络错误，请重试");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block">
        <span className="text-xs font-medium text-muted">访问密码</span>
        <div className="group mt-2 flex items-center gap-2 border-b border-line-strong pb-3 transition-colors focus-within:border-[var(--section)]">
          <LockKeyhole className="size-4 shrink-0 text-muted" />
          <input
            type="password"
            autoFocus
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="输入管理员密码"
            className="w-full bg-transparent text-lg tracking-[0.15em] text-ink outline-none placeholder:tracking-normal placeholder:text-muted/50"
            aria-label="管理员密码"
          />
          <button
            type="submit"
            disabled={loading || !password}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-ink text-bg transition-transform hover:scale-105 disabled:opacity-30"
            aria-label="登录"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : <ArrowRight className="size-4" />}
          </button>
        </div>
      </label>

      {error ? (
        <p className="text-sm text-rose-400" role="alert">
          {error}
        </p>
      ) : null}

      {hint ? (
        <p className="text-xs text-muted/80">
          首次使用？默认密码为 <code className="rounded bg-surface-2 px-1.5 py-0.5 font-mono">{hint}</code>
          ，登录后请到设置页修改。
        </p>
      ) : null}
    </form>
  );
}
