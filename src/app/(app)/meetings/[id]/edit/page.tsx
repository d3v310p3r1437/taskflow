import { notFound } from "next/navigation";
import { getMeetingById } from "@/server/actions/meetings";
import { PageHeader } from "@/components/shared";
import { MeetingForm } from "../../_components";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EditMeetingPage({ params }: Props) {
  const { id } = await params;
  const meeting = await getMeetingById(id);
  if (!meeting) notFound();

  return (
    <>
      <PageHeader
        title="Хурал засах"
        breadcrumbs={[
          { label: "Нүүр", href: "/dashboard" },
          { label: "Хурлууд", href: "/meetings" },
          { label: meeting.title, href: `/meetings/${meeting.id}` },
          { label: "Засах" },
        ]}
      />
      <MeetingForm
        meeting={{
          id:          meeting.id,
          title:       meeting.title,
          meetingDate: meeting.meetingDate,
          meetingNo:   meeting.meetingNo,
          note:        meeting.note,
        }}
      />
    </>
  );
}
