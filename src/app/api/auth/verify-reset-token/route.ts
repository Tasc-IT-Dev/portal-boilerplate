import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { verifyResetTokenBodySchema } from '@/lib/auth/schemas/verifyResetTokenBody';
import { executeVerifyResetToken } from '@/lib/services/auth/verifyResetToken';
import { jsonFromServiceResult } from '@/lib/http/serviceJson';

export async function POST(request: NextRequest) {
  const json = await request.json().catch(() => null);
  const parsed = verifyResetTokenBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Token required', valid: false }, { status: 400 });
  }
  return jsonFromServiceResult(await executeVerifyResetToken(parsed.data));
}
