# portal-boilerplate

Next.js customer portal **clone template** for TASC tenants. Create `{tenant}-app-main` from this repo, then customize freely. One Vercel project + `TENANT_ID` per portal repo.

Overlapping contracts stay in [`@tasc-dev/portal-shared`](https://github.com/Tasc-IT-Dev/portal-shared) — prefer package bumps over copy-paste across portal forks.

## Architecture

```
portal-boilerplate (clone once → {tenant}-app-main)
  ├── @tasc-dev/portal-shared     — cross-portal utilities (env, auth routes, doc numbers, …)
  └── @tasc-dev/<tenant>-pack     — optional domain pack (e.g. swad-fabrication-shared for SWAD)
```

**Examples:** [swad-app-main](https://github.com/Tasc-IT-Dev/swad-app-main), [sweetmedicine-app-main](https://github.com/Tasc-IT-Dev/sweetmedicine-app-main).

## Included (platform shell)

- NextAuth credentials login for `customer_contacts`
- `module.portal` entitlement check (via emp `tenant_features`)
- Account lockout + password policy (from `@tasc-dev/portal-shared`)
- Middleware with CSP/security headers + public route gating (Stripe.js allowed for billing)
- Route groups: `(auth)`, `(dashboard)`
- **Auth lifecycle** — register, forgot/reset/change password, my-account (SendGrid + `tenant_email_settings`)
- **Booking** — authenticated `/booking` + guest `/book/[slug]` (`module.booking`)
- **Membership** — `/membership` + `/api/membership/*` (`module.memberships`)
- **Recurring billing** — `/billing` + Stripe webhook sync (`module.recurring_billing`, Stripe Connect)
- Redux cart scaffold (customize line-item shape per tenant)
- Prisma client wiring (schema synced from emp — see `prisma/README.md`)

Module pages return `enabled: false` when the tenant feature is off; enable modules in the emp platform console.

## New portal checklist

1. Clone this repo → `Tasc-IT-Dev/{tenant}-app-main` (do not deploy this template repo for customers)
2. Copy portal Prisma schema from `tasc-app-emp` when emp schema changes (see `prisma/README.md`)
3. Set `.env.local` from `.env.example` (include Stripe keys if using billing)
4. Enable `module.portal` (+ booking / memberships / recurring_billing as needed) for the tenant
5. Ensure emp has an active `stripe_connections` row with `portal_checkout_enabled` for billing
6. `npm install && npx prisma generate && npm run dev`
7. Add tenant branding, marketing pages, and domain pack (if any)
8. Create a Vercel project linked to the new repo; set `TENANT_ID` + secrets

See [docs/TENANT_CUSTOMIZATION.md](./docs/TENANT_CUSTOMIZATION.md) for what to customize vs keep in sync via `portal-shared`.

## Env contract

| Variable | Required | Purpose |
|---|---|---|
| `TENANT_ID` | yes | Postgres `tenants.id` this deploy serves |
| `POSTGRES_URL` | yes | Shared DB with emp |
| `NEXTAUTH_SECRET` | yes | Session signing |
| `NEXTAUTH_URL` | yes | Portal public URL |
| `NEXT_PUBLIC_BASE_URL` | yes | Links in emails/PDFs |
| `STRIPE_SECRET_KEY` | for billing | Platform Stripe secret |
| `STRIPE_PUBLISHABLE_KEY` | for billing | Platform publishable key |

## Packages

- `@tasc-dev/portal-shared` — always
- Domain pack npm package — only when tenant uses that manufacturing/catalog vertical
