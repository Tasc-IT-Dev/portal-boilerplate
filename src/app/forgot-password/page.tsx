'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to send reset email');
        return;
      }
      setSuccess(true);
      setEmail('');
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-900 px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md space-y-4 rounded-lg border border-gray-700 bg-gray-800 p-8"
      >
        <h1 className="text-2xl font-semibold text-white">Forgot password</h1>
        <p className="text-sm text-gray-400">
          Enter your email and we&apos;ll send a reset link if an account exists.
        </p>
        {error ? <p className="text-sm text-rose-300">{error}</p> : null}
        {success ? (
          <p className="text-sm text-emerald-300">
            If an account exists for that email, a reset link has been sent.
          </p>
        ) : null}
        <label className="block space-y-1">
          <span className="text-sm text-gray-300">Email</span>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full rounded border border-gray-600 bg-gray-900 px-3 py-2 text-white"
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-sky-700 px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {loading ? 'Sending…' : 'Send reset link'}
        </button>
        <Link href="/login" className="block text-center text-sm text-sky-400 underline">
          Back to sign in
        </Link>
      </form>
    </main>
  );
}
