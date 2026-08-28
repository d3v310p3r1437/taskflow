import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { requirePermission } from "@/lib/rbac";
import { getCrosswordTargetOptions } from "@/server/actions/crossword";
import { CrosswordForm } from "./_components/CrosswordForm";

export const metadata = { title: "Шинэ тор үүсгэх" };

export default async function NewCrosswordPage() {
  try {
    await requirePermission("crossword:manage");
  } catch {
    redirect("/forbidden");
  }

  const optionsRes = await getCrosswordTargetOptions();
  const options = optionsRes.ok ? optionsRes.data : { units: [], positions: [], users: [] };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Шинэ тор үүсгэх"
        description="Гарчиг, тор хэмжээ өгнө үү — асуултыг сангаас автоматаар сонгоно."
        breadcrumbs={[
          { label: "Тор удирдах", href: "/crossword/manage" },
          { label: "Шинэ тор" },
        ]}
      />
      <CrosswordForm units={options.units} positions={options.positions} users={options.users} />
    </div>
  );
}
