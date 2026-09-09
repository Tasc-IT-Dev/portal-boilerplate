# portal-boilerplate

Next.js customer portal template for TASC tenants. Fork or clone this repo when standing up a new tenant portal deploy (one `TENANT_ID` per deployment).

## Architecture

```
portal-boilerplate (this app)
  ├── @tasc-dev/portal-shared     — cross-portal utilities (env, auth routes, doc numbers, …)
  └── @tasc-dev/<tenant>-pack     — optional domain pack (e.g. swad-fabrication-shared for SWAD)
```

**Reference implementation:** [swad-app-main](https://github.com/Tasc-IT-Dev/swad-app-main) (SWAD marketing + door catalog + fabrication on top of this shell).

## Included (platform shell)

- NextAuth credentials login for `customer_contacts`
- `module.portal` entitlement check (via emp `tenant_features`)
- Account lockout + password policy (from `@tasc-dev/portal-shared`)
- Middleware with CSP/security headers + public route gating
- Route groups: `(auth)`, `(dashboard)`
- Redux cart scaffold (customize line-item shape per tenant)
- Prisma client wiring (schema copied from emp — see `prisma/README.md`)

## Quick start

1. Fork this repo → `{tenant}-app-main`
2. Copy portal Prisma schema from `tasc-app-emp` when emp schema changes (see `prisma/README.md`)
3. Set `.env.local` from `.env.example`
4. Enable `module.portal` for the tenant in emp platform console
5. `npm install && npx prisma generate && npm run dev`
6. Add tenant branding, marketing pages, and domain pack (if any)

See [docs/TENANT_CUSTOMIZATION.md](./docs/TENANT_CUSTOMIZATION.md) for what to add vs keep generic.

## Env contract

| Variable | Required | Purpose |
|---|---|---|
| `TENANT_ID` | yes | Postgres `tenants.id` this deploy serves |
| `POSTGRES_URL` | yes | Shared DB with emp |
| `NEXTAUTH_SECRET` | yes | Session signing |
| `NEXTAUTH_URL` | yes | Portal public URL |
| `NEXT_PUBLIC_BASE_URL` | yes | Links in emails/PDFs |

## Packages

- `@tasc-dev/portal-shared` — always
- Domain pack npm package — only when tenant has manufacturing/catalog pack
