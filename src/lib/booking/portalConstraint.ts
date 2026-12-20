import { prisma } from '@/lib/database/prisma';
import { BOOKING_OCCUPYING_STATUSES } from '@/lib/booking/types';
import {
  consecutiveLimitForBooking,
  consecutiveQueryPadMs,
} from '@/lib/booking/consecutiveBreak';

function n(v: bigint | number): number {
  return typeof v === 'bigint' ? Number(v) : v;
}

export type PortalStaffResource = {
  id: number;
  user_id: number | null;
  max_consecutive_minutes: number | null;
  break_minutes: number | null;
};

export function mapPortalStaffResource(resource: {
  id: bigint;
  user_id: bigint | null;
  max_consecutive_minutes: number | null;
  break_minutes: number | null;
}): PortalStaffResource {
  return {
    id: n(resource.id),
    user_id: resource.user_id == null ? null : n(resource.user_id),
    max_consecutive_minutes: resource.max_consecutive_minutes,
    break_minutes: resource.break_minutes,
  };
}

export async function loadPortalStaffResources(
  tenantId: number
): Promise<PortalStaffResource[]> {
  const rows = await prisma.booking_resources.findMany({
    where: { tenant_id: BigInt(tenantId) },
    select: {
      id: true,
      user_id: true,
      max_consecutive_minutes: true,
      break_minutes: true,
    },
  });
  return rows.map(mapPortalStaffResource);
}

export function portalConstraintUserIds(
  resources: readonly PortalStaffResource[]
): number[] {
  const ids: number[] = [];
  for (const resource of resources) {
    const userId = resource.user_id;
    if (userId != null && userId > 0 && !ids.includes(userId)) {
      ids.push(userId);
    }
  }
  return ids;
}

export function portalConstraintResourceIds(
  staffResources: readonly PortalStaffResource[],
  candidateIds: number[],
  userIds: number[]
): number[] {
  const ids = [...candidateIds];
  for (const resource of staffResources) {
    if (
      resource.user_id != null &&
      userIds.includes(resource.user_id) &&
      !ids.includes(resource.id)
    ) {
      ids.push(resource.id);
    }
  }
  return ids;
}

export async function loadPortalConstraintAppointments(params: {
  tenantId: number;
  resourceIds: number[];
  userIds: number[];
  from: Date;
  to: Date;
}) {
  if (!params.resourceIds.length && !params.userIds.length) return [];
  return prisma.booking_appointments.findMany({
    where: {
      tenant_id: BigInt(params.tenantId),
      start_at: { lt: params.to },
      end_at: { gt: params.from },
      OR: [
        ...(params.resourceIds.length
          ? [
              {
                resource_id: {
                  in: params.resourceIds.map((id) => BigInt(id)),
                },
              },
            ]
          : []),
        ...(params.userIds.length
          ? [
              {
                assigned_user_id: {
                  in: params.userIds.map((id) => BigInt(id)),
                },
              },
            ]
          : []),
      ],
    },
  });
}

export function mapPortalConstraintAppointments(
  appointments: Array<{
    id: bigint;
    resource_id: bigint;
    assigned_user_id: bigint | null;
    status: string;
    start_at: Date;
    end_at: Date;
    hold_expires_at: Date | null;
  }>
) {
  return appointments.map((a) => ({
    id: n(a.id),
    resource_id: n(a.resource_id),
    assigned_user_id: a.assigned_user_id == null ? null : n(a.assigned_user_id),
    status: a.status as (typeof BOOKING_OCCUPYING_STATUSES)[number],
    start_at: a.start_at,
    end_at: a.end_at,
    hold_expires_at: a.hold_expires_at,
  }));
}

export function portalConsecutivePadMs(
  staffResources: readonly PortalStaffResource[]
): number {
  return consecutiveQueryPadMs(staffResources);
}

export function portalConsecutiveLimit(
  resource: PortalStaffResource,
  staffResources: readonly PortalStaffResource[]
) {
  return consecutiveLimitForBooking({
    resource,
    assigneeUserId: resource.user_id,
    staffResources,
  });
}
