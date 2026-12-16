"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ImagePlus, Loader2, Send, X, Check, Search, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { deleteFeedMedia } from "@/server/actions/feed-upload";
import { uploadViaRoute } from "@/lib/storage/upload-client";
import { createPost, createKudos } from "@/server/actions/feed";
import { createPoll } from "@/server/actions/feed-poll";
import { getActiveOrgValues, getOrgActiveUsersForKudos } from "@/server/actions/org-values";
import type { FeedPostRow, CreatePostMedia } from "@/server/actions/feed";
import type { OrgValueItem, OrgUserOption } from "@/server/actions/org-values";
import { cn } from "@/lib/utils";
import { useModuleEnabled } from "@/components/providers/permissions-provider";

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

type Tab = "post" | "kudos" | "poll";

export function PostComposer({ currentUserId, currentUserAvatarUrl, onPostCreated }: Props) {
  const [activeTab, setActiveTab]    = useState<Tab>("post");
  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  // RM-23: магтаал нь байгууллагын үнэт зүйлээр (org-values) хийгддэг — модуль унтраалттай бол таб нуугдана.
  const valuesOn = useModuleEnabled("org-values");
  const tabs: Tab[] = valuesOn ? ["post", "kudos", "poll"] : ["post", "poll"];

  // Post tab state
  const [content,  setContent]  = useState("");
  const [previews, setPreviews] = useState<PreviewFile[]>([]);

  // Kudos tab state
  const [kudosContent,    setKudosContent]    = useState("");
  const [orgValues,       setOrgValues]       = useState<OrgValueItem[]>([]);
  const [orgUsers,        setOrgUsers]        = useState<OrgUserOption[]>([]);
  const [kudosLoaded,     setKudosLoaded]     = useState(false);
  const [kudosLoading,    setKudosLoading]    = useState(false);
  const [selectedValueId, setSelectedValueId] = useState("");
  const [recipients,      setRecipients]      = useState<OrgUserOption[]>([]);
  const [userSearch,      setUserSearch]      = useState("");

  // Poll tab state
  const [pollQuestion,  setPollQuestion]  = useState("");
  const [pollOptions,   setPollOptions]   = useState(["", ""]);
  const [isAnonymous,   setIsAnonymous]   = useState(false);
  const [multiChoice,   setMultiChoice]   = useState(false);
  const [closesAt,      setClosesAt]      = useState("");

  const canSubmitPost  = (content.trim().length > 0 || previews.length > 0) && !isPending;
  const canSubmitKudos = recipients.length > 0 && selectedValueId !== "" && !isPending;
  const canSubmitPoll  = pollQuestion.trim().length > 0 && pollOptions.filter((o) => o.trim()).length >= 2 && !isPending;

  // ── Kudos data loading ────────────────────────────────────────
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

  // ── File handling ────────────────────────────────────────────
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
      // D-18: видео 50MB хүртэл — stream upload маршрут
      const res = await uploadViaRoute("feed", pf.file);
      if (!res.ok) {
        uploaded.forEach((m) => void deleteFeedMedia(m.fileUrl));
        toast.error(`Файл хуулж чадсангүй: ${res.error}`);
        return null;
      }
      uploaded.push({ fileUrl: res.data.url, fileType: res.data.kind === "video" ? "video" : "image", fileName: res.data.fileName, fileSize: res.data.fileSize });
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

  // ── Poll submit ───────────────────────────────────────────────
  function handleSubmitPoll() {
    if (!canSubmitPoll) return;
    startTransition(async () => {
      try {
        const cleanOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
        const result = await createPoll({
          question:       pollQuestion.trim(),
          options:        cleanOptions,
          isAnonymous,
          multipleChoice: multiChoice,
          closesAt:       closesAt ? new Date(closesAt).toISOString() : null,
        });
        if (!result.ok) {
          toast.error(result.error);
          return;
        }
        setPollQuestion("");
        setPollOptions(["", ""]);
        setIsAnonymous(false);
        setMultiChoice(false);
        setClosesAt("");
        onPostCreated(result.data);
        toast.success("Санал асуулга нийтлэгдлээ.");
      } catch {
        toast.error("Санал асуулга үүсгэхэд алдаа гарлаа.");
      }
    });
  }

  // ── Poll option helpers ───────────────────────────────────────
  function updateOption(idx: number, val: string) {
    setPollOptions((prev) => prev.map((o, i) => (i === idx ? val : o)));
  }

  function addOption() {
    if (pollOptions.length < 10) setPollOptions((prev) => [...prev, ""]);
  }

  function removeOption(idx: number) {
    if (pollOptions.length > 2) setPollOptions((prev) => prev.filter((_, i) => i !== idx));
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
        {tabs.map((tab) => {
          const labels: Record<Tab, string> = { post: "Пост", kudos: "🏆 Магтаал", poll: "📊 Санал" };
          const active = activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => tab === "kudos" ? handleSwitchToKudos() : setActiveTab(tab)}
              className={cn(
                "flex-1 py-2.5 text-sm font-medium transition-colors",
                active
                  ? "text-foreground border-b-2 border-accent bg-muted/30"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {labels[tab]}
            </button>
          );
        })}
      </div>

      <div className="p-4 space-y-3">
        {/* Avatar + text area row */}
        <div className="flex gap-3">
          <div className="flex-shrink-0">
            {currentUserAvatarUrl ? (
              <img src={currentUserAvatarUrl} alt="avatar" className="h-10 w-10 rounded-full object-cover border border-border" />
            ) : (
              <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground text-sm font-medium border border-border">?</div>
            )}
          </div>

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

          {activeTab === "kudos" && (
            <div className="flex-1 flex items-center">
              <p className="text-sm text-muted-foreground">Ажилтныг магтаж урамшуул</p>
            </div>
          )}

          {activeTab === "poll" && (
            <Textarea
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Асуулт бичнэ үү..."
              className="flex-1 resize-none min-h-[60px] text-sm bg-muted/40 border-border focus-visible:ring-1 focus-visible:ring-primary/40"
              maxLength={500}
              disabled={isPending}
            />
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
                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Хүлээн авагч *</p>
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
                          <button type="button" onClick={() => toggleRecipient(r)} className="ml-0.5 text-muted-foreground hover:text-foreground">
                            <X className="h-3 w-3" />
                          </button>
                        </Badge>
                      ))}
                    </div>
                  )}
                  <div className="relative">
                    <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                    <Input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Нэрээр хайх..."
                      className="pl-8 h-8 text-xs"
                    />
                  </div>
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
                              <div className="h-6 w-6 rounded-full bg-primary/10 text-foreground flex items-center justify-center text-xs font-semibold flex-shrink-0">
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

                <div className="space-y-2">
                  <p className="text-xs font-medium text-muted-foreground">Үнэт зүйл *</p>
                  {orgValues.length === 0 ? (
                    <p className="text-xs text-muted-foreground py-2">
                      Үнэт зүйлс тохируулаагүй байна. Админ /settings/values хуудсаар тохируулна уу.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                          {selectedValueId === v.id && <Check className="h-3.5 w-3.5 text-primary ml-auto flex-shrink-0" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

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

        {/* ── POLL TAB body ────────────────────────────────────── */}
        {activeTab === "poll" && (
          <div className="space-y-3">
            {/* Options */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Сонголтууд *</p>
              {pollOptions.map((opt, i) => (
                <div key={i} className="flex gap-2">
                  <Input
                    value={opt}
                    onChange={(e) => updateOption(i, e.target.value)}
                    placeholder={`Сонголт ${i + 1}`}
                    className="flex-1 h-8 text-sm"
                    maxLength={200}
                    disabled={isPending}
                  />
                  {pollOptions.length > 2 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 flex-shrink-0 text-muted-foreground hover:text-danger-emphasis"
                      onClick={() => removeOption(i)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              ))}
              {pollOptions.length < 10 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full h-8 text-xs gap-1"
                  onClick={addOption}
                  disabled={isPending}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Сонголт нэмэх
                </Button>
              )}
            </div>

            {/* Settings row */}
            <div className="flex flex-wrap gap-4 pt-1">
              <div className="flex items-center gap-2">
                <Switch
                  id="poll-anonymous"
                  checked={isAnonymous}
                  onCheckedChange={setIsAnonymous}
                  disabled={isPending}
                />
                <Label htmlFor="poll-anonymous" className="text-xs cursor-pointer">Нэргүй санал</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="poll-multi"
                  checked={multiChoice}
                  onCheckedChange={setMultiChoice}
                  disabled={isPending}
                />
                <Label htmlFor="poll-multi" className="text-xs cursor-pointer">Олон сонголт</Label>
              </div>
            </div>

            {/* Closing time */}
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground">Дуусах огноо (заавал биш)</p>
              <Input
                type="datetime-local"
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
                className="h-8 text-sm"
                disabled={isPending}
              />
            </div>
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
                  <span className={cn("text-xs tabular-nums", content.length > 5000 ? "text-danger-emphasis" : "text-muted-foreground")}>
                    {content.length}/5000
                  </span>
                )}
              </>
            )}
          </div>

          {activeTab === "post" && (
            <Button type="button" size="sm" onClick={handleSubmitPost} disabled={!canSubmitPost} className="gap-1.5">
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {isPending ? "Нийтлэж байна..." : "Нийтлэх"}
            </Button>
          )}
          {activeTab === "kudos" && (
            <Button type="button" size="sm" onClick={handleSubmitKudos} disabled={!canSubmitKudos} className="gap-1.5">
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span>🏆</span>}
              {isPending ? "Илгээж байна..." : "Магтаал илгээх"}
            </Button>
          )}
          {activeTab === "poll" && (
            <Button type="button" size="sm" onClick={handleSubmitPoll} disabled={!canSubmitPoll} className="gap-1.5">
              {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <span>📊</span>}
              {isPending ? "Үүсгэж байна..." : "Санал асуулга нийтлэх"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
