import bcrypt from 'bcryptjs';
import { validatePassword, isPasswordCompromised } from '@/lib/passwordPolicy';
import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';
import { serviceErr, serviceOk, type ServiceResult } from '@/lib/serviceResult';
import type { ResetPasswordBody } from '@/lib/auth/schemas/resetPasswordBody';

export async function executeResetPassword(
  body: ResetPasswordBody
): Promise<ServiceResult<{ message: string }>> {
  const validation = validatePassword(body.newPassword);
  if (!validation.valid) {
    return serviceErr('Password validation failed', 400, {
      extra: { errors: validation.errors },
    });
  }
  if (isPasswordCompromised(body.newPassword)) {
    return serviceErr(
      'Password is too common. Please choose a stronger password.',
      400
    );
  }

  const tenantId = getRequiredTenantId();
  const now = new Date();
  const contact = await prisma.customer_contacts.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      password_reset_token: body.token.trim(),
      password_reset_token_expiry: { gt: now },
    },
    select: { id: true },
  });
  if (!contact) {
    return serviceErr(
      'Invalid or expired reset token. Please request a new password reset.',
      400
    );
  }

  const hashedPassword = await bcrypt.hash(body.newPassword, 12);
  await prisma.customer_contacts.update({
    where: { id: contact.id },
    data: {
      password_hash: hashedPassword,
      password_reset_token: null,
      password_reset_token_expiry: null,
      failed_login_attempts: 0,
      account_locked: false,
      locked_until: null,
      last_failed_login_attempt: null,
      updated_at: now,
    },
  });

  return serviceOk({
    message: 'Password has been reset successfully. You can now log in.',
  });
}
