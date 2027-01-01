-- Database-level pick rules: cutoff, counts, cost and budget (the server checks these too; this stops anything that bypasses it).
-- Apply with: npx tsx scripts/apply-sql.ts prisma/sql/pick-rules.sql
-- Tables are created by Prisma in the schema named in DATABASE_URL (staging during the rework).

-- Cost by WTA ranking (mirrors getPlayerCost in lib/scoring.ts)
CREATE OR REPLACE FUNCTION player_cost(r INT) RETURNS INT AS $$
  SELECT CASE
    WHEN r = 1 THEN 13 WHEN r = 2 THEN 12 WHEN r IN (3, 4) THEN 11 WHEN r = 5 THEN 10 WHEN r = 6 THEN 9
    WHEN r IN (7, 8) THEN 8 WHEN r IN (9, 10) THEN 7 WHEN r <= 15 THEN 6 WHEN r <= 20 THEN 5 WHEN r <= 25 THEN 4
    WHEN r <= 32 THEN 3 WHEN r <= 75 THEN 2 ELSE 1 END
$$ LANGUAGE sql IMMUTABLE;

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
  budget INT;
  allowed_cost BOOLEAN;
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

    -- A main-draw pick costs what the player's ranking says: now, or in the last ranking before the cutoff
    IF NEW."pickType" = 'MAIN_DRAW' THEN
      SELECT NEW."costPaid" = player_cost(p."wtaRanking")
          OR EXISTS (
            SELECT 1 FROM "Ranking" r
            WHERE r."playerId" = NEW."playerId"
              AND r."rankingDate" = (SELECT max(r2."rankingDate") FROM "Ranking" r2
                                     WHERE r2."playerId" = NEW."playerId" AND r2."rankingDate" <= coalesce(t."mainPicksCloseAt", now()))
              AND player_cost(r.rank) = NEW."costPaid")
        INTO allowed_cost
        FROM "Player" p WHERE p.id = NEW."playerId";
      IF NOT coalesce(allowed_cost, false) THEN
        RAISE EXCEPTION 'Pick cost % does not match the player''s ranking', NEW."costPaid";
      END IF;
    END IF;

    -- Budget: starting points + bonuses of events that have begun + published results - spend on unpublished events
    SELECT s."startingPoints"
         + coalesce((SELECT sum(t2."pointsAllowance") FROM "Tournament" t2
                     WHERE t2."seasonId" = s.id AND t2."mainPicksCloseAt" <= now()), 0)
         + coalesce((SELECT sum(er.net) FROM "EventResult" er JOIN "Tournament" t3 ON t3.id = er."tournamentId"
                     WHERE er."userId" = NEW."userId" AND t3."seasonId" = s.id AND t3."resultsPublishedAt" IS NOT NULL), 0)
         - coalesce((SELECT sum(pk."costPaid") FROM "Pick" pk JOIN "Tournament" t4 ON t4.id = pk."tournamentId"
                     WHERE pk."userId" = NEW."userId" AND t4."seasonId" = s.id AND t4."resultsPublishedAt" IS NULL), 0)
      INTO budget;
    IF budget < 0 THEN
      RAISE EXCEPTION 'Not enough budget: this would leave %', budget;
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
