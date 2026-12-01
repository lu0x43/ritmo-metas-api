import { Hono } from 'hono'
import { and, asc, desc, eq, gte, inArray, lte } from 'drizzle-orm'
import { db } from '../../db'
import { goalCompletions, goals } from '../../db/schema'
import { authMiddleware, type AuthEnv } from '../../middlewares/auth.middleware'

export const weeksRoutes = new Hono<AuthEnv>()

weeksRoutes.use('*', authMiddleware)

function getCurrentWeekBounds(referenceDate = new Date()) {
  const start = new Date(referenceDate)
  start.setHours(0, 0, 0, 0)
  start.setDate(start.getDate() - start.getDay())

  const end = new Date(start)
  end.setDate(start.getDate() + 6)
  end.setHours(23, 59, 59, 999)

  return { start, end }
}

function getDayKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

weeksRoutes.get('/current', async (c) => {
  const userId = c.get('userId')
  const now = new Date()
  const todayKey = getDayKey(now)
  const { start, end } = getCurrentWeekBounds(now)

  const userGoals = await db.query.goals.findMany({
    where: eq(goals.userId, userId),
    orderBy: [asc(goals.createdAt)],
  })

  if (userGoals.length === 0) {
    return c.json({
      weekStartsAt: start.toISOString(),
      weekEndsAt: end.toISOString(),
      completed: 0,
      total: 0,
      goals: [],
      completionsByDay: {},
    })
  }

  const goalIds = userGoals.map((g) => g.id)

  const weekCompletions = await db
    .select({
      id: goalCompletions.id,
      goalId: goalCompletions.goalId,
      completedAt: goalCompletions.completedAt,
    })
    .from(goalCompletions)
    .where(
      and(
        inArray(goalCompletions.goalId, goalIds),
        gte(goalCompletions.completedAt, start),
        lte(goalCompletions.completedAt, end),
      ),
    )
    .orderBy(desc(goalCompletions.completedAt))

  const goalTitleMap = new Map(userGoals.map((g) => [g.id, g.title]))

  const completionsCountByGoal = new Map<string, number>()
  const completedTodaySet = new Set<string>()
  const completionsByDay: Record<
    string,
    Array<{ id: string; goalId: string; title: string; completedAt: string }>
  > = {}

  for (const completion of weekCompletions) {
    completionsCountByGoal.set(
      completion.goalId,
      (completionsCountByGoal.get(completion.goalId) ?? 0) + 1,
    )

    const dayKey = getDayKey(completion.completedAt)
    if (dayKey === todayKey) {
      completedTodaySet.add(completion.goalId)
    }

    if (!completionsByDay[dayKey]) {
      completionsByDay[dayKey] = []
    }

    completionsByDay[dayKey].push({
      id: completion.id,
      goalId: completion.goalId,
      title: goalTitleMap.get(completion.goalId) ?? '',
      completedAt: completion.completedAt.toISOString(),
    })
  }

  let totalDesired = 0
  let totalCompleted = 0

  const formattedGoals = userGoals.map((goal) => {
    const completionCount = completionsCountByGoal.get(goal.id) ?? 0
    totalDesired += goal.desiredWeeklyFrequency
    totalCompleted += Math.min(completionCount, goal.desiredWeeklyFrequency)

    return {
      id: goal.id,
      title: goal.title,
      desiredWeeklyFrequency: goal.desiredWeeklyFrequency,
      completionCount,
      completedToday: completedTodaySet.has(goal.id),
    }
  })

  return c.json({
    weekStartsAt: start.toISOString(),
    weekEndsAt: end.toISOString(),
    completed: totalCompleted,
    total: totalDesired,
    goals: formattedGoals,
    completionsByDay,
  })
})