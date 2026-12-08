import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { listPublicSlotsForSlug } from '@/lib/booking/portalPublicBookingService';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const serviceId = Number(request.nextUrl.searchParams.get('service_id'));
    const from = new Date(request.nextUrl.searchParams.get('from') || '');
    const to = new Date(request.nextUrl.searchParams.get('to') || '');
    if (!Number.isFinite(serviceId) || Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
      return NextResponse.json({ error: 'Invalid query' }, { status: 400 });
    }
    const slots = await listPublicSlotsForSlug({ slug, serviceId, from, to });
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
}
