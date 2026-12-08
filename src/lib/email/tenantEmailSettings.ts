/**
 * Per-tenant outbound email identity (shared Postgres with emp).
 */

import { prisma } from '@/lib/database/prisma';
import { pickResolvedTenantEmailFields } from '@/lib/email/resolveTenantEmailFields';

export type ResolvedTenantEmailConfig = {
  tenantId: number;
  apiKey: string;
  fromEmail: string;
  fromName: string | null;
  replyToEmail: string;
  brandName: string;
};

function normalizeTenantId(
  tenantId: number | bigint | string | null | undefined
): number | null {
  if (tenantId == null) return null;
  const id = typeof tenantId === 'bigint' ? Number(tenantId) : Number(tenantId);
  return Number.isFinite(id) && id > 0 ? id : null;
}

export async function resolveTenantEmailConfig(
  tenantId: number | bigint | string | null | undefined
): Promise<ResolvedTenantEmailConfig> {
  const id = normalizeTenantId(tenantId);
  if (!id) throw new Error('tenantId is required to send email');

  const apiKey = process.env.SENDGRID_TRANSACTIONAL_API_KEY?.trim() || '';
  if (!apiKey) {
    throw new Error('SENDGRID_TRANSACTIONAL_API_KEY environment variable is not set');
  }

  const row = await prisma.tenant_email_settings.findUnique({
    where: { tenant_id: BigInt(id) },
    select: {
      from_email: true,
      from_name: true,
      reply_to_email: true,
      brand_name: true,
    },
  });

  const resolved = pickResolvedTenantEmailFields({
    settings: {
      fromEmail: row?.from_email ?? null,
      fromName: row?.from_name ?? null,
      replyToEmail: row?.reply_to_email ?? null,
      brandName: row?.brand_name ?? null,
    },
  });

  return { tenantId: id, apiKey, ...resolved };
}
