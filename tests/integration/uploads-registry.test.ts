/**
 * D-46 (8b.4): uploads registry against the dev/CI database (npm run test:db).
 * - registerUpload writes an RLS-scoped row; mayDeleteUnattached = uploader + unattached only;
 * - the orphan sweep (>7 days) deletes an old unreferenced file (row + disk) and only marks a referenced one
 *   attached (reference = employee_profiles.photo_url, restored afterwards).
 */
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forgetUpload, mayDeleteUnattached, registerUpload } from "@/lib/storage/registry";
import { sweepOrphanUploads } from "@/server/jobs/uploads-orphans";

const ownerUrl = process.env.DATABASE_URL!;
{
  const u = new URL(ownerUrl);
  if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") throw new Error("refusing: production DB");
}
const owner = postgres(ownerUrl, { max: 1, onnotice: () => {} });
const ROOT = path.join(process.cwd(), "private", "uploads");

let orgId = "";
let userId = "";
let otherUserId = "";
let profile: { id: string; photo_url: string | null } | null = null;
const created: string[] = []; // storage keys

function writeFile(key: string): void {
  const full = path.join(ROOT, key);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, "x");
  created.push(key);
}

beforeAll(async () => {
  const [p] = await owner`
    select p.id, p.photo_url, p.organization_id as org, p.user_id as uid from employee_profiles p
    join users u on u.id = p.user_id order by p.created_at limit 1`;
  expect(p, "seeded employee profile").toBeDefined();
  orgId = p.org; userId = p.uid; profile = { id: p.id, photo_url: p.photo_url };
  const [o] = await owner`select id from users where organization_id = ${orgId} and id <> ${userId} limit 1`;
  otherUserId = o?.id ?? userId;
});

afterAll(async () => {
  if (profile) await owner`update employee_profiles set photo_url = ${profile.photo_url} where id = ${profile.id}`;
  for (const k of created) {
    await owner`delete from uploads where storage_key = ${k}`;
    fs.rmSync(path.join(ROOT, k), { force: true });
  }
  await owner.end();
});

describe("uploads registry", () => {
  it("registers, and only the uploader may delete while unattached", async () => {
    const key = `chat/${orgId}/${randomUUID()}.txt`;
    writeFile(key);
    await registerUpload({ url: `/uploads/${key}`, uploaderId: userId, fileName: "a.txt", mimeType: "text/plain", sizeBytes: 1 });
    const [row] = await owner`select organization_id, uploader_id, module, entity_type from uploads where storage_key = ${key}`;
    expect(row).toMatchObject({ organization_id: orgId, uploader_id: userId, module: "chat", entity_type: null });

    expect(await mayDeleteUnattached(orgId, `/uploads/${key}`, userId)).toBe(true);
    if (otherUserId !== userId) expect(await mayDeleteUnattached(orgId, `/uploads/${key}`, otherUserId)).toBe(false);
    const elsewhere = "00000000-0000-4000-8000-000000000000";
    expect(await mayDeleteUnattached(elsewhere, `/uploads/${key}`, userId)).toBe(false);
    expect(await mayDeleteUnattached(orgId, `/uploads/chat/${orgId}/${randomUUID()}.txt`, userId)).toBe(false); // unregistered

    await owner`update uploads set entity_type = 'chat_message', entity_id = ${randomUUID()} where storage_key = ${key}`;
    expect(await mayDeleteUnattached(orgId, `/uploads/${key}`, userId)).toBe(false); // attached

    await forgetUpload(orgId, `/uploads/${key}`);
    expect((await owner`select 1 from uploads where storage_key = ${key}`).length).toBe(0);
  });

  it("sweep: old unreferenced → deleted; referenced → attached; recent → kept", async () => {
    const orphan = `${orgId}/hr-docs/${randomUUID()}.pdf`;
    const referenced = `${orgId}/employee-photos/${randomUUID()}.jpg`;
    const recent = `${orgId}/hr-docs/${randomUUID()}.pdf`;
    for (const k of [orphan, referenced, recent]) {
      writeFile(k);
      await registerUpload({ url: `/uploads/${k}`, uploaderId: userId, mimeType: "application/pdf", sizeBytes: 1 });
    }
    const old = new Date(Date.now() - 8 * 24 * 3600 * 1000);
    await owner`update uploads set created_at = ${old} where storage_key in (${orphan}, ${referenced})`;
    await owner`update employee_profiles set photo_url = ${`/uploads/${referenced}`} where id = ${profile!.id}`;

    const r = await sweepOrphanUploads(orgId);
    expect(r.deleted).toBeGreaterThanOrEqual(1);

    expect((await owner`select 1 from uploads where storage_key = ${orphan}`).length).toBe(0);
    expect(fs.existsSync(path.join(ROOT, orphan))).toBe(false);

    const [ref] = await owner`select entity_type, entity_id from uploads where storage_key = ${referenced}`;
    expect(ref).toMatchObject({ entity_type: "employee_profile", entity_id: profile!.id });
    expect(fs.existsSync(path.join(ROOT, referenced))).toBe(true);

    expect((await owner`select entity_type from uploads where storage_key = ${recent}`)[0]?.entity_type).toBeNull();
    expect(fs.existsSync(path.join(ROOT, recent))).toBe(true);
  });
});
