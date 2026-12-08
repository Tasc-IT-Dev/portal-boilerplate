'use client';

import Link from 'next/link';
import { FormEvent, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import { validatePassword } from '@/lib/passwordPolicy';

export default function MyAccountPage() {
  const { data: session, status, update } = useSession();
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (session?.user) {
      setEmail(session.user.email || '');
    }
  }, [session]);

  async function saveContact(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    const res = await fetch('/api/auth/update-contact-info', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, phone }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || 'Update failed');
      return;
    }
    setInfoMsg(data.message);
    await update();
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setPwMsg(null);
    const validation = validatePassword(newPassword);
    if (!validation.valid) {
      setError(validation.errors.join(', ') || 'Password is too weak');
      return;
    }
    const res = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(
        Array.isArray(data.errors) ? data.errors.join(', ') : data.error || 'Password change failed'
      );
      return;
    }
    setPwMsg(data.message);
    setCurrentPassword('');
    setNewPassword('');
  }

  if (status === 'loading') {
    return <main className="mx-auto max-w-3xl px-4 py-12 text-gray-400">Loading…</main>;
  }
  if (status !== 'authenticated') {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12">
        <Link href="/login" className="text-sky-400 underline">
          Sign in
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-12">
      <div>
        <h1 className="text-3xl font-semibold text-white">My account</h1>
        <p className="mt-1 text-gray-400">
          {session.user.firstName} {session.user.lastName}
        </p>
        <Link href="/dashboard" className="mt-2 inline-block text-sm text-sky-400 underline">
          Back to dashboard
        </Link>
      </div>

      {error ? <p className="text-sm text-rose-300">{error}</p> : null}

      <form onSubmit={saveContact} className="space-y-3 rounded-lg border border-gray-800 p-4">
        <h2 className="font-medium text-white">Contact info</h2>
        {infoMsg ? <p className="text-sm text-emerald-300">{infoMsg}</p> : null}
        <label className="block space-y-1">
          <span className="text-sm text-gray-300">Email</span>
          <input
            className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm text-gray-300">Phone</span>
          <input
            className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />
        </label>
        <button type="submit" className="rounded bg-sky-700 px-3 py-2 text-sm text-white">
          Save contact
        </button>
      </form>

      <form onSubmit={changePassword} className="space-y-3 rounded-lg border border-gray-800 p-4">
        <h2 className="font-medium text-white">Change password</h2>
        {pwMsg ? <p className="text-sm text-emerald-300">{pwMsg}</p> : null}
        <label className="block space-y-1">
          <span className="text-sm text-gray-300">Current password</span>
          <input
            type="password"
            required
            className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm text-gray-300">New password</span>
          <input
            type="password"
            required
            className="w-full rounded border border-gray-700 bg-gray-900 px-3 py-2 text-white"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
          />
        </label>
        <button type="submit" className="rounded bg-sky-700 px-3 py-2 text-sm text-white">
          Update password
        </button>
      </form>
    </main>
  );
}
