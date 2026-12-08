import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';
import { serviceErr, serviceOk, type ServiceResult } from '@/lib/serviceResult';
import type { UpdateContactInfoBody } from '@/lib/auth/schemas/updateContactInfoBody';

export async function executeUpdateContactInfo(input: {
  body: UpdateContactInfoBody;
  contactId: number;
}): Promise<
  ServiceResult<{
    message: string;
    contact: {
      firstName: string;
      lastName: string;
      email: string | null;
      phone: string | null;
    };
  }>
> {
  const tenantId = getRequiredTenantId();
  const row = await prisma.customer_contacts.findFirst({
    where: {
      id: BigInt(input.contactId),
      tenant_id: BigInt(tenantId),
      NOT: { is_active: false },
    },
  });
  if (!row) return serviceErr('Contact not found', 404);

  const newEmail = input.body.email?.trim();
  if (newEmail && newEmail.toLowerCase() !== (row.email ?? '').toLowerCase()) {
    const dup = await prisma.customer_contacts.findFirst({
      where: {
        tenant_id: BigInt(tenantId),
        email: { equals: newEmail, mode: 'insensitive' },
        id: { not: row.id },
        NOT: { is_active: false },
      },
      select: { id: true },
    });
    if (dup) {
      return serviceErr('This email address is already in use by another contact', 400);
    }
  }

  const updated = await prisma.customer_contacts.update({
    where: { id: row.id },
    data: {
      ...(newEmail ? { email: newEmail } : {}),
      ...(input.body.phone !== undefined
        ? { phone: input.body.phone.trim() || null }
        : {}),
      updated_at: new Date(),
    },
    select: {
      first_name: true,
      last_name: true,
      email: true,
      phone: true,
    },
  });

  return serviceOk({
    message: 'Contact information updated successfully',
    contact: {
      firstName: updated.first_name,
      lastName: updated.last_name,
      email: updated.email,
      phone: updated.phone,
    },
  });
}
