-- =============================================================================
-- Hand-written migration: CHECK constraints.
--
-- Prisma's schema language cannot express CHECK constraints, so they live here as
-- plain SQL. Prisma ignores CHECK constraints when it compares the schema with the
-- database, so later `prisma migrate dev` runs will not try to remove them.
--
-- These are the database's last line of defence: even a bug in the API (or a manual
-- INSERT in psql) cannot store a row that breaks these rules.
-- =============================================================================

-- A resident must belong to a unit (the API also checks this, with a friendlier error).
ALTER TABLE "users"
  ADD CONSTRAINT "users_resident_has_unit"
  CHECK ("role" <> 'RESIDENT' OR "unit_id" IS NOT NULL);

-- A visit cannot be checked out before it was checked in...
ALTER TABLE "visits"
  ADD CONSTRAINT "visits_checkout_after_checkin"
  CHECK ("checked_out_at" IS NULL OR ("checked_in_at" IS NOT NULL AND "checked_out_at" >= "checked_in_at"));

-- ...and a CHECKED_IN visit must record when it happened.
ALTER TABLE "visits"
  ADD CONSTRAINT "visits_checked_in_has_time"
  CHECK ("status" <> 'CHECKED_IN' OR "checked_in_at" IS NOT NULL);

-- A pass must end after it starts.
ALTER TABLE "visitor_passes"
  ADD CONSTRAINT "visitor_passes_valid_window"
  CHECK ("valid_until" > "valid_from");

-- A restriction must end after it starts (or never end).
ALTER TABLE "visitor_restrictions"
  ADD CONSTRAINT "visitor_restrictions_valid_window"
  CHECK ("ends_at" IS NULL OR "ends_at" > "starts_at");

-- A denied access event must say why; a granted one must not carry a reason.
ALTER TABLE "access_events"
  ADD CONSTRAINT "access_events_reason_matches_result"
  CHECK (("result" = 'DENIED') = ("deny_reason" IS NOT NULL));

-- The gate version only ever counts up from 0 (optimistic locking).
ALTER TABLE "checkpoints"
  ADD CONSTRAINT "checkpoints_gate_version_non_negative"
  CHECK ("gate_version" >= 0);
