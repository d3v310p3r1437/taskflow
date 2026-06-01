import { PageHeader } from "@/components/shared";
import { MeetingForm } from "../_components";

export default function NewMeetingPage() {
  return (
    <>
      <PageHeader
        title="Шинэ хурал"
        breadcrumbs={[
          { label: "Нүүр", href: "/dashboard" },
          { label: "Хурлууд", href: "/meetings" },
          { label: "Шинэ хурал" },
        ]}
      />
      <MeetingForm />
    </>
  );
}
