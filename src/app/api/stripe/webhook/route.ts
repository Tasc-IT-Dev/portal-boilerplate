/**
 * Stripe Connect webhook — sync recurring_subscriptions status.
 * Configure endpoint for the platform account with Connect events
 * (customer.subscription.*), and set STRIPE_WEBHOOK_SECRET.
 */

import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { getPortalStripe } from '@/lib/stripe/getPortalStripe';
import { readStripePortalEnv } from '@/lib/stripe/stripePortalEnv';
import { applyStripeSubscriptionWebhook } from '@/lib/recurringBilling/portalRecurringService';
import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const { webhookSecret } = readStripePortalEnv();
  if (!webhookSecret) {
    return NextResponse.json({ error: 'Webhook not configured' }, { status: 503 });
  }

  const signature = request.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json({ error: 'Missing signature' }, { status: 400 });
  }

  const rawBody = Buffer.from(await request.arrayBuffer());
  let event: Stripe.Event;
  try {
    const stripe = getPortalStripe();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.error('Stripe webhook signature failed', err);
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  const stripeAccount =
    typeof event.account === 'string' ? event.account : undefined;

  try {
    if (
      event.type === 'customer.subscription.updated' ||
      event.type === 'customer.subscription.deleted' ||
      event.type === 'customer.subscription.created'
    ) {
      const subscription = event.data.object as Stripe.Subscription;
      if (stripeAccount) {
        await applyStripeSubscriptionWebhook({
          stripeAccountId: stripeAccount,
          subscription,
        });
      }
    }

    if (event.type === 'invoice.paid' || event.type === 'invoice.payment_failed') {
      const invoice = event.data.object as Stripe.Invoice & {
        subscription?: string | { id: string } | null;
      };
      const subRef = invoice.subscription;
      const subId =
        typeof subRef === 'string' ? subRef : subRef && typeof subRef === 'object' ? subRef.id : null;
      if (subId && stripeAccount) {
        const stripe = getPortalStripe();
        const subscription = await stripe.subscriptions.retrieve(
          subId,
          undefined,
          { stripeAccount }
        );
        await applyStripeSubscriptionWebhook({
          stripeAccountId: stripeAccount,
          subscription,
        });
      }
    }

    // Dedup-ish audit row (best effort)
    const tenantId = getRequiredTenantId();
    await prisma.recurring_subscription_events
      .create({
        data: {
          tenant_id: BigInt(tenantId),
          provider: 'stripe',
          provider_event_id: event.id,
          event_type: event.type,
          payload: { account: stripeAccount ?? null },
        },
      })
      .catch(() => undefined);
  } catch (err) {
    console.error('Stripe webhook handler error', err);
    return NextResponse.json({ error: 'Handler failed' }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
