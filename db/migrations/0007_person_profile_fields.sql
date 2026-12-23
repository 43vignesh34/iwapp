CREATE TYPE "public"."person_gender" AS ENUM('male', 'female');--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "whatsapp_e164" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "initiated_name" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "gender" "person_gender";--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "dob" date;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "birth_year" smallint;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "hometown" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "workplace" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "kc_since_year" smallint;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "person" ADD COLUMN "guardian_person_id" uuid;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_guardian_person_id_person_id_fk" FOREIGN KEY ("guardian_person_id") REFERENCES "public"."person"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_whatsapp_e164_format" CHECK ("person"."whatsapp_e164" ~ '^\+[1-9][0-9]{6,14}$');--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_birth_year_range" CHECK ("person"."birth_year" between 1900 and 2100);--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_kc_since_year_range" CHECK ("person"."kc_since_year" between 1900 and 2100);--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_dob_matches_birth_year" CHECK ("person"."dob" is null or "person"."birth_year" = extract(year from "person"."dob"));--> statement-breakpoint
ALTER TABLE "person" ADD CONSTRAINT "person_not_own_guardian" CHECK ("person"."guardian_person_id" <> "person"."id");