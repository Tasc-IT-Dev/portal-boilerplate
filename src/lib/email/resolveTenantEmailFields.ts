/**
 * Pure resolution for tenant email identity.
 * From address must come from tenant_email_settings — no env fallback.
 */

export function pickResolvedTenantEmailFields(input: {
  settings: {
    fromEmail: string | null;
    fromName: string | null;
    replyToEmail: string | null;
    brandName: string | null;
  } | null;
}): {
  fromEmail: string;
  fromName: string | null;
  replyToEmail: string;
  brandName: string;
} {
  const trim = (v: string | null | undefined) => {
    if (typeof v !== 'string') return null;
    const t = v.trim();
    return t.length > 0 ? t : null;
  };

  const fromEmail = trim(input.settings?.fromEmail);
  if (!fromEmail) {
    throw new Error('tenant_email_settings.from_email is required');
  }

  const fromName = trim(input.settings?.fromName) || null;
  const replyToEmail = trim(input.settings?.replyToEmail) || fromEmail;
  const brandName = trim(input.settings?.brandName) || 'Team';

  return { fromEmail, fromName, replyToEmail, brandName };
}
