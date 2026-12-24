/**
 * D-46 (8b.4): where an upload URL can be stored, and a lookup of the records referring to given
 * files. No database import — callers pass the client (withOrg tx in the app, owner client in scripts).
 */
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

export type UploadEntity = { type: string; id: string };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPgClient = Pick<PgDatabase<PgQueryResultHKT, any>, "execute">;

/**
 * Where an upload URL can be stored. `html` columns embed links in rich text. task_actions has no
 * organization_id → filtered through tasks.
 */
export const UPLOAD_REFERENCE_SOURCES = [
  { table: "message_attachments", column: "file_url", entity: "chat_message", id: "message_id" },
  { table: "letter_attachments", column: "file_url", entity: "letter", id: "letter_id" },
  { table: "letters", column: "body", entity: "letter", id: "id", html: true },
  { table: "letter_replies", column: "body", entity: "letter_reply", id: "id", html: true },
  { table: "safety_briefings", column: "content", entity: "briefing", id: "id", html: true },
  { table: "org_vision", column: "vision_content", entity: "org_vision", id: "id", html: true },
  { table: "org_vision", column: "mission_content", entity: "org_vision", id: "id", html: true },
  { table: "announcements", column: "attachment_url", entity: "announcement", id: "id" },
  { table: "announcements", column: "content", entity: "announcement", id: "id", html: true },
  { table: "feed_post_media", column: "file_url", entity: "feed_post", id: "post_id" },
  { table: "feed_posts", column: "content", entity: "feed_post", id: "id", html: true },
  { table: "tasks", column: "attachment_url", entity: "task", id: "id" },
  { table: "tasks", column: "description", entity: "task", id: "id", html: true },
  { table: "task_actions", column: "attachment_url", entity: "task", id: "task_id",
  },
  { table: "service_request_attachments", column: "file_url", entity: "service_request", id: "request_id" },
  { table: "service_requests", column: "body", entity: "service_request", id: "id", html: true },
  { table: "service_requests", column: "completion_note", entity: "service_request", id: "id", html: true },
  { table: "business_trip_attachments", column: "file_url", entity: "business_trip", id: "trip_id" },
  { table: "petition_attachments", column: "file_url", entity: "petition", id: "petition_id" },
  { table: "hse_photos", column: "file_url", entity: "hse_report", id: "report_id" },
  { table: "policy_versions", column: "file_url", entity: "policy_version", id: "id" },
  { table: "quiz_questions", column: "image_url", entity: "quiz_question", id: "id" },
  { table: "quiz_answers", column: "image_url", entity: "quiz_question", id: "question_id" },
  { table: "repository_files", column: "file_url", entity: "repository_file", id: "id" },
  { table: "employee_profiles", column: "photo_url", entity: "employee_profile", id: "id" },
  { table: "employee_education", column: "diploma_file_url", entity: "employee_profile", id: "employee_id" },
  { table: "employee_trainings", column: "certificate_file_url", entity: "employee_profile", id: "employee_id" },
  { table: "employee_awards", column: "award_file_url", entity: "employee_profile", id: "employee_id" },
  { table: "employment_history", column: "order_file_url", entity: "employee_profile", id: "employee_id" },
  { table: "employee_appointments", column: "order_file_url", entity: "employee_profile", id: "employee_id" },
  { table: "employee_leaves", column: "order_file_url", entity: "employee_profile", id: "profile_id" },
] as const satisfies ReadonlyArray<{
  table: string; column: string; entity: string; id: string; html?: boolean;
}>;

/**
 * For each key (path under private/uploads) the first record referring to it, if any.
 * `client` must see the org's rows: a `withOrg(orgId)` transaction, or the owner client in scripts.
 */
export async function findUploadReferences(
  client: AnyPgClient,
  orgId: string,
  keys: string[],
): Promise<Map<string, UploadEntity>> {
  const found = new Map<string, UploadEntity>();
  if (keys.length === 0) return found;
  const urls = keys.map((k) => `/uploads/${k}`);
  for (const src of UPLOAD_REFERENCE_SOURCES) {
    const pending = urls.filter((u) => !found.has(u.slice("/uploads/".length)));
    if (pending.length === 0) break;
    const html = "html" in src && src.html;
    const col = sql.identifier(src.column);
    const arr = sql`ARRAY[${sql.join(pending.map((u) => sql`${u}`), sql`, `)}]::text[]`;
    const orgFilter = src.table === "task_actions"
      ? sql`exists (select 1 from tasks tt where tt.id = t.task_id and tt.organization_id = ${orgId})`
      : sql`t.organization_id = ${orgId}`;
    const match = html
      ? sql`exists (select 1 from unnest(${arr}) u where strpos(t.${col}, u) > 0)`
      : sql`t.${col} = any(${arr})`;
    const rows = (await client.execute(sql`
      select t.${sql.identifier(src.id)}::text as id, t.${col} as v
      from ${sql.identifier(src.table)} t where ${orgFilter} and ${match}`)) as unknown as Array<{ id: string; v: string }>;
    for (const r of rows) {
      for (const u of pending) {
        const key = u.slice("/uploads/".length);
        if (!found.has(key) && (r.v === u || (html && r.v.includes(u)))) found.set(key, { type: src.entity, id: r.id });
      }
    }
  }
  return found;
}

