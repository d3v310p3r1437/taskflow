CREATE TABLE "plan_item_collaborators" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_item_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_item_collaborators_plan_item_id_user_id_unique" UNIQUE("plan_item_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "plan_item_collaborators" ADD CONSTRAINT "plan_item_collaborators_plan_item_id_plan_items_id_fk" FOREIGN KEY ("plan_item_id") REFERENCES "public"."plan_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_item_collaborators" ADD CONSTRAINT "plan_item_collaborators_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;