/**
 * D-46 (8b.4): register the files already in private/uploads in the `uploads` table.
 *
 *   npx tsx scripts/backfill-uploads.ts                     dry run (report only) — dev
 *   ALLOW_PROD_READONLY=1 npx tsx scripts/backfill-uploads.ts   dry run on production (read-only)
 *   npx tsx scripts/backfill-uploads.ts --apply [--org <uuid>]  write rows (refuses production
 *                                                             unless ALLOW_PROD_WRITE=1)
 *   --listing <file>   production: the files live in the docker volume, not on the host —
 *                      read "key|size|mtimeEpoch" lines instead of walking private/uploads:
 *     docker run --rm -v taskflow_taskflow_uploads:/u:ro postgres:16 find /u -type f -printf "%P|%s|%T@\n" > uploads-listing.txt
 * The dry run also works before phase8b-uploads.sql (no uploads table yet → nothing registered).
 *
 * For each stored file under a tracked folder (see parseUploadKey) without a registry row:
 * - referenced by a record (findUploadReferences) → row attached to that record;
 * - not referenced → row with entity_type 'legacy' (kept, never swept; admin-only once D-46 serving
 *   restriction is on). The uploader is unknown → the organization's earliest active user holding
 *   the org-admin role (else its earliest user).
 * Also reports database URLs whose file is missing on disk. Owner connection (bypasses RLS).
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { parseUploadKey, type ParsedUploadKey } from "../src/lib/storage/upload-key";
import { UPLOAD_REFERENCE_SOURCES, findUploadReferences } from "../src/lib/storage/upload-references";

const args = process.argv.slice(2);
const apply = args.includes("--apply");
const onlyOrg = args.includes("--org") ? args[args.indexOf("--org") + 1] : null;
const listingFile = args.includes("--listing") ? args[args.indexOf("--listing") + 1] : null;

const url = new URL(process.env.DATABASE_URL!);
const isProd = (url.port || "5432") === "5432" || url.pathname === "/taskflow";
if (isProd && !apply && process.env.ALLOW_PROD_READONLY !== "1") {
  console.error("refusing: production DB (dry run needs ALLOW_PROD_READONLY=1)");
  process.exit(1);
}
if (isProd && apply && process.env.ALLOW_PROD_WRITE !== "1") {
  console.error("refusing: production DB (--apply needs ALLOW_PROD_WRITE=1, after reviewing the dry run)");
  process.exit(1);
}

const ROOT = path.join(process.cwd(), "private", "uploads");
const MIME: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp",
  pdf: "application/pdf", mp4: "video/mp4", webm: "video/webm",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain", csv: "text/csv", zip: "application/zip",
};

type DiskFile = { size: number; mtime: Date };

/** key → size/mtime, from the volume listing or by walking private/uploads. */
function diskFiles(): Map<string, DiskFile> {
  const out = new Map<string, DiskFile>();
  if (listingFile) {
    for (const line of fs.readFileSync(listingFile, "utf8").split("\n")) {
      const [key, size, mtime] = line.trim().split("|");
      if (key && size) out.set(key.replace(/^\.\//, ""), { size: Number(size), mtime: new Date(Number(mtime) * 1000) });
    }
    return out;
  }
  for (const k of walk(ROOT)) {
    const st = fs.statSync(path.join(ROOT, k));
    out.set(k, { size: st.size, mtime: st.mtime });
  }
  return out;
}

function walk(dir: string, rel = ""): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...walk(path.join(dir, e.name), r));
    else if (e.isFile()) out.push(r);
  }
  return out;
}

async function main() {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
  const db = drizzle(sql);
  try {
    const disk = diskFiles();
    const all = [...disk.keys()];
    const tracked = all.map((k) => parseUploadKey(k)).filter((p): p is ParsedUploadKey => !!p);
    const hasTable = (await sql`select to_regclass('public.uploads') is not null as ok`)[0].ok as boolean;
    if (apply && !hasTable) throw new Error("uploads table missing — apply phase8b-uploads.sql first");
    const existing = new Set(hasTable ? (await sql`select storage_key from uploads`).map((r) => r.storage_key as string) : []);
    if (!hasTable) console.log("(uploads table not created yet — counting everything as unregistered)");
    const orgIds = new Set((await sql`select id::text as id from organizations`).map((r) => r.id as string));

    const byOrg = new Map<string, ParsedUploadKey[]>();
    let unknownOrg = 0;
    for (const p of tracked) {
      if (existing.has(p.key)) continue;
      if (onlyOrg && p.orgId !== onlyOrg.toLowerCase()) continue;
      if (!orgIds.has(p.orgId)) { unknownOrg++; continue; }
      byOrg.set(p.orgId, [...(byOrg.get(p.orgId) ?? []), p]);
    }

    console.log(`files on disk: ${all.length}, tracked folders: ${tracked.length}, already registered: ${existing.size}`);
    console.log(`untracked paths (avatars/legacy without org): ${all.length - tracked.length}, unknown org: ${unknownOrg}`);

    let totalRef = 0, totalLegacy = 0;
    for (const [orgId, files] of byOrg) {
      const refs = new Map<string, { type: string; id: string }>();
      for (let i = 0; i < files.length; i += 200) {
        const part = await findUploadReferences(db, orgId, files.slice(i, i + 200).map((f) => f.key));
        for (const [k, v] of part) refs.set(k, v);
      }
      const legacy = files.length - refs.size;
      totalRef += refs.size; totalLegacy += legacy;
      const byModule: Record<string, number> = {};
      for (const f of files) byModule[f.module] = (byModule[f.module] ?? 0) + 1;
      console.log(`org ${orgId}: ${files.length} to register — referenced ${refs.size}, legacy ${legacy}`, byModule);

      if (!apply) continue;
      const [owner] = await sql`
        select u.id from users u
        where u.organization_id = ${orgId}
        order by (exists (select 1 from user_roles ur join roles r on r.id = ur.role_id
                          where ur.user_id = u.id and r.name = 'org-admin')) desc,
                 u.is_active desc, u.created_at
        limit 1`;
      if (!owner) { console.log(`  skipped: org has no users`); continue; }
      for (const f of files) {
        const ref = refs.get(f.key);
        const stat = disk.get(f.key)!;
        const ext = f.key.split(".").pop()!.toLowerCase();
        await sql`
          insert into uploads (organization_id, uploader_id, module, storage_key, entity_type, entity_id,
                               mime_type, size_bytes, created_at, attached_at)
          values (${orgId}, ${owner.id}, ${f.module}, ${f.key}, ${ref ? ref.type : "legacy"}, ${ref ? ref.id : null},
                  ${MIME[ext] ?? "application/octet-stream"}, ${stat.size}, ${stat.mtime.toISOString()}, ${ref ? new Date().toISOString() : null})
          on conflict (storage_key) do nothing`;
      }
      console.log(`  written`);
    }

    // URLs in the database whose file is gone (informational)
    let missing = 0;
    const onDisk = new Set(all);
    for (const src of UPLOAD_REFERENCE_SOURCES) {
      if ("html" in src && src.html) continue;
      const rows = await sql.unsafe(`select id::text as id, "${src.column}" as v from "${src.table}" where "${src.column}" like '/uploads/%'`);
      for (const r of rows) {
        if (onDisk.has(String(r.v).slice("/uploads/".length))) continue;
        missing++;
        // A5: name the record so it can be repaired (path = org/module/file — no personal data)
        console.log(`  missing on disk: ${src.table}.${src.column} id=${r.id} → ${r.v}`);
      }
    }
    console.log(`\nsummary: referenced ${totalRef}, legacy ${totalLegacy}, DB URLs missing on disk ${missing}${apply ? "" : "  (dry run — nothing written)"}`);
  } finally {
    await sql.end();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
