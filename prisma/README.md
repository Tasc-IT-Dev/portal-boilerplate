# Prisma (Postgres only)

This folder contains the same `schema.prisma` as **tasc-app-emp**; both apps use the same PostgreSQL database.

- **Connection:** Uses `POSTGRES_URL` at runtime via `src/lib/database/prisma.ts` (pg Pool + `@prisma/adapter-pg`).
- **Client:** Import with `import { prisma } from '@/lib/database/prisma'`.

## Long-term workflow (keep DB and Prisma in sync)

1. **Change the database only through migrations in tasc-app-emp**  
   Add SQL under `tasc-app-emp/prisma/migrations/`, then deploy with:
   `cd tasc-app-emp && npx prisma migrate deploy`  
   using env that points at the **same** `POSTGRES_URL` this app uses.

2. **Refresh this app's schema** after any migration or `schema.prisma` edit in emp:  
   Prefer regenerating the portal allowlist subset in emp (`npm run portal-schema:generate`) and merging needed models (booking / memberships / recurring_billing / `stripe_connections` are required for those module surfaces). Then run:
   `npm run prisma:generate`

3. **Never let this repo's schema drift from emp** — drift causes runtime Prisma errors against Postgres.

If `prisma migrate deploy` has not been applied to your database, fix the environment first; narrowing Prisma `select` in app code is not a substitute for an up-to-date schema.
