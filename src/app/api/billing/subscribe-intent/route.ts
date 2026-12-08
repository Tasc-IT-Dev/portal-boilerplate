/** POST /api/billing/subscribe-intent */

import { withApiAuth } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import { createPortalSubscribeIntent } from '@/lib/recurringBilling/portalRecurringService';

export const POST = withApiAuth(async (request, _ctx, session) => {
  try {
    const contactId = Number(session?.user?.id);
    if (!Number.isFinite(contactId) || contactId <= 0) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const body = await request.json();
    const productId = Number(body.product_id);
    if (!Number.isFinite(productId) || productId <= 0) {
      return NextResponse.json({ error: 'product_id required' }, { status: 400 });
    }
    const data = await createPortalSubscribeIntent({ contactId, productId });
    return NextResponse.json(data, { status: 201 });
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
