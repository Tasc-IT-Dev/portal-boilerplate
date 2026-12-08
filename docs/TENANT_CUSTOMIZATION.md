# Tenant customization guide

## Prefer `portal-shared` (do not diverge casually)

Each portal is its own `{tenant}-app-main` repo and may customize UI freely. Keep these contracts aligned via `@tasc-dev/portal-shared` when possible:

- Auth, session, lockout, password policy
- Public-route helpers / middleware matching
- Cart/checkout/order confirmation flow shape (shell)
- Booking / membership / recurring billing surfaces (module-gated APIs)
- Stripe Connect helpers / `ServiceResult` / server env

## Customize per tenant

| Area | What to change |
|---|---|
| **Branding** | `layout.tsx` metadata, fonts, colors, logo |
| **Marketing** | Add `/home`, `/contact`, articles, etc. — extend `extraPublicRoutes` in middleware |
| **Catalog / shop** | Product APIs and UI — often a tenant pack |
| **Order line items** | `cartSlice` item shape, submit-order mapping |
| **Holidays / deadlines** | Pack calendar injected into `estimateCompletionDeadline` wrapper |
| **Domain features** | Fabrication, QR — tenant-specific routes under `(shop)` |

## Module surfaces (already in this shell)

| Route | Emp feature key | Notes |
|---|---|---|
| `/booking` | `module.booking` | Authenticated contact booking |
| `/book/[slug]` | `module.booking` | Guest public booking page + manage token |
| `/membership` | `module.memberships` | Enrollment status, benefits, facility check-in |
| `/billing` | `module.recurring_billing` | Stripe Connect subscribe + webhook/status sync |
| `/register`, `/forgot-password`, `/my-account` | `module.portal` | Auth lifecycle |

Enable features on the tenant in emp. Billing needs `stripe_connections.portal_checkout_enabled`, platform Stripe env vars, and a Connect webhook to `/api/stripe/webhook`. Password reset needs `SENDGRID_TRANSACTIONAL_API_KEY` + `tenant_email_settings.from_email`.

## SWAD example

`swad-app-main` adds:

- Marketing pages (`/home`, `/benefits`, `/mesker-doors`, …)
- Door/frame catalog APIs + shop UI
- `@tasc-dev/swad-fabrication-shared` for fabrication
- Stick→LF cart conversion on order submit

Middleware extends core public routes:

```ts
isPortalPublicPath(pathname, {
  extraPublicRoutes: ['/home', '/products', '/articles', ...],
  extraPublicApiPrefixes: ['/api/articles', '/api/frame-system-details', ...],
});
```

## New tenant checklist

1. Clone `portal-boilerplate` → `{tenant}-app-main`
2. Platform: enable `module.portal` (+ booking / memberships / recurring_billing as needed)
3. Brand the shell (layout, login page) in the new repo
4. Configure Stripe Connect in emp if using `/billing`
5. Add marketing routes if needed
6. Add domain pack dependency only if tenant uses that manufacturing/catalog vertical
7. Create a Vercel project for the new repo; set `TENANT_ID` + secrets
