import bcrypt from 'bcryptjs';
import { validatePassword, isPasswordCompromised } from '@/lib/passwordPolicy';
import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';
import { serviceErr, serviceOk, type ServiceResult } from '@/lib/serviceResult';
import type { RegisterBody } from '@/lib/auth/schemas/registerBody';

export async function executeRegister(
  body: RegisterBody
): Promise<ServiceResult<{ message: string; contactId: number }>> {
  const validation = validatePassword(body.password);
  if (!validation.valid) {
    return serviceErr('Password validation failed', 400, {
      extra: { errors: validation.errors },
    });
  }
  if (isPasswordCompromised(body.password)) {
    return serviceErr(
      'Password is too common. Please choose a stronger password.',
      400
    );
  }

  const tenantId = getRequiredTenantId();
  const email = body.email.trim().toLowerCase();

  const existing = await prisma.customer_contacts.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      email: { equals: email, mode: 'insensitive' },
      NOT: { is_active: false },
    },
    select: { id: true, has_portal_access: true, password_hash: true },
  });
  if (existing?.password_hash) {
    return serviceErr('An account with this email already exists. Please sign in.', 409);
  }

  const passwordHash = await bcrypt.hash(body.password, 12);
  const companyName =
    body.companyName?.trim() ||
    `${body.firstName.trim()} ${body.lastName.trim()}`.trim();

  if (existing) {
    await prisma.customer_contacts.update({
      where: { id: existing.id },
      data: {
        first_name: body.firstName.trim(),
        last_name: body.lastName.trim(),
        phone: body.phone?.trim() || null,
        password_hash: passwordHash,
        has_portal_access: true,
        updated_at: new Date(),
      },
    });
    return serviceOk({
      message: 'Account ready. You can sign in.',
      contactId: Number(existing.id),
    });
  }

  const created = await prisma.$transaction(async (tx) => {
    const customer = await tx.customers.create({
      data: {
        tenant_id: BigInt(tenantId),
        customer_name: companyName,
      },
      select: { id: true },
    });
    const contact = await tx.customer_contacts.create({
      data: {
        tenant_id: BigInt(tenantId),
        customer_id: customer.id,
        first_name: body.firstName.trim(),
        last_name: body.lastName.trim(),
        email,
        phone: body.phone?.trim() || null,
        password_hash: passwordHash,
        has_portal_access: true,
        is_primary: true,
        is_active: true,
      },
      select: { id: true },
    });
    return contact;
  });

  return serviceOk({
    message: 'Account created. You can sign in.',
    contactId: Number(created.id),
  });
}
