CREATE TYPE "public"."consent_method" AS ENUM('self', 'paper', 'leader');--> statement-breakpoint
CREATE TYPE "public"."field_group" AS ENUM('contact', 'personal', 'work', 'spiritual');--> statement-breakpoint
CREATE TYPE "public"."visibility_level" AS ENUM('leaders', 'admins', 'private');--> statement-breakpoint
CREATE TABLE "person_consent" (
	"id" uuid PRIMARY KEY NOT NULL,
	"person_id" uuid NOT NULL,
	"notice_version" text NOT NULL,
	"method" "consent_method" NOT NULL,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recorded_by" uuid NOT NULL,
	"withdrawn_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "person_visibility" (
	"person_id" uuid NOT NULL,
	"field_group" "field_group" NOT NULL,
	"level" "visibility_level" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_by" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "person_visibility_person_id_field_group_pk" PRIMARY KEY("person_id","field_group")
);
--> statement-breakpoint
ALTER TABLE "person_consent" ADD CONSTRAINT "person_consent_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person_visibility" ADD CONSTRAINT "person_visibility_person_id_person_id_fk" FOREIGN KEY ("person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "person_consent_person_id_idx" ON "person_consent" USING btree ("person_id");--> statement-breakpoint
CREATE UNIQUE INDEX "person_consent_one_active" ON "person_consent" USING btree ("person_id") WHERE "person_consent"."withdrawn_at" IS NULL;