/**
 * Read-only access to Stripe Connect connections created in tasc-app-emp.
 */

import { prisma } from '@/lib/database/prisma';
import type { StripeConnectionSnapshot } from '@tasc-dev/portal-shared';

function mapEnvironment(value: string): 'test' | 'live' {
  return value === 'live' || value === 'production' ? 'live' : 'test';
}

export async function findActiveStripeConnectionForTenant(
  tenantId: number
): Promise<StripeConnectionSnapshot | null> {
  const row = await prisma.stripe_connections.findFirst({
    where: { tenant_id: BigInt(tenantId), is_active: true },
  });
  if (!row) return null;
  return {
    stripeAccountId: row.stripe_account_id,
    chargesEnabled: row.charges_enabled,
    payoutsEnabled: row.payouts_enabled,
    detailsSubmitted: row.details_submitted,
    environment: mapEnvironment(row.environment),
    displayName: row.display_name,
    isActive: row.is_active,
    portalCheckoutEnabled: row.portal_checkout_enabled,
  };
}
