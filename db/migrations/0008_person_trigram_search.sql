-- pg_trgm: trigram similarity for typo-tolerant search (ADR 0022). A trusted extension, so the
-- database owner (iwapp_migrator) may create it; Neon supports it.
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX "person_legal_name_trgm_idx" ON "person" USING gin ("legal_name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "person_display_name_trgm_idx" ON "person" USING gin ("display_name" gin_trgm_ops);