/** POST /api/membership/check-in — portal member facility check-in. */

import { withApiAuth } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import { portalCheckIn } from '@/lib/memberships/portalMembershipService';

export const POST = withApiAuth(async (request, _ctx, session) => {
  try {
    const contactId = Number(session?.user?.id);
    if (!Number.isFinite(contactId) || contactId <= 0) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const facilityLocationId = Number(body.facility_location_id);
    if (!Number.isFinite(facilityLocationId) || facilityLocationId <= 0) {
      return NextResponse.json(
        { error: 'facility_location_id required' },
        { status: 400 }
      );
    }

    const result = await portalCheckIn({
      contactId,
      facilityLocationId,
    });

    if (!result.allowed) {
      return NextResponse.json(result, { status: 403 });
    }
    return NextResponse.json(result, { status: 201 });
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
