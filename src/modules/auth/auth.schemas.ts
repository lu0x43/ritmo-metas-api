import { z } from 'zod'

export const registerSchema = z.object({
  name: z.string().trim().min(2, 'Informe seu nome.'),
  email: z.email('E-mail inválido.').transform((v) => v.trim().toLowerCase()),
  password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.'),
})

export const loginSchema = z.object({
  email: z.email('E-mail inválido.').transform((v) => v.trim().toLowerCase()),
  password: z.string().min(1, 'Informe sua senha.'),
})

export const googleAuthSchema = z.object({
  idToken: z.string().min(1, 'idToken do Google é obrigatório.'),
})

export const forgotPasswordSchema = z.object({
  email: z.email('E-mail inválido.').transform((v) => v.trim().toLowerCase()),
})

export const validateResetTokenQuerySchema = z.object({
  token: z.string().min(1, 'Token é obrigatório.'),
})

export const resetPasswordSchema = z.object({
  token: z.string().min(1, 'Token é obrigatório.'),
  password: z.string().min(8, 'A senha precisa ter pelo menos 8 caracteres.'),
})