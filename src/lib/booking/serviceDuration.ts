/** Minutes the appointment occupies on the calendar. */
export function bookingCalendarBlockMinutes(service: {
  duration_minutes: number;
  block_minutes?: number | null;
}): number {
  const duration = Math.max(1, Math.trunc(service.duration_minutes) || 1);
  const raw = service.block_minutes;
  if (raw == null || !Number.isFinite(raw) || raw <= 0) return duration;
  return Math.max(duration, Math.trunc(raw));
}
