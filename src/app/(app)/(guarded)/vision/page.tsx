import { guard } from "@/lib/rbac";
import { getVision } from "@/server/actions/daily-briefing";
import { PageHeader } from "@/components/shared";
import { VisionForm } from "./_components/VisionForm";

export default async function VisionPage() {
  const vision = await guard(getVision());

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Алсын харааны тохиргоо"
        description="Байгууллагын алсын харааны агуулга болон эрхэм зорилгыг оруул. Ажилтнууд нэвтрэх бүрт унших болно."
      />
      <VisionForm initial={vision} />
    </div>
  );
}
