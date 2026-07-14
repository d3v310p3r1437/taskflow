"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { ImagePlus, Loader2, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { uploadFeedMedia, deleteFeedMedia } from "@/server/actions/feed-upload";
import { createPost } from "@/server/actions/feed";
import type { FeedPostRow, CreatePostMedia } from "@/server/actions/feed";
import { cn } from "@/lib/utils";

interface Props {
  currentUserAvatarUrl: string | null;
  onPostCreated: (post: FeedPostRow) => void;
}

interface PreviewFile {
  file:      File;
  objectUrl: string;
  type:      "image" | "video";
}

export function PostComposer({ currentUserAvatarUrl, onPostCreated }: Props) {
  const [content,   setContent]   = useState("");
  const [previews,  setPreviews]  = useState<PreviewFile[]>([]);
  const [isPending, startTransition] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef  = useRef<HTMLTextAreaElement>(null);

  const canSubmit = (content.trim().length > 0 || previews.length > 0) && !isPending;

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
    // Reset input so the same file can be selected again
    e.target.value = "";
  }

  function removePreview(idx: number) {
    setPreviews((prev) => {
      URL.revokeObjectURL(prev[idx].objectUrl);
      return prev.filter((_, i) => i !== idx);
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && canSubmit) {
      e.preventDefault();
      handleSubmit();
    }
  }

  function handleSubmit() {
    if (!canSubmit) return;

    startTransition(async () => {
      try {
        // Upload media files sequentially
        const uploaded: CreatePostMedia[] = [];
        for (const pf of previews) {
          const fd = new FormData();
          fd.append("file", pf.file);
          const res = await uploadFeedMedia(fd);
          if (!res.ok) {
            uploaded.forEach((m) => void deleteFeedMedia(m.fileUrl));
            toast.error(`Файл хуулж чадсангүй: ${res.error}`);
            return;
          }
          uploaded.push({
            fileUrl:  res.data.fileUrl,
            fileType: res.data.fileType,
            fileName: res.data.fileName,
            fileSize: res.data.fileSize,
          });
        }

        const result = await createPost(content.trim(), uploaded);
        if (!result.ok) {
          uploaded.forEach((m) => void deleteFeedMedia(m.fileUrl));
          toast.error(result.error);
          return;
        }

        // Cleanup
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

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm p-4 space-y-3">
      <div className="flex gap-3">
        {/* Avatar */}
        <div className="flex-shrink-0">
          {currentUserAvatarUrl ? (
            <img
              src={currentUserAvatarUrl}
              alt="avatar"
              className="h-10 w-10 rounded-full object-cover border border-border"
            />
          ) : (
            <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground text-sm font-medium border border-border">
              ?
            </div>
          )}
        </div>

        {/* Textarea */}
        <Textarea
          ref={textareaRef}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Мэдээ, мэдрэмжээ хуваалцаарай..."
          className="flex-1 resize-none min-h-[80px] text-sm bg-muted/40 border-border focus-visible:ring-1 focus-visible:ring-primary/40"
          maxLength={5000}
          disabled={isPending}
        />
      </div>

      {/* Media previews */}
      {previews.length > 0 && (
        <div className="flex flex-wrap gap-2 pl-[52px]">
          {previews.map((pf, i) => (
            <div key={i} className="relative group">
              {pf.type === "image" ? (
                <img
                  src={pf.objectUrl}
                  alt={pf.file.name}
                  className="h-20 w-20 object-cover rounded-lg border border-border"
                />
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
      <div className="flex items-center justify-between pl-[52px]">
        <div className="flex items-center gap-1">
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
        </div>

        <Button
          type="button"
          size="sm"
          onClick={handleSubmit}
          disabled={!canSubmit}
          className="gap-1.5"
        >
          {isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          {isPending ? "Нийтлэж байна..." : "Нийтлэх"}
        </Button>
      </div>
    </div>
  );
}
