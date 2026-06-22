import { cn } from "@/lib/utils";
import { sanitizeHtml } from "@/lib/sanitize";

interface Props {
  html:       string | null | undefined;
  className?: string;
}

export function RichTextContent({ html, className }: Props) {
  const clean = sanitizeHtml(html);
  if (!clean.trim()) return null;
  return (
    <div
      className={cn("prose prose-sm dark:prose-invert max-w-none flow-root", className)}
      dangerouslySetInnerHTML={{ __html: clean }}
    />
  );
}
