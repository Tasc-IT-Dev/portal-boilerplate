/**
 * Portal membership channel — same tables as emp module.memberships.
 */

import { prisma, Prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';
import {
  countRedemptionsInPeriod,
  isMembershipsModuleEnabled,
  periodKeyForEnrollment,
} from '@/lib/memberships/bookingBenefits';

function n(v: bigint | number): number {
  return typeof v === 'bigint' ? Number(v) : v;
}

function isActiveEnrollment(
  row: {
    status: string;
    starts_at: Date;
    current_period_end: Date | null;
  },
  at: Date
): boolean {
  return (
    row.status === 'active' &&
    row.starts_at <= at &&
    (row.current_period_end == null || row.current_period_end >= at)
  );
}

export async function listPortalMembershipStatus(contactId: number) {
  const tenantId = getRequiredTenantId();
  if (!(await isMembershipsModuleEnabled(tenantId))) {
    return {
      enabled: false as const,
      enrollments: [] as const,
      facilities: [] as const,
      grants_facility_access: false,
    };
  }

  const at = new Date();
  const contact = await prisma.customer_contacts.findFirst({
    where: { tenant_id: BigInt(tenantId), id: BigInt(contactId) },
    select: { id: true, customer_id: true },
  });
  if (!contact) {
    throw Object.assign(new Error('Contact not found'), { status: 404 });
  }

  const enrollmentRows = await prisma.membership_enrollments.findMany({
    where: {
      tenant_id: BigInt(tenantId),
      OR: [
        { contact_id: BigInt(contactId) },
        { customer_id: contact.customer_id },
      ],
      status: 'active',
    },
    include: {
      plans: {
        include: {
          plan_facilities: { select: { facility_location_id: true } },
          plan_booking_benefits: {
            include: {
              booking_services: { select: { id: true, name: true } },
            },
          },
        },
      },
    },
    orderBy: [{ starts_at: 'desc' }, { id: 'desc' }],
  });

  const active = enrollmentRows.filter((e) => isActiveEnrollment(e, at));

  const enrollments = await Promise.all(
    active.map(async (e) => {
      const periodKey = periodKeyForEnrollment({
        periodStart: e.current_period_start,
        periodEnd: e.current_period_end,
        at,
      });
      const benefits = await Promise.all(
        e.plans.plan_booking_benefits.map(async (b) => {
          const included = b.included_per_period;
          let used = 0;
          let remaining: number | null = null;
          if (included == null) {
            remaining = null; // unlimited
          } else if (included > 0) {
            used = await countRedemptionsInPeriod(
              tenantId,
              n(e.id),
              n(b.booking_service_id),
              periodKey
            );
            remaining = Math.max(0, included - used);
          } else {
            remaining = 0;
          }
          return {
            booking_service_id: n(b.booking_service_id),
            service_name: b.booking_services.name,
            member_only: b.member_only,
            included_per_period: included,
            discount_percent: b.discount_percent,
            used_this_period: used,
            remaining_included: remaining,
          };
        })
      );

      return {
        id: n(e.id),
        status: e.status,
        plan_id: n(e.plan_id),
        plan_name: e.plans.name,
        plan_description: e.plans.description,
        interval: e.plans.interval,
        grants_facility_access: e.plans.grants_facility_access,
        facility_location_ids: e.plans.plan_facilities.map((f) =>
          n(f.facility_location_id)
        ),
        starts_at: e.starts_at.toISOString(),
        current_period_start: e.current_period_start?.toISOString() ?? null,
        current_period_end: e.current_period_end?.toISOString() ?? null,
        period_key: periodKey,
        booking_benefits: benefits,
      };
    })
  );

  const grantedFacilityIds = new Set<number>();
  let grantsFacilityAccess = false;
  for (const e of enrollments) {
    if (!e.grants_facility_access) continue;
    grantsFacilityAccess = true;
    for (const id of e.facility_location_ids) grantedFacilityIds.add(id);
  }

  const allFacilities = await prisma.membership_facility_locations.findMany({
    where: { tenant_id: BigInt(tenantId), is_active: true },
    orderBy: [{ sort_order: 'asc' }, { name: 'asc' }, { id: 'asc' }],
  });

  // Empty plan facility list = all active facilities granted.
  const facilities = allFacilities
    .filter((f) => {
      if (!grantsFacilityAccess) return false;
      if (grantedFacilityIds.size === 0) {
        // Plan(s) grant access with no facility restriction.
        return enrollments.some(
          (e) => e.grants_facility_access && e.facility_location_ids.length === 0
        );
      }
      const unrestricted = enrollments.some(
        (e) => e.grants_facility_access && e.facility_location_ids.length === 0
      );
      return unrestricted || grantedFacilityIds.has(n(f.id));
    })
    .map((f) => ({
      id: n(f.id),
      name: f.name,
      code: f.code,
    }));

  return {
    enabled: true as const,
    enrollments,
    facilities,
    grants_facility_access: grantsFacilityAccess,
  };
}

export async function listPortalCheckInFacilities(contactId: number) {
  const status = await listPortalMembershipStatus(contactId);
  if (!status.enabled) {
    return { enabled: false as const, facilities: [] as const };
  }
  return {
    enabled: true as const,
    facilities: status.facilities,
  };
}

async function findEligibleEnrollmentForCheckIn(
  tenantId: number,
  contactId: number,
  facilityLocationId: number,
  at: Date
) {
  const rows = await prisma.membership_enrollments.findMany({
    where: {
      tenant_id: BigInt(tenantId),
      contact_id: BigInt(contactId),
      status: 'active',
      starts_at: { lte: at },
      OR: [{ current_period_end: null }, { current_period_end: { gte: at } }],
    },
    include: {
      plans: {
        include: {
          plan_facilities: { select: { facility_location_id: true } },
        },
      },
    },
    orderBy: { starts_at: 'desc' },
  });

  for (const row of rows) {
    const plan = row.plans;
    if (!plan?.grants_facility_access) continue;
    const facilityIds = (plan.plan_facilities ?? []).map((f) =>
      n(f.facility_location_id)
    );
    if (facilityIds.length > 0 && !facilityIds.includes(facilityLocationId)) {
      continue;
    }
    return row;
  }
  return null;
}

export async function portalCheckIn(params: {
  contactId: number;
  facilityLocationId: number;
}) {
  const tenantId = getRequiredTenantId();
  if (!(await isMembershipsModuleEnabled(tenantId))) {
    throw Object.assign(new Error('Memberships are not available'), {
      status: 403,
    });
  }

  const at = new Date();
  const facility = await prisma.membership_facility_locations.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      id: BigInt(params.facilityLocationId),
      is_active: true,
    },
  });
  if (!facility) {
    throw Object.assign(new Error('Facility not found or inactive'), {
      status: 404,
    });
  }

  const contact = await prisma.customer_contacts.findFirst({
    where: { tenant_id: BigInt(tenantId), id: BigInt(params.contactId) },
    select: { id: true },
  });
  if (!contact) {
    throw Object.assign(new Error('Contact not found'), { status: 404 });
  }

  const enrollment = await findEligibleEnrollmentForCheckIn(
    tenantId,
    params.contactId,
    params.facilityLocationId,
    at
  );

  if (!enrollment) {
    const denyReason = 'No active enrollment with access to this facility';
    const accessEvent = await prisma.membership_access_events.create({
      data: {
        tenant_id: BigInt(tenantId),
        contact_id: BigInt(params.contactId),
        facility_location_id: BigInt(params.facilityLocationId),
        event_type: 'deny',
        reason: denyReason,
        payload: { method: 'portal' } as Prisma.InputJsonValue,
      },
    });
    return {
      allowed: false as const,
      reason: denyReason,
      access_event: {
        id: n(accessEvent.id),
        event_type: accessEvent.event_type,
        reason: accessEvent.reason,
        created_at: accessEvent.created_at.toISOString(),
      },
    };
  }

  const checkIn = await prisma.membership_check_ins.create({
    data: {
      tenant_id: BigInt(tenantId),
      contact_id: BigInt(params.contactId),
      facility_location_id: BigInt(params.facilityLocationId),
      enrollment_id: enrollment.id,
      checked_in_at: at,
      method: 'portal',
      staff_user_id: null,
    },
  });

  const accessEvent = await prisma.membership_access_events.create({
    data: {
      tenant_id: BigInt(tenantId),
      contact_id: BigInt(params.contactId),
      enrollment_id: enrollment.id,
      facility_location_id: BigInt(params.facilityLocationId),
      event_type: 'check_in',
      payload: {
        method: 'portal',
        check_in_id: n(checkIn.id),
      } as Prisma.InputJsonValue,
    },
  });

  return {
    allowed: true as const,
    check_in: {
      id: n(checkIn.id),
      facility_location_id: n(checkIn.facility_location_id),
      facility_name: facility.name,
      checked_in_at: checkIn.checked_in_at.toISOString(),
      method: checkIn.method,
      enrollment_id: n(enrollment.id),
    },
    access_event: {
      id: n(accessEvent.id),
      event_type: accessEvent.event_type,
      created_at: accessEvent.created_at.toISOString(),
    },
    enrollment: {
      id: n(enrollment.id),
      plan_name: enrollment.plans.name,
      status: enrollment.status,
    },
  };
}
