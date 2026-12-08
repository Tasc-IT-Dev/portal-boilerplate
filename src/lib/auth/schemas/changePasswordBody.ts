import { z } from 'zod';

export const changePasswordBodySchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(1, 'New password is required'),
});

export type ChangePasswordBody = z.infer<typeof changePasswordBodySchema>;
