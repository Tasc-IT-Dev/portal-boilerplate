import crypto from 'crypto';
import sgMail from '@sendgrid/mail';
import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';
import { resolveTenantEmailConfig } from '@/lib/email/tenantEmailSettings';
import { serviceOk, type ServiceResult } from '@/lib/serviceResult';
import type { ForgotPasswordBody } from '@/lib/auth/schemas/forgotPasswordBody';

const GENERIC =
  'If an account with that email exists, a password reset link has been sent.';

export async function executeForgotPassword(input: {
  body: ForgotPasswordBody;
  requestOrigin: string;
}): Promise<ServiceResult<{ message: string }>> {
  const tenantId = getRequiredTenantId();
  const emailNorm = input.body.email.trim().toLowerCase();
  const ok = () => serviceOk({ message: GENERIC });

  const contact = await prisma.customer_contacts.findFirst({
    where: {
      tenant_id: BigInt(tenantId),
      email: { equals: emailNorm, mode: 'insensitive' },
      has_portal_access: true,
      NOT: { is_active: false },
    },
    select: { id: true, first_name: true, email: true },
  });
  if (!contact?.email) return ok();

  const resetToken = crypto.randomBytes(32).toString('hex');
  const tokenExpiry = new Date(Date.now() + 60 * 60 * 1000);
  await prisma.customer_contacts.update({
    where: { id: contact.id },
    data: {
      password_reset_token: resetToken,
      password_reset_token_expiry: tokenExpiry,
      updated_at: new Date(),
    },
  });

  if (!process.env.SENDGRID_TRANSACTIONAL_API_KEY?.trim()) {
    console.error('SENDGRID_TRANSACTIONAL_API_KEY not configured');
    return ok();
  }

  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL?.trim() ||
    input.requestOrigin ||
    'http://localhost:3000';
  const resetLink = `${baseUrl.replace(/\/$/, '')}/reset-password?token=${resetToken}`;
  const firstName = contact.first_name?.trim() || 'there';

  try {
    const emailConfig = await resolveTenantEmailConfig(tenantId);
    sgMail.setApiKey(emailConfig.apiKey);
    const from =
      emailConfig.fromName != null
        ? { email: emailConfig.fromEmail, name: emailConfig.fromName }
        : emailConfig.fromEmail;

    await sgMail.send({
      to: contact.email,
      from,
      replyTo: emailConfig.replyToEmail,
      subject: `Password Reset Request - ${emailConfig.brandName}`,
      html: `
        <p>Hello ${firstName},</p>
        <p>Reset your password using this link (expires in 1 hour):</p>
        <p><a href="${resetLink}">${resetLink}</a></p>
        <p>If you did not request this, you can ignore this email.</p>
      `,
    });
  } catch (err) {
    console.error('Forgot-password email failed', err);
  }

  return ok();
}
