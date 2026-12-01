import { z } from 'zod'

export const goalIdParamSchema = z.object({
  id: z.uuid('ID de meta inválido.'),
})

export const createGoalSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'O título da meta precisa ter pelo menos 2 caracteres.')
    .max(100, 'O título pode ter no máximo 100 caracteres.'),
  desiredWeeklyFrequency: z
    .number()
    .int('A frequência deve ser um número inteiro.')
    .min(1, 'A frequência mínima é 1 dia por semana.')
    .max(7, 'A frequência máxima é 7 dias por semana.'),
})

export const updateGoalSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'O título da meta precisa ter pelo menos 2 caracteres.')
      .max(100, 'O título pode ter no máximo 100 caracteres.')
      .optional(),
    desiredWeeklyFrequency: z
      .number()
      .int('A frequência deve ser um número inteiro.')
      .min(1, 'A frequência mínima é 1 dia por semana.')
      .max(7, 'A frequência máxima é 7 dias por semana.')
      .optional(),
  })
  .refine(
    (data) => data.title !== undefined || data.desiredWeeklyFrequency !== undefined,
    { message: 'Informe ao menos title ou desiredWeeklyFrequency para atualizar.' },
  )