/** PATCH /api/billing/subscriptions/[id] — cancel at period end */

import { withApiAuth } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import { cancelPortalSubscription } from '@/lib/recurringBilling/portalRecurringService';

export const PATCH = withApiAuth(async (request, ctx, session) => {
  try {
    const contactId = Number(session?.user?.id);
    if (!Number.isFinite(contactId) || contactId <= 0) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const params = (ctx as unknown as { params?: { id?: string } })?.params;
    const subscriptionId = Number(params?.id);
    if (!Number.isFinite(subscriptionId) || subscriptionId <= 0) {
      return NextResponse.json({ error: 'Invalid id' }, { status: 400 });
    }
    const body = await request.json().catch(() => ({}));
    const result = await cancelPortalSubscription({
      contactId,
      subscriptionId,
      cancelAtPeriodEnd: body.cancel_at_period_end !== false,
    });
    return NextResponse.json(result);
  } catch (error) {
    const status =
      error && typeof error === 'object' && 'status' in error
        ? Number((error as { status: number }).status)
        : 500;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed' },
      { status: Number.isFinite(status) ? status : 500 }
    );
  }
});
