import { notFound } from "next/navigation";
import Link from "next/link";
import { CalendarDays, Hash, FileText } from "lucide-react";
import { getMeetingById, getMeetingDialogData, type MeetingDialogData } from "@/server/actions/meetings";
import { getMyPermissions } from "@/lib/rbac";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { MeetingSummary } from "../_components";
import { MeetingDetailClient } from "./_components/MeetingDetailClient";
import { DeleteMeetingButton } from "./_components/DeleteMeetingButton";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function MeetingDetailPage({ params }: Props) {
  const { id } = await params;
  const [meeting, perms] = await Promise.all([
    getMeetingById(id),
    getMyPermissions(),
  ]);

  if (!meeting) notFound();

  const canCreate = perms.includes("*") || perms.includes("meetings:create");
  const dialogData: MeetingDialogData = canCreate
    ? await getMeetingDialogData()
    : { positions: [], orgUnits: [], users: [] };

  return (
    <div className="space-y-6">
      <PageHeader
        title={meeting.title}
        breadcrumbs={[
          { label: "Нүүр", href: "/dashboard" },
          { label: "Хурлууд", href: "/meetings" },
          { label: meeting.title },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <DeleteMeetingButton meetingId={meeting.id} meetingTitle={meeting.title} />
            <PermissionGate permission="meetings:update">
              <Link
                href={`/meetings/${meeting.id}/edit`}
                className="rounded-md border border-border px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                Засах
              </Link>
            </PermissionGate>
          </div>
        }
      />

      {/* Meeting info card */}
      <div className="rounded-lg border border-border bg-card p-5">
        <div className="flex flex-wrap gap-6 text-sm">
          <InfoItem icon={<CalendarDays className="h-4 w-4" />} label="Огноо" value={meeting.meetingDate} />
          {meeting.meetingNo && (
            <InfoItem icon={<Hash className="h-4 w-4" />} label="Дугаар" value={meeting.meetingNo} />
          )}
          <InfoItem label="Зохион байгуулагч" value={meeting.creatorName ?? "—"} />
        </div>
        {meeting.note && (
          <div className="mt-4 flex gap-2 border-t border-border pt-4 text-sm text-muted-foreground">
            <FileText className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="whitespace-pre-wrap">{meeting.note}</p>
          </div>
        )}
      </div>

      {/* Summary */}
      <MeetingSummary meeting={meeting} />

      {/* Tasks section */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Үүрэг даалгаврууд</h2>
        <MeetingDetailClient meeting={meeting} dialogData={dialogData} />
      </div>
    </div>
  );
}

function InfoItem({ icon, label, value }: { icon?: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      {icon && <span className="text-muted-foreground">{icon}</span>}
      <span className="text-muted-foreground">{label}:</span>
      <span className="font-medium text-foreground">{value}</span>
    </div>
  );
}
