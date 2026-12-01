
import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { env } from './env'

const app = new Hono()

app.use('*', logger())
app.use(
  '*',
  cors({
    origin: [env.FRONTEND_URL],
    allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  }),
)

app.get('/health', (c) => {
  return c.json({
    status: 'ok',
    service: 'ritmo-metas-api',
    timestamp: new Date().toISOString(),
  })
})

app.onError((err, c) => {
  console.error('[API Error]:', err)
  return c.json(
    {
      message: err.message || 'Erro interno no servidor.',
    },
    500,
  )
})

console.log(`🚀 Ritmo API rodando em http://localhost:${env.PORT}`)

export default {
  port: env.PORT,
  fetch: app.fetch,
}