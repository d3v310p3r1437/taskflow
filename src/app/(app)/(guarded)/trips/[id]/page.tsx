import { notFound } from "next/navigation";
import { z } from "zod";
import { Paperclip } from "lucide-react";
import { PageHeader } from "@/components/shared";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { getTripCore } from "@/lib/trips/core";
import { resolveTripScope } from "@/lib/trips/scope";
import { formatNumber } from "@/lib/utils/format";
import { TRIP_TRANSPORT_LABELS } from "@/db/schema/trips";
import { TripStatusBadge } from "../_components/TripStatusBadge";
import { TripActionsPanel } from "../_components/TripActionsPanel";

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-wrap break-words text-sm text-foreground">{children}</dd>
    </div>
  );
}

export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireSession();
  if (!z.string().uuid().safeParse(id).success) notFound();
  const orgId = await getSessionOrgId();
  const userId = session.user.id;
  const t = await getTripCore({ orgId, userId, scope: await resolveTripScope(userId, orgId) }, id);
  if (!t) notFound(); // also for a trip the viewer may not see

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={t.destination} description={t.startDate === t.endDate ? t.startDate : `${t.startDate} – ${t.endDate}`}
        breadcrumbs={[{ label: "Албан томилолт", href: "/trips" }, { label: t.destination }]}
        actions={<TripStatusBadge status={t.status} overdue={t.reportOverdue} />} />
      {t.reviewers && (
        <p role="status" data-testid="trip-reviewers" className={`rounded-md px-3 py-2 text-sm ${t.reviewers.length > 0 ? "bg-info-subtle text-info-emphasis" : "bg-warning-subtle text-warning-emphasis"}`}>
          {t.reviewers.length > 0
            ? `Хүсэлтийг батлах эрхтэй: ${t.reviewers.join(", ")}.`
            : "Энэ хүсэлтийг батлах эрхтэй хүн алга. Админ «Дүрүүд» хуудаснаас томилолт батлах эрх олгоно уу."}
        </p>
      )}
      {t.onLeave.length > 0 && (
        <p role="status" className="rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning-emphasis">
          Энэ хугацаанд чөлөөтэй: {t.onLeave.join(", ")}. Чөлөөний өдрүүд ирцэд чөлөө хэвээр тооцогдоно.
        </p>
      )}
      <dl className="grid gap-4 rounded-xl border border-border bg-card p-5 sm:grid-cols-2">
        <div className="sm:col-span-2"><Item label="Зорилго">{t.purpose}</Item></div>
        <Item label="Явах хүмүүс">{t.members.map((m) => m.name).join(", ")}</Item>
        <Item label="Унаа">{TRIP_TRANSPORT_LABELS[t.transport]}</Item>
        <Item label="Хүсэлт гаргасан">{t.requesterName} · {t.createdAt}</Item>
        {(t.costAmount !== null || t.costNote) && (
          <Item label="Зардал">{[t.costAmount !== null ? `${formatNumber(Number(t.costAmount))} ₮` : null, t.costNote].filter(Boolean).join(" — ")}</Item>
        )}
        {t.reviewedAt && <Item label={t.status === "rejected" ? "Татгалзсан" : "Баталсан"}>{[`${t.reviewerName ?? "—"} · ${t.reviewedAt}`, t.reviewNote].filter(Boolean).join("\n")}</Item>}
        {t.cancelledAt && <Item label="Цуцалсан">{[`${t.cancellerName ?? "—"} · ${t.cancelledAt}`, t.cancelReason].filter(Boolean).join("\n")}</Item>}
      </dl>
      {t.reportedAt && (
        <section aria-labelledby="trip-report-h" className="space-y-3 rounded-xl border border-border bg-card p-5" data-testid="trip-report">
          <h2 id="trip-report-h" className="font-medium">Тайлан</h2>
          <p className="text-xs text-muted-foreground">{t.reporterName ?? "—"} · {t.reportedAt}</p>
          <p className="whitespace-pre-wrap break-words text-sm">{t.reportText}</p>
          {t.attachments.length > 0 && (
            <ul className="space-y-1.5">
              {t.attachments.map((a) => (
                <li key={a.id}>
                  <a href={`/api/trips/attachments/${a.id}`} className="inline-flex max-w-full items-center gap-2 text-sm text-primary hover:underline">
                    <Paperclip className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{a.fileName}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <TripActionsPanel id={t.id} actions={t.actions} />
    </div>
  );
}
