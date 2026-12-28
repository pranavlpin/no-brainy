import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { GET as getToday, PUT as putToday } from '@/app/api/planner/today/route'
import { POST as postTriage } from '@/app/api/planner/triage/route'
import { todayKey, userTimezone } from '@/lib/dates'
import { callRoute, ToolError } from '@/lib/mcp/call-route'
import { dayInput, resolveOptionalDay } from '@/lib/mcp/dates'
import { compactTask, compactToday } from '@/lib/mcp/shape'
import { defineTool } from '@/lib/mcp/tool'
import type { TodayPayload } from '@/lib/planner/today'
import type { AuthUser } from '@/lib/types/auth'
import type { TaskResponse } from '@/lib/types/tasks'

const timeLabel = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Use a 24-hour time like 09:30')

const timeBlock = z.object({
  id: z.string().optional().describe('Keep the id from get_today to preserve an existing block'),
  startTime: timeLabel,
  endTime: timeLabel,
  title: z.string().trim().min(1).max(300),
  taskId: z.string().optional().describe('The task this block is for'),
  isCompleted: z.boolean().optional(),
})

function present(payload: TodayPayload, user: AuthUser) {
  const timezone = userTimezone(user)
  return compactToday(payload, { date: todayKey(timezone), timezone })
}

/** Tools for reading and shaping today's plan. */
export const plannerTools = [
  defineTool({
    name: 'get_today',
    title: "Get today's plan",
    description:
      "Get the user's day: today's date and timezone, the intent for the day, up to three focus tasks, tasks planned for today, tasks due today, leftovers from earlier days that need a decision, capacity in minutes, time blocks, and active goals. Call this first when planning the day or when you need the current date.",
    access: 'read',
    input: {},
    run: async (_args, { user }) => {
      const payload = await callRoute<TodayPayload>(user, getToday, { path: '/api/planner/today' })
      return present(payload, user)
    },
  }),

  defineTool({
    name: 'plan_today',
    title: 'Plan today',
    description:
      'Shape today\'s plan. Only the fields you send change. focusTaskIds replaces the focus list (at most three task ids). timeBlocks replaces the whole list of blocks, so include the ones to keep with their ids from get_today. To put a task on today, use update_task with plannedDate "today"; this tool sets intent, focus, capacity, and blocks. Keep planned minutes within capacity.',
    access: 'write',
    overwrites: true,
    input: {
      intent: z
        .string()
        .max(500)
        .nullable()
        .optional()
        .describe('The one line this day is about; null clears it'),
      focusTaskIds: z.array(z.string()).max(3).optional(),
      availableMinutes: z
        .number()
        .int()
        .min(0)
        .max(1440)
        .optional()
        .describe('Minutes realistically available for planned work'),
      bufferMinutes: z
        .number()
        .int()
        .min(0)
        .max(1440)
        .optional()
        .describe('Slack kept for the unexpected; counts as planned'),
      workStart: timeLabel.nullable().optional(),
      workEnd: timeLabel.nullable().optional(),
      timeBlocks: z.array(timeBlock).max(100).optional(),
    },
    run: async ({ intent, timeBlocks, ...fields }, { user }) => {
      const body = {
        ...fields,
        intentMd: intent,
        timeBlocks: timeBlocks?.map((block) => ({
          id: block.id ?? randomUUID(),
          startTime: block.startTime,
          endTime: block.endTime,
          title: block.title,
          ...(block.taskId && { taskId: block.taskId }),
          isCompleted: block.isCompleted ?? false,
        })),
      }
      if (Object.values(body).every((value) => value === undefined)) {
        throw new ToolError('Nothing to change: send at least one field.')
      }
      // Reading first creates today's plan with the user's defaults when it does not exist yet.
      await callRoute<TodayPayload>(user, getToday, { path: '/api/planner/today' })
      const payload = await callRoute<TodayPayload>(user, putToday, {
        method: 'PUT',
        path: '/api/planner/today',
        body,
      })
      return present(payload, user)
    },
  }),

  defineTool({
    name: 'triage_task',
    title: 'Triage a leftover task',
    description:
      'Decide what happens to a leftover task from get_today: "keep" plans it for today, "move" plans it for a later day (date required, after today), "drop" cancels it. Triage changes the planned day only; the due date stays. Nothing is deleted.',
    access: 'write',
    overwrites: true,
    input: {
      taskId: z.string().min(1),
      action: z.enum(['keep', 'move', 'drop']),
      date: dayInput.optional().describe('Required for "move": YYYY-MM-DD or "tomorrow"'),
    },
    run: async (args, { user }) => {
      const task = await callRoute<TaskResponse>(user, postTriage, {
        method: 'POST',
        path: '/api/planner/triage',
        body: {
          taskId: args.taskId,
          action: args.action,
          date: resolveOptionalDay(args.date, user),
        },
      })
      return compactTask(task)
    },
  }),
]
