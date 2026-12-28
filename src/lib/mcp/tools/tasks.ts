import { z } from 'zod'
import { GET as getTask, PUT as putTask } from '@/app/api/tasks/[id]/route'
import { GET as listTasks, POST as postTask } from '@/app/api/tasks/route'
import { callRoute, ToolError } from '@/lib/mcp/call-route'
import { dayInput, resolveDay, resolveOptionalDay } from '@/lib/mcp/dates'
import { compactTask } from '@/lib/mcp/shape'
import { defineTool } from '@/lib/mcp/tool'
import type { PaginatedResponse } from '@/lib/types/api'
import type { TaskResponse } from '@/lib/types/tasks'

const priority = z.enum(['urgent', 'high', 'medium', 'low'])
const effort = z.enum(['light', 'steady', 'deep'])
const context = z.enum(['work', 'personal'])
const minutes = z.number().int().min(1).max(1440)

const DAY = 'YYYY-MM-DD, "today", or "tomorrow"'

/** Tools for reading and changing tasks. */
export const taskTools = [
  defineTool({
    name: 'list_tasks',
    title: 'List tasks',
    description:
      'List tasks with optional filters. Defaults to active tasks (pending or in progress), highest priority first. Use plannedDate "today" for the day\'s work, or dueFrom and dueTo for upcoming deadlines.',
    access: 'read',
    input: {
      status: z
        .enum(['active', 'pending', 'in_progress', 'completed', 'cancelled'])
        .default('active')
        .describe('"active" means pending or in progress'),
      priority: priority.optional(),
      plannedDate: dayInput.optional().describe(`Tasks planned for this day: ${DAY}`),
      plannedFrom: dayInput.optional().describe('Planned on or after this day'),
      plannedTo: dayInput.optional().describe('Planned on or before this day'),
      dueDate: dayInput.optional().describe(`Tasks due on this day: ${DAY}`),
      dueFrom: dayInput.optional().describe('Due on or after this day'),
      dueTo: dayInput.optional().describe('Due on or before this day'),
      projectId: z.string().optional(),
      goalId: z.string().optional(),
      context: context.optional(),
      tags: z.array(z.string()).optional().describe('Tasks carrying any of these tags'),
      search: z.string().optional().describe('Text to find in task titles'),
      sortBy: z.enum(['priority', 'dueDate', 'plannedDate', 'updatedAt']).default('priority'),
      page: z.number().int().min(1).default(1),
      pageSize: z.number().int().min(1).max(100).default(25),
    },
    run: async (args, { user }) => {
      const day = (value?: string) => (value ? resolveDay(value, user) : undefined)
      const data = await callRoute<PaginatedResponse<TaskResponse>>(user, listTasks, {
        path: '/api/tasks',
        query: {
          status: args.status,
          priority: args.priority,
          plannedDate: day(args.plannedDate),
          plannedDateFrom: day(args.plannedFrom),
          plannedDateTo: day(args.plannedTo),
          dueDate: day(args.dueDate),
          dueDateFrom: day(args.dueFrom),
          dueDateTo: day(args.dueTo),
          projectId: args.projectId,
          goalId: args.goalId,
          context: args.context,
          tags: args.tags?.join(','),
          search: args.search,
          sortBy: args.sortBy,
          // Priority and recency read best with the strongest or newest first.
          sortOrder: args.sortBy === 'priority' || args.sortBy === 'updatedAt' ? 'desc' : 'asc',
          page: args.page,
          pageSize: args.pageSize,
        },
      })
      return {
        tasks: data.items.map((task) => compactTask(task)),
        total: data.total,
        page: data.page,
        hasMore: data.hasMore,
      }
    },
  }),

  defineTool({
    name: 'get_task',
    title: 'Get a task',
    description:
      'Get one task by id, with its full description and subtasks. Use list_tasks or search to find the id first.',
    access: 'read',
    input: { id: z.string().min(1) },
    run: async ({ id }, { user }) => {
      const task = await callRoute<TaskResponse>(user, getTask, {
        path: `/api/tasks/${encodeURIComponent(id)}`,
      })
      return compactTask(task, true)
    },
  }),

  defineTool({
    name: 'create_task',
    title: 'Create a task',
    description:
      'Create a task. plannedDate is the day the user intends to work on it; dueDate is a deadline. "Do this tomorrow" sets plannedDate only. Add estimatedMinutes when the user gives or implies a size, because the day planner uses it.',
    access: 'write',
    input: {
      title: z.string().trim().min(1).max(500),
      description: z.string().optional().describe('Markdown details'),
      priority: priority.optional().describe('Defaults to medium'),
      plannedDate: dayInput.optional().describe(`Day to work on it: ${DAY}`),
      dueDate: dayInput.optional().describe(`Deadline: ${DAY}`),
      estimatedMinutes: minutes.optional(),
      effort: effort.optional(),
      context: context.optional(),
      tags: z.array(z.string()).optional(),
      goalId: z.string().optional().describe('From list_goals'),
      projectId: z.string().optional().describe('From list_projects'),
      parentTaskId: z.string().optional().describe('Makes this a subtask of that task'),
    },
    run: async (args, { user }) => {
      const task = await callRoute<TaskResponse>(user, postTask, {
        method: 'POST',
        path: '/api/tasks',
        body: {
          title: args.title,
          descriptionMd: args.description,
          priority: args.priority,
          plannedDate: resolveOptionalDay(args.plannedDate, user),
          dueDate: resolveOptionalDay(args.dueDate, user),
          estimatedMinutes: args.estimatedMinutes,
          effort: args.effort,
          context: args.context,
          tags: args.tags,
          goalId: args.goalId,
          projectId: args.projectId,
          parentTaskId: args.parentTaskId,
        },
      })
      return compactTask(task)
    },
  }),

  defineTool({
    name: 'update_task',
    title: 'Update a task',
    description:
      'Change a task: edit its fields, set status to completed, cancelled, in_progress, or pending (to reopen), or reschedule it. Only the fields you send change. Send null to clear plannedDate, dueDate, estimatedMinutes, effort, context, goalId, or projectId. Rescheduling work changes plannedDate; leave dueDate alone unless the deadline itself moved.',
    access: 'write',
    overwrites: true,
    input: {
      id: z.string().min(1),
      title: z.string().trim().min(1).max(500).optional(),
      description: z.string().optional().describe('Replaces the Markdown details'),
      status: z.enum(['pending', 'in_progress', 'completed', 'cancelled']).optional(),
      priority: priority.optional(),
      plannedDate: dayInput.nullable().optional().describe(`Day to work on it: ${DAY}`),
      dueDate: dayInput.nullable().optional().describe(`Deadline: ${DAY}`),
      estimatedMinutes: minutes.nullable().optional(),
      effort: effort.nullable().optional(),
      context: context.nullable().optional(),
      tags: z.array(z.string()).optional().describe('Replaces all tags'),
      goalId: z.string().nullable().optional(),
      projectId: z.string().nullable().optional(),
    },
    run: async ({ id, description, ...fields }, { user }) => {
      const body = {
        ...fields,
        descriptionMd: description,
        plannedDate: resolveOptionalDay(fields.plannedDate, user),
        dueDate: resolveOptionalDay(fields.dueDate, user),
      }
      if (Object.values(body).every((value) => value === undefined)) {
        throw new ToolError('Nothing to change: send at least one field besides id.')
      }
      const task = await callRoute<TaskResponse>(user, putTask, {
        method: 'PUT',
        path: `/api/tasks/${encodeURIComponent(id)}`,
        body,
      })
      return compactTask(task)
    },
  }),
]
