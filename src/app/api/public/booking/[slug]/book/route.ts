import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createPublicAppointment } from '@/lib/booking/portalPublicBookingService';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await context.params;
    const body = await request.json();
    const serviceId = Number(body.service_id);
    const startAt = new Date(body.start_at);
    const guestName = String(body.guest_name || '').trim();
    const guestEmail = String(body.guest_email || '').trim();
    if (
      !Number.isFinite(serviceId) ||
      Number.isNaN(startAt.getTime()) ||
      !guestName ||
      !guestEmail
    ) {
      return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
    }
    const appointment = await createPublicAppointment({
      slug,
      serviceId,
      resourceId: body.resource_id ? Number(body.resource_id) : undefined,
      startAt,
      guestName,
      guestEmail,
      guestPhone: typeof body.guest_phone === 'string' ? body.guest_phone : undefined,
      notes: typeof body.notes === 'string' ? body.notes : undefined,
      bookingLocationId:
        body.booking_location_id != null && body.booking_location_id !== ''
          ? Number(body.booking_location_id)
          : undefined,
    });
    return NextResponse.json({ appointment }, { status: 201 });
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
