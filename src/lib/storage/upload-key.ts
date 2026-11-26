/**
 * D-46 (8b.4): pure helpers for the uploads registry — which module/org a stored file belongs to,
 * and which upload URLs a text (rich-text HTML, a URL column) refers to.
 */
import { UPLOAD_URL_PREFIX, UUID_RE, storageKeyFromUrl } from "./paths";
import { UPLOAD_MODULES, type UploadModule } from "@/db/schema/uploads";

/** Folder name on disk → registry module (the announcement module stores under "announcements"). */
const PREFIX_FIRST: ReadonlySet<string> = new Set(
  UPLOAD_MODULES.filter((m) => m !== "hr-docs" && m !== "employee-photos"),
);
const ORG_FIRST: ReadonlySet<string> = new Set(["hr-docs", "employee-photos"]);

export type ParsedUploadKey = { key: string; module: UploadModule; orgId: string };

/**
 * "<module>/<orgId>/…" or "<orgId>/(hr-docs|employee-photos)/…" → module + org (lower-case uuid).
 * Anything else (public avatars/logos, legacy paths without an org) → null: not tracked.
 */
export function parseUploadKey(key: string | null | undefined): ParsedUploadKey | null {
  if (!key) return null;
  const segs = key.split("/");
  if (segs.length < 3 || segs.some((s) => s === "" || s === "." || s === "..")) return null;
  const [a, b] = segs as [string, string];
  if (PREFIX_FIRST.has(a) && UUID_RE.test(b)) return { key, module: a as UploadModule, orgId: b.toLowerCase() };
  if (UUID_RE.test(a) && ORG_FIRST.has(b)) return { key, module: b as UploadModule, orgId: a.toLowerCase() };
  return null;
}

/** "/uploads/<key>" → parsed key, or null (external / untracked / unsafe). */
export function parseUploadUrl(url: string | null | undefined): ParsedUploadKey | null {
  return parseUploadKey(storageKeyFromUrl(url));
}

const URL_IN_TEXT = new RegExp(`${UPLOAD_URL_PREFIX.replace(/\//g, "\\/")}[A-Za-z0-9._/-]+`, "g");

/** Every tracked upload URL mentioned in a text (HTML src/href, plain URL), de-duplicated. */
export function uploadUrlsInText(text: string | null | undefined): string[] {
  if (!text) return [];
  const out = new Set<string>();
  for (const m of text.matchAll(URL_IN_TEXT)) {
    const url = m[0].replace(/[.)]+$/, ""); // trailing punctuation of a sentence
    if (parseUploadUrl(url)) out.add(url);
  }
  return [...out];
}
