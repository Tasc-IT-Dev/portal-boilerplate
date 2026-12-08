import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { forgotPasswordBodySchema } from '@/lib/auth/schemas/forgotPasswordBody';
import { executeForgotPassword } from '@/lib/services/auth/forgotPassword';
import { jsonFromServiceResult } from '@/lib/http/serviceJson';

export async function POST(request: NextRequest) {
  const json = await request.json().catch(() => null);
  const parsed = forgotPasswordBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid email' }, { status: 400 });
  }
  const result = await executeForgotPassword({
    body: parsed.data,
    requestOrigin: request.nextUrl.origin,
  });
  return jsonFromServiceResult(result);
}
