import type { MessageMention } from "@/db/schema/chat";

export type MentionCandidate = { id: string; label: string; avatarUrl: string | null };

export type PendingChatFile = { file: File; previewUrl: string | null };

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB — mirrors server (chat-upload.ts)

// Clipboard image types → canonical extension (must match server ALLOWED_TYPES).
const IMAGE_MIME_EXT: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png":  ".png",
  "image/gif":  ".gif",
  "image/webp": ".webp",
};

// Validate size + build an object-URL preview for images. Shared by file-picker + paste.
export function prepareChatFile(
  file: File,
): { ok: true; pendingFile: PendingChatFile } | { ok: false; error: string } {
  if (file.size > MAX_FILE_BYTES) {
    return { ok: false, error: "Файлын хэмжээ 10MB-аас хэтрэхгүй байх ёстой." };
  }
  const previewUrl = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
  return { ok: true, pendingFile: { file, previewUrl } };
}

// Pull the first pasted image out of a clipboard event, giving it a proper
// filename+extension when the clipboard omits one (screenshots often do) so the
// server's extension/magic-byte checks pass. Returns null when no image present.
export function extractImageFromClipboard(
  e: React.ClipboardEvent,
): File | null {
  const items = e.clipboardData?.items;
  if (!items) return null;
  for (const item of items) {
    if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
    const file = item.getAsFile();
    if (!file) continue;
    const ext = IMAGE_MIME_EXT[file.type];
    if (!ext) continue; // unsupported image type — let server reject other paths
    if (file.name && file.name.toLowerCase().endsWith(ext)) return file;
    const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    return new File([file], `paste-${stamp}${ext}`, { type: file.type });
  }
  return null;
}

// Detect the active "@token" immediately before the caret (no spaces inside).
export function getMentionToken(value: string, caret: number): { start: number; query: string } | null {
  let i = caret - 1;
  while (i >= 0) {
    const ch = value[i];
    if (ch === "@") {
      const before = i === 0 ? "" : value[i - 1];
      if (i === 0 || /\s/.test(before)) {
        const query = value.slice(i + 1, caret);
        if (/\s/.test(query)) return null;
        return { start: i, query };
      }
      return null;
    }
    if (/\s/.test(ch)) return null;
    i--;
  }
  return null;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024)        return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// Render message content with mentioned "@Label" spans highlighted.
// `isMine` picks a highlight that contrasts against the bubble background:
// own bubbles are primary-colored, others' are muted.
export function renderMentionContent(
  content: string,
  mentions: MessageMention[],
  isMine = false,
): React.ReactNode {
  if (!mentions || mentions.length === 0) return content;
  const tokens = Array.from(new Set(mentions.map((m) => `@${m.label}`)))
    .sort((a, b) => b.length - a.length);
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "g");
  const cls = isMine
    ? "rounded bg-primary-foreground/25 px-0.5 font-semibold text-primary-foreground underline decoration-primary-foreground/40"
    : "rounded bg-primary/20 px-0.5 font-semibold text-primary";
  return content.split(re).map((part, i) =>
    tokens.includes(part)
      ? <span key={i} className={cls}>{part}</span>
      : <span key={i}>{part}</span>
  );
}

// Filter mention candidates for a query. `everyone` matches only in groups.
export function filterMentions(
  candidates: MentionCandidate[],
  query: string,
): MentionCandidate[] {
  const q = query.toLowerCase();
  return candidates.filter((c) => {
    if (c.id === "everyone") return q === "" || "бүгд".includes(q) || "everyone".includes(q);
    return c.label.toLowerCase().includes(q);
  }).slice(0, 8);
}
