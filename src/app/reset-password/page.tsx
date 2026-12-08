'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useEffect, useState } from 'react';
import { validatePassword } from '@/lib/passwordPolicy';

function ResetPasswordInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = searchParams.get('token') || '';
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [verifying, setVerifying] = useState(true);
  const [tokenValid, setTokenValid] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!token) {
      setTokenValid(false);
      setError('Reset token is missing');
      setVerifying(false);
      return;
    }
    void fetch('/api/auth/verify-reset-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (res.ok && data.valid) setTokenValid(true);
        else {
          setTokenValid(false);
          setError(data.error || 'Invalid or expired reset token');
        }
      })
      .catch(() => {
        setTokenValid(false);
        setError('Failed to verify token');
      })
      .finally(() => setVerifying(false));
  }, [token]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match');
      return;
    }
    const validation = validatePassword(newPassword);
    if (!validation.valid) {
      setError(validation.errors.join(', ') || 'Password is too weak');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          Array.isArray(data.errors) ? data.errors.join(', ') : data.error || 'Reset failed'
        );
        return;
      }
      setSuccess(true);
      setTimeout(() => router.push('/login'), 1500);
    } catch {
      setError('Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-900 px-4">
      <div className="w-full max-w-md space-y-4 rounded-lg border border-gray-700 bg-gray-800 p-8">
        <h1 className="text-2xl font-semibold text-white">Reset password</h1>
        {verifying ? <p className="text-sm text-gray-400">Verifying link…</p> : null}
        {!verifying && !tokenValid ? (
          <p className="text-sm text-rose-300">{error || 'Invalid link'}</p>
        ) : null}
        {!verifying && tokenValid && !success ? (
          <form onSubmit={onSubmit} className="space-y-4">
            {error ? <p className="text-sm text-rose-300">{error}</p> : null}
            <label className="block space-y-1">
              <span className="text-sm text-gray-300">New password</span>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded border border-gray-600 bg-gray-900 px-3 py-2 text-white"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm text-gray-300">Confirm password</span>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded border border-gray-600 bg-gray-900 px-3 py-2 text-white"
              />
            </label>
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded bg-sky-700 px-4 py-2 font-medium text-white disabled:opacity-50"
            >
              {loading ? 'Saving…' : 'Update password'}
            </button>
          </form>
        ) : null}
        {success ? (
          <p className="text-sm text-emerald-300">Password updated. Redirecting to sign in…</p>
        ) : null}
        <Link href="/login" className="block text-center text-sm text-sky-400 underline">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-gray-900" />}>
      <ResetPasswordInner />
    </Suspense>
  );
}
