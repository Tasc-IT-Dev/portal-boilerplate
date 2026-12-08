/** POST /api/booking/appointments — portal book. */

import { withApiAuth } from '@/lib/apiAuth';
import { NextResponse } from 'next/server';
import { createPortalAppointment } from '@/lib/booking/portalBookingService';
import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';

export const POST = withApiAuth(async (request, _ctx, session) => {
  try {
    const contactId = Number(session.user?.id);
    if (!Number.isFinite(contactId) || contactId <= 0) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const body = await request.json();
    const serviceId = Number(body.service_id);
    const startAt = new Date(body.start_at);
    if (!Number.isFinite(serviceId) || Number.isNaN(startAt.getTime())) {
      return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
    }

    const tenantId = getRequiredTenantId();
    const contact = await prisma.customer_contacts.findFirst({
      where: { tenant_id: BigInt(tenantId), id: BigInt(contactId) },
    });
    if (!contact) {
      return NextResponse.json({ error: 'Contact not found' }, { status: 404 });
    }

    const guestName =
      typeof body.guest_name === 'string' && body.guest_name.trim()
        ? body.guest_name.trim()
        : `${contact.first_name} ${contact.last_name}`.trim();
    const guestEmail =
      typeof body.guest_email === 'string' && body.guest_email.trim()
        ? body.guest_email.trim()
        : contact.email || '';
    if (!guestEmail) {
      return NextResponse.json({ error: 'Email required' }, { status: 400 });
    }

    const appointment = await createPortalAppointment({
      contactId,
      customerId: Number(contact.customer_id),
      serviceId,
      resourceId: body.resource_id ? Number(body.resource_id) : undefined,
      startAt,
      guestName,
      guestEmail,
      guestPhone:
        typeof body.guest_phone === 'string'
          ? body.guest_phone
          : contact.phone || undefined,
      notes: typeof body.notes === 'string' ? body.notes : undefined,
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
});
