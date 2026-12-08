'use client';

import { useCallback, useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from '@stripe/react-stripe-js';
import { loadStripe, type Stripe } from '@stripe/stripe-js';

type Product = {
  id: number;
  name: string;
  description: string | null;
  interval: string;
  amount_cents: number;
  currency: string;
};

type Subscription = {
  id: number;
  status: string;
  amount_cents: number;
  currency: string;
  interval: string;
  current_period_end: string | null;
};

type Intent = {
  client_secret: string;
  publishable_key: string;
  stripe_account: string;
  subscription_id: number;
};

const stripeCache = new Map<string, Promise<Stripe | null>>();

function stripePromiseFor(publishableKey: string, stripeAccount: string) {
  const key = `${publishableKey}:${stripeAccount}`;
  let cached = stripeCache.get(key);
  if (!cached) {
    cached = loadStripe(publishableKey, { stripeAccount });
    stripeCache.set(key, cached);
  }
  return cached;
}

function ConfirmForm({
  subscriptionId,
  onDone,
}: {
  subscriptionId: number;
  onDone: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!stripe || !elements) return;
        setBusy(true);
        setError(null);
        void stripe
          .confirmPayment({
            elements,
            confirmParams: {
              return_url: `${window.location.origin}/billing?paid=1`,
            },
            redirect: 'if_required',
          })
          .then(async (result) => {
            if (result.error) {
              setError(result.error.message ?? 'Payment failed');
              return;
            }
            await fetch(`/api/billing/subscriptions/${subscriptionId}/sync`, {
              method: 'POST',
            }).catch(() => undefined);
            onDone();
          })
          .finally(() => setBusy(false));
      }}
    >
      <PaymentElement />
      {error ? <p className="text-sm text-rose-400">{error}</p> : null}
      <button
        type="submit"
        disabled={!stripe || busy}
        className="rounded-md bg-sky-700 px-3 py-2 text-sm font-medium text-white disabled:opacity-50"
      >
        {busy ? 'Processing…' : 'Subscribe'}
      </button>
    </form>
  );
}

export default function PortalBillingPage() {
  const { status } = useSession();
  const [enabled, setEnabled] = useState(true);
  const [products, setProducts] = useState<Product[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [intent, setIntent] = useState<Intent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const res = await fetch('/api/billing');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to load');
    setEnabled(data.enabled !== false);
    setProducts(data.products ?? []);
    setSubscriptions(data.subscriptions ?? []);
  }, []);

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
        <h1 className="text-2xl font-semibold text-white">Billing</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Recurring payments are not enabled for this account yet.
        </p>
        <Link href="/dashboard" className="mt-4 inline-block text-sm text-rose-400 underline">
          Back to dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8 p-8">
      <div>
        <h1 className="text-2xl font-semibold text-white">Billing</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Subscribe to plans and manage your recurring payments.
        </p>
      </div>

      {error ? <p className="text-sm text-rose-400">{error}</p> : null}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
          Available plans
        </h2>
        <ul className="space-y-2">
          {products.map((p) => (
            <li
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-700 bg-zinc-900/60 p-4"
            >
              <div>
                <div className="font-medium text-white">{p.name}</div>
                <div className="text-xs text-zinc-400">
                  {(p.amount_cents / 100).toFixed(2)} {p.currency}/{p.interval}
                </div>
              </div>
              <button
                type="button"
                className="rounded-md bg-sky-700 px-3 py-1.5 text-sm font-medium text-white"
                onClick={() => {
                  setError(null);
                  setIntent(null);
                  void fetch('/api/billing/subscribe-intent', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ product_id: p.id }),
                  })
                    .then(async (res) => {
                      const data = await res.json();
                      if (!res.ok) throw new Error(data.error || 'Failed');
                      setIntent(data as Intent);
                    })
                    .catch((e) =>
                      setError(e instanceof Error ? e.message : 'Failed')
                    );
                }}
              >
                Subscribe
              </button>
            </li>
          ))}
          {!products.length ? (
            <li className="text-sm text-zinc-400">No plans available.</li>
          ) : null}
        </ul>
      </section>

      {intent ? (
        <section className="rounded-lg border border-zinc-700 bg-zinc-900/60 p-4">
          <h2 className="mb-3 text-sm font-semibold text-white">Enter payment</h2>
          <Elements
            stripe={stripePromiseFor(intent.publishable_key, intent.stripe_account)}
            options={{ clientSecret: intent.client_secret }}
          >
            <ConfirmForm
              subscriptionId={intent.subscription_id}
              onDone={() => {
                setIntent(null);
                void reload();
              }}
            />
          </Elements>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
          Your subscriptions
        </h2>
        <ul className="space-y-2">
          {subscriptions.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-700 bg-zinc-900/60 p-4"
            >
              <div>
                <div className="font-medium text-white">
                  #{s.id} · {s.status}
                </div>
                <div className="text-xs text-zinc-400">
                  {(s.amount_cents / 100).toFixed(2)} {s.currency}/{s.interval}
                  {s.current_period_end
                    ? ` · through ${new Date(s.current_period_end).toLocaleDateString()}`
                    : ''}
                </div>
              </div>
              {['active', 'past_due', 'incomplete'].includes(s.status) ? (
                <button
                  type="button"
                  className="text-xs text-rose-400 underline"
                  onClick={() => {
                    void fetch(`/api/billing/subscriptions/${s.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ cancel_at_period_end: true }),
                    })
                      .then(async (res) => {
                        const data = await res.json();
                        if (!res.ok) throw new Error(data.error || 'Failed');
                        await reload();
                      })
                      .catch((e) =>
                        setError(e instanceof Error ? e.message : 'Failed')
                      );
                  }}
                >
                  Cancel at period end
                </button>
              ) : null}
            </li>
          ))}
          {!subscriptions.length ? (
            <li className="text-sm text-zinc-400">No subscriptions yet.</li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
