# StepFree

Step-free trips on the New York City subway, with the elevators each trip depends on.

Live: https://stepfree-alpha.vercel.app (no login). Sanity project `19mt1buh`, public dataset `production`, Studio at https://stepfree.sanity.studio.

Pick two stations and StepFree plans the trip on the published timetable, using only platforms you can reach without stairs. It names every elevator the trip needs, whether each works now, how often it has worked, and a backup trip that avoids the riskiest one. It also lists every outage, shows how far you can get on a map, and can email you when an elevator on your trip breaks and when it is back.

The planner needs no AI. The Ask page is an agent that calls the same planner, and answers accessibility policy questions from a Sanity Knowledge Base with source links.

![Architecture](docs/architecture.png)

## How a route is decided

- The search runs over platforms, one per line and direction, on the MTA's published timetable for that day and time.
- Each platform's access comes from the MTA's elevator listings: which elevators reach it, in which order, and which of them can stand in for each other.
- An elevator is judged at the time you would reach it, so planned outages later in the trip count.
- Riding through a station never needs its elevators.
- A station that is step-free in one direction only is used in that direction only.
- When the listings do not say how to reach a platform, StepFree says so and does not route through it.
- Outage data older than an hour, or with an unknown refresh time, is refused.

Code: search in [web/src/lib/trip.ts](web/src/lib/trip.ts), platform access in [web/src/lib/access.ts](web/src/lib/access.ts), the answer both the page and the agent use in [web/src/lib/report.ts](web/src/lib/report.ts), agent in [web/src/app/api/chat/route.ts](web/src/app/api/chat/route.ts).

## Layout

- `web/` Next.js app, trip planner, agent
- `scripts/` `build-schedule.ts` rebuilds the timetable and map files in `web/src/data/`
- `studio/` Sanity Studio and schema
- `ingest/` MTA feed loaders; `outages.ts` runs every 15 minutes in [.github/workflows/outages.yml](.github/workflows/outages.yml)
- `eval/` live evaluation cases and runner
- `docs/` architecture diagram, contest notes

## Run it

Requires Node 22 (`.node-version` pins 22.23.4) and pnpm 10.

```bash
pnpm install && pnpm --dir web install && pnpm --dir studio install
```

Start the web app with `pnpm --dir web dev` and the Studio with `pnpm --dir studio dev`.

```bash
pnpm check
```

`pnpm check` runs typecheck, lint, and unit tests for all three packages.

Environment variables:

- Ingest and alerts (root `.env.local`, GitHub Actions secrets): `SANITY_PROJECT_ID`, `SANITY_DATASET`, `SANITY_WRITE_TOKEN`, `RESEND_API_KEY`, `STEPFREE_FROM`, `STEPFREE_SITE_URL`
- Web app (Vercel): `NEXT_PUBLIC_SANITY_PROJECT_ID`, `NEXT_PUBLIC_SANITY_DATASET`, `SANITY_CONTEXT_TOKEN`, `SANITY_WRITE_TOKEN`, `DATABASE_URL` (Postgres for route alerts), `RESEND_API_KEY`, `STEPFREE_FROM`, `STEPFREE_SITE_URL`
- Optional: `STEPFREE_MODEL`, `SANITY_CONTEXT_GROQ_ENDPOINT`, `SANITY_CONTEXT_KB_ENDPOINT`, and `UPSTASH_REDIS_REST_URL` with `UPSTASH_REDIS_REST_TOKEN` (durable rate limits; both must be set, otherwise limits are not shared across instances)
- Route alerts sign-up is OFF by default and fails closed (503): it needs both `WATCH_SIGNUP_ENABLED=true` and `DATABASE_URL`. Watches live in Postgres, never in Sanity. Create the tables once with `psql "$DATABASE_URL" -f web/migrations/0001_watches.sql`. The notify job (`pnpm notify`) also reads `DATABASE_URL`.

The model runs through Vercel AI Gateway with OIDC, so no model provider key is needed.

```bash
npx tsx eval/run.mts
```

The eval sends every case in `eval/cases.json` to the live app, paced for its rate limit, and grades each answer with fixed checks. Results land in `eval/results/`.

## Data sources

- MTA elevator and escalator equipment and outage feeds (`api-endpoint.mta.info`)
- MTA subway stations and elevator availability datasets (data.ny.gov)
- MTA static subway timetable (GTFS) and live service alerts
- mta.info accessibility pages and the 2022 ADA settlement agreement (CIDNY v. MTA), in the Knowledge Base

Not affiliated with the MTA. Always check mta.info/elevators before you travel.

## License

MIT. See [LICENSE](LICENSE).
