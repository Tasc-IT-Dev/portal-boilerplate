import bcrypt from 'bcryptjs';
import { validatePassword, isPasswordCompromised } from '@/lib/passwordPolicy';
import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';
import { serviceErr, serviceOk, type ServiceResult } from '@/lib/serviceResult';
import type { ChangePasswordBody } from '@/lib/auth/schemas/changePasswordBody';

export async function executeChangePassword(input: {
  body: ChangePasswordBody;
  contactId: number;
}): Promise<ServiceResult<{ message: string }>> {
  const { currentPassword, newPassword } = input.body;
  const validation = validatePassword(newPassword);
  if (!validation.valid) {
    return serviceErr('Password validation failed', 400, {
      extra: { errors: validation.errors },
    });
  }
  if (isPasswordCompromised(newPassword)) {
    return serviceErr(
      'Password is too common. Please choose a stronger password.',
      400
    );
  }
  if (currentPassword === newPassword) {
    return serviceErr('New password must be different from your current password', 400);
  }

  const tenantId = getRequiredTenantId();
  const row = await prisma.customer_contacts.findFirst({
    where: {
      id: BigInt(input.contactId),
      tenant_id: BigInt(tenantId),
    },
    select: { id: true, password_hash: true },
  });
  if (!row?.password_hash?.startsWith('$2')) {
    return serviceErr('Password is not set for this account. Use password reset.', 400);
  }

  const valid = await bcrypt.compare(currentPassword, row.password_hash);
  if (!valid) return serviceErr('Current password is incorrect', 401);

  await prisma.customer_contacts.update({
    where: { id: row.id },
    data: {
      password_hash: await bcrypt.hash(newPassword, 12),
      updated_at: new Date(),
    },
  });

  return serviceOk({ message: 'Password changed successfully' });
}
