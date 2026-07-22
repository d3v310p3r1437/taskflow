import { redirect } from "next/navigation";
import { getMyPermissions } from "@/lib/rbac";
import { getBadgeDefinitions, getOrgUsersForBadge } from "@/server/actions/badges";
import { BadgesClient } from "./_components/BadgesClient";

export default async function BadgesSettingsPage() {
  const perms = await getMyPermissions();
  if (!perms.includes("*") && !perms.includes("badge:manage")) {
    redirect("/forbidden");
  }

  const [defsRes, usersRes] = await Promise.all([
    getBadgeDefinitions(),
    getOrgUsersForBadge(),
  ]);
  const badges = defsRes.ok ? defsRes.data : [];
  const users = usersRes.ok ? usersRes.data : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-foreground">Цол</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ажилтны амжилтын цол, түвшний нэр, өнгө, босгыг тохируулна. Босго өөрчилсний
          дараа &laquo;Дахин тооцох&raquo; товчийг дарна уу.
        </p>
      </div>
      <BadgesClient initialBadges={badges} users={users} />
    </div>
  );
}
