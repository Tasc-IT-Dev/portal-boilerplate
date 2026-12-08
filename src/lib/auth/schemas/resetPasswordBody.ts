import { z } from 'zod';

export const resetPasswordBodySchema = z.object({
  token: z.string().trim().min(1, 'Reset token is required'),
  newPassword: z.string().min(1, 'New password is required'),
});

export type ResetPasswordBody = z.infer<typeof resetPasswordBodySchema>;
