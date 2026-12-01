"use client";

import { useState, useEffect, useMemo } from "react";
import { Folder, Home, ChevronRight, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { getFolderTree, moveFolder, moveFile } from "@/server/actions/file-repository";
import type { FolderTreeNode } from "@/server/actions/file-repository";
import { cn } from "@/lib/utils";

interface MoveDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What is being moved */
  item: {
    type: "folder" | "file";
    id: string;
    name: string;
    currentParentId: string | null; // current parent folder (null = root)
  } | null;
}

type TreeNode = FolderTreeNode & { children: TreeNode[]; depth: number };

function buildTree(nodes: FolderTreeNode[], excludeId?: string): TreeNode[] {
  // Collect subtree IDs to exclude (the moved folder and all its descendants)
  const excluded = new Set<string>();
  if (excludeId) {
    const childMap = new Map<string, string[]>();
    for (const n of nodes) {
      if (n.parentId) {
        if (!childMap.has(n.parentId)) childMap.set(n.parentId, []);
        childMap.get(n.parentId)!.push(n.id);
      }
    }
    const q = [excludeId];
    while (q.length > 0) {
      const id = q.shift()!;
      excluded.add(id);
      for (const child of childMap.get(id) ?? []) q.push(child);
    }
  }

  const filtered = nodes.filter((n) => !excluded.has(n.id));

  const map = new Map<string, TreeNode>();
  for (const n of filtered) {
    map.set(n.id, { ...n, children: [], depth: 0 });
  }

  const roots: TreeNode[] = [];
  for (const n of filtered) {
    const node = map.get(n.id)!;
    if (n.parentId && map.has(n.parentId)) {
      map.get(n.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  function setDepths(node: TreeNode, depth: number) {
    node.depth = depth;
    for (const child of node.children) setDepths(child, depth + 1);
  }
  for (const r of roots) setDepths(r, 1);

  return roots;
}

function flattenTree(roots: TreeNode[]): TreeNode[] {
  const result: TreeNode[] = [];
  function traverse(node: TreeNode) {
    result.push(node);
    for (const child of node.children) traverse(child);
  }
  for (const r of roots) traverse(r);
  return result;
}

export function MoveDialog({ open, onOpenChange, item }: MoveDialogProps) {
  const [folderTree, setFolderTree] = useState<FolderTreeNode[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null); // null = root

  useEffect(() => {
    if (!open || !item) return;
    setSelectedId(item.currentParentId);
    setLoading(true);
    getFolderTree().then((res) => {
      if (res.ok) setFolderTree(res.data);
      setLoading(false);
    });
  }, [open, item]);

  const flatNodes = useMemo(() => {
    const excludeId = item?.type === "folder" ? item.id : undefined;
    const roots = buildTree(folderTree, excludeId);
    return flattenTree(roots);
  }, [folderTree, item]);

  async function handleSave() {
    if (!item) return;
    if (selectedId === item.currentParentId) {
      onOpenChange(false);
      return;
    }

    setSaving(true);
    const result =
      item.type === "folder"
        ? await moveFolder({ folderId: item.id, newParentId: selectedId })
        : await moveFile({ fileId: item.id, newFolderId: selectedId! });

    setSaving(false);
    if (result.ok) {
      toast.success(item.type === "folder" ? "Хавтас зөөгдлөө." : "Файл зөөгдлөө.");
      onOpenChange(false);
    } else {
      toast.error(result.error);
    }
  }

  const fileNeedsFolder = item?.type === "file" && selectedId === null;
  const isChanged = selectedId !== item?.currentParentId && !fileNeedsFolder;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md w-full">
        <DialogHeader>
          <DialogTitle>
            {item?.type === "folder" ? "Хавтас зөөх" : "Файл зөөх"}
          </DialogTitle>
          {item && (
            <p className="text-sm text-muted-foreground mt-1 truncate">
              «{item.name}» — байршил сонгоно уу
            </p>
          )}
        </DialogHeader>

        <div className="max-h-72 overflow-y-auto rounded-lg border border-border bg-muted/20 py-1">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <>
              {/* Root option — folders only */}
              {item?.type === "folder" && (
                <button
                  onClick={() => setSelectedId(null)}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-muted transition-colors",
                    selectedId === null && "bg-primary/10 text-foreground font-medium"
                  )}
                >
                  <Home className="h-4 w-4 shrink-0" />
                  <span>Нүүр (root)</span>
                </button>
              )}

              {/* Folder nodes */}
              {flatNodes.map((node) => (
                <button
                  key={node.id}
                  onClick={() => setSelectedId(node.id)}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-sm hover:bg-muted transition-colors",
                    selectedId === node.id && "bg-primary/10 text-foreground font-medium"
                  )}
                  style={{ paddingLeft: `${(node.depth) * 16 + 12}px` }}
                >
                  <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground" />
                  <Folder className="h-4 w-4 shrink-0 text-warning" />
                  <span className="truncate">{node.name}</span>
                </button>
              ))}

              {flatNodes.length === 0 && (
                <p className="px-3 py-4 text-sm text-muted-foreground text-center">
                  Зөөж болох хавтас байхгүй байна.
                </p>
              )}
            </>
          )}
        </div>

        <DialogFooter className="mt-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Болих
          </Button>
          <Button onClick={handleSave} disabled={saving || !isChanged}>
            {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            Зөөх
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
