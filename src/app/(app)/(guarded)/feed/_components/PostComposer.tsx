"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ImagePlus, Loader2, Send, X, Check, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { uploadFeedMedia, deleteFeedMedia } from "@/server/actions/feed-upload";
import { createPost, createKudos } from "@/server/actions/feed";
import { getActiveOrgValues, getOrgActiveUsersForKudos } from "@/server/actions/org-values";
import type { FeedPostRow, CreatePostMedia } from "@/server/actions/feed";
import type { OrgValueItem, OrgUserOption } from "@/server/actions/org-values";
import { cn } from "@/lib/utils";

interface Props {
  currentUserId:        string;
  currentUserAvatarUrl: string | null;
  onPostCreated:        (post: FeedPostRow) => void;
}

interface PreviewFile {
  file:      File;
  objectUrl: string;
  type:      "image" | "video";
}

type Tab = "post" | "kudos";

export function PostComposer({ currentUserId, currentUserAvatarUrl, onPostCreated }: Props) {
  // Shared state
  const [activeTab, setActiveTab]   = useState<Tab>("post");
  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Post tab state
  const [content,  setContent]  = useState("");
  const [previews, setPreviews] = useState<PreviewFile[]>([]);

  // Kudos tab state
  const [kudosContent,     setKudosContent]     = useState("");
  const [orgValues,        setOrgValues]         = useState<OrgValueItem[]>([]);
  const [orgUsers,         setOrgUsers]          = useState<OrgUserOption[]>([]);
  const [kudosLoaded,      setKudosLoaded]       = useState(false);
  const [kudosLoading,     setKudosLoading]      = useState(false);
  const [selectedValueId,  setSelectedValueId]   = useState("");
  const [recipients,       setRecipients]        = useState<OrgUserOption[]>([]);
  const [userSearch,       setUserSearch]        = useState("");

  const canSubmitPost  = (content.trim().length > 0 || previews.length > 0) && !isPending;
  const canSubmitKudos = recipients.length > 0 && selectedValueId !== "" && !isPending;

  // ── Kudos tab data loading ────────────────────────────────────
  async function handleSwitchToKudos() {
    setActiveTab("kudos");
    if (!kudosLoaded) {
      setKudosLoading(true);
      const [valResult, usersResult] = await Promise.all([
        getActiveOrgValues(),
        getOrgActiveUsersForKudos(),
      ]);
      if (valResult.ok)   setOrgValues(valResult.data);
      if (usersResult.ok) setOrgUsers(usersResult.data);
      setKudosLoaded(true);
      setKudosLoading(false);
    }
  }

  // ── File handling (shared) ────────────────────────────────────
  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    const remaining = 10 - previews.length;
    const toAdd = files.slice(0, remaining);
    const newPreviews: PreviewFile[] = toAdd.map((f) => ({
      file:      f,
      objectUrl: URL.createObjectURL(f),
      type:      f.type.startsWith("video/") ? "video" : "image",
    }));
    setPreviews((prev) => [...prev, ...newPreviews]);
    e.target.value = "";
  }

  function removePreview(idx: number) {
    setPreviews((prev) => {
      URL.revokeObjectURL(prev[idx].objectUrl);
      return prev.filter((_, i) => i !== idx);
    });
  }

  async function uploadPreviews(): Promise<CreatePostMedia[] | null> {
    const uploaded: CreatePostMedia[] = [];
    for (const pf of previews) {
      const fd = new FormData();
      fd.append("file", pf.file);
      const res = await uploadFeedMedia(fd);
      if (!res.ok) {
        uploaded.forEach((m) => void deleteFeedMedia(m.fileUrl));
        toast.error(`Файл хуулж чадсангүй: ${res.error}`);
        return null;
      }
      uploaded.push({ fileUrl: res.data.fileUrl, fileType: res.data.fileType, fileName: res.data.fileName, fileSize: res.data.fileSize });
    }
    return uploaded;
  }

  // ── Post submit ───────────────────────────────────────────────
  function handlePostKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && canSubmitPost) {
      e.preventDefault();
      handleSubmitPost();
    }
  }

  function handleSubmitPost() {
    if (!canSubmitPost) return;
    startTransition(async () => {
      try {
        const uploaded = await uploadPreviews();
        if (uploaded === null) return;
        const result = await createPost(content.trim(), uploaded);
        if (!result.ok) {
          uploaded.forEach((m) => void deleteFeedMedia(m.fileUrl));
          toast.error(result.error);
          return;
        }
        previews.forEach((pf) => URL.revokeObjectURL(pf.objectUrl));
        setContent("");
        setPreviews([]);
        onPostCreated(result.data);
        toast.success("Пост нийтлэгдлээ.");
      } catch {
        toast.error("Пост нийтлэхэд алдаа гарлаа.");
      }
    });
  }

  // ── Kudos submit ──────────────────────────────────────────────
  function handleSubmitKudos() {
    if (!canSubmitKudos) return;
    startTransition(async () => {
      try {
        const result = await createKudos({
          content:      kudosContent.trim(),
          recipientIds: recipients.map((r) => r.id),
          valueId:      selectedValueId,
        });
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setKudosContent("");
        setSelectedValueId("");
        setRecipients([]);
        setUserSearch("");
        onPostCreated(result.data);
        toast.success("Магтаал илгээгдлээ.");
      } catch {
        toast.error("Магтаал илгээхэд алдаа гарлаа.");
      }
    });
  }

  // ── Recipient helpers ─────────────────────────────────────────
  function toggleRecipient(user: OrgUserOption) {
    setRecipients((prev) => {
      const exists = prev.some((r) => r.id === user.id);
      return exists ? prev.filter((r) => r.id !== user.id) : [...prev, user];
    });
  }

  const filteredUsers = userSearch.trim()
    ? orgUsers.filter((u) => u.displayName.toLowerCase().includes(userSearch.toLowerCase()))
    : orgUsers;

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      {/* Tab bar */}
      <div className="flex border-b border-border">
        <button
          type="button"
          onClick={() => setActiveTab("post")}
          className={cn(
            "flex-1 py-2.5 text-sm font-medium transition-colors",
            activeTab === "post"
              ? "text-foreground border-b-2 border-accent bg-muted/30"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          Пост
        </button>
        <button
          type="button"
          onClick={handleSwitchToKudos}
          className={cn(
            "flex-1 py-2.5 text-sm font-medium transition-colors",
            activeTab === "kudos"
              ? "text-foreground border-b-2 border-accent bg-muted/30"
              : "text-muted-foreground hover:text-foreground",
          )}
        >
          🏆 Магтаал
        </button>
      </div>

      <div className="p-4 space-y-3">
        {/* Avatar row */}
        <div className="flex gap-3">
          <div className="flex-shrink-0">
            {currentUserAvatarUrl ? (
              <img src={currentUserAvatarUrl} alt="avatar" className="h-10 w-10 rounded-full object-cover border border-border" />
            ) : (
              <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground text-sm font-medium border border-border">?</div>
            )}
          </div>

          {/* ── POST TAB ──────────────────────────────────────── */}
          {activeTab === "post" && (
            <Textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onKeyDown={handlePostKeyDown}
              placeholder="Мэдээ, мэдрэмжээ хуваалцаарай..."
              className="flex-1 resize-none min-h-[80px] text-sm bg-muted/40 border-border focus-visible:ring-1 focus-visible:ring-primary/40"
              maxLength={5000}
              disabled={isPending}
            />
          )}

          {/* ── KUDOS TAB header area ─────────────────────────── */}
          {activeTab === "kudos" && (
            <div className="flex-1 flex items-center">
              <p className="text-sm text-muted-foreground">Ажилтныг магтаж урамшуул</p>
            </div>
          )}
        </div>

        {/* ── KUDOS TAB body ───────────────────────────────────── */}
        {activeTab === "kudos" && (
          <div className="space-y-4">
            {kudosLoading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <>
                {/* Recipient selection */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Хүлээн авагч *</p>

                  {/* Selected chips */}
                  {recipients.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {recipients.map((r) => (
                        <Badge key={r.id} variant="secondary" className="gap-1 pr-1">
                          {r.avatarUrl ? (
                            <img src={r.avatarUrl} alt={r.displayName} className="h-4 w-4 rounded-full object-cover" />
                          ) : (
                            <span className="h-4 w-4 rounded-full bg-primary/20 flex items-center justify-center text-[9px] font-bold text-primary">
                              {r.displayName.charAt(0)}
                            </span>
                          )}
                          <span className="text-xs">{r.displayName}</span>
                          <button
                            type="button"
                            onClick={() => toggleRecipient(r)}
                            className="ml-0.5 text-muted-foreground hover:text-foreground"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  )}

                  {/* Search */}
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                    <Input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Нэрээр хайх..."
                      className="pl-8 h-8 text-xs"
                    />
                  </div>

                  {/* User list */}
                  {orgUsers.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-2">Хэрэглэгч олдсонгүй.</p>
                  ) : (
                    <div className="max-h-44 overflow-y-auto rounded-lg border border-border bg-muted/20 divide-y divide-border">
                      {filteredUsers.map((u) => {
                        const selected = recipients.some((r) => r.id === u.id);
                        return (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => toggleRecipient(u)}
                            className={cn(
                              "flex items-center gap-2 w-full px-3 py-2 text-left text-sm transition-colors hover:bg-muted/60",
                              selected && "bg-primary/10",
                            )}
                          >
                            {u.avatarUrl ? (
                              <img src={u.avatarUrl} alt={u.displayName} className="h-6 w-6 rounded-full object-cover flex-shrink-0" />
                            ) : (
                              <div className="h-6 w-6 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-semibold flex-shrink-0">
                                {u.displayName.charAt(0)}
                              </div>
                            )}
                            <span className="flex-1 truncate">{u.displayName}</span>
                            {selected && <Check className="h-3.5 w-3.5 text-primary flex-shrink-0" />}
                          </button>
                        );
                      })}
                      {filteredUsers.length === 0 && (
                        <p className="text-xs text-muted-foreground px-3 py-2">Тохирох хэрэглэгч олдсонгүй.</p>
                      )}
                    </div>
                  )}
                </div>

                {/* Value selection */}
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Үнэт зүйл *</p>
                  {orgValues.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-2">
                      Үнэт зүйлс тохируулаагүй байна. Админ /settings/values хуудсаар тохируулна уу.
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {orgValues.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => setSelectedValueId(v.id === selectedValueId ? "" : v.id)}
                          className={cn(
                            "flex items-center gap-2 p-2.5 rounded-lg border text-sm text-left transition-colors",
                            selectedValueId === v.id
                              ? "border-primary bg-primary/10"
                              : "border-border hover:bg-muted/60",
                          )}
                        >
                          {v.icon && <span className="text-base flex-shrink-0">{v.icon}</span>}
                          <div className="min-w-0">
                            <p className="font-medium text-xs leading-tight truncate">{v.name}</p>
                            {v.description && (
                              <p className="text-[10px] text-muted-foreground leading-tight truncate">{v.description}</p>
                            )}
                          </div>
                          {selectedValueId === v.id && (
                            <Check className="h-3.5 w-3.5 text-primary ml-auto flex-shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Optional message */}
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">Мессеж (заавал биш)</p>
                  <Textarea
                    value={kudosContent}
                    onChange={(e) => setKudosContent(e.target.value)}
                    placeholder="Магтаалын мессеж бичнэ үү..."
                    className="resize-none min-h-[60px] text-sm bg-muted/40 border-border focus-visible:ring-1 focus-visible:ring-primary/40"
                    maxLength={5000}
                    disabled={isPending}
                  />
                </div>
              </>
            )}
          </div>
        )}

        {/* Media previews (post tab only) */}
        {activeTab === "post" && previews.length > 0 && (
          <div className="flex flex-wrap gap-2 pl-[52px]">
            {previews.map((pf, i) => (
              <div key={i} className="relative group">
                {pf.type === "image" ? (
                  <img src={pf.objectUrl} alt={pf.file.name} className="h-20 w-20 object-cover rounded-lg border border-border" />
                ) : (
                  <div className="h-20 w-20 rounded-lg border border-border bg-muted flex items-center justify-center text-xs text-muted-foreground text-center px-1 overflow-hidden">
                    <video src={pf.objectUrl} className="h-full w-full object-cover rounded-lg" muted />
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => removePreview(i)}
                  className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Toolbar */}
        <div className={cn("flex items-center justify-between", activeTab === "post" ? "pl-[52px]" : "")}>
          <div className="flex items-center gap-1">
            {activeTab === "post" && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                  disabled={isPending || previews.length >= 10}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isPending || previews.length >= 10}
                  className="text-muted-foreground hover:text-foreground gap-1.5"
                  title="Зураг / видео хавсаргах"
                >
                  <ImagePlus className="h-4 w-4" />
                  <span className="text-xs">Медиа</span>
                </Button>
                {content.length > 4500 && (
                  <span className={cn("text-xs tabular-nums", content.length > 5000 ? "text-destructive" : "text-muted-foreground")}>
                    {content.length}/5000
                  </span>
                )}
              </>
            )}
          </div>

          {activeTab === "post" ? (
            <Button type="button" size="sm" onClick={handleSubmitPost} disabled={!canSubmitPost} className="gap-1.5">
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {isPending ? "Нийтлэж байна..." : "Нийтлэх"}
            </Button>
          ) : (
            <Button type="button" size="sm" onClick={handleSubmitKudos} disabled={!canSubmitKudos} className="gap-1.5">
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span>🏆</span>}
              {isPending ? "Илгээж байна..." : "Магтаал илгээх"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
