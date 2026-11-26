-- Phase 8b.4 (D-21 / D-46): uploads registry, born under RLS. Idempotent.
-- DDL = drizzle schema src/db/schema/uploads.ts (names/CHECK hash as `drizzle-kit push` creates them).
-- IMPORTANT: drizzle-kit push creates the policy WITHOUT its USING/WITH CHECK clause (an open
-- permissive policy) and does not set FORCE — this file is the source of truth for both; run it
-- after any push that created the table. tests/integration/rls-db.test.ts checks the clauses.
-- Deploy order: this SQL BEFORE the 8b image (the image registers every upload in this table).
BEGIN;

CREATE TABLE IF NOT EXISTS "uploads" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "uploader_id" uuid NOT NULL,
  "module" varchar(30) NOT NULL,
  "storage_key" text NOT NULL,
  "entity_type" varchar(40),
  "entity_id" uuid,
  "file_name" varchar(255),
  "mime_type" varchar(100) NOT NULL,
  "size_bytes" bigint NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "attached_at" timestamp with time zone,
  CONSTRAINT "uploads_storage_key_unique" UNIQUE("storage_key"),
  CONSTRAINT "uploads_module_check_e22a90ea" CHECK ("uploads"."module" IN ('chat', 'letters', 'briefings', 'announcements', 'tasks', 'service-requests', 'feed', 'quiz', 'repository', 'hr-docs', 'employee-photos'))
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uploads_organization_id_organizations_id_fk') THEN
    ALTER TABLE "uploads" ADD CONSTRAINT "uploads_organization_id_organizations_id_fk"
      FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uploads_uploader_id_users_id_fk') THEN
    ALTER TABLE "uploads" ADD CONSTRAINT "uploads_uploader_id_users_id_fk"
      FOREIGN KEY ("uploader_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "uploads_entity_idx" ON "uploads" USING btree ("organization_id","entity_type","entity_id");
CREATE INDEX IF NOT EXISTS "uploads_unattached_idx" ON "uploads" USING btree ("created_at") WHERE "uploads"."entity_type" IS NULL;

ALTER TABLE "uploads" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "uploads" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_isolation ON "uploads";
CREATE POLICY org_isolation ON "uploads"
  USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
  WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- the app role (default privileges cover tables the owner creates; explicit for safety)
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "uploads" TO taskflow_app;

COMMIT;

-- Rollback (drops the registry — only together with the previous image):
-- DROP TABLE IF EXISTS "uploads";
