# Group Cup

Private, asynchronous quiz tournament platform for a small friends group.

The project is being implemented in reviewed phases. Phase 1 contains only the application foundation, authentication plumbing, database migrations, authorization boundaries, and tests. Product UI work is intentionally deferred until an approved design is supplied.

## Stack

- Next.js App Router, TypeScript, and Tailwind CSS
- Supabase Auth and PostgreSQL
- PostgreSQL Row Level Security and restricted RPC functions
- Vercel-compatible server route handlers

## Local setup

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and provide the local or hosted Supabase values.
3. Start Docker Desktop.
4. Run `npm run db:start`.
5. Run `npm run dev` when application routes need to be exercised.

Public Auth signup is disabled. Production accounts must be created through a single-use invitation flow.

## Verification

- `npm test` — application validation and invitation-token tests
- `npm run db:test` — pgTAP database permissions, RLS, RPC, and audit immutability tests
- `npm run db:lint` — PostgreSQL schema linting
- `npm run db:reset` — rebuild the local database from migrations and seed data
- `npm run build` — production application build and type checking

## Security boundary

Application tables live in the unexposed `private` schema. Browser-facing database access is limited to explicitly granted functions in the `api` schema. The Supabase service-role key is server-only and is currently used solely for invitation account activation.

The local seed identities are non-production fixtures and do not contain login passwords.
