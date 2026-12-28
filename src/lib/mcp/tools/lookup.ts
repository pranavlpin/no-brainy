import { z } from 'zod'
import { GET as listGoals } from '@/app/api/goals/route'
import { GET as listProjects } from '@/app/api/projects/route'
import { GET as searchAll } from '@/app/api/search/route'
import { callRoute } from '@/lib/mcp/call-route'
import { compactGoal, compactProject, compactSearchResult } from '@/lib/mcp/shape'
import { defineTool } from '@/lib/mcp/tool'
import type { PaginatedResponse } from '@/lib/types/api'
import type { GoalResponse } from '@/lib/types/goals'
import type { ProjectResponse } from '@/lib/types/projects'
import type { SearchResponse } from '@/lib/types/search'

/** Read-only tools for finding things and the ids needed to link work. */
export const lookupTools = [
  defineTool({
    name: 'list_goals',
    title: 'List goals',
    description:
      "List the user's goals (active by default) with their ids, so a task can be linked to one with goalId and so planning can reflect what the user is working toward.",
    access: 'read',
    input: {
      status: z.enum(['active', 'completed', 'paused', 'abandoned']).default('active'),
    },
    run: async ({ status }, { user }) => {
      const data = await callRoute<PaginatedResponse<GoalResponse>>(user, listGoals, {
        path: '/api/goals',
        query: { status, pageSize: 100, sortBy: 'updatedAt' },
      })
      return { goals: data.items.map(compactGoal), total: data.total }
    },
  }),

  defineTool({
    name: 'list_projects',
    title: 'List projects',
    description:
      "List the user's projects (active by default) with their ids, outcomes, and next actions, so a task can be linked to one with projectId.",
    access: 'read',
    input: {
      status: z.enum(['active', 'paused', 'completed', 'archived', 'all']).default('active'),
      context: z.enum(['work', 'personal']).optional(),
    },
    run: async (args, { user }) => {
      const projects = await callRoute<ProjectResponse[]>(user, listProjects, {
        path: '/api/projects',
        query: args,
      })
      return { projects: projects.map(compactProject) }
    },
  }),

  defineTool({
    name: 'search',
    title: 'Search everything',
    description:
      "Search across the user's notes, tasks, books, flashcards, and decks at once. Returns the best matches with their type and id; follow up with get_note or get_task for the full item.",
    access: 'read',
    input: {
      query: z.string().trim().min(1),
      type: z.enum(['all', 'note', 'task', 'book', 'flashcard', 'deck']).default('all'),
      limit: z.number().int().min(1).max(50).default(15),
    },
    run: async (args, { user }) => {
      const data = await callRoute<SearchResponse>(user, searchAll, {
        path: '/api/search',
        query: { q: args.query, type: args.type, limit: args.limit },
      })
      return { results: data.results.map(compactSearchResult), total: data.total }
    },
  }),
]
