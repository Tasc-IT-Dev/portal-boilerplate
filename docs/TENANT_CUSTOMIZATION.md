# Tenant customization guide

## Keep generic (do not fork per tenant)

- Auth, session, lockout, password policy
- Middleware + CSP
- Cart/checkout/order confirmation flow shape
- Estimate list/detail/approve shell
- Dashboard + my-account shell
- Booking / membership / recurring billing surfaces (module-gated)
- `@tasc-dev/portal-shared` imports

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

1. Platform: enable `module.portal` (+ booking / memberships / recurring_billing as needed)
2. Deploy this boilerplate with `TENANT_ID` (preferred) or fork only if the site is unique
3. Brand the shell (layout, login page)
4. Configure Stripe Connect in emp if using `/billing`
5. Add marketing routes if needed
6. Add domain pack dependency only if tenant uses that manufacturing/catalog vertical
