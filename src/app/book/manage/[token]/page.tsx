'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';

type Appointment = {
  status: string;
  start_at: string;
  end_at: string;
  guest_name: string | null;
  service_name: string;
  resource_name: string;
  location_label?: string | null;
};

export default function ManageBookingPage() {
  const params = useParams();
  const token = String(params.token || '');
  const [appointment, setAppointment] = useState<Appointment | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void fetch(`/api/public/booking/manage/${encodeURIComponent(token)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Not found');
        setAppointment(data.appointment);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Failed'));
  }, [token]);

  async function cancel() {
    setError(null);
    const res = await fetch(`/api/public/booking/manage/${encodeURIComponent(token)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Cancel failed');
      return;
    }
    setMessage('Appointment cancelled');
    setAppointment((prev) => (prev ? { ...prev, status: 'cancelled' } : prev));
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-12">
      <h1 className="text-2xl font-semibold text-white">Manage appointment</h1>
      {error ? <p className="text-sm text-rose-300">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-300">{message}</p> : null}
      {appointment ? (
        <div className="space-y-2 rounded border border-gray-800 p-4 text-gray-300">
          <p>
            <span className="text-gray-500">Status:</span> {appointment.status}
          </p>
          <p>
            <span className="text-gray-500">When:</span>{' '}
            {new Date(appointment.start_at).toLocaleString()} –{' '}
            {new Date(appointment.end_at).toLocaleTimeString()}
          </p>
          <p>
            <span className="text-gray-500">Service:</span> {appointment.service_name}
          </p>
          <p>
            <span className="text-gray-500">With:</span> {appointment.resource_name}
          </p>
          {appointment.location_label ? (
            <p>
              <span className="text-gray-500">Location:</span>{' '}
              {appointment.location_label}
            </p>
          ) : null}
          {appointment.status !== 'cancelled' ? (
            <button
              type="button"
              onClick={() => void cancel()}
              className="mt-3 rounded border border-rose-500/40 px-3 py-2 text-sm text-rose-300"
            >
              Cancel appointment
            </button>
          ) : null}
        </div>
      ) : null}
    </main>
  );
}
