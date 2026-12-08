import { z } from 'zod';

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const updateContactInfoBodySchema = z
  .object({
    email: z.string().optional(),
    phone: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.email && data.phone === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'At least one field (email or phone) must be provided',
      });
    }
    if (data.email && !emailRegex.test(data.email.trim())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['email'],
        message: 'Invalid email address format',
      });
    }
  });

export type UpdateContactInfoBody = z.infer<typeof updateContactInfoBodySchema>;
