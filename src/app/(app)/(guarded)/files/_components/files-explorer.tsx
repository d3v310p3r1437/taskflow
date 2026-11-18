"use client";

import { useState, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Folder,
  FileText,
  FileImage,
  FileVideo,
  FileAudio,
  FileSpreadsheet,
  Archive,
  Presentation,
  FolderPlus,
  Upload,
  ChevronRight,
  Home,
  Trash2,
  Pencil,
  UserCog,
  Download,
  FolderOpen,
  Users,
  Lock,
  Search,
  Eye,
  MoveRight,
  Loader2,
  X,
  AlertTriangle,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { EmptyState } from "@/components/shared/EmptyState";
import { CreateFolderDialog } from "./create-folder-dialog";
import { UploadFileDialog } from "./upload-file-dialog";
import { RenameDialog } from "./rename-dialog";
import { TransferOwnerDialog } from "./transfer-owner-dialog";
import { FolderSharesDialog } from "./folder-shares-dialog";
import { FilePreviewDialog } from "./file-preview-dialog";
import { MoveDialog } from "./move-dialog";
import {
  deleteFolder,
  deleteRepositoryFile,
  deleteFolderCascade,
  countFolderContentsRecursive,
  searchFiles,
} from "@/server/actions/file-repository";
import { formatDateTime } from "@/lib/utils/format";
import type {
  FolderItem,
  FileItem,
  BreadcrumbItem,
  SearchResult,
} from "@/server/actions/file-repository";

interface FilesExplorerProps {
  currentFolderId?: string;
  breadcrumb: BreadcrumbItem[];
  folders: FolderItem[];
  files: FileItem[];
  canManage: boolean;
  currentUserId: string;
  /** FILE-002 / D-17: files:admin — бусдын/эзэнгүй зүйлийг удирдах, эзэмшил шилжүүлэх */
  isFilesAdmin?: boolean;
}

type RenameTarget = { type: "folder" | "file"; id: string; name: string } | null;
type DeleteTarget = {
  type: "folder" | "file";
  id: string;
  name: string;
  cascade?: boolean;
  cascadeFileCount?: number;
  cascadeFolderCount?: number;
} | null;
type ShareTarget = { id: string; name: string } | null;
type PreviewTarget = { id: string; name: string; fileType: string | null } | null;
type MoveTarget = {
  type: "folder" | "file";
  id: string;
  name: string;
  currentParentId: string | null;
} | null;

export function FilesExplorer({
  currentFolderId,
  breadcrumb,
  folders,
  files,
  canManage,
  currentUserId,
  isFilesAdmin = false,
}: FilesExplorerProps) {
  const router = useRouter();
  const canEditItem = (ownerId: string | null) => isFilesAdmin || ownerId === currentUserId;
  const [transferTarget, setTransferTarget] = useState<{ kind: "folder" | "file"; id: string; name: string } | null>(null);

  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<RenameTarget>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [shareTarget, setShareTarget] = useState<ShareTarget>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget>(null);
  const [moveTarget, setMoveTarget] = useState<MoveTarget>(null);

  // Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);
  const [searchPending, startSearchTransition] = useTransition();
  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cascade delete loading state
  const [cascadeLoading, setCascadeLoading] = useState(false);

  function handleSearchChange(value: string) {
    setSearchQuery(value);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    if (!value.trim()) {
      setSearchResults(null);
      return;
    }
    searchTimeout.current = setTimeout(() => {
      startSearchTransition(async () => {
        const res = await searchFiles(value.trim());
        if (res.ok) setSearchResults(res.data);
        else toast.error(res.error);
      });
    }, 300);
  }

  function clearSearch() {
    setSearchQuery("");
    setSearchResults(null);
  }

  async function handleFolderDeleteClick(folder: FolderItem) {
    setCascadeLoading(true);
    const countRes = await countFolderContentsRecursive(folder.id);
    setCascadeLoading(false);

    if (!countRes.ok) {
      toast.error(countRes.error);
      return;
    }

    const { fileCount, folderCount } = countRes.data;
    if (fileCount === 0 && folderCount === 0) {
      // Empty folder — simple delete
      setDeleteTarget({ type: "folder", id: folder.id, name: folder.name, cascade: false });
    } else {
      // Non-empty — cascade confirm
      setDeleteTarget({
        type: "folder",
        id: folder.id,
        name: folder.name,
        cascade: true,
        cascadeFileCount: fileCount,
        cascadeFolderCount: folderCount,
      });
    }
  }

  async function handleDelete() {
    if (!deleteTarget) return;

    if (deleteTarget.type === "file") {
      const result = await deleteRepositoryFile(deleteTarget.id);
      if (result.ok) toast.success("Файл устлаа.");
      else toast.error(result.error);
      return;
    }

    // Folder
    if (deleteTarget.cascade) {
      const result = await deleteFolderCascade(deleteTarget.id);
      if (result.ok) toast.success("Хавтас болон доторх бүх агуулга устлаа.");
      else toast.error(result.error);
    } else {
      const result = await deleteFolder(deleteTarget.id);
      if (result.ok) toast.success("Хавтас устлаа.");
      else toast.error(result.error);
    }
  }

  function formatSize(bytes: number | null) {
    if (bytes === null) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  const isEmpty = folders.length === 0 && files.length === 0;
  const isSearching = searchQuery.trim().length > 0;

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

      {/* Search bar */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder="Файл, хавтас хайх..."
          className="w-full rounded-lg border border-border bg-background pl-9 pr-8 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 transition-colors"
        />
        {isSearching && (
          <button
            onClick={clearSearch}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Search results */}
      {isSearching ? (
        <SearchResultsPanel
          query={searchQuery}
          results={searchResults}
          pending={searchPending}
          canManage={canManage}
          onFolderOpen={(id) => router.push(`/files/${id}`)}
          onPreview={(f) => setPreviewTarget(f)}
          onMove={(item) => setMoveTarget(item)}
          formatSize={formatSize}
        />
      ) : (
        <>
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
                          <div className="flex flex-1 items-center gap-2 min-w-0">
                            <span className="truncate text-sm font-medium text-foreground">
                              {folder.name}
                            </span>
                            <OwnerBadge name={folder.ownerName} avatarUrl={folder.ownerAvatarUrl} initial={folder.ownerInitial} />
                          </div>
                          {folder.hasShares && (
                            <span
                              className="hidden sm:flex items-center gap-1 text-xs text-primary shrink-0"
                              title={folder.shareTooltip ?? "Тусгай хандалт тохируулагдсан"}
                            >
                              <Users className="h-3 w-3" />
                              <span>{folder.shareLabel ?? "Targeting"}</span>
                            </span>
                          )}
                          <span className="text-xs text-muted-foreground shrink-0 hidden sm:block">
                            {formatDateTime(folder.createdAt)}
                          </span>
                        </button>

                        {canEditItem(folder.createdBy) && (
                          <div className="flex items-center gap-0.5">
                            {cascadeLoading ? (
                              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                            ) : (
                              <ItemMenu
                                onRename={() => setRenameTarget({ type: "folder", id: folder.id, name: folder.name })}
                                onDelete={() => handleFolderDeleteClick(folder)}
                                onShare={() => setShareTarget({ id: folder.id, name: folder.name })}
                                onTransfer={isFilesAdmin ? () => setTransferTarget({ kind: "folder", id: folder.id, name: folder.name }) : undefined}
                                onMove={canEditItem(folder.createdBy) ? () =>
                                  setMoveTarget({
                                    type: "folder",
                                    id: folder.id,
                                    name: folder.name,
                                    currentParentId: currentFolderId ?? null,
                                  })
                                : undefined}
                              />
                            )}
                          </div>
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
                    {files.map((file) => (
                      <FileRow
                        key={file.id}
                        file={file}
                        isOwner={canEditItem(file.uploadedBy)}
                        onTransfer={isFilesAdmin ? () => setTransferTarget({ kind: "file", id: file.id, name: file.name }) : undefined}
                        canManage={canManage}
                        formatSize={formatSize}
                        onPreview={() =>
                          setPreviewTarget({
                            id: file.id,
                            name: file.name,
                            fileType: file.fileType,
                          })
                        }
                        onRename={() =>
                          setRenameTarget({ type: "file", id: file.id, name: file.name })
                        }
                        onDelete={() =>
                          setDeleteTarget({ type: "file", id: file.id, name: file.name })
                        }
                        onMove={() =>
                          setMoveTarget({
                            type: "file",
                            id: file.id,
                            name: file.name,
                            currentParentId: currentFolderId ?? null,
                          })
                        }
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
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

      {transferTarget && (
        <TransferOwnerDialog
          open={!!transferTarget}
          onOpenChange={(v) => { if (!v) { setTransferTarget(null); router.refresh(); } }}
          kind={transferTarget.kind}
          id={transferTarget.id}
          name={transferTarget.name}
        />
      )}

      {renameTarget && (
        <RenameDialog
          open={!!renameTarget}
          onOpenChange={(v) => { if (!v) setRenameTarget(null); }}
          type={renameTarget.type}
          id={renameTarget.id}
          currentName={renameTarget.name}
        />
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(v) => { if (!v) setDeleteTarget(null); }}
        title={
          deleteTarget?.type === "folder"
            ? deleteTarget.cascade
              ? "Хавтасыг бүгдийг устгах уу?"
              : "Хавтас устгах уу?"
            : "Файл устгах уу?"
        }
        description={
          deleteTarget?.type === "folder"
            ? deleteTarget.cascade
              ? `"${deleteTarget.name}" хавтас доторх ${deleteTarget.cascadeFolderCount} дэд хавтас, ${deleteTarget.cascadeFileCount} файл бүгд устана. Энэ үйлдлийг буцааж болохгүй.`
              : `"${deleteTarget.name}" хавтасыг устгах уу?`
            : `"${deleteTarget?.name}" файлыг бүрмөсөн устгах уу? Энэ үйлдлийг буцааж болохгүй.`
        }
        onConfirm={handleDelete}
        variant="destructive"
        confirmLabel={deleteTarget?.cascade ? "Бүгдийг устгах" : "Устгах"}
      />

      {shareTarget && (
        <FolderSharesDialog
          open={!!shareTarget}
          onOpenChange={(v) => { if (!v) setShareTarget(null); }}
          folderId={shareTarget.id}
          folderName={shareTarget.name}
        />
      )}

      <FilePreviewDialog
        open={!!previewTarget}
        onOpenChange={(v) => { if (!v) setPreviewTarget(null); }}
        file={previewTarget}
      />

      <MoveDialog
        open={!!moveTarget}
        onOpenChange={(v) => { if (!v) setMoveTarget(null); }}
        item={moveTarget}
      />
    </div>
  );
}

// ── File type icon ──────────────────────────────────────────────────

function getFileIcon(name: string, fileType: string | null): { Icon: LucideIcon; className: string } {
  const ext = name.includes(".") ? name.split(".").pop()?.toLowerCase() ?? "" : "";
  const mime = fileType?.toLowerCase() ?? "";

  if (mime.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "bmp", "tiff", "ico"].includes(ext))
    return { Icon: FileImage, className: "text-green-500" };

  if (mime.startsWith("video/") || ["mp4", "avi", "mov", "mkv", "webm", "flv", "wmv", "m4v"].includes(ext))
    return { Icon: FileVideo, className: "text-purple-500" };

  if (mime.startsWith("audio/") || ["mp3", "wav", "ogg", "aac", "flac", "m4a", "wma"].includes(ext))
    return { Icon: FileAudio, className: "text-pink-500" };

  if (
    ["xlsx", "xls", "csv", "ods"].includes(ext) ||
    mime.includes("spreadsheet") || mime.includes("excel")
  ) return { Icon: FileSpreadsheet, className: "text-emerald-600" };

  if (
    ["pptx", "ppt", "odp"].includes(ext) ||
    mime.includes("presentationml") || mime.includes("powerpoint")
  ) return { Icon: Presentation, className: "text-orange-500" };

  if (
    ["zip", "rar", "7z", "tar", "gz", "bz2"].includes(ext) ||
    mime.includes("zip") || mime.includes("compressed") || mime.includes("archive")
  ) return { Icon: Archive, className: "text-yellow-600" };

  if (mime === "application/pdf" || ext === "pdf")
    return { Icon: FileText, className: "text-red-500" };

  if (
    ["docx", "doc", "odt", "rtf", "txt", "md"].includes(ext) ||
    mime.includes("wordprocessingml") || mime.includes("msword") || mime.startsWith("text/")
  ) return { Icon: FileText, className: "text-blue-600" };

  return { Icon: FileText, className: "text-blue-400" };
}

// ── Owner badge ────────────────────────────────────────────────────

function OwnerBadge({
  name,
  avatarUrl,
  initial,
}: {
  name: string | null;
  avatarUrl: string | null;
  initial: string | null;
}) {
  if (!name) return null;
  const avatarInitial = initial ?? name.trim()[0]?.toUpperCase() ?? "?";
  return (
    <span className="hidden lg:flex items-center gap-1 shrink-0" title={name}>
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={avatarUrl} alt={name} className="h-5 w-5 rounded-full object-cover" />
      ) : (
        <span className="h-5 w-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-semibold">
          {avatarInitial}
        </span>
      )}
      <span className="text-xs text-muted-foreground max-w-[80px] truncate">{name}</span>
    </span>
  );
}

// ── File row ────────────────────────────────────────────────────────

function FileRow({
  file,
  isOwner,
  canManage,
  formatSize,
  onPreview,
  onRename,
  onDelete,
  onMove,
  onTransfer,
}: {
  file: FileItem;
  isOwner: boolean;
  onTransfer?: () => void;
  canManage: boolean;
  formatSize: (b: number | null) => string;
  onPreview: () => void;
  onRename: () => void;
  onDelete: () => void;
  onMove: () => void;
}) {
  const { Icon: FileIcon, className: fileIconClass } = getFileIcon(file.name, file.fileType);
  return (
    <div className="group flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors">
      <button onClick={onPreview} className={cn("shrink-0 transition-colors hover:opacity-80", fileIconClass)} title="Харах">
        <FileIcon className="h-5 w-5" />
      </button>
      <div className="flex flex-1 items-center gap-2 min-w-0">
        <button
          onClick={onPreview}
          className="truncate text-sm text-foreground text-left hover:text-primary transition-colors"
        >
          {file.name}
        </button>
        <OwnerBadge name={file.ownerName} avatarUrl={file.ownerAvatarUrl} initial={file.ownerInitial} />
      </div>
      <span className="text-xs text-muted-foreground shrink-0 hidden sm:block">
        {formatSize(file.fileSize)}
      </span>
      <span className="text-xs text-muted-foreground shrink-0 hidden md:block">
        {formatDateTime(file.createdAt)}
      </span>

      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <a
          href={`/api/files/${file.id}/download`}
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          title="Татах"
        >
          <Download className="h-3.5 w-3.5" />
        </a>
        <button
          onClick={onPreview}
          className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          title="Урьдчилан харах"
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
        {isOwner && (
          <ItemMenu
            onRename={onRename}
            onDelete={onDelete}
            onMove={onMove}
            onTransfer={onTransfer}
          />
        )}
      </div>
    </div>
  );
}

// ── Item action menu ────────────────────────────────────────────────

function ItemMenu({
  onRename,
  onDelete,
  onShare,
  onMove,
  onTransfer,
}: {
  onRename?: () => void;
  onDelete?: () => void;
  onShare?: () => void;
  onMove?: () => void;
  onTransfer?: () => void;
}) {
  return (
    <div className="flex items-center gap-0.5">
      {onTransfer && (
        <button
          onClick={(e) => { e.stopPropagation(); onTransfer(); }}
          title="Эзэмшил шилжүүлэх"
          aria-label="Эзэмшил шилжүүлэх"
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
            "text-muted-foreground hover:text-foreground hover:bg-muted"
          )}
        >
          <UserCog className="h-3.5 w-3.5" />
        </button>
      )}
      {onShare && (
        <button
          onClick={(e) => { e.stopPropagation(); onShare(); }}
          title="Хандалт тохируулах"
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
            "text-muted-foreground hover:text-primary hover:bg-primary/10"
          )}
        >
          <Users className="h-3.5 w-3.5" />
        </button>
      )}
      {onMove && (
        <button
          onClick={(e) => { e.stopPropagation(); onMove(); }}
          title="Зөөх"
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
            "text-muted-foreground hover:text-foreground hover:bg-muted"
          )}
        >
          <MoveRight className="h-3.5 w-3.5" />
        </button>
      )}
      {onRename && (
        <button
          onClick={(e) => { e.stopPropagation(); onRename(); }}
          title="Нэр солих"
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
            "text-muted-foreground hover:text-foreground hover:bg-muted"
          )}
        >
          <Pencil className="h-3.5 w-3.5" />
        </button>
      )}
      {onDelete && (
        <button
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          title="Устгах"
          className={cn(
            "flex h-7 w-7 items-center justify-center rounded-md transition-colors",
            "text-muted-foreground hover:text-destructive hover:bg-destructive/10"
          )}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

// ── Search results panel ────────────────────────────────────────────

function SearchResultsPanel({
  query,
  results,
  pending,
  canManage,
  onFolderOpen,
  onPreview,
  onMove,
  formatSize,
}: {
  query: string;
  results: SearchResult[] | null;
  pending: boolean;
  canManage: boolean;
  onFolderOpen: (id: string) => void;
  onPreview: (f: PreviewTarget) => void;
  onMove: (item: MoveTarget) => void;
  formatSize: (b: number | null) => string;
}) {
  if (pending || results === null) {
    return (
      <div className="flex items-center gap-2 py-8 justify-center text-muted-foreground text-sm">
        <Loader2 className="h-4 w-4 animate-spin" />
        Хайж байна...
      </div>
    );
  }

  if (results.length === 0) {
    return (
      <div className="py-8 text-center text-sm text-muted-foreground">
        «{query}»-д тохирох үр дүн олдсонгүй.
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card overflow-hidden">
      <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground bg-muted/40 border-b border-border">
        Хайлтын үр дүн ({results.length})
      </div>
      <div className="divide-y divide-border">
        {results.map((r) => (
          <div
            key={r.id}
            className="group flex items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors"
          >
            {r.type === "folder" ? (
              <button
                onClick={() => onFolderOpen(r.id)}
                className="flex flex-1 items-center gap-3 min-w-0"
              >
                <Folder className="h-5 w-5 shrink-0 text-amber-500" />
                <div className="flex-1 min-w-0 text-left">
                  <p className="text-sm font-medium truncate">{r.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{r.locationLabel}</p>
                </div>
              </button>
            ) : (
              <button
                onClick={() =>
                  onPreview({
                    id: r.id,
                    name: r.name,
                    fileType: r.fileType ?? null,
                  })
                }
                className="flex flex-1 items-center gap-3 min-w-0"
              >
                {(() => {
                  const { Icon: SI, className: sc } = getFileIcon(r.name, r.fileType ?? null);
                  return <SI className={cn("h-5 w-5 shrink-0", sc)} />;
                })()}
                <div className="flex-1 min-w-0 text-left">
                  <p className="text-sm truncate">{r.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{r.locationLabel}</p>
                </div>
                <span className="text-xs text-muted-foreground shrink-0 hidden sm:block">
                  {formatSize(r.fileSize ?? null)}
                </span>
              </button>
            )}

            <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              {r.type === "file" && (
                <a
                  href={`/api/files/${r.id}/download`}
                  download={r.name}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  title="Татах"
                >
                  <Download className="h-3.5 w-3.5" />
                </a>
              )}
              {canManage && (
                <button
                  onClick={() =>
                    onMove({
                      type: r.type,
                      id: r.id,
                      name: r.name,
                      currentParentId: r.parentFolderId,
                    })
                  }
                  className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  title="Зөөх"
                >
                  <MoveRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
