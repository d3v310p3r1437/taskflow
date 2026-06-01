CREATE TYPE "public"."evaluation_status" AS ENUM('draft', 'final');--> statement-breakpoint
CREATE TYPE "public"."evaluation_target_type" AS ENUM('plan_item', 'fulfillment', 'plan', 'task', 'user');--> statement-breakpoint
CREATE TABLE "evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"target_type" "evaluation_target_type" NOT NULL,
	"target_id" uuid NOT NULL,
	"evaluator_id" uuid NOT NULL,
	"score" numeric(8, 2) NOT NULL,
	"max_score" numeric(8, 2) DEFAULT '10' NOT NULL,
	"score_percentage" numeric(5, 2) NOT NULL,
	"comment" text,
	"status" "evaluation_status" DEFAULT 'draft' NOT NULL,
	"evaluated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_evaluator_id_users_id_fk" FOREIGN KEY ("evaluator_id") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;