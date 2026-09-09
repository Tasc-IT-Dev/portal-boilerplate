# Tenant customization guide

## Keep generic (do not fork per tenant)

- Auth, session, lockout, password policy
- Middleware + CSP
- Cart/checkout/order confirmation flow shape
- Estimate list/detail/approve shell
- Dashboard + my-account shell
- `@tasc-dev/portal-shared` imports

## Customize per tenant

| Area | What to change |
|---|---|
| **Branding** | `layout.tsx` metadata, fonts, colors, logo |
| **Marketing** | Add `/home`, `/contact`, articles, etc. — extend `extraPublicRoutes` in middleware |
| **Catalog / shop** | Product APIs and UI — often a tenant pack |
| **Order line items** | `cartSlice` item shape, submit-order mapping |
| **Holidays / deadlines** | Pack calendar injected into `estimateCompletionDeadline` wrapper |
| **Domain features** | Fabrication, QR, payments — tenant-specific routes under `(shop)` |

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

1. Platform: enable `module.portal` + set portal base URL
2. Deploy this boilerplate with `TENANT_ID`
3. Brand the shell (layout, login page)
4. Add marketing routes if needed
5. Add domain pack dependency only if tenant uses that manufacturing/catalog vertical
