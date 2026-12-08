/**
 * Portal recurring payments — subscribe via Payment Element on Connect.
 */

import type Stripe from 'stripe';
import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';
import { findActiveStripeConnectionForTenant } from '@/lib/dal/stripeConnections';
import { getPortalStripe } from '@/lib/stripe/getPortalStripe';
import { readStripePortalEnv } from '@/lib/stripe/stripePortalEnv';

function n(v: bigint | number): number {
  return typeof v === 'bigint' ? Number(v) : v;
}

async function isRecurringBillingEnabled(tenantId: number): Promise<boolean> {
  const row = await prisma.tenant_features.findUnique({
    where: {
      tenant_id_feature_key: {
        tenant_id: BigInt(tenantId),
        feature_key: 'module.recurring_billing',
      },
    },
    select: { enabled: true },
  });
  return row?.enabled === true;
}

function mapStripeSubStatus(status: Stripe.Subscription.Status): string {
  switch (status) {
    case 'active':
    case 'trialing':
      return 'active';
    case 'past_due':
    case 'unpaid':
      return 'past_due';
    case 'canceled':
    case 'incomplete_expired':
      return 'cancelled';
    case 'paused':
      return 'paused';
    case 'incomplete':
      return 'incomplete';
    default:
      return status;
  }
}

export async function listPortalBilling(contactId: number) {
  const tenantId = getRequiredTenantId();
  const enabled = await isRecurringBillingEnabled(tenantId);
  if (!enabled) {
    return { enabled: false as const, products: [], subscriptions: [] };
  }

  const contact = await prisma.customer_contacts.findFirst({
    where: { tenant_id: BigInt(tenantId), id: BigInt(contactId) },
    select: { id: true, customer_id: true },
  });
  if (!contact) {
    throw Object.assign(new Error('Contact not found'), { status: 404 });
  }

  const [products, subscriptions] = await Promise.all([
    prisma.recurring_products.findMany({
      where: { tenant_id: BigInt(tenantId), is_active: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
    prisma.recurring_subscriptions.findMany({
      where: {
        tenant_id: BigInt(tenantId),
        OR: [
          { contact_id: BigInt(contactId) },
          { customer_id: contact.customer_id },
        ],
      },
      orderBy: [{ updated_at: 'desc' }, { id: 'desc' }],
    }),
  ]);

  return {
    enabled: true as const,
    products: products.map((p) => ({
      id: n(p.id),
      name: p.name,
      description: p.description,
      interval: p.interval,
      amount_cents: p.amount_cents,
      currency: p.currency,
    })),
    subscriptions: subscriptions.map((s) => ({
      id: n(s.id),
      status: s.status,
      amount_cents: s.amount_cents,
      currency: s.currency,
      interval: s.interval,
      subject_type: s.subject_type,
      subject_id: n(s.subject_id),
      current_period_end: s.current_period_end?.toISOString() ?? null,
    })),
  };
}

export async function createPortalSubscribeIntent(params: {
  contactId: number;
  productId: number;
}) {
  const tenantId = getRequiredTenantId();
  if (!(await isRecurringBillingEnabled(tenantId))) {
    throw Object.assign(new Error('Recurring payments is not enabled'), {
      status: 403,
    });
  }

  const connection = await findActiveStripeConnectionForTenant(tenantId);
  if (!connection?.chargesEnabled) {
    throw Object.assign(new Error('Stripe charges are not enabled'), {
      status: 409,
    });
  }

  const contact = await prisma.customer_contacts.findFirst({
    where: { tenant_id: BigInt(tenantId), id: BigInt(params.contactId) },
    select: {
      id: true,
      customer_id: true,
      email: true,
      first_name: true,
      last_name: true,
    },
  });
  if (!contact?.email) {
    throw Object.assign(new Error('Contact email is required'), { status: 400 });
  }

  const product = await prisma.recurring_products.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      id: BigInt(params.productId),
      is_active: true,
    },
  });
  if (!product?.stripe_price_id) {
    throw Object.assign(
      new Error('Product is not ready for payment (missing Stripe price)'),
      { status: 409 }
    );
  }

  const stripe = getPortalStripe();
  const stripeAccount = connection.stripeAccountId;
  const name =
    [contact.first_name, contact.last_name].filter(Boolean).join(' ') || undefined;

  const customer = await stripe.customers.create(
    {
      email: contact.email,
      name,
      metadata: { tenant_id: String(tenantId), contact_id: String(contact.id) },
    },
    { stripeAccount }
  );

  const stripeSub = await stripe.subscriptions.create(
    {
      customer: customer.id,
      items: [{ price: product.stripe_price_id }],
      payment_behavior: 'default_incomplete',
      payment_settings: { save_default_payment_method: 'on_subscription' },
      metadata: {
        tenant_id: String(tenantId),
        subject_type: 'recurring_product',
        subject_id: String(product.id),
      },
      expand: ['latest_invoice.payment_intent'],
    },
    { stripeAccount }
  );

  const invoice = stripeSub.latest_invoice;
  const pi =
    invoice && typeof invoice !== 'string'
      ? (
          invoice as Stripe.Invoice & {
            payment_intent?: string | Stripe.PaymentIntent | null;
          }
        ).payment_intent
      : null;
  const clientSecret =
    pi && typeof pi !== 'string' ? pi.client_secret : null;
  if (!clientSecret) {
    throw Object.assign(new Error('Missing payment client_secret'), {
      status: 502,
    });
  }

  const item = stripeSub.items.data[0];
  const startSec = item?.current_period_start;
  const endSec = item?.current_period_end;

  const local = await prisma.recurring_subscriptions.create({
    data: {
      tenant_id: BigInt(tenantId),
      customer_id: contact.customer_id,
      contact_id: contact.id,
      provider: 'stripe',
      provider_subscription_id: stripeSub.id,
      status: mapStripeSubStatus(stripeSub.status),
      interval: product.interval,
      amount_cents: product.amount_cents,
      currency: product.currency,
      current_period_start: startSec ? new Date(startSec * 1000) : null,
      current_period_end: endSec ? new Date(endSec * 1000) : null,
      subject_type: 'recurring_product',
      subject_id: product.id,
      stripe_customer_id: customer.id,
    },
  });

  const { publishableKey } = readStripePortalEnv();
  return {
    subscription_id: n(local.id),
    client_secret: clientSecret,
    publishable_key: publishableKey,
    stripe_account: stripeAccount,
    stripe_subscription_id: stripeSub.id,
  };
}

export async function cancelPortalSubscription(params: {
  contactId: number;
  subscriptionId: number;
  cancelAtPeriodEnd?: boolean;
}) {
  const tenantId = getRequiredTenantId();
  if (!(await isRecurringBillingEnabled(tenantId))) {
    throw Object.assign(new Error('Recurring payments is not enabled'), {
      status: 403,
    });
  }
  const connection = await findActiveStripeConnectionForTenant(tenantId);
  if (!connection) {
    throw Object.assign(new Error('Stripe is not connected'), { status: 409 });
  }

  const sub = await prisma.recurring_subscriptions.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      id: BigInt(params.subscriptionId),
      contact_id: BigInt(params.contactId),
    },
  });
  if (!sub) {
    throw Object.assign(new Error('Subscription not found'), { status: 404 });
  }

  const stripe = getPortalStripe();
  if (params.cancelAtPeriodEnd !== false) {
    await stripe.subscriptions.update(
      sub.provider_subscription_id,
      { cancel_at_period_end: true },
      { stripeAccount: connection.stripeAccountId }
    );
  } else {
    await stripe.subscriptions.cancel(
      sub.provider_subscription_id,
      undefined,
      { stripeAccount: connection.stripeAccountId }
    );
  }

  const refreshed = await stripe.subscriptions.retrieve(
    sub.provider_subscription_id,
    undefined,
    { stripeAccount: connection.stripeAccountId }
  );

  await prisma.recurring_subscriptions.update({
    where: { id: sub.id },
    data: {
      status: mapStripeSubStatus(refreshed.status),
      updated_at: new Date(),
    },
  });

  return { ok: true as const, status: mapStripeSubStatus(refreshed.status) };
}
