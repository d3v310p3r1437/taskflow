import type { MessageMention } from "@/db/schema/chat";

export type MentionCandidate = { id: string; label: string; avatarUrl: string | null };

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
export function renderMentionContent(content: string, mentions: MessageMention[]): React.ReactNode {
  if (!mentions || mentions.length === 0) return content;
  const tokens = Array.from(new Set(mentions.map((m) => `@${m.label}`)))
    .sort((a, b) => b.length - a.length);
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "g");
  return content.split(re).map((part, i) =>
    tokens.includes(part)
      ? <span key={i} className="rounded bg-primary/15 px-0.5 font-medium text-primary">{part}</span>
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
