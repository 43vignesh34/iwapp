CREATE TABLE "account_request" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"locality" text NOT NULL,
	"unit_id" uuid,
	"notice_version" text NOT NULL,
	"agreed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "account_request_email_lowercase" CHECK ("account_request"."email" = lower("account_request"."email"))
);
--> statement-breakpoint
ALTER TABLE "account_request" ADD CONSTRAINT "account_request_unit_id_org_unit_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."org_unit"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "account_request_email_key" ON "account_request" USING btree ("email");--> statement-breakpoint
CREATE INDEX "account_request_unit_id_idx" ON "account_request" USING btree ("unit_id");