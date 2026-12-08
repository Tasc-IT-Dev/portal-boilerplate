'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { validatePassword } from '@/lib/passwordPolicy';

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    companyName: '',
    password: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const validation = validatePassword(form.password);
    if (!validation.valid) {
      setError(validation.errors.join(', ') || 'Password is too weak');
      return;
    }
    setLoading(true);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          Array.isArray(data.errors) ? data.errors.join(', ') : data.error || 'Registration failed'
        );
        return;
      }
      router.push('/login');
    } catch {
      setError('Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-900 px-4 py-10">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md space-y-3 rounded-lg border border-gray-700 bg-gray-800 p-8"
      >
        <h1 className="text-2xl font-semibold text-white">Create account</h1>
        <p className="text-sm text-gray-400">
          Self-serve signup for this tenant portal. Staff can also invite contacts from emp.
        </p>
        {error ? <p className="text-sm text-rose-300">{error}</p> : null}
        {(
          [
            ['firstName', 'First name'],
            ['lastName', 'Last name'],
            ['email', 'Email'],
            ['phone', 'Phone (optional)'],
            ['companyName', 'Company (optional)'],
            ['password', 'Password'],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="block space-y-1">
            <span className="text-sm text-gray-300">{label}</span>
            <input
              type={key === 'password' ? 'password' : key === 'email' ? 'email' : 'text'}
              required={key === 'firstName' || key === 'lastName' || key === 'email' || key === 'password'}
              value={form[key]}
              onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
              className="w-full rounded border border-gray-600 bg-gray-900 px-3 py-2 text-white"
            />
          </label>
        ))}
        <button
          type="submit"
          disabled={loading}
          className="w-full rounded bg-sky-700 px-4 py-2 font-medium text-white disabled:opacity-50"
        >
          {loading ? 'Creating…' : 'Create account'}
        </button>
        <Link href="/login" className="block text-center text-sm text-sky-400 underline">
          Already have an account? Sign in
        </Link>
      </form>
    </main>
  );
}
