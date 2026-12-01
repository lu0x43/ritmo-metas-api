import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { and, eq, gte, lte } from 'drizzle-orm'
import { z } from 'zod'
import { db } from '../../db'
import { goalCompletions, goals } from '../../db/schema'
import { authMiddleware, type AuthEnv } from '../../middlewares/auth.middleware'

const idParamSchema = z.object({
  id: z.uuid('ID inválido.'),
})

function getDayBounds(referenceDate = new Date()) {
  const start = new Date(referenceDate)
  start.setHours(0, 0, 0, 0)

  const end = new Date(referenceDate)
  end.setHours(23, 59, 59, 999)

  return { start, end }
}

function getWeekBounds(referenceDate = new Date()) {
  const start = new Date(referenceDate)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - start.getDay())

  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  end.setHours(23, 59, 59, 999)

  return { start, end }
}

export const goalCompletionsSubRoutes = new Hono<AuthEnv>()

goalCompletionsSubRoutes.use('*', authMiddleware)

goalCompletionsSubRoutes.post(
  '/:id/completions',
  zValidator('param', idParamSchema),
  async (c) => {
    const userId = c.get('userId')
    const { id: goalId } = c.req.valid('param')

    const goal = await db.query.goals.findFirst({
      where: and(eq(goals.id, goalId), eq(goals.userId, userId)),
    })

    if (!goal) {
      return c.json({ message: 'Meta não encontrada.' }, 404)
    }

    const now = new Date()
    const dayBounds = getDayBounds(now)
    const weekBounds = getWeekBounds(now)

    const weekCompletions = await db
      .select({
        id: goalCompletions.id,
        completedAt: goalCompletions.completedAt,
      })
      .from(goalCompletions)
      .where(
        and(
          eq(goalCompletions.goalId, goalId),
          gte(goalCompletions.completedAt, weekBounds.start),
          lte(goalCompletions.completedAt, weekBounds.end),
        ),
      )

    const alreadyCompletedToday = weekCompletions.some(
      (item) =>
        item.completedAt >= dayBounds.start && item.completedAt <= dayBounds.end,
    )

    if (alreadyCompletedToday) {
      return c.json(
        { message: 'Você já concluiu essa meta hoje.' },
        409,
      )
    }

    if (weekCompletions.length >= goal.desiredWeeklyFrequency) {
      return c.json(
        { message: 'Você já atingiu a frequência semanal dessa meta.' },
        409,
      )
    }

    const [createdCompletion] = await db
      .insert(goalCompletions)
      .values({
        goalId,
        completedAt: now,
      })
      .returning({
        id: goalCompletions.id,
        goalId: goalCompletions.goalId,
        completedAt: goalCompletions.completedAt,
      })

    if (!createdCompletion) {
      return c.json({ message: 'Erro ao registrar conclusão.' }, 500)
    }

    return c.json(
      {
        completion: {
          id: createdCompletion.id,
          goalId: createdCompletion.goalId,
          completedAt: createdCompletion.completedAt.toISOString(),
        },
      },
      201,
    )
  },
)

export const completionsRoutes = new Hono<AuthEnv>()

completionsRoutes.use('*', authMiddleware)

completionsRoutes.delete('/:id', zValidator('param', idParamSchema), async (c) => {
  const userId = c.get('userId')
  const { id } = c.req.valid('param')

  const existing = await db
    .select({
      id: goalCompletions.id,
      completedAt: goalCompletions.completedAt,
      goalUserId: goals.userId,
    })
    .from(goalCompletions)
    .innerJoin(goals, eq(goalCompletions.goalId, goals.id))
    .where(eq(goalCompletions.id, id))
    .limit(1)

  const completion = existing[0]

  if (!completion || completion.goalUserId !== userId) {
    return c.json({ message: 'Conclusão não encontrada.' }, 404)
  }

  const weekBounds = getWeekBounds(new Date())

  if (
    completion.completedAt < weekBounds.start ||
    completion.completedAt > weekBounds.end
  ) {
    return c.json(
      { message: 'Só é possível desfazer conclusões da semana atual.' },
      400,
    )
  }

  await db.delete(goalCompletions).where(eq(goalCompletions.id, id))

  return c.body(null, 204)
})