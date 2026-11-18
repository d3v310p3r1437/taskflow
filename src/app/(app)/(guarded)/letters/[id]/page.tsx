import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Clock } from "lucide-react";
import { getLetterById } from "@/server/actions/letters";
import { formatDateTime } from "@/lib/utils/format";
import { RichTextContent } from "@/components/shared/RichTextContent";
import { LetterRecipientsSection } from "../_components/LetterRecipientsSection";
import { LetterReplySection } from "../_components/LetterReplySection";
import { MarkLetterRead } from "../_components/MarkLetterRead";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function LetterDetailPage({ params }: Props) {
  const { id } = await params;
  const result  = await getLetterById(id);

  if (!result.ok) notFound();

  const letter = result.data;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      {letter.viewerUnread && <MarkLetterRead letterId={letter.id} />}
      {/* Back */}
      <div className="flex items-center gap-3">
        <Link
          href="/letters"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <h1 className="text-xl font-bold text-foreground">Захидал</h1>
      </div>

      {/* Letter card */}
      <div className="rounded-xl border border-border bg-card">
        <div className="border-b border-border px-6 py-5">
          <h2 className="text-lg font-semibold text-foreground">{letter.subject}</h2>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <span>
              Илгээгч:{" "}
              <span className="font-medium text-foreground">{letter.senderName}</span>
            </span>
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {formatDateTime(letter.sentAt)}
            </span>
          </div>
        </div>
        <RichTextContent html={letter.body} className="px-6 py-5" />
      </div>

      {/* Attachments */}
      {letter.attachments.length > 0 && (
        <div className="rounded-xl border border-border bg-card px-6 py-4">
          <p className="mb-3 text-sm font-semibold text-foreground">Хавсралт файлууд</p>
          <div className="space-y-2">
            {letter.attachments.map((att) => (
              <a
                key={att.id}
                href={att.fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-primary transition-colors hover:bg-muted/40"
              >
                {att.fileName}
                <span className="ml-auto text-xs text-muted-foreground">{att.fileSize}</span>
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Recipients + read tracking — sender only */}
      {letter.isSender && letter.recipients.length > 0 && (
        <LetterRecipientsSection recipients={letter.recipients} />
      )}

      {/* Replies */}
      <LetterReplySection
        letterId={letter.id}
        isSender={letter.isSender}
        senderName={letter.senderName}
        replies={letter.replies}
      />
    </div>
  );
}
