CREATE TYPE "public"."evaluation_type" AS ENUM('self', 'manager');--> statement-breakpoint
ALTER TABLE "evaluations" ADD COLUMN "evaluation_type" "evaluation_type" NOT NULL DEFAULT 'manager';
ALTER TABLE "evaluations" ALTER COLUMN "evaluation_type" DROP DEFAULT;--> statement-breakpoint
CREATE UNIQUE INDEX "evaluations_target_type_unique" ON "evaluations" USING btree ("target_type","target_id","evaluation_type");