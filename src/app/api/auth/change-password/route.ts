import { NextResponse } from 'next/server';
import { withApiAuth } from '@/lib/apiAuth';
import { changePasswordBodySchema } from '@/lib/auth/schemas/changePasswordBody';
import { executeChangePassword } from '@/lib/services/auth/changePassword';
import { jsonFromServiceResult } from '@/lib/http/serviceJson';

export const POST = withApiAuth(async (request, _ctx, session) => {
  const contactId = Number(session.user?.id);
  if (!Number.isFinite(contactId) || contactId <= 0) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const json = await request.json().catch(() => null);
  const parsed = changePasswordBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid body' }, { status: 400 });
  }
  return jsonFromServiceResult(
    await executeChangePassword({ body: parsed.data, contactId })
  );
});
