import { createStripeClient, readStripePortalEnv } from '@/lib/stripe/stripePortalEnv';

let singleton: ReturnType<typeof createStripeClient> | null = null;

export function getPortalStripe(): ReturnType<typeof createStripeClient> {
  if (singleton) return singleton;
  const { secretKey } = readStripePortalEnv();
  singleton = createStripeClient(secretKey);
  return singleton;
}
