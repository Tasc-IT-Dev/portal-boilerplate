'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';

type Service = {
  id: number;
  name: string;
  description: string | null;
  duration_minutes: number;
};

type Appointment = {
  id: number;
  status: string;
  start_at: string;
  end_at: string;
  service_name: string;
  resource_name: string;
  manage_token: string;
};

type Slot = { start_at: string; end_at: string; resource_id: number };

export default function PortalBookingPage() {
  const { status } = useSession();
  const [enabled, setEnabled] = useState(true);
  const [canBookOnline, setCanBookOnline] = useState(true);
  const [services, setServices] = useState<Service[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [serviceId, setServiceId] = useState<number | ''>('');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selected, setSelected] = useState<Slot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const reload = useCallback(async () => {
    const res = await fetch('/api/booking');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load');
    setEnabled(data.enabled !== false);
    setCanBookOnline(data.can_book_online !== false);
    setServices(data.services ?? []);
    setAppointments(data.appointments ?? []);
    if (data.services?.[0] && !serviceId) setServiceId(data.services[0].id);
  }, [serviceId]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    void reload()
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed'))
      .finally(() => setLoading(false));
  }, [status, reload]);

  useEffect(() => {
    if (!serviceId || !canBookOnline) return;
    const from = new Date();
    const to = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    const url = new URL('/api/booking/slots', window.location.origin);
    url.searchParams.set('service_id', String(serviceId));
    url.searchParams.set('from', from.toISOString());
    url.searchParams.set('to', to.toISOString());
    void fetch(url)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Slots failed');
        setSlots(data.slots ?? []);
        setSelected(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Slots failed'));
  }, [serviceId, canBookOnline]);

  if (status === 'loading' || loading) {
    return <div className="p-8 text-sm text-zinc-400">Loading…</div>;
  }

  if (!enabled) {
    return (
      <div className="mx-auto max-w-2xl p-8">
        <h1 className="text-2xl font-semibold text-white">Booking</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Online booking is not enabled for this account yet.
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
        <h1 className="text-2xl font-semibold text-white">Book an appointment</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Choose a service and open time. Your account details are used for confirmation.
        </p>
      </div>

      {error ? (
        <p className="rounded-md border border-rose-500/40 bg-red-500/10 p-3 text-sm text-red-300">
          {error}
        </p>
      ) : null}

      {!canBookOnline ? (
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
          Your contact is not set up for online booking. You can still view existing appointments
          below; ask your provider to enable &ldquo;Can book online&rdquo; on your contact.
        </p>
      ) : null}

      <section
        className={
          canBookOnline
            ? 'space-y-3 rounded-lg border border-zinc-800 p-4'
            : 'hidden'
        }
      >
        <label className="block text-sm text-zinc-300">
          Service
          <select
            className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-white"
            value={serviceId}
            onChange={(e) => setServiceId(e.target.value ? Number(e.target.value) : '')}
          >
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.duration_minutes} min)
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap gap-2">
          {slots.slice(0, 40).map((slot) => {
            const active = selected?.start_at === slot.start_at;
            return (
              <button
                key={`${slot.start_at}-${slot.resource_id}`}
                type="button"
                className={
                  active
                    ? 'rounded-md bg-sky-700 px-2 py-1 text-xs text-white'
                    : 'rounded-md border border-zinc-700 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-800'
                }
                onClick={() => setSelected(slot)}
              >
                {new Date(slot.start_at).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </button>
            );
          })}
          {!slots.length ? (
            <p className="text-sm text-zinc-500">No open slots in the next two weeks.</p>
          ) : null}
        </div>

        <button
          type="button"
          disabled={!selected || submitting}
          className="rounded-md bg-sky-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          onClick={() => {
            if (!selected || !serviceId) return;
            setSubmitting(true);
            setError(null);
            void fetch('/api/booking/appointments', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                service_id: serviceId,
                resource_id: selected.resource_id,
                start_at: selected.start_at,
              }),
            })
              .then(async (res) => {
                const data = await res.json();
                if (!res.ok) throw new Error(data.error || 'Booking failed');
                await reload();
                setSelected(null);
              })
              .catch((e) => setError(e instanceof Error ? e.message : 'Booking failed'))
              .finally(() => setSubmitting(false));
          }}
        >
          {submitting ? 'Booking…' : 'Confirm booking'}
        </button>
      </section>

      <section>
        <h2 className="text-lg font-medium text-white">My appointments</h2>
        <ul className="mt-3 divide-y divide-zinc-800 rounded-lg border border-zinc-800">
          {appointments.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <div>
                <div className="text-white">{a.service_name}</div>
                <div className="text-xs text-zinc-400">
                  {new Date(a.start_at).toLocaleString()} · {a.status}
                </div>
              </div>
              <span className="text-xs text-zinc-500">{a.resource_name}</span>
            </li>
          ))}
          {!appointments.length ? (
            <li className="p-3 text-sm text-zinc-500">No upcoming appointments.</li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
