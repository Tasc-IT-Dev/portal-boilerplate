import { z } from 'zod';

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const registerBodySchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required'),
  lastName: z.string().trim().min(1, 'Last name is required'),
  email: z
    .string()
    .min(1, 'Email is required')
    .refine((v) => emailRegex.test(v.trim()), { message: 'Invalid email' }),
  phone: z.string().trim().optional(),
  password: z.string().min(1, 'Password is required'),
  companyName: z.string().trim().optional(),
});

export type RegisterBody = z.infer<typeof registerBodySchema>;
