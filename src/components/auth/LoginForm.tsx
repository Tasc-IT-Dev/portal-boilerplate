'use client';

import { signIn } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, useState } from 'react';
import toast from 'react-hot-toast';

export default function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = searchParams.get('callbackUrl') || '/dashboard';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);

    const result = await signIn('credentials', {
      email,
      password,
      redirect: false,
    });

    setLoading(false);

    if (result?.error) {
      toast.error(result.error);
      return;
    }

    router.push(callbackUrl);
    router.refresh();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-md space-y-4 rounded-lg border border-gray-700 bg-gray-800 p-8 shadow-lg"
    >
      <div>
        <h1 className="text-2xl font-semibold text-white">Customer Portal</h1>
        <p className="mt-1 text-sm text-gray-400">Sign in with your account email.</p>
      </div>

      <label className="block space-y-1">
        <span className="text-sm text-gray-300">Email</span>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full rounded border border-gray-600 bg-gray-900 px-3 py-2 text-white"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-sm text-gray-300">Password</span>
        <input
          type="password"
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-full rounded border border-gray-600 bg-gray-900 px-3 py-2 text-white"
        />
      </label>

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded bg-sky-700 px-4 py-2 font-medium text-white hover:bg-sky-600 disabled:opacity-50"
      >
        {loading ? 'Signing in…' : 'Sign in'}
      </button>

      <div className="flex justify-between text-sm">
        <a href="/forgot-password" className="text-sky-400 underline">
          Forgot password
        </a>
        <a href="/register" className="text-sky-400 underline">
          Create account
        </a>
      </div>
    </form>
  );
}
