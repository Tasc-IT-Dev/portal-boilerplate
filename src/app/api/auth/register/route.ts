import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { registerBodySchema } from '@/lib/auth/schemas/registerBody';
import { executeRegister } from '@/lib/services/auth/register';
import { jsonFromServiceResult } from '@/lib/http/serviceJson';

export async function POST(request: NextRequest) {
  const json = await request.json().catch(() => null);
  const parsed = registerBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid body' },
      { status: 400 }
    );
  }
  return jsonFromServiceResult(await executeRegister(parsed.data));
}
