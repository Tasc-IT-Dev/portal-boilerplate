'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { FormEvent, useCallback, useEffect, useState } from 'react';

type Service = {
  id: number;
  name: string;
  description: string | null;
  duration_minutes: number;
};
type Location = { id: number; name: string; label: string };
type Slot = { start_at: string; end_at: string; resource_id: number };

export default function PublicBookPage() {
  const params = useParams();
  const slug = String(params.slug || '');
  const [title, setTitle] = useState('');
  const [services, setServices] = useState<Service[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [bookingLocationId, setBookingLocationId] = useState<number | ''>('');
  const [serviceId, setServiceId] = useState<number | ''>('');
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selected, setSelected] = useState<Slot | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [doneToken, setDoneToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadPage = useCallback(async () => {
    const res = await fetch(`/api/public/booking/${encodeURIComponent(slug)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load');
    setTitle(data.page?.title || slug);
    setServices(data.services ?? []);
    setLocations(data.locations ?? []);
    if (data.services?.[0]) setServiceId(data.services[0].id);
  }, [slug]);

  useEffect(() => {
    void loadPage()
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed'))
      .finally(() => setLoading(false));
  }, [loadPage]);

  useEffect(() => {
    if (!serviceId) return;
    const from = new Date();
    const to = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    void fetch(
      `/api/public/booking/${encodeURIComponent(slug)}/slots?service_id=${serviceId}&from=${from.toISOString()}&to=${to.toISOString()}`
    )
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed slots');
        setSlots(data.slots ?? []);
        setSelected(null);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed slots'));
  }, [slug, serviceId]);

  async function onBook(e: FormEvent) {
    e.preventDefault();
    if (!selected || !serviceId) return;
    setError(null);
    const res = await fetch(`/api/public/booking/${encodeURIComponent(slug)}/book`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: serviceId,
        resource_id: selected.resource_id,
        start_at: selected.start_at,
        guest_name: guestName,
        guest_email: guestEmail,
        guest_phone: guestPhone || undefined,
        booking_location_id:
          bookingLocationId !== '' ? bookingLocationId : undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Booking failed');
      return;
    }
    setDoneToken(data.appointment?.manage_token ?? null);
  }

  if (loading) {
    return <main className="mx-auto max-w-2xl px-4 py-12 text-gray-400">Loading…</main>;
  }

  if (doneToken) {
    return (
      <main className="mx-auto max-w-2xl space-y-3 px-4 py-12">
        <h1 className="text-2xl font-semibold text-white">Booked</h1>
        <p className="text-gray-400">Save this link to manage your appointment:</p>
        <Link
          href={`/book/manage/${doneToken}`}
          className="text-sky-400 underline break-all"
        >
          /book/manage/{doneToken}
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-6 px-4 py-12">
      <h1 className="text-3xl font-semibold text-white">{title}</h1>
      {error ? <p className="text-sm text-rose-300">{error}</p> : null}
      <label className="block space-y-1">
        <span className="text-sm text-gray-300">Service</span>
        <select
          className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white"
          value={serviceId}
          onChange={(e) => setServiceId(Number(e.target.value))}
        >
          {services.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({s.duration_minutes} min)
            </option>
          ))}
        </select>
      </label>
      <div className="space-y-2">
        <h2 className="font-medium text-white">Available slots</h2>
        <div className="max-h-64 space-y-1 overflow-y-auto">
          {slots.slice(0, 40).map((slot) => (
            <button
              key={`${slot.resource_id}-${slot.start_at}`}
              type="button"
              onClick={() => setSelected(slot)}
              className={`block w-full rounded border px-3 py-2 text-left text-sm ${
                selected?.start_at === slot.start_at
                  ? 'border-sky-500 bg-sky-900/40 text-white'
                  : 'border-gray-800 text-gray-300'
              }`}
            >
              {new Date(slot.start_at).toLocaleString()}
            </button>
          ))}
          {!slots.length ? <p className="text-sm text-gray-500">No open slots in the next 2 weeks.</p> : null}
        </div>
      </div>
      <form onSubmit={onBook} className="space-y-3">
        {locations.length ? (
          <label className="block space-y-1">
            <span className="text-sm text-gray-300">Location (optional)</span>
            <select
              className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white"
              value={bookingLocationId}
              onChange={(e) =>
                setBookingLocationId(e.target.value ? Number(e.target.value) : '')
              }
            >
              <option value="">No preference</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <input
          required
          placeholder="Your name"
          value={guestName}
          onChange={(e) => setGuestName(e.target.value)}
          className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white"
        />
        <input
          required
          type="email"
          placeholder="Email"
          value={guestEmail}
          onChange={(e) => setGuestEmail(e.target.value)}
          className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white"
        />
        <input
          placeholder="Phone (optional)"
          value={guestPhone}
          onChange={(e) => setGuestPhone(e.target.value)}
          className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white"
        />
        <button
          type="submit"
          disabled={!selected}
          className="rounded bg-sky-700 px-4 py-2 text-white disabled:opacity-50"
        >
          Book
        </button>
      </form>
    </main>
  );
}
