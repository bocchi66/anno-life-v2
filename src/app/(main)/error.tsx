"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function WorkbenchError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[workbench.error]", error);
  }, [error]);

  return (
    <div className="mx-auto my-12 max-w-lg">
      <div className="surface-card space-y-5 rounded-2xl p-6 text-center sm:p-8">
        <div className="mx-auto grid size-12 place-items-center rounded-2xl border border-[var(--primitive-destructive-border)] bg-[var(--primitive-destructive-surface)] text-[var(--apple-red)]">
          <AlertTriangle className="size-6" />
        </div>
        <div className="space-y-2">
          <p className="eyebrow">SERVICE ERROR</p>
          <h1 className="display text-2xl text-ink">数据加载失败</h1>
          <p className="text-sm leading-relaxed text-muted">
            服务暂时无法读取数据库或完成请求。请确认 PostgreSQL / 本地数据服务已就绪后再试。
          </p>
          {error?.message ? (
            <p className="rounded-xl border border-line bg-surface px-3 py-2 font-mono text-xs text-muted">
              {error.message}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
          <Button type="button" onClick={reset}>
            <RotateCcw className="size-4" />
            重试加载
          </Button>
          <Button asChild variant="outline">
            <Link href="/">返回首页</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
