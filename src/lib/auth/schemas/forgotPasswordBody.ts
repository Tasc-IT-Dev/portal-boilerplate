import { z } from 'zod';

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const forgotPasswordBodySchema = z.object({
  email: z
    .string()
    .min(1, 'Email address is required')
    .refine((v) => emailRegex.test(v.trim()), {
      message: 'Invalid email address format',
    }),
});

export type ForgotPasswordBody = z.infer<typeof forgotPasswordBodySchema>;
