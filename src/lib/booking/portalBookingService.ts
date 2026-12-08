/**
 * Portal booking channel — same tables as emp module.booking.
 */

import { randomBytes } from 'crypto';
import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';
import {
  assertSlotFree,
  expandAvailabilitySlots,
} from '@/lib/booking/availabilityEngine';
import { BOOKING_OCCUPYING_STATUSES } from '@/lib/booking/types';
import {
  recordMembershipBookingRedemption,
  resolveMembershipBookingBenefit,
} from '@/lib/memberships/bookingBenefits';

function n(v: bigint | number): number {
  return typeof v === 'bigint' ? Number(v) : v;
}

async function isBookingEnabled(tenantId: number): Promise<boolean> {
  const row = await prisma.tenant_features.findUnique({
    where: {
      tenant_id_feature_key: {
        tenant_id: BigInt(tenantId),
        feature_key: 'module.booking',
      },
    },
    select: { enabled: true },
  });
  return row?.enabled === true;
}

function manageToken(): string {
  return randomBytes(24).toString('hex');
}

export async function listPortalBookingBootstrap(contactId: number) {
  const tenantId = getRequiredTenantId();
  if (!(await isBookingEnabled(tenantId))) {
    return { enabled: false as const, services: [], appointments: [] };
  }

  const [services, appointments] = await Promise.all([
    prisma.booking_services.findMany({
      where: { tenant_id: BigInt(tenantId), is_active: true },
      include: { service_resources: { select: { resource_id: true } } },
      orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
    }),
    prisma.booking_appointments.findMany({
      where: {
        tenant_id: BigInt(tenantId),
        contact_id: BigInt(contactId),
        start_at: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
      include: {
        services: { select: { name: true } },
        resources: { select: { name: true } },
      },
      orderBy: { start_at: 'asc' },
    }),
  ]);

  return {
    enabled: true as const,
    services: services.map((s) => ({
      id: n(s.id),
      name: s.name,
      description: s.description,
      duration_minutes: s.duration_minutes,
      resource_ids: s.service_resources.map((r) => n(r.resource_id)),
    })),
    appointments: appointments.map((a) => ({
      id: n(a.id),
      status: a.status,
      start_at: a.start_at.toISOString(),
      end_at: a.end_at.toISOString(),
      service_name: a.services.name,
      resource_name: a.resources.name,
      manage_token: a.manage_token,
    })),
  };
}

export async function listPortalSlots(params: {
  serviceId: number;
  from: Date;
  to: Date;
}) {
  const tenantId = getRequiredTenantId();
  if (!(await isBookingEnabled(tenantId))) {
    throw Object.assign(new Error('Booking is not available'), { status: 403 });
  }

  const service = await prisma.booking_services.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      id: BigInt(params.serviceId),
      is_active: true,
    },
    include: { service_resources: { select: { resource_id: true } } },
  });
  if (!service) {
    throw Object.assign(new Error('Service not found'), { status: 404 });
  }

  const resourceIds = service.service_resources.map((r) => n(r.resource_id));
  if (!resourceIds.length) return [];

  const resources = await prisma.booking_resources.findMany({
    where: {
      tenant_id: BigInt(tenantId),
      id: { in: resourceIds.map((id) => BigInt(id)) },
      is_active: true,
    },
  });
  const ids = resources.map((r) => n(r.id));
  const [rules, blackouts, appointments] = await Promise.all([
    prisma.booking_availability_rules.findMany({
      where: {
        tenant_id: BigInt(tenantId),
        resource_id: { in: ids.map((id) => BigInt(id)) },
      },
    }),
    prisma.booking_blackouts.findMany({
      where: {
        tenant_id: BigInt(tenantId),
        resource_id: { in: ids.map((id) => BigInt(id)) },
        start_at: { lt: params.to },
        end_at: { gt: params.from },
      },
    }),
    prisma.booking_appointments.findMany({
      where: {
        tenant_id: BigInt(tenantId),
        resource_id: { in: ids.map((id) => BigInt(id)) },
        start_at: { lt: params.to },
        end_at: { gt: params.from },
      },
    }),
  ]);

  const mappedRules = rules.map((r) => ({
    id: n(r.id),
    tenant_id: tenantId,
    resource_id: n(r.resource_id),
    weekday: r.weekday,
    start_minute: r.start_minute,
    end_minute: r.end_minute,
  }));
  const mappedBlackouts = blackouts.map((b) => ({
    id: n(b.id),
    tenant_id: tenantId,
    resource_id: n(b.resource_id),
    start_at: b.start_at,
    end_at: b.end_at,
    reason: b.reason,
  }));
  const mappedAppts = appointments.map((a) => ({
    resource_id: n(a.resource_id),
    status: a.status as (typeof BOOKING_OCCUPYING_STATUSES)[number],
    start_at: a.start_at,
    end_at: a.end_at,
    hold_expires_at: a.hold_expires_at,
  }));

  const slots = [];
  for (const resource of resources) {
    slots.push(
      ...expandAvailabilitySlots({
        timezone: resource.timezone,
        rangeStart: params.from,
        rangeEnd: params.to,
        durationMinutes: service.duration_minutes,
        bufferBeforeMin: service.buffer_before_min,
        bufferAfterMin: service.buffer_after_min,
        capacity: service.capacity,
        resourceId: n(resource.id),
        rules: mappedRules,
        blackouts: mappedBlackouts,
        appointments: mappedAppts,
      })
    );
  }
  return slots.sort((a, b) => a.start_at.localeCompare(b.start_at));
}

export async function createPortalAppointment(params: {
  contactId: number;
  customerId: number | null;
  serviceId: number;
  resourceId?: number;
  startAt: Date;
  guestName: string;
  guestEmail: string;
  guestPhone?: string;
  notes?: string;
}) {
  const tenantId = getRequiredTenantId();
  if (!(await isBookingEnabled(tenantId))) {
    throw Object.assign(new Error('Booking is not available'), { status: 403 });
  }

  const service = await prisma.booking_services.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      id: BigInt(params.serviceId),
      is_active: true,
    },
    include: { service_resources: { select: { resource_id: true } } },
  });
  if (!service) {
    throw Object.assign(new Error('Service not found'), { status: 404 });
  }

  const endAt = new Date(
    params.startAt.getTime() + service.duration_minutes * 60_000
  );
  const candidateIds = params.resourceId
    ? service.service_resources
        .map((r) => n(r.resource_id))
        .filter((id) => id === params.resourceId)
    : service.service_resources.map((r) => n(r.resource_id));

  const resources = await prisma.booking_resources.findMany({
    where: {
      tenant_id: BigInt(tenantId),
      id: { in: candidateIds.map((id) => BigInt(id)) },
      is_active: true,
    },
  });

  const padMs =
    (service.buffer_before_min + service.buffer_after_min + 1) * 60_000;
  const rangeStart = new Date(params.startAt.getTime() - padMs);
  const rangeEnd = new Date(endAt.getTime() + padMs);
  const ids = resources.map((r) => n(r.id));
  const [blackouts, appointments] = await Promise.all([
    prisma.booking_blackouts.findMany({
      where: {
        tenant_id: BigInt(tenantId),
        resource_id: { in: ids.map((id) => BigInt(id)) },
        start_at: { lt: rangeEnd },
        end_at: { gt: rangeStart },
      },
    }),
    prisma.booking_appointments.findMany({
      where: {
        tenant_id: BigInt(tenantId),
        resource_id: { in: ids.map((id) => BigInt(id)) },
        start_at: { lt: rangeEnd },
        end_at: { gt: rangeStart },
      },
    }),
  ]);

  const mappedBlackouts = blackouts.map((b) => ({
    id: n(b.id),
    tenant_id: tenantId,
    resource_id: n(b.resource_id),
    start_at: b.start_at,
    end_at: b.end_at,
    reason: b.reason,
  }));
  const mappedAppts = appointments.map((a) => ({
    id: n(a.id),
    resource_id: n(a.resource_id),
    status: a.status as (typeof BOOKING_OCCUPYING_STATUSES)[number],
    start_at: a.start_at,
    end_at: a.end_at,
    hold_expires_at: a.hold_expires_at,
  }));

  let chosen: number | null = null;
  for (const resource of resources) {
    const check = assertSlotFree({
      startAt: params.startAt,
      endAt,
      bufferBeforeMin: service.buffer_before_min,
      bufferAfterMin: service.buffer_after_min,
      capacity: service.capacity,
      resourceId: n(resource.id),
      blackouts: mappedBlackouts,
      appointments: mappedAppts,
    });
    if (check.ok) {
      chosen = n(resource.id);
      break;
    }
  }
  if (chosen == null) {
    throw Object.assign(new Error('Slot is no longer available.'), { status: 409 });
  }

  const membership = await resolveMembershipBookingBenefit({
    tenantId,
    bookingServiceId: params.serviceId,
    contactId: params.contactId,
    customerId: params.customerId,
    guestEmail: params.guestEmail,
    at: params.startAt,
  });
  if (!membership.ok) {
    throw Object.assign(new Error(membership.error), { status: 403 });
  }

  let notes = params.notes?.trim() || null;
  if (
    !membership.membershipsOff &&
    membership.benefit &&
    membership.discountPercent > 0
  ) {
    const meta = `[member discount ${membership.discountPercent}%]`;
    notes = notes ? `${notes}\n${meta}` : meta;
  }

  const created = await prisma.booking_appointments.create({
    data: {
      tenant_id: BigInt(tenantId),
      service_id: BigInt(params.serviceId),
      resource_id: BigInt(chosen),
      status: 'confirmed',
      start_at: params.startAt,
      end_at: endAt,
      customer_id: params.customerId == null ? null : BigInt(params.customerId),
      contact_id: BigInt(params.contactId),
      guest_name: params.guestName,
      guest_email: params.guestEmail.toLowerCase(),
      guest_phone: params.guestPhone?.trim() || null,
      source: 'portal',
      manage_token: manageToken(),
      notes,
    },
    include: {
      services: { select: { name: true } },
      resources: { select: { name: true } },
    },
  });

  if (
    !membership.membershipsOff &&
    membership.redeemIncluded &&
    membership.enrollmentId != null &&
    membership.periodKey
  ) {
    try {
      await recordMembershipBookingRedemption({
        tenantId,
        enrollmentId: membership.enrollmentId,
        appointmentId: n(created.id),
        bookingServiceId: params.serviceId,
        periodKey: membership.periodKey,
      });
    } catch {
      // Unique appointment redemption — ignore duplicate race
    }
  }

  return {
    id: n(created.id),
    status: created.status,
    start_at: created.start_at.toISOString(),
    end_at: created.end_at.toISOString(),
    service_name: created.services.name,
    resource_name: created.resources.name,
    manage_token: created.manage_token,
    membership_redeemed:
      !membership.membershipsOff && membership.redeemIncluded === true,
  };
}
