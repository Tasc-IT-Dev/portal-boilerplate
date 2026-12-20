/**
 * Read connected staff Google Calendar busy time for portal/public booking.
 * Uses the same OAuth tokens stored by emp. Best-effort: returns [] on failure.
 */

import { prisma } from '@/lib/database/prisma';
import { zonedLocalToUtc } from '@/lib/booking/availabilityEngine';
import type { BookingBlackoutRow } from '@/lib/booking/types';

const GOOGLE_EVENTS_URL =
  'https://www.googleapis.com/calendar/v3/calendars/primary/events';

type GoogleCalendarApiEvent = {
  id?: string;
  status?: string;
  summary?: string;
  transparency?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: Array<{ self?: boolean; responseStatus?: string }>;
};

type BusyInterval = { startAt: Date; endAt: Date };

function n(v: bigint | number): number {
  return typeof v === 'bigint' ? Number(v) : v;
}

function parseDateOnly(
  value: string
): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

function eventToBusy(
  event: GoogleCalendarApiEvent,
  timezone: string,
  skipEventIds: Set<string>
): BusyInterval | null {
  if (!event.id || skipEventIds.has(event.id)) return null;
  if (event.status === 'cancelled') return null;
  if (event.transparency === 'transparent') return null;
  if (
    event.attendees?.some(
      (attendee) => attendee.self && attendee.responseStatus === 'declined'
    )
  ) {
    return null;
  }
  if (event.start?.date && event.end?.date) {
    const start = parseDateOnly(event.start.date);
    const end = parseDateOnly(event.end.date);
    if (!start || !end) return null;
    const startAt = zonedLocalToUtc(start.y, start.m, start.d, 0, timezone);
    const endAt = zonedLocalToUtc(end.y, end.m, end.d, 0, timezone);
    return endAt > startAt ? { startAt, endAt } : null;
  }
  if (!event.start?.dateTime || !event.end?.dateTime) return null;
  const startAt = new Date(event.start.dateTime);
  const endAt = new Date(event.end.dateTime);
  if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
    return null;
  }
  return endAt > startAt ? { startAt, endAt } : null;
}

async function refreshAccessToken(refreshToken: string): Promise<{
  accessToken: string;
  expiresIn?: number;
  refreshToken?: string;
} | null> {
  const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim() ?? '';
  const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim() ?? '';
  if (!clientId || !clientSecret) return null;
  const body = new URLSearchParams({
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
    grant_type: 'refresh_token',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
  };
  if (!res.ok || !data.access_token) return null;
  return {
    accessToken: data.access_token,
    expiresIn: data.expires_in,
    refreshToken: data.refresh_token,
  };
}

async function getAccessToken(
  tenantId: number,
  userId: number
): Promise<string | null> {
  const connection = await prisma.user_google_calendar_connections.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      user_id: BigInt(userId),
      is_active: true,
    },
  });
  if (!connection) return null;
  const scopes = connection.scopes ?? '';
  if (
    !scopes.includes('https://www.googleapis.com/auth/calendar.events') &&
    !scopes.includes('https://www.googleapis.com/auth/calendar.events.readonly') &&
    !scopes.includes('https://www.googleapis.com/auth/calendar.readonly') &&
    !scopes.split(/\s+/).includes('https://www.googleapis.com/auth/calendar')
  ) {
    return null;
  }
  const skewMs = 60_000;
  const expiresAt = connection.access_token_expires_at?.getTime() ?? 0;
  if (connection.access_token && expiresAt > Date.now() + skewMs) {
    return connection.access_token;
  }
  const refreshed = await refreshAccessToken(connection.refresh_token);
  if (!refreshed) return null;
  await prisma.user_google_calendar_connections.update({
    where: { id: connection.id },
    data: {
      access_token: refreshed.accessToken,
      access_token_expires_at:
        typeof refreshed.expiresIn === 'number' && refreshed.expiresIn > 0
          ? new Date(Date.now() + refreshed.expiresIn * 1000)
          : null,
      ...(refreshed.refreshToken
        ? { refresh_token: refreshed.refreshToken }
        : {}),
      updated_at: new Date(),
    },
  });
  return refreshed.accessToken;
}

async function listMappedEventIds(
  tenantId: number,
  userId: number
): Promise<string[]> {
  const rows = await prisma.booking_appointment_google_events.findMany({
    where: {
      tenant_id: BigInt(tenantId),
      user_id: BigInt(userId),
    },
    select: { google_event_id: true },
  });
  return rows.map((row) => row.google_event_id);
}

async function listBusyForUser(params: {
  tenantId: number;
  userId: number;
  from: Date;
  to: Date;
  timezone: string;
}): Promise<BusyInterval[]> {
  try {
    const accessToken = await getAccessToken(params.tenantId, params.userId);
    if (!accessToken) return [];
    const skipEventIds = new Set(
      await listMappedEventIds(params.tenantId, params.userId)
    );
    const intervals: BusyInterval[] = [];
    let pageToken: string | undefined;
    do {
      const url = new URL(GOOGLE_EVENTS_URL);
      url.searchParams.set('singleEvents', 'true');
      url.searchParams.set('orderBy', 'startTime');
      url.searchParams.set('maxResults', '250');
      url.searchParams.set('timeMin', params.from.toISOString());
      url.searchParams.set('timeMax', params.to.toISOString());
      if (pageToken) url.searchParams.set('pageToken', pageToken);
      const res = await fetch(url.toString(), {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) return [];
      const data = (await res.json().catch(() => ({}))) as {
        items?: GoogleCalendarApiEvent[];
        nextPageToken?: string;
      };
      for (const event of data.items ?? []) {
        const busy = eventToBusy(event, params.timezone, skipEventIds);
        if (busy) intervals.push(busy);
      }
      pageToken = data.nextPageToken;
    } while (pageToken);
    return intervals;
  } catch {
    return [];
  }
}

export async function googleBusyUserIdsForPortalResource(params: {
  tenantId: number;
  resourceId: number;
  resourceUserId: number | null;
}): Promise<number[]> {
  if (params.resourceUserId != null && params.resourceUserId > 0) {
    return [params.resourceUserId];
  }
  const rows = await prisma.$queryRaw<Array<{ assigned_user_id: bigint }>>`
    SELECT DISTINCT assigned_user_id
    FROM booking_availability_rules
    WHERE tenant_id = ${BigInt(params.tenantId)}
      AND resource_id = ${BigInt(params.resourceId)}
      AND assigned_user_id IS NOT NULL
  `;
  return rows.map((row) => n(row.assigned_user_id)).filter((id) => id > 0);
}

export async function listGoogleBusyBlackoutsForResource(params: {
  tenantId: number;
  resourceId: number;
  resourceUserId: number | null;
  timezone: string;
  from: Date;
  to: Date;
}): Promise<BookingBlackoutRow[]> {
  const userIds = await googleBusyUserIdsForPortalResource(params);
  if (!userIds.length) return [];

  const busyByUser = await Promise.all(
    userIds.map((userId) =>
      listBusyForUser({
        tenantId: params.tenantId,
        userId,
        from: params.from,
        to: params.to,
        timezone: params.timezone,
      })
    )
  );

  const intervals =
    userIds.length === 1
      ? busyByUser[0]
      : intersectBusyIntervals(busyByUser);

  return intervals.map((interval, index) => ({
    id: -(index + 1),
    tenant_id: params.tenantId,
    resource_id: params.resourceId,
    start_at: interval.startAt,
    end_at: interval.endAt,
    reason: 'Google Calendar',
  }));
}

/** Busy only when every staff calendar is busy (room can still book if one person is free). */
function intersectBusyIntervals(groups: BusyInterval[][]): BusyInterval[] {
  if (!groups.length) return [];
  let current = groups[0] ?? [];
  for (let i = 1; i < groups.length; i++) {
    const next: BusyInterval[] = [];
    for (const a of current) {
      for (const b of groups[i] ?? []) {
        const startAt = a.startAt > b.startAt ? a.startAt : b.startAt;
        const endAt = a.endAt < b.endAt ? a.endAt : b.endAt;
        if (endAt > startAt) next.push({ startAt, endAt });
      }
    }
    current = next;
  }
  return current;
}
