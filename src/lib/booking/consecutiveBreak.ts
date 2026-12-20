export const CONSECUTIVE_LIMIT_MESSAGE =
  'This booking would exceed the consecutive booking limit without a required break.';

export type ConsecutiveLimit = {
  maxConsecutiveMinutes: number;
  breakMinutes: number;
};

export type ConsecutiveAppointment = {
  id?: number;
  resource_id: number;
  assigned_user_id?: number | null;
  start_at: Date;
  end_at: Date;
};

export function resourceConsecutiveLimit(resource: {
  user_id?: number | null;
  max_consecutive_minutes?: number | null;
  break_minutes?: number | null;
}): ConsecutiveLimit | null {
  if (resource.user_id == null || resource.user_id <= 0) return null;
  const max = resource.max_consecutive_minutes;
  if (max == null || !Number.isFinite(max) || max <= 0) return null;
  const brk = resource.break_minutes;
  return {
    maxConsecutiveMinutes: Math.trunc(max),
    breakMinutes:
      brk == null || !Number.isFinite(brk) ? 0 : Math.max(0, Math.trunc(brk)),
  };
}

export function appointmentsForStaffLimit(
  appointments: readonly ConsecutiveAppointment[],
  resourceId: number,
  userId: number | null | undefined,
  excludeAppointmentId?: number
): ConsecutiveAppointment[] {
  return appointments.filter((appt) => {
    if (excludeAppointmentId != null && appt.id === excludeAppointmentId) {
      return false;
    }
    if (appt.resource_id === resourceId) return true;
    return userId != null && userId > 0 && appt.assigned_user_id === userId;
  });
}

function mergeIntervals(
  intervals: Array<{ start: number; end: number }>
): Array<{ start: number; end: number }> {
  const sorted = [...intervals].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: Array<{ start: number; end: number }> = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (!last || interval.start > last.end) {
      merged.push({ start: interval.start, end: interval.end });
      continue;
    }
    last.end = Math.max(last.end, interval.end);
  }
  return merged;
}

/** True when adding this slot would exceed the staff consecutive booking limit. */
export function consecutiveLimitExceeded(params: {
  startAt: Date;
  endAt: Date;
  limit: ConsecutiveLimit;
  appointments: readonly Pick<ConsecutiveAppointment, 'start_at' | 'end_at'>[];
}): boolean {
  const candidateStart = params.startAt.getTime();
  const candidateEnd = params.endAt.getTime();
  if (!(candidateEnd > candidateStart)) return false;

  const breakMs = params.limit.breakMinutes * 60_000;
  const maxMs = params.limit.maxConsecutiveMinutes * 60_000;
  const merged = mergeIntervals([
    { start: candidateStart, end: candidateEnd },
    ...params.appointments.map((appt) => ({
      start: appt.start_at.getTime(),
      end: appt.end_at.getTime(),
    })),
  ]);

  let chainStartIdx = merged.findIndex(
    (interval) => interval.start <= candidateStart && interval.end >= candidateEnd
  );
  if (chainStartIdx < 0) {
    chainStartIdx = merged.findIndex(
      (interval) => interval.start === candidateStart && interval.end === candidateEnd
    );
  }
  if (chainStartIdx < 0) return candidateEnd - candidateStart > maxMs;

  const isConsecutiveGap = (gapMs: number) => gapMs <= 0 || gapMs < breakMs;

  let from = chainStartIdx;
  while (from > 0 && isConsecutiveGap(merged[from].start - merged[from - 1].end)) {
    from -= 1;
  }
  let to = chainStartIdx;
  while (
    to < merged.length - 1 &&
    isConsecutiveGap(merged[to + 1].start - merged[to].end)
  ) {
    to += 1;
  }

  let bookedMs = 0;
  for (let i = from; i <= to; i++) {
    bookedMs += merged[i].end - merged[i].start;
  }
  return bookedMs > maxMs;
}

export function consecutivePadMs(limit: ConsecutiveLimit | null): number {
  if (!limit) return 0;
  return Math.max(
    (limit.maxConsecutiveMinutes + limit.breakMinutes + 1) * 60_000,
    24 * 60 * 60_000
  );
}

export function consecutiveLimitForBooking(params: {
  resource: {
    user_id?: number | null;
    max_consecutive_minutes?: number | null;
    break_minutes?: number | null;
  };
  assigneeUserId?: number | null;
  staffResources: readonly {
    user_id?: number | null;
    max_consecutive_minutes?: number | null;
    break_minutes?: number | null;
  }[];
}): ConsecutiveLimit | null {
  const userId = params.assigneeUserId ?? params.resource.user_id ?? null;
  if (userId != null && userId > 0) {
    const staff = params.staffResources.find((row) => row.user_id === userId);
    if (staff) return resourceConsecutiveLimit(staff);
  }
  return resourceConsecutiveLimit(params.resource);
}

export function consecutiveQueryPadMs(
  resources: readonly {
    user_id?: number | null;
    max_consecutive_minutes?: number | null;
    break_minutes?: number | null;
  }[]
): number {
  let pad = 0;
  for (const resource of resources) {
    pad = Math.max(pad, consecutivePadMs(resourceConsecutiveLimit(resource)));
  }
  return pad;
}
