import Stripe from 'stripe';

export type StripePortalEnv = {
  secretKey: string;
  publishableKey: string;
  webhookSecret: string;
};

export function readStripePortalEnv(): StripePortalEnv {
  return {
    secretKey: process.env.STRIPE_SECRET_KEY?.trim() ?? '',
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY?.trim() ?? '',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET?.trim() ?? '',
  };
}

export function createStripeClient(secretKey?: string): Stripe {
  const key = (secretKey ?? readStripePortalEnv().secretKey).trim();
  if (!key) {
    throw new Error('STRIPE_SECRET_KEY is not configured');
  }
  return new Stripe(key, {
    apiVersion: '2026-08-26.dahlia',
    typescript: true,
  });
}
