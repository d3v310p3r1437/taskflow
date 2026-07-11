"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Folder,
  FileText,
  FolderPlus,
  Upload,
  ChevronRight,
  Home,
  Trash2,
  Pencil,
  Download,
  FolderOpen,
  Users,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { CreateFolderDialog } from "./create-folder-dialog";
import { UploadFileDialog } from "./upload-file-dialog";
import { RenameDialog } from "./rename-dialog";
import { FolderSharesDialog } from "./folder-shares-dialog";
import { deleteFolder, deleteRepositoryFile } from "@/server/actions/file-repository";
import { formatDate } from "@/lib/utils/format";
import type { FolderItem, FileItem, BreadcrumbItem } from "@/server/actions/file-repository";

interface FilesExplorerProps {
  currentFolderId?: string;
  breadcrumb: BreadcrumbItem[];
  folders: FolderItem[];
  files: FileItem[];
  canManage: boolean;
}

type RenameTarget = { type: "folder" | "file"; id: string; name: string } | null;
type DeleteTarget = { type: "folder" | "file"; id: string; name: string } | null;
type ShareTarget = { id: string; name: string } | null;

export function FilesExplorer({
  currentFolderId,
  breadcrumb,
  folders,
  files,
  canManage,
}: FilesExplorerProps) {
  const router = useRouter();

  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<RenameTarget>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [shareTarget, setShareTarget] = useState<ShareTarget>(null);

  async function handleDelete() {
    if (!deleteTarget) return;
    const action = deleteTarget.type === "folder" ? deleteFolder : deleteRepositoryFile;
    const result = await action(deleteTarget.id);
    if (result.ok) {
      toast.success(deleteTarget.type === "folder" ? "Хавтас устлаа." : "Файл устлаа.");
    } else {
      toast.error(result.error);
    }
  }

  function formatSize(bytes: number | null) {
    if (bytes === null) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  const isEmpty = folders.length === 0 && files.length === 0;

  return (
    <div className="space-y-4">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1 text-sm">
        {breadcrumb.map((item, i) => (
          <div key={i} className="flex items-center gap-1">
            {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
            {i === breadcrumb.length - 1 ? (
              <span className="font-medium text-foreground">{item.name}</span>
            ) : (
              <button
                onClick={() => router.push(item.id ? `/files/${item.id}` : "/files")}
                className="flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors"
              >
                {i === 0 && <Home className="h-3.5 w-3.5" />}
                <span>{item.name}</span>
              </button>
            )}
          </div>
        ))}
      </nav>

      {/* Action buttons */}
      {canManage && (
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCreateFolderOpen(true)}
            className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            <FolderPlus className="h-4 w-4" />
            Хавтас үүсгэх
          </button>
          {currentFolderId && (
            <button
              onClick={() => setUploadOpen(true)}
              className="flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              <Upload className="h-4 w-4" />
              Файл хуулах
            </button>
          )}
        </div>
      )}

      {isEmpty ? (
        <EmptyState
          icon={FolderOpen}
          title="Хавтас хоосон байна"
          description={
            canManage
              ? currentFolderId
                ? "Хавтас үүсгэх эсвэл файл хуулахын тулд дээрх товчийг дарна уу."
                : "Эхний хавтасаа үүсгэнэ үү."
              : "Энэ хавтаст одоогоор файл байхгүй байна."
          }
          action={
            canManage
              ? { label: "Хавтас үүсгэх", onClick: () => setCreateFolderOpen(true) }
              : undefined
          }
        />
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          {/* Folders */}
          {folders.length > 0 && (
            <div>
              {folders.length > 0 && files.length > 0 && (
                <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground bg-muted/40 border-b border-border">
                  Хавтас ({folders.length})
                </div>
              )}
              <div className="divide-y divide-border">
                {folders.map((folder) => (
                  <div
                    key={folder.id}
                    className="group flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors"
                  >
                    <button
                      className="flex flex-1 items-center gap-3 min-w-0"
                      onClick={() => router.push(`/files/${folder.id}`)}
                    >
                      <div className="relative shrink-0">
                        <Folder className="h-5 w-5 text-amber-500" />
                        {folder.hasShares && (
                          <Lock className="absolute -bottom-1 -right-1 h-2.5 w-2.5 text-primary bg-card rounded-full" />
                        )}
                      </div>
                      <span className="flex-1 truncate text-sm font-medium text-foreground text-left">
                        {folder.name}
                      </span>
                      {folder.hasShares && (
                        <span
                          className="hidden sm:flex items-center gap-1 text-xs text-primary shrink-0"
                          title="Тусгай хандалт тохируулагдсан"
                        >
                          <Users className="h-3 w-3" />
                          <span>Targeting</span>
                        </span>
                      )}
                      <span className="text-xs text-muted-foreground shrink-0 hidden sm:block">
                        {formatDate(folder.createdAt)}
                      </span>
                    </button>

                    {canManage && (
                      <ItemMenu
                        onRename={() =>
                          setRenameTarget({ type: "folder", id: folder.id, name: folder.name })
                        }
                        onDelete={() =>
                          setDeleteTarget({ type: "folder", id: folder.id, name: folder.name })
                        }
                        onShare={() => setShareTarget({ id: folder.id, name: folder.name })}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Files */}
          {files.length > 0 && (
            <div>
              {folders.length > 0 && files.length > 0 && (
                <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground bg-muted/40 border-t border-b border-border">
                  Файл ({files.length})
                </div>
              )}
              <div className="divide-y divide-border">
                {files.map((file) => {
                  return (
                    <div
                      key={file.id}
                      className="group flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors"
                    >
                      <FileText className="h-5 w-5 shrink-0 text-blue-500" />
                      <span className="flex-1 truncate text-sm text-foreground">{file.name}</span>
                      <span className="text-xs text-muted-foreground shrink-0 hidden sm:block">
                        {formatSize(file.fileSize)}
                      </span>
                      <span className="text-xs text-muted-foreground shrink-0 hidden md:block">
                        {formatDate(file.createdAt)}
                      </span>

                      <div className="flex items-center gap-1">
                        <a
                          href={file.fileUrl}
                          download={file.name}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors opacity-0 group-hover:opacity-100"
                          title="Татах"
                        >
                          <Download className="h-3.5 w-3.5" />
                        </a>
                        {canManage && (
                          <ItemMenu
                            onRename={() =>
                              setRenameTarget({ type: "file", id: file.id, name: file.name })
                            }
                            onDelete={() =>
                              setDeleteTarget({ type: "file", id: file.id, name: file.name })
                            }
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Dialogs */}
      <CreateFolderDialog
        open={createFolderOpen}
        onOpenChange={setCreateFolderOpen}
        parentId={currentFolderId}
      />

      {currentFolderId && (
        <UploadFileDialog
          open={uploadOpen}
          onOpenChange={setUploadOpen}
          folderId={currentFolderId}
        />
      )}

      {renameTarget && (
        <RenameDialog
          open={!!renameTarget}
          onOpenChange={(v) => {
            if (!v) setRenameTarget(null);
          }}
          type={renameTarget.type}
          id={renameTarget.id}
          currentName={renameTarget.name}
        />
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(v) => {
          if (!v) setDeleteTarget(null);
        }}
        title={deleteTarget?.type === "folder" ? "Хавтас устгах уу?" : "Файл устгах уу?"}
        description={
          deleteTarget?.type === "folder"
            ? `"${deleteTarget?.name}" хавтасыг устгах уу? Хавтасыг устгахын тулд эхлээд доторх файл болон дэд хавтасуудыг устгасан байх шаардлагатай.`
            : `"${deleteTarget?.name}" файлыг бүрмөсөн устгах уу? Энэ үйлдлийг буцааж болохгүй.`
        }
        onConfirm={handleDelete}
        variant="destructive"
      />

      {shareTarget && (
        <FolderSharesDialog
          open={!!shareTarget}
          onOpenChange={(v) => {
            if (!v) setShareTarget(null);
          }}
          folderId={shareTarget.id}
          folderName={shareTarget.name}
        />
      )}
    </div>
  );
}

// ── Item action buttons ────────────────────────────────────────────

function ItemMenu({
  onRename,
  onDelete,
  onShare,
}: {
  onRename: () => void;
  onDelete: () => void;
  onShare?: () => void;
}) {
  return (
    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
      {onShare && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            onShare();
          }}
          title="Хандалт тохируулах"
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
            "text-muted-foreground hover:text-primary hover:bg-primary/10"
          )}
        >
          <Users className="h-3.5 w-3.5" />
        </button>
      )}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onRename();
        }}
        title="Нэр солих"
        className={cn(
          "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
          "text-muted-foreground hover:text-foreground hover:bg-muted"
        )}
      >
        <Pencil className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={(e) => {
          e.stopPropagation();
          onDelete();
        }}
        title="Устгах"
        className={cn(
          "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
          "text-muted-foreground hover:text-destructive hover:bg-destructive/10"
        )}
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
