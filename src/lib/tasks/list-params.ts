import { z } from "zod";
import { TASK_PRIORITY, type TaskPriority, type TaskStatus } from "@/db/schema/tasks";

/**
 * RM-17 (D-40): /tasks lists are paged on the server. The list state lives in the URL
 * (`?tab=…&view=…&q=…&priority=…&overdue=1&page=N&period=…`); this module parses it.
 * Client-safe — shared by the page, the filter bar and the server actions.
 */

export const TASK_PAGE_SIZE = 50;

export const ACTIVE_TASK_STATUSES = ["new", "in_progress", "returned"] as const satisfies readonly TaskStatus[];
export const CLOSED_TASK_STATUSES = ["closed", "cancelled"] as const satisfies readonly TaskStatus[];

export const MY_TASK_VIEWS = ["active", "submitted", "closed", "cancelled"] as const;
export const ASSIGNED_TASK_VIEWS = ["active", "review", "closed"] as const;
export const UNIT_TASK_VIEWS = ["active", "review", "closed", "stats"] as const;
export const TASK_STATS_PERIODS = ["all", "last30", "thisMonth"] as const;

export type MyTaskView = (typeof MY_TASK_VIEWS)[number];
export type AssignedTaskView = (typeof ASSIGNED_TASK_VIEWS)[number];
export type UnitTaskView = (typeof UNIT_TASK_VIEWS)[number];
export type TaskStatsPeriod = (typeof TASK_STATS_PERIODS)[number];

export type TaskListFilter = {
  /** Trimmed title search; undefined = none. */
  q?: string;
  priority?: TaskPriority;
  /** Only overdue active tasks — meaningful in the "active" view only. */
  overdue: boolean;
  /** 1-based; the server clamps it to the last page. */
  page: number;
};

type RawParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const filterSchema = z.object({
  q: z.string().trim().max(200).optional().catch(undefined).transform((s) => s || undefined),
  priority: z.enum(TASK_PRIORITY).optional().catch(undefined),
  overdue: z.string().optional().catch(undefined).transform((s) => s === "1"),
  page: z.coerce.number().int().min(1).max(100_000).catch(1).default(1),
});

/** Parses the list state; anything invalid falls back to the default instead of erroring. */
export function parseTaskListParams<V extends string>(
  raw: RawParams,
  views: readonly V[],
): TaskListFilter & { view: V; period: TaskStatsPeriod } {
  const f = filterSchema.parse({
    q: first(raw.q),
    priority: first(raw.priority),
    overdue: first(raw.overdue),
    page: first(raw.page),
  });
  const viewRaw = first(raw.view);
  const view = (views as readonly string[]).includes(viewRaw ?? "") ? (viewRaw as V) : views[0];
  const periodRaw = first(raw.period);
  const period = (TASK_STATS_PERIODS as readonly string[]).includes(periodRaw ?? "")
    ? (periodRaw as TaskStatsPeriod)
    : "all";
  return { ...f, overdue: f.overdue && view === "active", view, period };
}

/** `%…%` ILIKE pattern with `\`, `%`, `_` escaped (Postgres' default LIKE escape is `\`). */
export function likeContains(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/** Last page for a total (at least 1) and the requested page clamped into range. */
export function clampPage(page: number, total: number): { page: number; totalPages: number } {
  const totalPages = Math.max(1, Math.ceil(total / TASK_PAGE_SIZE));
  return { page: Math.min(Math.max(1, page), totalPages), totalPages };
}

/**
 * Query string for a /tasks link: keeps the given state, drops defaults/empties.
 * `page` 1 and `view` = the tab's first view are omitted so URLs stay short.
 */
export function tasksHref(params: {
  tab?: string;
  view?: string;
  defaultView?: string;
  q?: string;
  priority?: string;
  overdue?: boolean;
  page?: number;
  period?: string;
}): string {
  const sp = new URLSearchParams();
  if (params.tab && params.tab !== "my") sp.set("tab", params.tab);
  if (params.view && params.view !== params.defaultView) sp.set("view", params.view);
  if (params.q) sp.set("q", params.q);
  if (params.priority) sp.set("priority", params.priority);
  if (params.overdue) sp.set("overdue", "1");
  if (params.period && params.period !== "all") sp.set("period", params.period);
  if (params.page && params.page > 1) sp.set("page", String(params.page));
  const qs = sp.toString();
  return qs ? `/tasks?${qs}` : "/tasks";
}
