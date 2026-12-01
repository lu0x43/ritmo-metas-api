import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { logger } from 'hono/logger'
import { env } from './env'
import { authRoutes } from './modules/auth/auth.routes'
import { goalsRoutes } from './modules/goals/goals.routes'
import { weeksRoutes } from './modules/weeks/weeks.routes'
import {
  completionsRoutes,
  goalCompletionsSubRoutes,
} from './modules/completions/completions.routes'
import { authMiddleware, type AuthEnv } from './middlewares/auth.middleware'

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

app.route('/auth', authRoutes)
app.route('/goals', goalsRoutes)
app.route('/goals', goalCompletionsSubRoutes)
app.route('/weeks', weeksRoutes)
app.route('/completions', completionsRoutes)

const protectedApp = new Hono<AuthEnv>()
protectedApp.use('*', authMiddleware)
protectedApp.get('/me', (c) => {
  return c.json({ userId: c.get('userId') })
})
app.route('/', protectedApp)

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