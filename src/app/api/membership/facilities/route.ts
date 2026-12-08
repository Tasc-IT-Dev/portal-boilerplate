/** GET /api/membership/facilities — facilities available for portal check-in. */

import { withApiAuth } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import { listPortalCheckInFacilities } from '@/lib/memberships/portalMembershipService';

export const GET = withApiAuth(async (_request, _ctx, session) => {
  try {
    const contactId = Number(session?.user?.id);
    if (!Number.isFinite(contactId) || contactId <= 0) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const data = await listPortalCheckInFacilities(contactId);
    return NextResponse.json(data);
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
