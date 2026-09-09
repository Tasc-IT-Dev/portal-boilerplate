/**
 * Account lockout for portal contacts stored in Postgres (`customer_contacts`).
 */
import { prisma } from '@/lib/database/prisma';
import { LOCKOUT_CONFIG } from '@/lib/accountLockout';

export async function checkAccountLockoutPg(
  tenantId: number,
  contactId: bigint
): Promise<{
  locked: boolean;
  lockedUntil: Date | null;
  remainingMinutes: number | null;
}> {
  const row = await prisma.customer_contacts.findFirst({
    where: { id: contactId, tenant_id: BigInt(tenantId) },
    select: {
      account_locked: true,
      locked_until: true,
    },
  });

  if (!row?.account_locked || !row.locked_until) {
    return { locked: false, lockedUntil: null, remainingMinutes: null };
  }

  const now = new Date();
  if (now > row.locked_until) {
    await prisma.customer_contacts.update({
      where: { id: contactId },
      data: {
        account_locked: false,
        locked_until: null,
        failed_login_attempts: 0,
        last_failed_login_attempt: null,
        updated_at: now,
      },
    });
    return { locked: false, lockedUntil: null, remainingMinutes: null };
  }

  const remainingMs = row.locked_until.getTime() - now.getTime();
  const remainingMinutes = Math.ceil(remainingMs / (60 * 1000));

  return {
    locked: true,
    lockedUntil: row.locked_until,
    remainingMinutes: Math.max(0, remainingMinutes),
  };
}

export async function validateAccountNotLockedPg(tenantId: number, contactId: bigint): Promise<void> {
  const status = await checkAccountLockoutPg(tenantId, contactId);
  if (status.locked) {
    const error = new Error(
      `Account is temporarily locked due to multiple failed login attempts. Please try again in ${status.remainingMinutes} minute(s).`
    );
    (error as Error & { statusCode?: number }).statusCode = 423;
    throw error;
  }
}

function shouldResetFailedAttemptsPg(
  lastFailed: Date | null,
  failedAttempts: number
): boolean {
  if (!lastFailed || failedAttempts === 0) return false;
  const now = new Date();
  return now.getTime() - lastFailed.getTime() > LOCKOUT_CONFIG.resetWindow;
}

export async function incrementFailedAttemptsPg(
  tenantId: number,
  contactId: bigint,
  ipAddress?: string
): Promise<{
  locked: boolean;
  attemptsRemaining: number;
  lockedUntil: Date | null;
}> {
  const contact = await prisma.customer_contacts.findFirst({
    where: { id: contactId, tenant_id: BigInt(tenantId) },
    select: {
      email: true,
      failed_login_attempts: true,
      last_failed_login_attempt: true,
    },
  });

  if (!contact) {
    return {
      locked: false,
      attemptsRemaining: LOCKOUT_CONFIG.maxFailedAttempts,
      lockedUntil: null,
    };
  }

  let attemptCount = contact.failed_login_attempts ?? 0;
  if (shouldResetFailedAttemptsPg(contact.last_failed_login_attempt, attemptCount)) {
    attemptCount = 0;
  }

  const now = new Date();
  const newAttemptCount = attemptCount + 1;
  const attemptsRemaining = Math.max(0, LOCKOUT_CONFIG.maxFailedAttempts - newAttemptCount);

  if (newAttemptCount >= LOCKOUT_CONFIG.maxFailedAttempts) {
    const lockedUntil = new Date(now.getTime() + LOCKOUT_CONFIG.lockoutDuration);
    await prisma.customer_contacts.update({
      where: { id: contactId },
      data: {
        failed_login_attempts: newAttemptCount,
        account_locked: true,
        locked_until: lockedUntil,
        last_failed_login_attempt: now,
        updated_at: now,
      },
    });
    console.warn('Account locked (Postgres):', {
      contactId: String(contactId),
      email: contact.email,
      failedAttempts: newAttemptCount,
      lockedUntil: lockedUntil.toISOString(),
      ipAddress,
    });
    return { locked: true, attemptsRemaining: 0, lockedUntil };
  }

  await prisma.customer_contacts.update({
    where: { id: contactId },
    data: {
      failed_login_attempts: newAttemptCount,
      last_failed_login_attempt: now,
      updated_at: now,
    },
  });
  console.warn('Failed login attempt (Postgres):', {
    contactId: String(contactId),
    email: contact.email,
    failedAttempts: newAttemptCount,
    attemptsRemaining,
    ipAddress,
  });

  return { locked: false, attemptsRemaining, lockedUntil: null };
}

export async function resetFailedAttemptsPg(tenantId: number, contactId: bigint): Promise<void> {
  const row = await prisma.customer_contacts.findFirst({
    where: { id: contactId, tenant_id: BigInt(tenantId) },
    select: { failed_login_attempts: true, email: true },
  });
  if (!row || !row.failed_login_attempts || row.failed_login_attempts <= 0) return;

  await prisma.customer_contacts.update({
    where: { id: contactId },
    data: {
      failed_login_attempts: 0,
      last_failed_login_attempt: null,
      updated_at: new Date(),
    },
  });
  console.info('Failed login attempts reset (Postgres):', {
    contactId: String(contactId),
    email: row.email,
  });
}
