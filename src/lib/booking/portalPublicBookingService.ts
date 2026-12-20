/**
 * Guest booking on the portal domain (single TENANT_ID).
 * Mirrors emp public booking tables without staff session.
 */

import { randomBytes } from 'crypto';
import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';
import { assertSlotFree } from '@/lib/booking/availabilityEngine';
import { listPortalSlots } from '@/lib/booking/portalBookingService';
import { listGoogleBusyBlackoutsForResource } from '@/lib/booking/googleCalendarBusy';
import { bookingCalendarBlockMinutes } from '@/lib/booking/serviceDuration';
import {
  loadPortalConstraintAppointments,
  loadPortalStaffResources,
  mapPortalConstraintAppointments,
  mapPortalStaffResource,
  portalConsecutiveLimit,
  portalConsecutivePadMs,
  portalConstraintResourceIds,
  portalConstraintUserIds,
} from '@/lib/booking/portalConstraint';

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

export async function getPublicPageBySlug(slug: string) {
  const tenantId = getRequiredTenantId();
  if (!(await isBookingEnabled(tenantId))) {
    throw Object.assign(new Error('Booking is not available'), { status: 403 });
  }
  const page = await prisma.booking_pages.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      slug,
      is_active: true,
    },
    include: {
      page_services: { select: { service_id: true } },
    },
  });
  if (!page) {
    throw Object.assign(new Error('Not found'), { status: 404 });
  }
  const serviceIds = page.page_services.map((s) => s.service_id);
  const services = await prisma.booking_services.findMany({
    where: {
      tenant_id: BigInt(tenantId),
      is_active: true,
      id: { in: serviceIds },
    },
    orderBy: [{ sort_order: 'asc' }, { id: 'asc' }],
  });
  return {
    page: {
      slug: page.slug,
      title: page.title,
      description: page.description,
      timezone: page.timezone,
      cancel_policy_minutes: page.cancel_policy_minutes,
    },
    services: services.map((s) => ({
      id: n(s.id),
      name: s.name,
      description: s.description,
      duration_minutes: s.duration_minutes,
    })),
  };
}

export async function listPublicSlotsForSlug(params: {
  slug: string;
  serviceId: number;
  from: Date;
  to: Date;
}) {
  const page = await getPublicPageBySlug(params.slug);
  if (!page.services.some((s) => s.id === params.serviceId)) {
    throw Object.assign(new Error('Service not on this page'), { status: 400 });
  }
  return listPortalSlots({
    serviceId: params.serviceId,
    from: params.from,
    to: params.to,
  });
}

export async function createPublicAppointment(params: {
  slug: string;
  serviceId: number;
  resourceId?: number;
  startAt: Date;
  guestName: string;
  guestEmail: string;
  guestPhone?: string;
  notes?: string;
}) {
  const tenantId = getRequiredTenantId();
  const pageData = await getPublicPageBySlug(params.slug);
  if (!pageData.services.some((s) => s.id === params.serviceId)) {
    throw Object.assign(new Error('Service not on this page'), { status: 400 });
  }

  const page = await prisma.booking_pages.findFirst({
    where: { tenant_id: BigInt(tenantId), slug: params.slug, is_active: true },
    select: { id: true },
  });
  if (!page) throw Object.assign(new Error('Not found'), { status: 404 });

  const service = await prisma.booking_services.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      id: BigInt(params.serviceId),
      is_active: true,
    },
    include: { service_resources: { select: { resource_id: true } } },
  });
  if (!service) throw Object.assign(new Error('Service not found'), { status: 404 });

  const endAt = new Date(
    params.startAt.getTime() + bookingCalendarBlockMinutes(service) * 60_000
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

  const staffResources = await loadPortalStaffResources(tenantId);
  const padMs =
    (service.buffer_before_min + service.buffer_after_min + 1) * 60_000 +
    portalConsecutivePadMs(staffResources);
  const rangeStart = new Date(params.startAt.getTime() - padMs);
  const rangeEnd = new Date(endAt.getTime() + padMs);
  const ids = resources.map((r) => n(r.id));
  const constraintUserIds = portalConstraintUserIds(
    resources.map(mapPortalStaffResource)
  );
  const appointmentResourceIds = portalConstraintResourceIds(
    staffResources,
    ids,
    constraintUserIds
  );
  const [blackouts, appointments] = await Promise.all([
    prisma.booking_blackouts.findMany({
      where: {
        tenant_id: BigInt(tenantId),
        resource_id: { in: ids.map((id) => BigInt(id)) },
        start_at: { lt: rangeEnd },
        end_at: { gt: rangeStart },
      },
    }),
    loadPortalConstraintAppointments({
      tenantId,
      resourceIds: appointmentResourceIds,
      userIds: constraintUserIds,
      from: rangeStart,
      to: rangeEnd,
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
  const mappedAppts = mapPortalConstraintAppointments(appointments);

  let chosen: number | null = null;
  let chosenUserId: number | null = null;
  for (const resource of resources) {
    const mappedResource = mapPortalStaffResource(resource);
    const googleBlackouts = await listGoogleBusyBlackoutsForResource({
      tenantId,
      resourceId: n(resource.id),
      resourceUserId: resource.user_id == null ? null : n(resource.user_id),
      timezone: resource.timezone,
      from: rangeStart,
      to: rangeEnd,
    });
    const check = assertSlotFree({
      startAt: params.startAt,
      endAt,
      resourceId: n(resource.id),
      assignedUserId: mappedResource.user_id,
      bufferBeforeMin: service.buffer_before_min,
      bufferAfterMin: service.buffer_after_min,
      capacity: service.capacity,
      blackouts: [...mappedBlackouts, ...googleBlackouts],
      appointments: mappedAppts,
      consecutiveLimit: portalConsecutiveLimit(mappedResource, staffResources),
    });
    if (check.ok) {
      chosen = n(resource.id);
      chosenUserId = mappedResource.user_id;
      break;
    }
  }
  if (!chosen) {
    throw Object.assign(new Error('That slot is no longer available'), {
      status: 409,
    });
  }

  const created = await prisma.booking_appointments.create({
    data: {
      tenant_id: BigInt(tenantId),
      service_id: BigInt(params.serviceId),
      resource_id: BigInt(chosen),
      assigned_user_id: chosenUserId == null ? null : BigInt(chosenUserId),
      page_id: page.id,
      status: 'confirmed',
      start_at: params.startAt,
      end_at: endAt,
      guest_name: params.guestName,
      guest_email: params.guestEmail,
      guest_phone: params.guestPhone ?? null,
      source: 'public',
      manage_token: randomBytes(24).toString('hex'),
      notes: params.notes ?? null,
    },
    include: {
      services: { select: { name: true } },
      resources: { select: { name: true } },
    },
  });

  return {
    id: n(created.id),
    status: created.status,
    start_at: created.start_at.toISOString(),
    end_at: created.end_at.toISOString(),
    service_name: created.services.name,
    resource_name: created.resources.name,
    manage_token: created.manage_token,
  };
}

export async function getAppointmentByManageToken(token: string) {
  const tenantId = getRequiredTenantId();
  if (!(await isBookingEnabled(tenantId))) {
    throw Object.assign(new Error('Booking is not available'), { status: 403 });
  }
  const a = await prisma.booking_appointments.findFirst({
    where: { tenant_id: BigInt(tenantId), manage_token: token },
    include: {
      services: { select: { name: true } },
      resources: { select: { name: true } },
    },
  });
  if (!a) throw Object.assign(new Error('Not found'), { status: 404 });
  return {
    id: n(a.id),
    status: a.status,
    start_at: a.start_at.toISOString(),
    end_at: a.end_at.toISOString(),
    guest_name: a.guest_name,
    guest_email: a.guest_email,
    service_name: a.services.name,
    resource_name: a.resources.name,
    manage_token: a.manage_token,
  };
}

export async function cancelAppointmentByManageToken(token: string) {
  const tenantId = getRequiredTenantId();
  const a = await prisma.booking_appointments.findFirst({
    where: { tenant_id: BigInt(tenantId), manage_token: token },
  });
  if (!a) throw Object.assign(new Error('Not found'), { status: 404 });
  if (a.status === 'cancelled') {
    return { ok: true as const, status: 'cancelled' };
  }
  await prisma.booking_appointments.update({
    where: { id: a.id },
    data: {
      status: 'cancelled',
      cancelled_at: new Date(),
      updated_at: new Date(),
    },
  });
  return { ok: true as const, status: 'cancelled' };
}
