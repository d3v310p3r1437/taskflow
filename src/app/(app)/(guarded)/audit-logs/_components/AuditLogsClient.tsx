"use client";

import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { useCallback, useTransition, useState } from "react";
import { Download, Search, ScrollText, X, ChevronRight } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { DataCardField } from "@/components/shared";
import { AuditLogRow } from "@/server/actions/audit";
import { getAuditLabel, getTargetTypeLabel } from "@/lib/audit-labels";
import { formatDateTime } from "@/lib/utils/format";

interface Props {
  rows:    AuditLogRow[];
  total:   number;
  page:    number;
  limit:   number;
  actors:  { id: string; name: string }[];
  actions: string[];
  currentFilters: {
    action?:  string;
    actorId?: string;
    result?:  string;
    search?:  string;
    from?:    string;
    to?:      string;
  };
}

// Үр дүнгийн badge — хүснэгт ба картад ижил.
function renderResultBadge(row: AuditLogRow) {
  return (
    <StatusBadge
      variant={row.result === "success" ? "success" : "danger"}
      label={row.result === "success" ? "Амжилттай" : "Амжилтгүй"}
    />
  );
}

function renderMetadataValue(val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "boolean") return val ? "тийм" : "үгүй";
  if (typeof val === "string" || typeof val === "number") return String(val);
  return JSON.stringify(val, null, 2);
}

const METADATA_KEY_LABELS: Record<string, string> = {
  entryCount:    "Бичлэгийн тоо",
  year:          "Жил",
  month:         "Сар",
  scheduleId:    "Хуваарийн ID",
  shiftTypeId:   "Ээлжийн ID",
  profileId:     "Профайлын ID",
  count:         "Тоо",
  oldStatus:     "Өмнөх статус",
  newStatus:     "Шинэ статус",
  score:         "Оноо",
  reason:        "Шалтгаан",
  note:          "Тэмдэглэл",
  hasNote:       "Тэмдэглэлтэй эсэх",
  hasReason:     "Шалтгаантай эсэх",
  days:          "Өдрийн тоо",
  leaveType:     "Амралтын төрөл",
  targetCount:   "Хамрагдсан тоо",
};

function DetailModal({ row, onClose }: { row: AuditLogRow; onClose: () => void }) {
  const metaEntries = row.metadata ? Object.entries(row.metadata) : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-overlay" />
      <div
        className="relative z-10 w-full max-w-lg rounded-xl border border-border bg-card shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-border px-5 py-4">
          <div>
            <p className="font-semibold text-foreground">{getAuditLabel(row.action)}</p>
            <p className="mt-0.5 font-mono text-xs text-muted-foreground">{row.action}</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="divide-y divide-border px-5 py-2 max-h-[70vh] overflow-y-auto">
          <DetailRow label="Огноо / Цаг" value={formatDateTime(row.createdAt)} />
          <DetailRow label="Үйлдэл хийсэн" value={row.actorName ?? "—"} sub={row.actorUserId ?? undefined} />
          <DetailRow
            label="Объект"
            value={row.targetLabel ?? row.targetId ?? "—"}
            sub={row.targetType ? getTargetTypeLabel(row.targetType) : undefined}
          />
          {row.targetId && (
            <DetailRow label="Объектын ID" value={row.targetId} mono />
          )}
          {row.summary && (
            <DetailRow label="Дүгнэлт" value={row.summary} />
          )}
          <div className="flex items-center gap-3 py-3">
            <span className="w-32 shrink-0 text-xs font-medium text-muted-foreground">Үр дүн</span>
            <StatusBadge
              variant={row.result === "success" ? "success" : "danger"}
              label={row.result === "success" ? "Амжилттай" : "Амжилтгүй"}
            />
          </div>
          <DetailRow label="IP хаяг" value={row.ipAddress ?? "—"} mono />

          {/* Metadata */}
          {metaEntries.length > 0 && (
            <div className="py-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Дэлгэрэнгүй мэдээлэл
              </p>
              <div className="rounded-lg border border-border bg-muted/30 divide-y divide-border">
                {metaEntries.map(([k, v]) => (
                  <div key={k} className="flex items-start gap-3 px-3 py-2">
                    <span className="w-36 shrink-0 text-xs text-muted-foreground">
                      {METADATA_KEY_LABELS[k] ?? k}
                    </span>
                    <span className="break-all font-mono text-xs text-foreground">
                      {renderMetadataValue(v)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DetailRow({
  label,
  value,
  sub,
  mono,
}: {
  label: string;
  value: string;
  sub?: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start gap-3 py-3">
      <span className="w-32 shrink-0 text-xs font-medium text-muted-foreground">{label}</span>
      <div className="min-w-0">
        <span className={`text-sm text-foreground break-words ${mono ? "font-mono text-xs" : ""}`}>
          {value}
        </span>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </div>
    </div>
  );
}

export function AuditLogsClient({ rows, total, page, limit, actors, actions, currentFilters }: Props) {
  const router     = useRouter();
  const pathname   = usePathname();
  const sp         = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<AuditLogRow | null>(null);

  const totalPages = Math.ceil(total / limit);

  const buildUrl = useCallback(
    (overrides: Record<string, string | undefined>) => {
      const params = new URLSearchParams(sp.toString());
      for (const [k, v] of Object.entries(overrides)) {
        if (v) {
          params.set(k, v);
        } else {
          params.delete(k);
        }
      }
      params.delete("page");
      return `${pathname}?${params.toString()}`;
    },
    [pathname, sp],
  );

  const navigate = (overrides: Record<string, string | undefined>) =>
    startTransition(() => router.push(buildUrl(overrides)));

  const setPage = (p: number) =>
    startTransition(() => {
      const params = new URLSearchParams(sp.toString());
      params.set("page", String(p));
      router.push(`${pathname}?${params.toString()}`);
    });

  const exportUrl = () => {
    const params = new URLSearchParams();
    if (currentFilters.action)  params.set("action", currentFilters.action);
    if (currentFilters.actorId) params.set("actorId", currentFilters.actorId);
    if (currentFilters.result)  params.set("result", currentFilters.result);
    if (currentFilters.search)  params.set("search", currentFilters.search);
    if (currentFilters.from)    params.set("from", currentFilters.from);
    if (currentFilters.to)      params.set("to", currentFilters.to);
    return `/api/audit-logs/export?${params.toString()}`;
  };

  return (
    <>
      {selected && (
        <DetailModal row={selected} onClose={() => setSelected(null)} />
      )}

      <div className="space-y-4">
        {/* Filter bar */}
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-end gap-3">
            {/* Text search */}
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground pointer-events-none" />
              <input
                type="text"
                placeholder="Нэр, дүгнэлт хайх..."
                defaultValue={currentFilters.search ?? ""}
                className="h-9 w-full rounded-md border border-border bg-background pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                onKeyDown={(e) => {
                  if (e.key === "Enter") navigate({ search: e.currentTarget.value || undefined });
                }}
              />
            </div>

            {/* Actor */}
            <select
              aria-label="Хэрэглэгчээр шүүх"
              value={currentFilters.actorId ?? ""}
              onChange={(e) => navigate({ actorId: e.target.value || undefined })}
              className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">Бүх хэрэглэгч</option>
              {actors.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>

            {/* Action */}
            <select
              aria-label="Үйлдлээр шүүх"
              value={currentFilters.action ?? ""}
              onChange={(e) => navigate({ action: e.target.value || undefined })}
              className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">Бүх үйлдэл</option>
              {actions.map((a) => (
                <option key={a} value={a}>{getAuditLabel(a)}</option>
              ))}
            </select>

            {/* Result */}
            <select
              aria-label="Үр дүнгээр шүүх"
              value={currentFilters.result ?? ""}
              onChange={(e) => navigate({ result: e.target.value || undefined })}
              className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="">Бүх үр дүн</option>
              <option value="success">Амжилттай</option>
              <option value="failure">Амжилтгүй</option>
            </select>

            {/* Date from */}
            <input
              aria-label="Эхлэх огноо"
              type="date"
              value={currentFilters.from ?? ""}
              onChange={(e) => navigate({ from: e.target.value || undefined })}
              className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />

            {/* Date to */}
            <input
              aria-label="Дуусах огноо"
              type="date"
              value={currentFilters.to ?? ""}
              onChange={(e) => navigate({ to: e.target.value || undefined })}
              className="h-9 rounded-md border border-border bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />

            {/* Export */}
            <a
              href={exportUrl()}
              download
              className="inline-flex h-9 items-center gap-2 rounded-md border border-border bg-background px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              Excel
            </a>
          </div>
        </div>

        {/* Table */}
        {rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-16 text-center">
            <ScrollText className="mb-3 h-10 w-10 text-muted-foreground/40" />
            <p className="text-sm font-medium text-muted-foreground">Үйлдлийн лог байхгүй байна</p>
            <p className="mt-1 text-xs text-muted-foreground">Шүүлтүүрийн утгыг өөрчлөөд дахин харна уу</p>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            {/* Mobile: карт (<md) */}
            <div className={`md:hidden divide-y divide-border ${pending ? "opacity-60" : ""}`}>
              {rows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => setSelected(row)}
                  className="block w-full p-4 text-left transition-colors hover:bg-muted/20"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">{getAuditLabel(row.action)}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">{row.action}</p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/40" />
                  </div>
                  <div className="mt-2 border-t border-border pt-1">
                    <DataCardField label="Огноо / Цаг">{formatDateTime(row.createdAt)}</DataCardField>
                    <DataCardField label="Хэн">{row.actorName ?? "—"}</DataCardField>
                    <DataCardField label="Объект">{row.targetLabel ?? getTargetTypeLabel(row.targetType)}</DataCardField>
                    {row.summary && <DataCardField label="Дүгнэлт">{row.summary}</DataCardField>}
                    <DataCardField label="Үр дүн">{renderResultBadge(row)}</DataCardField>
                  </div>
                </button>
              ))}
            </div>

            {/* Хүснэгт (md-с дээш) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30">
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Огноо / Цаг</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Хэн</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Үйлдэл</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Объект</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider">Дүгнэлт</th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap">Үр дүн</th>
                    <th className="w-8 px-2 py-3"></th>
                  </tr>
                </thead>
                <tbody className={pending ? "opacity-60" : ""}>
                  {rows.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => setSelected(row)}
                      className="border-b border-border last:border-0 hover:bg-muted/20 transition-colors cursor-pointer group"
                    >
                      <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                        {formatDateTime(row.createdAt)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="font-medium text-foreground">{row.actorName ?? "—"}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className="text-foreground">{getAuditLabel(row.action)}</span>
                        <span className="ml-1.5 text-xs text-muted-foreground">{row.action}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="text-xs text-muted-foreground">{getTargetTypeLabel(row.targetType)}</span>
                          {row.targetLabel && (
                            <span className="text-foreground text-xs font-medium">{row.targetLabel}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-xs">
                        <span className="text-xs text-muted-foreground line-clamp-2">{row.summary ?? "—"}</span>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {renderResultBadge(row)}
                      </td>
                      <td className="px-2 py-3">
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/40 group-hover:text-muted-foreground transition-colors" />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-border px-4 py-3">
                <p className="text-xs text-muted-foreground">
                  Нийт <span className="font-semibold text-foreground">{total}</span> бүртгэл
                  {" · "}
                  <span className="font-semibold text-foreground">{page}</span> / {totalPages} хуудас
                </p>
                <div className="flex items-center gap-1">
                  <button
                    disabled={page <= 1}
                    onClick={(e) => { e.stopPropagation(); setPage(page - 1); }}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-3 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40 transition-colors"
                  >
                    Өмнөх
                  </button>
                  {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                    const start = Math.max(1, Math.min(page - 2, totalPages - 4));
                    const p = start + i;
                    if (p > totalPages) return null;
                    return (
                      <button
                        key={p}
                        onClick={(e) => { e.stopPropagation(); setPage(p); }}
                        className={`inline-flex h-8 w-8 items-center justify-center rounded-md border text-xs font-medium transition-colors ${
                          p === page
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                        }`}
                      >
                        {p}
                      </button>
                    );
                  })}
                  <button
                    disabled={page >= totalPages}
                    onClick={(e) => { e.stopPropagation(); setPage(page + 1); }}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-3 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40 transition-colors"
                  >
                    Дараах
                  </button>
                </div>
              </div>
            )}

            {totalPages <= 1 && total > 0 && (
              <div className="border-t border-border px-4 py-3">
                <p className="text-xs text-muted-foreground">
                  Нийт <span className="font-semibold text-foreground">{total}</span> бүртгэл
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
