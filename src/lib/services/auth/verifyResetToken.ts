import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';
import { serviceErr, serviceOk, type ServiceResult } from '@/lib/serviceResult';
import type { VerifyResetTokenBody } from '@/lib/auth/schemas/verifyResetTokenBody';

export async function executeVerifyResetToken(
  body: VerifyResetTokenBody
): Promise<ServiceResult<{ valid: true; message: string }>> {
  const tenantId = getRequiredTenantId();
  const row = await prisma.customer_contacts.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      password_reset_token: body.token.trim(),
      password_reset_token_expiry: { gt: new Date() },
    },
    select: { id: true },
  });
  if (!row) {
    return serviceErr('Invalid or expired reset token', 400, {
      extra: { valid: false },
    });
  }
  return serviceOk({ valid: true, message: 'Token is valid' });
}
