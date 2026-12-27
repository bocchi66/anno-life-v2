"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { apiFetch, jsonBody } from "@/lib/client-api";
import { MEDIA_TYPES, TYPE_META, sectionOf } from "@/lib/media";
import { toDateOnly } from "@/lib/utils";
import type { Item, MediaType } from "@/db/schema";

function splitList(value: string): string[] {
  return value
    .split(/[,，、/]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function EditMetadataDialog({
  open,
  onOpenChange,
  itemId,
  currentSection,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  itemId: string;
  currentSection: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [originalTitle, setOriginalTitle] = useState("");
  const [type, setType] = useState<MediaType>("book");
  const [coverUrl, setCoverUrl] = useState("");
  const [backdropUrl, setBackdropUrl] = useState("");
  const [summary, setSummary] = useState("");
  const [releaseDate, setReleaseDate] = useState("");
  const [year, setYear] = useState("");
  const [aliases, setAliases] = useState("");
  const [genres, setGenres] = useState("");
  const [countries, setCountries] = useState("");
  const [languages, setLanguages] = useState("");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    apiFetch<Item>(`/api/items/${itemId}`)
      .then((item) => {
        if (cancelled) return;
        setTitle(item.title);
        setOriginalTitle(item.originalTitle ?? "");
        setType(item.type);
        setCoverUrl(item.coverUrl ?? "");
        setBackdropUrl(item.backdropUrl ?? "");
        setSummary(item.summary ?? "");
        setReleaseDate(toDateOnly(item.releaseDate));
        setYear(item.year ? String(item.year) : "");
        setAliases((item.aliases ?? []).join(", "));
        setGenres((item.genres ?? []).join(", "));
        setCountries((item.countries ?? []).join(", "));
        setLanguages((item.languages ?? []).join(", "));
      })
      .catch((error) => {
        toast.error(error instanceof Error ? error.message : "读取元数据失败");
        onOpenChange(false);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [itemId, onOpenChange, open]);

  async function save() {
    if (!title.trim()) {
      toast.error("名称不能为空");
      return;
    }
    setSaving(true);
    try {
      const updated = await apiFetch<Item>(`/api/items/${itemId}`, {
        method: "PATCH",
        ...jsonBody({
          title: title.trim(),
          originalTitle: originalTitle.trim() || null,
          type,
          coverUrl: coverUrl.trim() || null,
          backdropUrl: backdropUrl.trim() || null,
          summary: summary.trim() || null,
          releaseDate: releaseDate || null,
          year: year ? Number(year) : null,
          aliases: splitList(aliases),
          genres: splitList(genres),
          countries: splitList(countries),
          languages: splitList(languages),
        }),
      });
      toast.success("元数据已保存");
      onOpenChange(false);
      const nextSection = sectionOf(updated.type).key;
      if (nextSection !== currentSection) router.push(`/archive/${nextSection}/${itemId}`);
      else router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="编辑元数据"
        description="手动修正作品信息。类型改变后条目会移动到对应的库。"
        className="max-w-2xl"
      >
        {loading ? (
          <div className="flex items-center justify-center py-10 text-sm text-muted">
            <Loader2 className="mr-2 size-4 animate-spin" /> 读取元数据…
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>名称</Label>
                <Input value={title} onChange={(event) => setTitle(event.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>类型</Label>
                <Select
                  value={type}
                  onChange={(value) => setType(value as MediaType)}
                  aria-label="条目类型"
                  options={MEDIA_TYPES.map((value) => ({
                    value,
                    label: TYPE_META[value].label,
                  }))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>原名 / 副标题</Label>
              <Input value={originalTitle} onChange={(event) => setOriginalTitle(event.target.value)} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>封面链接</Label>
                <Input
                  value={coverUrl}
                  onChange={(event) => setCoverUrl(event.target.value)}
                  placeholder="https://…"
                />
              </div>
              <div className="space-y-1.5">
                <Label>背景图链接</Label>
                <Input
                  value={backdropUrl}
                  onChange={(event) => setBackdropUrl(event.target.value)}
                  placeholder="https://…"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>简介</Label>
              <Textarea
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
                className="min-h-28"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>发行日期</Label>
                <Input
                  type="date"
                  value={releaseDate}
                  onChange={(event) => setReleaseDate(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>年份</Label>
                <Input
                  type="number"
                  value={year}
                  onChange={(event) => setYear(event.target.value)}
                  placeholder="2026"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>别名</Label>
                <Input
                  value={aliases}
                  onChange={(event) => setAliases(event.target.value)}
                  placeholder="用逗号分隔"
                />
              </div>
              <div className="space-y-1.5">
                <Label>标签 / 类型</Label>
                <Input
                  value={genres}
                  onChange={(event) => setGenres(event.target.value)}
                  placeholder="用逗号分隔"
                />
              </div>
              <div className="space-y-1.5">
                <Label>国家 / 地区</Label>
                <Input
                  value={countries}
                  onChange={(event) => setCountries(event.target.value)}
                  placeholder="用逗号分隔"
                />
              </div>
              <div className="space-y-1.5">
                <Label>语言</Label>
                <Input
                  value={languages}
                  onChange={(event) => setLanguages(event.target.value)}
                  placeholder="用逗号分隔"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                取消
              </Button>
              <Button onClick={save} disabled={saving}>
                {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
                {saving ? "保存中…" : "保存修改"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
