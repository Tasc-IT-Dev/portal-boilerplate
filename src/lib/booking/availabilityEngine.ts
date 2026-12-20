/**
 * Pure availability slot expansion for module.booking.
 * Inputs are UTC instants; weekly rules are interpreted in `timezone`.
 */

import type {
  BookingAppointmentRow,
  BookingAvailabilityRuleRow,
  BookingBlackoutRow,
  BookingSlot,
} from '@/lib/booking/types';
import { BOOKING_OCCUPYING_STATUSES } from '@/lib/booking/types';
import {
  CONSECUTIVE_LIMIT_MESSAGE,
  appointmentsForStaffLimit,
  consecutiveLimitExceeded,
  type ConsecutiveLimit,
} from '@/lib/booking/consecutiveBreak';

export type AvailabilityEngineInput = {
  timezone: string;
  /** Inclusive range to search (UTC). */
  rangeStart: Date;
  rangeEnd: Date;
  durationMinutes: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  capacity: number;
  resourceId: number;
  assignedUserId?: number | null;
  rules: readonly BookingAvailabilityRuleRow[];
  blackouts: readonly BookingBlackoutRow[];
  appointments: readonly Pick<
    BookingAppointmentRow,
    | 'id'
    | 'resource_id'
    | 'assigned_user_id'
    | 'status'
    | 'start_at'
    | 'end_at'
    | 'hold_expires_at'
  >[];
  consecutiveLimit?: ConsecutiveLimit | null;
  /** Slot step in minutes (default = duration). */
  stepMinutes?: number;
  now?: Date;
};

function zonedParts(
  date: Date,
  timeZone: string
): { y: number; m: number; d: number; weekday: number; minuteOfDay: number } {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(
    fmt.formatToParts(date).map((p) => [p.type, p.value])
  ) as Record<string, string>;
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  return {
    y: Number(parts.year),
    m: Number(parts.month),
    d: Number(parts.day),
    weekday: weekdayMap[parts.weekday] ?? 0,
    minuteOfDay: hour * 60 + minute,
  };
}

/** Build a UTC Date for local Y-M-D + minute-of-day in `timeZone`. */
export function zonedLocalToUtc(
  y: number,
  m: number,
  d: number,
  minuteOfDay: number,
  timeZone: string
): Date {
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  const utcGuess = new Date(Date.UTC(y, m - 1, d, hour, minute, 0));
  // Iteratively correct for timezone offset
  for (let i = 0; i < 3; i++) {
    const parts = zonedParts(utcGuess, timeZone);
    const desiredAsMinutes = ((d - 1) * 24 + hour) * 60 + minute;
    const actualAsMinutes =
      ((parts.d - 1) * 24 + Math.floor(parts.minuteOfDay / 60)) * 60 +
      (parts.minuteOfDay % 60);
    // Also account for month/year drift via ms delta of local wall clock mismatch
    const localAsUtc = Date.UTC(parts.y, parts.m - 1, parts.d, Math.floor(parts.minuteOfDay / 60), parts.minuteOfDay % 60);
    const targetAsUtc = Date.UTC(y, m - 1, d, hour, minute);
    const delta = targetAsUtc - localAsUtc;
    utcGuess.setTime(utcGuess.getTime() + delta);
    void desiredAsMinutes;
    void actualAsMinutes;
  }
  return utcGuess;
}

function addDaysYmd(y: number, m: number, d: number, days: number): { y: number; m: number; d: number } {
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
}

function intervalsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function appointmentOccupies(
  appt: Pick<BookingAppointmentRow, 'status' | 'hold_expires_at'>,
  now: Date
): boolean {
  if (!BOOKING_OCCUPYING_STATUSES.includes(appt.status)) return false;
  if (appt.status === 'held') {
    if (!appt.hold_expires_at || appt.hold_expires_at <= now) return false;
  }
  return true;
}

/**
 * Expand open slots for one resource over a date range.
 */
export function expandAvailabilitySlots(input: AvailabilityEngineInput): BookingSlot[] {
  const now = input.now ?? new Date();
  const step = Math.max(5, input.stepMinutes ?? input.durationMinutes);
  const blockBefore = Math.max(0, input.bufferBeforeMin);
  const blockAfter = Math.max(0, input.bufferAfterMin);
  const durationMs = input.durationMinutes * 60_000;
  const capacity = Math.max(1, input.capacity);

  const resourceRules = input.rules.filter((r) => r.resource_id === input.resourceId);
  const resourceBlackouts = input.blackouts.filter((b) => b.resource_id === input.resourceId);
  const occupying = input.appointments.filter(
    (a) => a.resource_id === input.resourceId && appointmentOccupies(a, now)
  );

  const slots: BookingSlot[] = [];
  const startParts = zonedParts(input.rangeStart, input.timezone);
  let cursor = { y: startParts.y, m: startParts.m, d: startParts.d };
  const endParts = zonedParts(input.rangeEnd, input.timezone);
  const endKey = endParts.y * 10_000 + endParts.m * 100 + endParts.d;
  let guard = 0;

  while (guard++ < 400) {
    const dayKey = cursor.y * 10_000 + cursor.m * 100 + cursor.d;
    if (dayKey > endKey) break;

    const noonUtc = zonedLocalToUtc(cursor.y, cursor.m, cursor.d, 12 * 60, input.timezone);
    const dayParts = zonedParts(noonUtc, input.timezone);
    const dayRules = resourceRules.filter((r) => r.weekday === dayParts.weekday);

    for (const rule of dayRules) {
      if (rule.end_minute <= rule.start_minute) continue;
      for (
        let startMin = rule.start_minute;
        startMin + input.durationMinutes <= rule.end_minute;
        startMin += step
      ) {
        const slotStart = zonedLocalToUtc(
          cursor.y,
          cursor.m,
          cursor.d,
          startMin,
          input.timezone
        );
        const slotEnd = new Date(slotStart.getTime() + durationMs);
        if (slotStart < input.rangeStart || slotEnd > input.rangeEnd) continue;
        if (slotStart < now) continue;

        const blockStart = new Date(slotStart.getTime() - blockBefore * 60_000);
        const blockEnd = new Date(slotEnd.getTime() + blockAfter * 60_000);

        const blockedByBlackout = resourceBlackouts.some((b) =>
          intervalsOverlap(blockStart, blockEnd, b.start_at, b.end_at)
        );
        if (blockedByBlackout) continue;

        const conflicts = occupying.filter((a) =>
          intervalsOverlap(blockStart, blockEnd, a.start_at, a.end_at)
        ).length;
        if (conflicts >= capacity) continue;

        if (input.consecutiveLimit) {
          const staffAppointments = appointmentsForStaffLimit(
            input.appointments.filter((a) => appointmentOccupies(a, now)),
            input.resourceId,
            input.assignedUserId
          );
          if (
            consecutiveLimitExceeded({
              startAt: slotStart,
              endAt: slotEnd,
              limit: input.consecutiveLimit,
              appointments: staffAppointments,
            })
          ) {
            continue;
          }
        }

        slots.push({
          start_at: slotStart.toISOString(),
          end_at: slotEnd.toISOString(),
          resource_id: input.resourceId,
        });
      }
    }

    cursor = addDaysYmd(cursor.y, cursor.m, cursor.d, 1);
  }

  return slots;
}

export function assertSlotFree(params: {
  startAt: Date;
  endAt: Date;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  capacity: number;
  resourceId: number;
  assignedUserId?: number | null;
  blackouts: readonly BookingBlackoutRow[];
  appointments: readonly Pick<
    BookingAppointmentRow,
    | 'resource_id'
    | 'assigned_user_id'
    | 'status'
    | 'start_at'
    | 'end_at'
    | 'hold_expires_at'
    | 'id'
  >[];
  consecutiveLimit?: ConsecutiveLimit | null;
  excludeAppointmentId?: number;
  now?: Date;
}): { ok: true } | { ok: false; reason: string } {
  const now = params.now ?? new Date();
  const blockStart = new Date(
    params.startAt.getTime() - Math.max(0, params.bufferBeforeMin) * 60_000
  );
  const blockEnd = new Date(
    params.endAt.getTime() + Math.max(0, params.bufferAfterMin) * 60_000
  );

  for (const b of params.blackouts) {
    if (b.resource_id !== params.resourceId) continue;
    if (intervalsOverlap(blockStart, blockEnd, b.start_at, b.end_at)) {
      return { ok: false, reason: 'Slot overlaps a blackout.' };
    }
  }

  const conflicts = params.appointments.filter((a) => {
    if (a.resource_id !== params.resourceId) return false;
    if (params.excludeAppointmentId != null && a.id === params.excludeAppointmentId) {
      return false;
    }
    if (!appointmentOccupies(a, now)) return false;
    return intervalsOverlap(blockStart, blockEnd, a.start_at, a.end_at);
  }).length;

  if (conflicts >= Math.max(1, params.capacity)) {
    return { ok: false, reason: 'Slot is no longer available.' };
  }

  if (params.consecutiveLimit) {
    const occupying = params.appointments.filter((a) => appointmentOccupies(a, now));
    const staffAppointments = appointmentsForStaffLimit(
      occupying,
      params.resourceId,
      params.assignedUserId,
      params.excludeAppointmentId
    );
    if (
      consecutiveLimitExceeded({
        startAt: params.startAt,
        endAt: params.endAt,
        limit: params.consecutiveLimit,
        appointments: staffAppointments,
      })
    ) {
      return { ok: false, reason: CONSECUTIVE_LIMIT_MESSAGE };
    }
  }
  return { ok: true };
}
