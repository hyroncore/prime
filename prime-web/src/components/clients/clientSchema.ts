import { z } from 'zod'
import { CLIENT_FORM_TEXT } from './clientFormConstants'

export const clientSchema = z.object({
  name: z.string().trim().min(1, CLIENT_FORM_TEXT.nameRequired),
  companyName: z.string().trim().min(1, CLIENT_FORM_TEXT.companyRequired),
  isActive: z.boolean(),
  primaryContactName: z.string().trim(),
  primaryContactPhone: z.string().trim(),
  email: z
    .string()
    .trim()
    .refine(
      (value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
      CLIENT_FORM_TEXT.emailInvalid,
    ),
})

export type ClientFormValues = z.infer<typeof clientSchema>
