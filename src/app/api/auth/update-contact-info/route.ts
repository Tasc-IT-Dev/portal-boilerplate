import { NextResponse } from 'next/server';
import { withApiAuth } from '@/lib/apiAuth';
import { updateContactInfoBodySchema } from '@/lib/auth/schemas/updateContactInfoBody';
import { executeUpdateContactInfo } from '@/lib/services/auth/updateContactInfo';
import { jsonFromServiceResult } from '@/lib/http/serviceJson';

export const POST = withApiAuth(async (request, _ctx, session) => {
  const contactId = Number(session.user?.id);
  if (!Number.isFinite(contactId) || contactId <= 0) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const json = await request.json().catch(() => null);
  const parsed = updateContactInfoBodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid body' },
      { status: 400 }
    );
  }
  return jsonFromServiceResult(
    await executeUpdateContactInfo({ body: parsed.data, contactId })
  );
});
