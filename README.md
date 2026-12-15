# Inter-School Sports Championship — local demo

A clickable demo of the platform described in `tournament-platform-overview.pdf`.
The public site follows the structure of the UEFA Champions League website, in red.
**All schools, students, phone numbers and "government records" are dummy data.**

## Run

Requires Node.js 18+. No `npm install` needed.

```
node server.js
```

Open http://localhost:3000. The season is generated around today's date, so there are always matches that are finished, live and still to come. Live matches play out in real time. Restarting the server (or **Infrastructure → Reset demo data**) starts a fresh season.

## Public site

- The logo opens the home page: today's scores, live matches, latest results, upcoming fixtures, champions so far.
- Hover (or tap) the sport name to open the sport menu, then pick **Boys** or **Girls**.
- Each gender page holds all three age groups: **Matches** (by day, with live scores), **Standings** (groups, form, qualification), **Bracket** (quarter-finals to final, round of 16 for taekwondo; live / full time / TBD, with group-position placeholders before the draw), **Schools**.
- Registration for this season is closed. `#/register` is a separate page where new schools apply for next season.

## Behind the scenes (bottom-left "Demo views" button)

| View | What it shows |
|---|---|
| Organiser | Live matches, review queue (duplicate, over-age, gender mismatch, failed verification), next-season applications, competitions, payments, settings |
| School portal | Teams, standings, squads; add a late replacement and send the parent a WhatsApp link |
| Parent | WhatsApp inbox → consent → DigiLocker → what is kept vs discarded |
| Venue staff | Today's matches at a venue; start a match, update the score live, full time; photo check-in via 5-minute signed links |
| Infrastructure | Architecture diagram that lights up with events, event stream, data lifecycle, cost estimate |

## Layout

- `server.js` — mock API, live match engine, webhook queue with signature checks, signed photo URLs
- `lib/seed.js` — dummy season: 16 schools, 42 competitions, ~4,000 students
- `public/shared.js` — tournament rules: eligibility, draw, standings, knockout bracket
- `api/index.js`, `vercel.json` — Vercel deployment (the API runs as one serverless function)
- `public/app.js`, `public/styles.css` — the UI

## Deploying to Vercel

Import the repo in Vercel (no build step, no framework). Static files are served from `public/` and every `/api/*` call goes to `api/index.js`.
The demo keeps its data in memory, so on Vercel each server instance has its own copy: a cold start begins a fresh season, and changes made in the portals may not persist. That is fine for showing the demo; the production design uses Cloud SQL.
