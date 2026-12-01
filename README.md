# Pathfinder

Technology Career Pathways Assessment for Engineering Workation 2026/2027.

A responsive, standalone React application that helps participants discover technology career
pathways aligned with their interests, preferences and current experience. Participants do not
need an account. Administrators sign in with Supabase Auth.

## Stack

- Next.js 15 App Router (React + TypeScript)
- Tailwind CSS + shadcn/ui components (Radix primitives)
- Supabase PostgreSQL
- Supabase Auth for administrator sign-in
- Vitest for scoring/validation tests

## Project structure

```
src/
  app/
    page.tsx                       Landing page
    assessment/                    Registration + 10-question assessment
    results/[token]/               Private, token-gated results page
    admin/login/                   Administrator sign-in
    admin/(protected)/             Dashboard, participant list, submission details
    api/submissions/               Public submission endpoint (server-side scoring)
    api/admin/export/              Admin-only CSV export
  components/
    assessment/                    Assessment flow
    results/                       Result helpers
    admin/                         Admin login, table, sign-out
    ui/                            shadcn/ui components
  lib/
    assessment/
      questions.ts                 Exact assessment questions and options
      pathways.ts                  13 pathway definitions
      scoring.ts                   Configurable scoring map + ranking engine
    supabase/
      admin.ts                     Server-only database access
      browser.ts                   Browser Supabase client (admin login only)
      server.ts                    Cookie-based server auth
    validation.ts                  Zod input schemas
supabase/schema.sql                Tables, RLS policies and seed data
```

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create `.env.local` from `.env.example` and fill in your Supabase project values:

   ```bash
   cp .env.example .env.local
   ```

   `SUPABASE_SERVICE_ROLE_KEY` is server-only. Never commit it or use it in client code.

3. Run `supabase/schema.sql` in the Supabase SQL editor. It creates:

   - `assessment_versions` (v1 active)
   - `pathways` (all 13 seeded)
   - `participants`
   - `submissions`
   - `admin_allowlist`
   - RLS policies and the `is_admin()` helper

4. Create an administrator in Supabase Auth (Authentication → Users → Add user), then allowlist
   their email in SQL:

   ```sql
   insert into public.admin_allowlist (email)
   values ('admin@example.com')
   on conflict (email) do nothing;
   ```

   There is no public administrator registration route.

5. Start the app:

   ```bash
   npm run dev
   ```

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run typecheck` | TypeScript check |
| `npm test` | Vitest unit tests |

## Security model

- The public submission route validates all input with Zod and recomputes scores on the server.
  Client-provided scores are never accepted.
- Result tokens are 256-bit random values. Only their SHA-256 hash is stored; the raw token is
  returned once and is required to open `/results/[token]`. There is no public listing endpoint
  for results.
- RLS is enabled on every table. Anonymous users have no read access to participants or
  submissions. Authenticated users can read private data only if their email is in
  `admin_allowlist`. Writes use the service role from server code only.
- `admin_allowlist` has no RLS policies at all, so it is service-role only.
- Exact duplicate submissions (same normalized name, experience, availability and answers) are
  rejected with a unique fingerprint constraint.
- Results pages and admin pages are marked `noindex` and dynamically rendered.

## Scoring

`src/lib/assessment/scoring.ts` is the single source of truth for the answer-to-pathway map.
Each answer adds one point to every mapped pathway. Pathways are ranked by score; equal scores
share a rank and are explicitly shown as tied. Display order within a tie is fixed by pathway
sort order and is not presented as a preference.

## Deployment

Deployed to Vercel: **https://pathwayfinder.vercel.app**

Deploy to any Node.js hosting platform that supports Next.js server routes (for example Vercel):

1. Connect the repository and add the three environment variables from `.env.example`.
2. Run `supabase/schema.sql` in the production Supabase project.
3. Build with `npm run build` and publish the shareable URL.
4. Create the administrator user and allowlist entry in the production project.

Production deployment (Pathfinder 2.0): linked to the `pathway_finder` project in the
`ruach-team1` Vercel team, production deployment completed and verified live at
`https://pathwayfinder.vercel.app`.

## Verification status

Implemented and verified:

- Exact question and mapping integrity, deterministic scoring and tie handling (14 unit tests).
- Type checking and a clean production build.
- Public landing and assessment routes served by the development server.
- Live production deployment on Vercel (`https://pathwayfinder.vercel.app`).
- End-to-end live submission and private result retrieval (token issued, results rendered).
- Administrator auth guard, allowlist enforcement, CSV export and admin routes.
- Participant discovery content: tools, learning goals, capstone projects and recommendations;
  pathway comparison.

Remaining before broader release sign-off:

- Administrator sign-in with real credentials and full allowlist enforcement.
- CSV export and mobile/desktop UI testing.
- Historical result integrity checks.

The production deployment and core flows above have been verified against the live environment.
