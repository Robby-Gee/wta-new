-- Database-level pick rules (the server checks these too; this stops anything that bypasses it).
-- Apply with: npx tsx scripts/apply-sql.ts prisma/sql/pick-rules.sql
-- Tables are created by Prisma in the schema named in DATABASE_URL (staging during the rework).

CREATE OR REPLACE FUNCTION enforce_pick_rules() RETURNS trigger AS $$
DECLARE
  t RECORD;
  s RECORD;
  pick_type TEXT;
  close_at TIMESTAMPTZ;
  main_count INT;
  qual_count INT;
  max_main INT;
  max_qual INT;
BEGIN
  pick_type := CASE WHEN TG_OP = 'DELETE' THEN OLD."pickType"::text ELSE NEW."pickType"::text END;
  SELECT * INTO t FROM "Tournament" WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD."tournamentId" ELSE NEW."tournamentId" END;
  -- Tournament already gone: this is its picks being removed along with it (cascade delete)
  IF NOT FOUND THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  SELECT * INTO s FROM "Season" WHERE id = t."seasonId";

  IF s.status = 'ARCHIVED' THEN
    RAISE EXCEPTION 'Season % is archived: picks are read-only', s.year;
  END IF;

  -- Scoring a pick (only pointsEarned changes) is not changing the pick
  IF TG_OP = 'UPDATE' AND NEW."userId" = OLD."userId" AND NEW."tournamentId" = OLD."tournamentId"
     AND NEW."playerId" = OLD."playerId" AND NEW."pickType" = OLD."pickType" AND NEW."costPaid" = OLD."costPaid" THEN
    RETURN NEW;
  END IF;

  close_at := CASE WHEN pick_type = 'MAIN_DRAW' THEN t."mainPicksCloseAt" ELSE t."qualifierPicksCloseAt" END;
  IF close_at IS NULL THEN
    RAISE EXCEPTION 'Picks for % are not open yet', t.name;
  END IF;
  IF now() >= close_at AND coalesce(current_setting('app.admin_pick_override', true), '') <> 'on' THEN
    RAISE EXCEPTION '% picks for % closed at %', pick_type, t.name, close_at;
  END IF;

  IF TG_OP <> 'DELETE' THEN
    max_main := CASE t.level WHEN 'WTA_500' THEN 1 ELSE 2 END;
    max_qual := CASE t.level WHEN 'WTA_FINALS' THEN 0 ELSE 1 END;
    SELECT count(*) FILTER (WHERE "pickType" = 'MAIN_DRAW'), count(*) FILTER (WHERE "pickType" = 'QUALIFIER')
      INTO main_count, qual_count
      FROM "Pick" WHERE "userId" = NEW."userId" AND "tournamentId" = NEW."tournamentId";
    IF main_count > max_main OR qual_count > max_qual THEN
      RAISE EXCEPTION 'Too many picks for %: % main draw, % qualifier', t.name, main_count, qual_count;
    END IF;
    IF NEW."pickType" = 'QUALIFIER' AND NEW."costPaid" <> 3 THEN
      RAISE EXCEPTION 'A qualifier pick costs 3';
    END IF;
  END IF;

  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$ LANGUAGE plpgsql
-- Look up "Tournament"/"Season" in the schema this was created in (staging or public)
SET search_path FROM CURRENT;

-- Count check runs after the row is in place; cutoff check before
DROP TRIGGER IF EXISTS pick_rules_before ON "Pick";
DROP TRIGGER IF EXISTS pick_rules_after ON "Pick";
CREATE TRIGGER pick_rules_before BEFORE UPDATE OR DELETE ON "Pick"
  FOR EACH ROW EXECUTE FUNCTION enforce_pick_rules();
CREATE CONSTRAINT TRIGGER pick_rules_after AFTER INSERT OR UPDATE ON "Pick"
  DEFERRABLE INITIALLY IMMEDIATE
  FOR EACH ROW EXECUTE FUNCTION enforce_pick_rules();

-- Supabase exposes tables in the API schemas to its public keys. The app connects as the table
-- owner (which bypasses RLS), so switching RLS on with no policies blocks everything else.
ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Season" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Tournament" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Player" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlayerAlias" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Ranking" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Pick" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PickAudit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Match" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PlayerResult" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EventResult" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SyncRun" ENABLE ROW LEVEL SECURITY;
