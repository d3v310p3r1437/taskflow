import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getLetterFormData } from "@/server/actions/letters";
import { NewLetterForm } from "../_components/NewLetterForm";

export default async function NewLetterPage() {
  const { orgUsers, orgPositions, orgUnitsData } = await getLetterFormData();

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="flex items-center gap-3">
        <Link
          href="/letters"
          aria-label="Захидлын жагсаалт руу буцах"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-foreground">Захидал бичих</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">Шинэ албан захидал илгээх</p>
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-6">
        <NewLetterForm
          orgUsers={orgUsers}
          orgPositions={orgPositions}
          orgUnitsData={orgUnitsData}
        />
      </div>
    </div>
  );
}
