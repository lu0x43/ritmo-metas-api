import { Hono } from 'hono'
import { zValidator } from '@hono/zod-validator'
import { and, eq, ne, sql } from 'drizzle-orm'
import { db } from '../../db'
import { goals } from '../../db/schema'
import { authMiddleware, type AuthEnv } from '../../middlewares/auth.middleware'
import {
  createGoalSchema,
  goalIdParamSchema,
  updateGoalSchema,
} from './goals.schemas'

export const goalsRoutes = new Hono<AuthEnv>()

goalsRoutes.use('*', authMiddleware)

goalsRoutes.post('/', zValidator('json', createGoalSchema), async (c) => {
  const userId = c.get('userId')
  const { title, desiredWeeklyFrequency } = c.req.valid('json')

  const duplicate = await db.query.goals.findFirst({
    where: and(
      eq(goals.userId, userId),
      sql`lower(${goals.title}) = ${title.toLowerCase()}`,
    ),
  })

  if (duplicate) {
    return c.json(
      { message: 'Você já possui uma meta ativa com esse título.' },
      409,
    )
  }

  const [createdGoal] = await db
    .insert(goals)
    .values({
      userId,
      title,
      desiredWeeklyFrequency,
    })
    .returning({
      id: goals.id,
      title: goals.title,
      desiredWeeklyFrequency: goals.desiredWeeklyFrequency,
      createdAt: goals.createdAt,
    })

  if (!createdGoal) {
    return c.json({ message: 'Erro ao criar meta.' }, 500)
  }

  return c.json({ goal: createdGoal }, 201)
})

goalsRoutes.put(
  '/:id',
  zValidator('param', goalIdParamSchema),
  zValidator('json', updateGoalSchema),
  async (c) => {
    const userId = c.get('userId')
    const { id } = c.req.valid('param')
    const payload = c.req.valid('json')

    const existingGoal = await db.query.goals.findFirst({
      where: and(eq(goals.id, id), eq(goals.userId, userId)),
    })

    if (!existingGoal) {
      return c.json({ message: 'Meta não encontrada.' }, 404)
    }

    if (payload.title !== undefined) {
      const duplicate = await db.query.goals.findFirst({
        where: and(
          eq(goals.userId, userId),
          ne(goals.id, id),
          sql`lower(${goals.title}) = ${payload.title.toLowerCase()}`,
        ),
      })

      if (duplicate) {
        return c.json(
          { message: 'Você já possui outra meta ativa com esse título.' },
          409,
        )
      }
    }

    const [updatedGoal] = await db
      .update(goals)
      .set({
        ...(payload.title !== undefined ? { title: payload.title } : {}),
        ...(payload.desiredWeeklyFrequency !== undefined
          ? { desiredWeeklyFrequency: payload.desiredWeeklyFrequency }
          : {}),
      })
      .where(and(eq(goals.id, id), eq(goals.userId, userId)))
      .returning({
        id: goals.id,
        title: goals.title,
        desiredWeeklyFrequency: goals.desiredWeeklyFrequency,
        createdAt: goals.createdAt,
      })

    if (!updatedGoal) {
      return c.json({ message: 'Erro ao atualizar meta.' }, 500)
    }

    return c.json({ goal: updatedGoal })
  },
)

goalsRoutes.delete('/:id', zValidator('param', goalIdParamSchema), async (c) => {
  const userId = c.get('userId')
  const { id } = c.req.valid('param')

  const [deletedGoal] = await db
    .delete(goals)
    .where(and(eq(goals.id, id), eq(goals.userId, userId)))
    .returning({ id: goals.id })

  if (!deletedGoal) {
    return c.json({ message: 'Meta não encontrada.' }, 404)
  }

  return c.body(null, 204)
})