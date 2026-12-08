/**
 * Portal API auth wrapper — session required for customer_contact routes.
 */

import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { authOptions } from '@/app/api/auth/[...nextauth]/options';

export async function getApiSession() {
  return getServerSession(authOptions);
}

export type ApiAuthContext = {
  params?: Promise<Record<string, string>>;
};

export function withApiAuth(
  handler: (
    request: NextRequest,
    context: ApiAuthContext | undefined,
    session: NonNullable<Awaited<ReturnType<typeof getApiSession>>>
  ) => Promise<Response>
) {
  return async (request: NextRequest, context?: ApiAuthContext) => {
    const session = await getApiSession();
    if (!session?.user?.id && !session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return handler(request, context, session);
  };
}
