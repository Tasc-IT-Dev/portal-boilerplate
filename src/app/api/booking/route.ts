/** GET /api/booking — portal contact booking bootstrap. */

import { withApiAuth } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import { listPortalBookingBootstrap } from '@/lib/booking/portalBookingService';

export const GET = withApiAuth(async (_request, _ctx, session) => {
  const contactId = Number(session.user?.id);
  if (!Number.isFinite(contactId) || contactId <= 0) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const data = await listPortalBookingBootstrap(contactId);
  return NextResponse.json(data);
});
