import Link from "next/link";
import { getMeetings } from "@/server/actions/meetings";
import { PageHeader } from "@/components/shared";
import { PermissionGate } from "@/components/providers/permissions-provider";
import { MeetingsTable } from "./_components";

export default async function MeetingsPage() {
  const data = await getMeetings();

  return (
    <>
      <PageHeader
        title="Хурлууд"
        description="Хурал дээр гарсан үүрэг даалгаврын бүртгэл"
        breadcrumbs={[{ label: "Нүүр", href: "/dashboard" }, { label: "Хурлууд" }]}
        actions={
          <PermissionGate permission="meetings:create">
            <Link
              href="/meetings/new"
              className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
            >
              + Хурал нэмэх
            </Link>
          </PermissionGate>
        }
      />
      <MeetingsTable data={data} />
    </>
  );
}
