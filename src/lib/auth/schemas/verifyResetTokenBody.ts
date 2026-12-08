import { z } from 'zod';

export const verifyResetTokenBodySchema = z.object({
  token: z.string().trim().min(1, 'Reset token is required'),
});

export type VerifyResetTokenBody = z.infer<typeof verifyResetTokenBodySchema>;
