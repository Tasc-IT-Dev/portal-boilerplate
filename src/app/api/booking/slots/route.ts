/** GET /api/booking/slots */

import { withApiAuth } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import { listPortalSlots } from '@/lib/booking/portalBookingService';

export const GET = withApiAuth(async (request) => {
  try {
    const url = new URL(request.url);
    const serviceId = Number(url.searchParams.get('service_id'));
    const from = url.searchParams.get('from');
    const to = url.searchParams.get('to');
    if (!Number.isFinite(serviceId) || !from || !to) {
      return NextResponse.json({ error: 'Invalid query' }, { status: 400 });
    }
    const slots = await listPortalSlots({
      serviceId,
      from: new Date(from),
      to: new Date(to),
    });
    return NextResponse.json({ slots });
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
