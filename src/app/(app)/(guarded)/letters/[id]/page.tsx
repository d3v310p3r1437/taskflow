import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Mail, MailOpen, Clock } from "lucide-react";
import { getLetterById } from "@/server/actions/letters";
import { formatDateTime } from "@/lib/utils/format";
import { RichTextContent } from "@/components/shared/RichTextContent";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function LetterDetailPage({ params }: Props) {
  const { id } = await params;
  const result = await getLetterById(id);

  if (!result.ok) notFound();

  const letter = result.data;
  const readCount   = letter.recipients.filter((r) => r.readAt !== null).length;
  const totalCount  = letter.recipients.length;

  return (
    <div className="mx-auto max-w-3xl space-y-5">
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
        {/* Header */}
        <div className="border-b border-border px-6 py-5">
          <h2 className="text-lg font-semibold text-foreground">{letter.subject}</h2>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
            <span>Илгээгч: <span className="font-medium text-foreground">{letter.senderName}</span></span>
            <span className="flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" />
              {formatDateTime(letter.sentAt)}
            </span>
          </div>
        </div>

        {/* Body */}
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
                className="flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-primary hover:bg-muted/40 transition-colors"
              >
                {att.fileName}
                <span className="ml-auto text-xs text-muted-foreground">{att.fileSize}</span>
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Recipients */}
      <div className="rounded-xl border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-6 py-4">
          <p className="text-sm font-semibold text-foreground">
            Хүлээн авагчид ({totalCount})
          </p>
          <span className="text-xs text-muted-foreground">
            {readCount}/{totalCount} уншсан
          </span>
        </div>
        <div className="divide-y divide-border">
          {letter.recipients.map((r) => (
            <div key={r.userId} className="flex items-center justify-between px-6 py-3">
              <div className="flex items-center gap-3">
                {r.readAt ? (
                  <MailOpen className="h-4 w-4 text-green-500" />
                ) : (
                  <Mail className="h-4 w-4 text-muted-foreground" />
                )}
                <span className="text-sm text-foreground">{r.name}</span>
              </div>
              <span className="text-xs text-muted-foreground">
                {r.readAt ? formatDateTime(r.readAt) : "Уншаагүй"}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
