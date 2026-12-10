import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { TabNav } from "@/components/shared/tabs/TabNav";
import { requireSession, getMyPermissions, guard, requireAnyPermission } from "@/lib/rbac";
import { canAny, resolveTab, type TabDef } from "@/lib/navigation/tabs";
import { AnnouncementsFeedTab } from "../_components/AnnouncementsFeedTab";
import { ManageAnnouncementsTab } from "../_components/ManageAnnouncementsTab";

type Tab = "feed" | "manage";

/** PC-23: «Зарлал» + «Удирдах» (old /announcements/manage → ?tab=manage). */
export default async function AnnouncementsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await requireSession();
  const [perms, { tab: requested }] = await Promise.all([getMyPermissions(), searchParams]);
  const canManage = canAny(perms, ["announcement:manage", "announcement:manage:unit"]);
  const tabs: TabDef<Tab>[] = [
    { key: "feed", label: "Зарлал" },
    { key: "manage", label: "Удирдах", visible: canManage },
  ];
  const tab = resolveTab(requested, tabs, "feed") ?? "feed";
  if (tab === "manage") await guard(requireAnyPermission(["announcement:manage", "announcement:manage:unit"]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Зарлал"
        description="Байгууллагын мэдэгдэл, зарлалууд"
        actions={
          canManage ? (
            <Link
              href="/announcements/new"
              className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              <Plus className="h-4 w-4" />
              Зарлал үүсгэх
            </Link>
          ) : undefined
        }
      />
      <TabNav tabs={tabs} active={tab} pathname="/announcements" label="Зарлалын хэсгүүд" />
      {tab === "feed" ? <AnnouncementsFeedTab /> : <ManageAnnouncementsTab />}
    </div>
  );
}
