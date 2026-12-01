import { createMiddleware } from 'hono/factory'
import { verify } from 'hono/jwt'
import { env } from '../env'

export type AuthEnv = {
  Variables: {
    userId: string
  }
}

export const authMiddleware = createMiddleware<AuthEnv>(async (c, next) => {
  const authHeader = c.req.header('Authorization')

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return c.json({ message: 'Token de autenticação ausente ou inválido.' }, 401)
  }

  const token = authHeader.slice(7).trim()

  try {
    const payload = await verify(token, env.JWT_SECRET, 'HS256')

    if (!payload.sub || typeof payload.sub !== 'string') {
      return c.json({ message: 'Token inválido.' }, 401)
    }

    c.set('userId', payload.sub)
    await next()
  } catch {
    return c.json({ message: 'Sessão expirada ou token inválido.' }, 401)
  }
})