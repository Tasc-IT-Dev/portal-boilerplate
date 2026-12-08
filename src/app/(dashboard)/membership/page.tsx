'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';

type BookingBenefit = {
  booking_service_id: number;
  service_name: string;
  member_only: boolean;
  included_per_period: number | null;
  discount_percent: number;
  used_this_period: number;
  remaining_included: number | null;
};

type Enrollment = {
  id: number;
  status: string;
  plan_name: string;
  plan_description: string | null;
  interval: string;
  grants_facility_access: boolean;
  starts_at: string;
  current_period_start: string | null;
  current_period_end: string | null;
  booking_benefits: BookingBenefit[];
};

type Facility = { id: number; name: string; code: string | null };

export default function PortalMembershipPage() {
  const { status } = useSession();
  const [enabled, setEnabled] = useState(true);
  const [enrollments, setEnrollments] = useState<Enrollment[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [grantsFacilityAccess, setGrantsFacilityAccess] = useState(false);
  const [facilityId, setFacilityId] = useState<number | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [checkingIn, setCheckingIn] = useState(false);

  const reload = useCallback(async () => {
    const res = await fetch('/api/membership');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load');
    setEnabled(data.enabled !== false);
    setEnrollments(data.enrollments ?? []);
    setFacilities(data.facilities ?? []);
    setGrantsFacilityAccess(data.grants_facility_access === true);
    if (data.facilities?.[0] && !facilityId) {
      setFacilityId(data.facilities[0].id);
    }
  }, [facilityId]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    void reload()
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed'))
      .finally(() => setLoading(false));
  }, [status, reload]);

  if (status === 'loading' || loading) {
    return <div className="p-8 text-sm text-zinc-400">Loading…</div>;
  }

  if (!enabled) {
    return (
      <div className="mx-auto max-w-2xl p-8">
        <h1 className="text-2xl font-semibold text-white">Membership</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Memberships are not enabled for this account yet.
        </p>
        <Link href="/dashboard" className="mt-4 inline-block text-sm text-rose-400 underline">
          Back to dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-8 p-6 sm:p-8">
      <div>
        <h1 className="text-2xl font-semibold text-white">My membership</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Plan status, included booking visits, and facility check-in.
        </p>
      </div>

      {error ? (
        <p className="rounded-md border border-rose-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </p>
      ) : null}
      {success ? (
        <p className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-300">
          {success}
        </p>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-lg font-medium text-white">Active enrollments</h2>
        {!enrollments.length ? (
          <p className="rounded-lg border border-zinc-800 p-4 text-sm text-zinc-500">
            No active membership enrollment on this account.
          </p>
        ) : (
          enrollments.map((e) => (
            <div
              key={e.id}
              className="space-y-3 rounded-lg border border-zinc-800 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-base font-medium text-white">{e.plan_name}</div>
                  {e.plan_description ? (
                    <p className="mt-1 text-sm text-zinc-400">{e.plan_description}</p>
                  ) : null}
                </div>
                <span className="rounded-md border border-zinc-700 px-2 py-0.5 text-xs uppercase tracking-wide text-zinc-300">
                  {e.status}
                </span>
              </div>
              <dl className="grid gap-2 text-sm text-zinc-400 sm:grid-cols-2">
                <div>
                  <dt className="text-xs uppercase tracking-wide text-zinc-500">Interval</dt>
                  <dd className="text-zinc-200">{e.interval}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-zinc-500">Period</dt>
                  <dd className="text-zinc-200">
                    {e.current_period_start
                      ? new Date(e.current_period_start).toLocaleDateString()
                      : '—'}
                    {' → '}
                    {e.current_period_end
                      ? new Date(e.current_period_end).toLocaleDateString()
                      : 'open'}
                  </dd>
                </div>
              </dl>

              {e.booking_benefits.length ? (
                <div>
                  <h3 className="text-sm font-medium text-zinc-200">Included booking visits</h3>
                  <ul className="mt-2 divide-y divide-zinc-800 rounded-md border border-zinc-800">
                    {e.booking_benefits.map((b) => (
                      <li
                        key={b.booking_service_id}
                        className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm"
                      >
                        <div>
                          <div className="text-white">{b.service_name}</div>
                          <div className="text-xs text-zinc-500">
                            {b.discount_percent}% member rate
                            {b.member_only ? ' · members only' : ''}
                          </div>
                        </div>
                        <div className="text-right text-xs text-zinc-300">
                          {b.remaining_included == null ? (
                            <span>Unlimited included</span>
                          ) : (
                            <span>
                              {b.remaining_included} remaining
                              {b.included_per_period != null
                                ? ` of ${b.included_per_period}`
                                : ''}
                            </span>
                          )}
                          {b.included_per_period != null ? (
                            <div className="text-zinc-500">Used {b.used_this_period}</div>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ))
        )}
      </section>

      {grantsFacilityAccess ? (
        <section className="space-y-3 rounded-lg border border-zinc-800 p-4">
          <h2 className="text-lg font-medium text-white">Facility check-in</h2>
          <p className="text-sm text-zinc-400">
            Check in at a location your plan grants access to.
          </p>
          {!facilities.length ? (
            <p className="text-sm text-zinc-500">No facilities available for check-in.</p>
          ) : (
            <>
              <label className="block text-sm text-zinc-300">
                Facility
                <select
                  className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
                  value={facilityId}
                  onChange={(e) =>
                    setFacilityId(e.target.value ? Number(e.target.value) : '')
                  }
                >
                  {facilities.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                      {f.code ? ` (${f.code})` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={!facilityId || checkingIn}
                className="rounded-md bg-sky-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                onClick={() => {
                  if (!facilityId) return;
                  setCheckingIn(true);
                  setError(null);
                  setSuccess(null);
                  void fetch('/api/membership/check-in', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ facility_location_id: facilityId }),
                  })
                    .then(async (res) => {
                      const data = await res.json();
                      if (!res.ok) {
                        throw new Error(data.reason || data.error || 'Check-in denied');
                      }
                      setSuccess(
                        `Checked in at ${data.check_in?.facility_name ?? 'facility'}`
                      );
                      await reload();
                    })
                    .catch((e) =>
                      setError(e instanceof Error ? e.message : 'Check-in failed')
                    )
                    .finally(() => setCheckingIn(false));
                }}
              >
                {checkingIn ? 'Checking in…' : 'Check in'}
              </button>
            </>
          )}
        </section>
      ) : null}

      <p className="text-sm text-zinc-500">
        Need an appointment?{' '}
        <Link href="/booking" className="text-rose-400 underline">
          Book with member benefits
        </Link>
      </p>
    </div>
  );
}
