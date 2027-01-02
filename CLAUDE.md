# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

WTA Fantasy League - A fantasy sports web app for women's tennis where users draft WTA players and earn points based on match results.

## Tech Stack

- **Framework**: Next.js 14 (App Router)
- **Auth**: NextAuth.js with credentials provider
- **Database**: PostgreSQL with Prisma ORM
- **Styling**: Tailwind CSS

## Common Commands

```bash
# Install dependencies
npm install

# Set up database (after configuring .env)
npx prisma db push
npx prisma generate

# Run development server
npm run dev

# Open Prisma Studio (database GUI)
npm run db:studio

# Build for production
npm run build
```

## Architecture

### Databases and environments

- Supabase Postgres (project `pttvodrssbwsrslqxmft`, London) via Prisma. `DATABASE_URL` = transaction pooler (6543, `pgbouncer=true`); `DIRECT_URL` = session pooler (5432) for `prisma db push`.
- The app's tables live in the `league` schema (`&schema=league` in both URLs), used by production, previews and local dev alike, so local changes are real. The original 2026 tables are kept untouched in `public` as a fallback (`LIVE_*` vars in `.env`). Never run `next start` with a `.env.production` present: Next.js loads it.
- Database-level pick rules (cutoff, counts, cost, budget) and RLS live in `prisma/sql/pick-rules.sql` (apply with `npx tsx scripts/apply-sql.ts <file>`); `prisma db push` does not manage them.
- Backups: `backups/` (git-ignored, contains personal data) and the encrypted GitHub Action in `.github/workflows/backup.yml`. The GitHub repo is public.

### Seasons

- `Season` (year, startingPoints 50, scoringVersion, ACTIVE/ARCHIVED). 2026 is ARCHIVED with scoringVersion 1 and frozen `EventResult` rows (Gurj 201, William 173, Robby 130, Adam 78, Michael 35). 2027 is ACTIVE, scoringVersion 2.
- League points = startingPoints + sum of published `EventResult.net`. Budget adds event bonuses once an event begins (main-draw cutoff) and subtracts spend on unpublished events (`lib/standings.ts`).
- Tournament phase (upcoming/open/closed/finished) is derived from cutoffs and `resultsPublishedAt` (`lib/season.ts`); the legacy `status` column is 2026 only.

### Picks (lib/picks.ts)

- Main-draw picks close 00:00 venue time on main-draw start day; qualifier 24h later (`lib/cutoffs.ts`). No cutoff = picks not open.
- All rules (cutoff per type, counts, unique players, cost, budget) in `savePicks`; admins can enter picks after the cutoff (logged in `PickAudit`, costs from the last `Ranking` before the cutoff).
- Everyone's picks are visible to all members as soon as they're saved (Robby's choice, Jan 2027): on the picks page, member profiles, and the dashboard while a tournament is open or being played (lib/everyone.ts, components/EveryonesPicks.tsx).

### Scoring (lib/scoring.ts)

- 2026 (v1): points for round reached: R1=0, R2=3, R3=6, R4=8, QF=10, SF=14, F=18, W=24; WTA Finals RR=3 per group win.
- 2027 (v2): 3 per main-draw win (walkovers count, byes don't) + one bonus for furthest stage: SF/F/W = 500: 1/2/4, 1000: 2/4/8, Slam & Finals: 3/6/12. `scorePlayer2027`.
- Player costs by ranking (1:13, 2:12, 3-4:11, 5:10, 6:9, 7-8:8, 9-10:7, 11-15:6, 16-20:5, 21-25:4, 26-32:3, 33-75:2, 76+:1); qualifier picks 3.
- Allowances: WTA 500 +8, WTA 1000 +10, Grand Slam +12, WTA Finals +12. Picks: 500 = 1+1Q, 1000/Slam = 2+1Q, Finals = 2+0Q.
- Missed event: member gets the lowest result of anyone who picked (0 if nobody picked). Hidden/admin accounts are not part of the game.
- Main-draw picks: only players in the Wikipedia draw (lib/qualifiers.ts drawOptions; anyone if the draw can't be read). Qualifier picks: only named qualifiers once the draw lists them; before the draw is out, anyone ranked 41 or below (lib/qualifiers.ts, checked in savePicks for members).
- Members can only pick once the tournament's Wikipedia draw page exists (lib/wiki-page.ts, cached 30 min, checked in savePicks; admins exempt). If Wikipedia is unreachable, picks aren't blocked.

### Key Routes

- `/` landing, `/login`, `/register` (public); everything else needs sign-in (`middleware.ts`)
- `/dashboard` (picks due in 48h if not made, popular picks per active event, top 5, your season), `/tournaments?season=`, `/picks/[tournamentId]`, `/leaderboard?season=`, `/leaderboard/[userId]?season=`
- `/admin/*` (checked against the database via `lib/admin.ts`), `/admin/picks/[tournamentId]` to enter picks for a member

### Accounts

- "Robby" is Robby's player account and is also an admin (his choice, 1 Jan 2027). The nameless account is a separate admin login, hidden from the leaderboard and not part of the game.
