import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { resetPasswordBodySchema } from '@/lib/auth/schemas/resetPasswordBody';
import { executeResetPassword } from '@/lib/services/auth/resetPassword';
import { jsonFromServiceResult } from '@/lib/http/serviceJson';

export async function POST(request: NextRequest) {
  const json = await request.json().catch(() => null);
  const parsed = resetPasswordBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }
  return jsonFromServiceResult(await executeResetPassword(parsed.data));
}
