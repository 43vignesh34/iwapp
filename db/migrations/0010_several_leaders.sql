-- A unit may have several leaders, and there are no co-leaders (ADR 0026).
--
-- 1. Names: unique among ACTIVE units of one kind, ignoring capitals (was: among siblings).
-- 2. Leaders: drop "one leader per unit"; add "one led unit of each kind per person".
-- 3. Active co-leaders become leaders. Anyone who already leads a unit of that kind can't lead a
--    second one, so their co-leader role ends instead. Ended co-leader rows stay as history.
-- 4. The "at least one leader" trigger now locks the unit, so two leaders leaving at the same
--    moment can't each count the other and leave the unit with nobody.
ALTER TABLE "org_unit" DROP CONSTRAINT "org_unit_sibling_name_key";--> statement-breakpoint
ALTER TABLE "membership" DROP CONSTRAINT "membership_unit_role";--> statement-breakpoint
DROP INDEX "membership_one_active_leader";--> statement-breakpoint
WITH ranked AS (
  SELECT m.id,
         row_number() OVER (PARTITION BY m.person_id, m.unit_kind ORDER BY m.start_date, m.id) AS n,
         EXISTS (
           SELECT 1 FROM "membership" l
           WHERE l.person_id = m.person_id AND l.unit_kind = m.unit_kind
             AND l.role = 'leader' AND l.end_date IS NULL
         ) AS already_leads
  FROM "membership" m
  WHERE m.role = 'co_leader' AND m.end_date IS NULL
)
UPDATE "membership" m
SET role = CASE WHEN r.n = 1 AND NOT r.already_leads THEN 'leader'::membership_role ELSE m.role END,
    end_date = CASE WHEN r.n = 1 AND NOT r.already_leads THEN NULL ELSE greatest(current_date, m.start_date) END,
    end_reason = CASE WHEN r.n = 1 AND NOT r.already_leads THEN NULL ELSE 'Co-leader role dropped' END,
    updated_at = now(),
    version = m.version + 1
FROM ranked r
WHERE r.id = m.id;--> statement-breakpoint
CREATE UNIQUE INDEX "membership_one_led_unit_per_kind" ON "membership" USING btree ("person_id","unit_kind") WHERE "membership"."end_date" IS NULL AND "membership"."role" = 'leader';--> statement-breakpoint
CREATE UNIQUE INDEX "org_unit_active_name_key" ON "org_unit" USING btree ("kind",lower("name")) WHERE "org_unit"."active";--> statement-breakpoint
ALTER TABLE "membership" ADD CONSTRAINT "membership_unit_role" CHECK ("membership"."role" IN ('member', 'leader') OR ("membership"."role" = 'co_leader' AND "membership"."end_date" IS NOT NULL));--> statement-breakpoint
CREATE OR REPLACE FUNCTION org_unit_require_leader() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_unit_id uuid;
BEGIN
  -- Fired by org_unit (the unit was created or changed), or by membership (a leader went away).
  IF TG_TABLE_NAME = 'org_unit' THEN
    v_unit_id := NEW.id;
  ELSE
    v_unit_id := OLD.unit_id;
  END IF;

  -- One transaction at a time per unit. A second one waits here until the first commits, and its
  -- next query then sees the result.
  PERFORM 1 FROM org_unit u WHERE u.id = v_unit_id FOR NO KEY UPDATE;

  IF EXISTS (SELECT 1 FROM org_unit u WHERE u.id = v_unit_id AND u.active)
     AND NOT EXISTS (
       SELECT 1 FROM membership m
       WHERE m.unit_id = v_unit_id AND m.role = 'leader' AND m.end_date IS NULL
     ) THEN
    RAISE EXCEPTION 'org_unit % has no active leader', v_unit_id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'org_unit_requires_leader',
            HINT = 'Create a unit together with its leader, and hand over leadership in one transaction.';
  END IF;
  RETURN NULL;
END;
$$;
