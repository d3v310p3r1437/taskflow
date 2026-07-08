import { redirect } from "next/navigation";
import { PageHeader } from "@/components/shared";
import { requirePermission } from "@/lib/rbac";
import { getAuditLogs, getAuditFilterOptions } from "@/server/actions/audit";
import { AuditLogsClient } from "./_components/AuditLogsClient";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function AuditLogsPage({ searchParams }: Props) {
  const sp = await searchParams;

  const session = await requirePermission("audit:read").catch(() => null);
  if (!session) redirect("/forbidden");

  const getString = (key: string) => {
    const v = sp[key];
    return typeof v === "string" ? v : undefined;
  };
  const page   = Math.max(1, parseInt(getString("page") ?? "1", 10));
  const limit  = 50;
  const offset = (page - 1) * limit;

  const params = {
    action:  getString("action"),
    actorId: getString("actorId"),
    result:  getString("result"),
    search:  getString("search"),
    from:    getString("from"),
    to:      getString("to"),
    limit,
    offset,
  };

  const [{ rows, total }, filterOptions] = await Promise.all([
    getAuditLogs(params),
    getAuditFilterOptions(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Үйлдлийн лог"
        description="Системд хийгдсэн бүх үйлдлийн бүртгэл"
      />
      <AuditLogsClient
        rows={rows}
        total={total}
        page={page}
        limit={limit}
        actors={filterOptions.actors}
        actions={filterOptions.actions}
        currentFilters={{
          action:  params.action,
          actorId: params.actorId,
          result:  params.result,
          search:  params.search,
          from:    params.from,
          to:      params.to,
        }}
      />
    </div>
  );
}
