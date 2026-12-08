/**
 * Soft bridge: memberships → booking eligibility / included-visit redemptions.
 * Thin portal copy of emp `src/lib/memberships/bookingBenefits.ts`.
 * No-ops when module.memberships is off.
 */

import { prisma } from '@/lib/database/prisma';
import type { MembershipPlanBookingBenefitRow } from '@/lib/memberships/types';

export type MembershipBookingBenefitResolution =
  | { ok: true; membershipsOff: true }
  | {
      ok: true;
      membershipsOff: false;
      memberOnlyBlocked: false;
      enrollmentId: number | null;
      benefit: MembershipPlanBookingBenefitRow | null;
      discountPercent: number;
      redeemIncluded: boolean;
      periodKey: string | null;
    }
  | { ok: false; error: string; memberOnlyBlocked: true };

function n(v: bigint | number): number {
  return typeof v === 'bigint' ? Number(v) : v;
}

function mapBenefit(row: {
  id: bigint;
  tenant_id: bigint;
  plan_id: bigint;
  booking_service_id: bigint;
  member_only: boolean;
  included_per_period: number | null;
  discount_percent: number;
  created_at: Date;
  updated_at: Date;
}): MembershipPlanBookingBenefitRow {
  return {
    id: n(row.id),
    tenant_id: n(row.tenant_id),
    plan_id: n(row.plan_id),
    booking_service_id: n(row.booking_service_id),
    member_only: row.member_only,
    included_per_period: row.included_per_period,
    discount_percent: row.discount_percent,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

async function isMembershipsModuleEnabled(tenantId: number): Promise<boolean> {
  const row = await prisma.tenant_features.findUnique({
    where: {
      tenant_id_feature_key: {
        tenant_id: BigInt(tenantId),
        feature_key: 'module.memberships',
      },
    },
    select: { enabled: true },
  });
  return row?.enabled === true;
}

function periodKeyForEnrollment(params: {
  periodStart: Date | null;
  periodEnd: Date | null;
  at: Date;
}): string {
  if (params.periodStart) {
    return params.periodStart.toISOString().slice(0, 10);
  }
  return params.at.toISOString().slice(0, 7);
}

async function countRedemptionsInPeriod(
  tenantId: number,
  enrollmentId: number,
  serviceId: number,
  periodKey: string
): Promise<number> {
  return prisma.membership_booking_redemptions.count({
    where: {
      tenant_id: BigInt(tenantId),
      enrollment_id: BigInt(enrollmentId),
      booking_service_id: BigInt(serviceId),
      period_key: periodKey,
    },
  });
}

async function findActiveEnrollment(params: {
  tenantId: number;
  contactId?: number | null;
  customerId?: number | null;
  guestEmail?: string | null;
  at: Date;
}) {
  const at = params.at;
  const periodOk = {
    starts_at: { lte: at },
    OR: [{ current_period_end: null }, { current_period_end: { gte: at } }],
  };

  if (params.contactId != null) {
    const row = await prisma.membership_enrollments.findFirst({
      where: {
        tenant_id: BigInt(params.tenantId),
        contact_id: BigInt(params.contactId),
        status: 'active',
        ...periodOk,
      },
      orderBy: { starts_at: 'desc' },
    });
    if (row) return row;
  }

  if (params.customerId != null) {
    const row = await prisma.membership_enrollments.findFirst({
      where: {
        tenant_id: BigInt(params.tenantId),
        customer_id: BigInt(params.customerId),
        status: 'active',
        ...periodOk,
      },
      orderBy: { starts_at: 'desc' },
    });
    if (row) return row;
  }

  if (params.guestEmail) {
    const email = params.guestEmail.trim().toLowerCase();
    if (email) {
      const contact = await prisma.customer_contacts.findFirst({
        where: {
          tenant_id: BigInt(params.tenantId),
          email: { equals: email, mode: 'insensitive' },
          NOT: { is_active: false },
        },
        select: { id: true },
      });
      if (contact) {
        return prisma.membership_enrollments.findFirst({
          where: {
            tenant_id: BigInt(params.tenantId),
            contact_id: contact.id,
            status: 'active',
            ...periodOk,
          },
          orderBy: { starts_at: 'desc' },
        });
      }
    }
  }

  return null;
}

/**
 * Resolve whether a booker may take a service, and whether an included visit should redeem.
 */
export async function resolveMembershipBookingBenefit(params: {
  tenantId: number;
  bookingServiceId: number;
  contactId?: number | null;
  customerId?: number | null;
  guestEmail?: string | null;
  at?: Date;
}): Promise<MembershipBookingBenefitResolution> {
  const at = params.at ?? new Date();
  if (!(await isMembershipsModuleEnabled(params.tenantId))) {
    return { ok: true, membershipsOff: true };
  }

  const activePlans = await prisma.membership_plans.findMany({
    where: { tenant_id: BigInt(params.tenantId), is_active: true },
    select: { id: true },
  });
  const activePlanIds = activePlans.map((p) => p.id);

  let anyMemberOnly = false;
  if (activePlanIds.length) {
    const benefits = await prisma.membership_plan_booking_benefits.findMany({
      where: {
        tenant_id: BigInt(params.tenantId),
        plan_id: { in: activePlanIds },
        booking_service_id: BigInt(params.bookingServiceId),
      },
    });
    anyMemberOnly = benefits.some((b) => b.member_only);
  }

  const enrollment = await findActiveEnrollment({
    tenantId: params.tenantId,
    contactId: params.contactId,
    customerId: params.customerId,
    guestEmail: params.guestEmail,
    at,
  });

  if (anyMemberOnly && !enrollment) {
    return {
      ok: false,
      memberOnlyBlocked: true,
      error: 'This service is restricted to active members.',
    };
  }

  if (!enrollment) {
    return {
      ok: true,
      membershipsOff: false,
      memberOnlyBlocked: false,
      enrollmentId: null,
      benefit: null,
      discountPercent: 0,
      redeemIncluded: false,
      periodKey: null,
    };
  }

  const benefitRow = await prisma.membership_plan_booking_benefits.findFirst({
    where: {
      tenant_id: BigInt(params.tenantId),
      plan_id: enrollment.plan_id,
      booking_service_id: BigInt(params.bookingServiceId),
    },
  });
  const benefit = benefitRow ? mapBenefit(benefitRow) : null;

  if (!benefit) {
    return {
      ok: true,
      membershipsOff: false,
      memberOnlyBlocked: false,
      enrollmentId: n(enrollment.id),
      benefit: null,
      discountPercent: 0,
      redeemIncluded: false,
      periodKey: null,
    };
  }

  const periodKey = periodKeyForEnrollment({
    periodStart: enrollment.current_period_start,
    periodEnd: enrollment.current_period_end,
    at,
  });

  let redeemIncluded = false;
  if (benefit.included_per_period == null) {
    redeemIncluded = benefit.discount_percent >= 100;
  } else if (benefit.included_per_period > 0) {
    const used = await countRedemptionsInPeriod(
      params.tenantId,
      n(enrollment.id),
      params.bookingServiceId,
      periodKey
    );
    redeemIncluded = used < benefit.included_per_period;
  }

  return {
    ok: true,
    membershipsOff: false,
    memberOnlyBlocked: false,
    enrollmentId: n(enrollment.id),
    benefit,
    discountPercent: benefit.discount_percent,
    redeemIncluded,
    periodKey: redeemIncluded ? periodKey : null,
  };
}

export async function recordMembershipBookingRedemption(params: {
  tenantId: number;
  enrollmentId: number;
  appointmentId: number;
  bookingServiceId: number;
  periodKey: string;
}): Promise<void> {
  await prisma.membership_booking_redemptions.create({
    data: {
      tenant_id: BigInt(params.tenantId),
      enrollment_id: BigInt(params.enrollmentId),
      appointment_id: BigInt(params.appointmentId),
      period_key: params.periodKey,
      booking_service_id: BigInt(params.bookingServiceId),
    },
  });
}

export async function reverseMembershipBookingRedemption(params: {
  tenantId: number;
  appointmentId: number;
}): Promise<void> {
  await prisma.membership_booking_redemptions.deleteMany({
    where: {
      tenant_id: BigInt(params.tenantId),
      appointment_id: BigInt(params.appointmentId),
    },
  });
}

export { isMembershipsModuleEnabled, periodKeyForEnrollment, countRedemptionsInPeriod };
