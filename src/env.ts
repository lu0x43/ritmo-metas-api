import { z } from 'zod'

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3333),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(16),
  FRONTEND_URL: z.url().default('http://localhost:5173'),
})

export const env = envSchema.parse(Bun.env)