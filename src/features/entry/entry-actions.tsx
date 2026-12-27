"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, MoreHorizontal, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/client-api";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { EditMetadataDialog } from "@/features/entry/edit-metadata-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function EntryActions({
  entryId,
  itemId,
  section,
  title,
}: {
  entryId: string;
  itemId: string;
  section: string;
  title: string;
}) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function refresh() {
    setRefreshing(true);
    try {
      await apiFetch(`/api/items/${itemId}/refresh`, { method: "POST" });
      toast.success("元数据已刷新");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "刷新失败");
    } finally {
      setRefreshing(false);
    }
  }

  async function remove() {
    setDeleting(true);
    try {
      await apiFetch(`/api/entries/${entryId}`, { method: "DELETE" });
      toast.success("条目已删除");
      router.push(`/archive/${section}`);
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除失败");
      setDeleting(false);
    }
  }

  return (
    <>
      <Button size="icon-sm" variant="outline" onClick={refresh} disabled={refreshing} aria-label="刷新元数据">
        <RefreshCw className={refreshing ? "size-3.5 animate-spin" : "size-3.5"} />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="outline" aria-label="更多操作">
            <MoreHorizontal className="size-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            <Pencil className="size-3.5" /> 编辑元数据
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={refresh}>
            <RefreshCw className="size-3.5" /> 刷新元数据
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-rose-400 focus:text-rose-300"
            onSelect={() => setConfirmOpen(true)}
          >
            <Trash2 className="size-3.5" /> 删除条目
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <EditMetadataDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        itemId={itemId}
        currentSection={section}
      />

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        onConfirm={remove}
        loading={deleting}
        title={`删除「${title}」？`}
        description="作品信息、记录、日志与感想都会被永久删除，无法恢复。"
      />
    </>
  );
}
