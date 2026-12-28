// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  compactExpense,
  compactExpenseCategory,
  compactNote,
  compactTask,
  compactToday,
} from '@/lib/mcp/shape'
import type { TodayPayload } from '@/lib/planner/today'
import type { NoteResponse } from '@/lib/types/notes'
import type { TaskResponse } from '@/lib/types/tasks'

const task: TaskResponse = {
  id: 't1',
  userId: 'u1',
  parentTaskId: null,
  goalId: null,
  projectId: 'p1',
  title: 'Write report',
  descriptionMd: 'Outline first',
  priority: 'high',
  status: 'pending',
  tags: [],
  dueDate: '2026-12-30T00:00:00.000Z',
  completedAt: null,
  isRecurring: false,
  rrule: null,
  quadrant: null,
  orderIndex: 4,
  plannedDate: '2026-12-29',
  estimatedMinutes: 45,
  effort: null,
  context: 'work',
  createdAt: '2026-12-20T05:00:00.000Z',
  updatedAt: '2026-12-21T05:00:00.000Z',
}

const note: NoteResponse = {
  id: 'n1',
  userId: 'u1',
  title: 'Alpha',
  contentMd: `# Heading\n\n${'word '.repeat(100)}`,
  tags: ['idea'],
  isPinned: false,
  isPublic: false,
  shareId: null,
  isDeleted: false,
  deletedAt: null,
  wordCount: 101,
  createdAt: '2026-12-20T05:00:00.000Z',
  updatedAt: '2026-12-21T05:00:00.000Z',
}

describe('compact MCP projections', () => {
  it('keeps what an assistant needs from a task and drops internals and empty values', () => {
    expect(compactTask(task)).toEqual({
      id: 't1',
      title: 'Write report',
      status: 'pending',
      priority: 'high',
      dueDate: '2026-12-30',
      plannedDate: '2026-12-29',
      estimatedMinutes: 45,
      context: 'work',
      projectId: 'p1',
    })
  })

  it('adds the description, subtasks, and updatedAt in the detail form', () => {
    const detail = compactTask({ ...task, subtasks: [{ ...task, id: 't2', title: 'Sub' }] }, true)
    expect(detail.description).toBe('Outline first')
    expect(detail.updatedAt).toBe('2026-12-21T05:00:00.000Z')
    expect(detail.subtasks).toEqual([expect.objectContaining({ id: 't2', title: 'Sub' })])
    expect(detail.subtasks?.[0]).not.toHaveProperty('description')
  })

  it('gives a note snippet in lists and the full body on request', () => {
    const listed = compactNote(note)
    expect(listed).toMatchObject({ id: 'n1', title: 'Alpha', tags: ['idea'], wordCount: 101 })
    expect(listed).not.toHaveProperty('contentMd')
    expect(listed).not.toHaveProperty('userId')
    expect((listed.snippet as string).length).toBeLessThanOrEqual(241)
    expect(listed.snippet).toMatch(/…$/)
    expect(compactNote(note, true).contentMd).toBe(note.contentMd)
    expect(compactNote(note, true)).not.toHaveProperty('snippet')
  })

  it('summarizes today with the date, timezone, and capacity arithmetic', () => {
    const payload: TodayPayload = {
      id: 'dp1',
      userId: 'u1',
      planDate: '2026-12-29T00:00:00.000Z',
      focusTaskIds: ['t1'],
      timeBlocks: [],
      aiBriefMd: null,
      intentMd: 'Ship MCP',
      availableMinutes: 60,
      bufferMinutes: 15,
      workStart: null,
      workEnd: null,
      createdAt: '2026-12-29T00:00:00.000Z',
      focusTasks: [task],
      plannedTasks: [task, { ...task, id: 't3', title: 'No estimate', estimatedMinutes: null }],
      tasksDueToday: [],
      carryForward: [{ ...task, id: 't4', title: 'Leftover' }],
      goals: [{ id: 'g1', title: 'Write more', category: null }],
    }
    const today = compactToday(payload, { date: '2026-12-29', timezone: 'Asia/Kolkata' })
    expect(today).toMatchObject({
      date: '2026-12-29',
      timezone: 'Asia/Kolkata',
      intent: 'Ship MCP',
      capacity: {
        availableMinutes: 60,
        bufferMinutes: 15,
        plannedMinutes: 60,
        overBy: 0,
        tasksWithoutEstimate: ['t3'],
      },
      goals: [{ id: 'g1', title: 'Write more' }],
    })
    expect(today.focusTasks.map((t) => t.id)).toEqual(['t1'])
    expect(today.plannedTasks.map((t) => t.id)).toEqual(['t1', 't3'])
    expect(today.dueToday).toEqual([])
    expect(today.leftovers.map((t) => t.id)).toEqual(['t4'])
    expect(JSON.stringify(today)).not.toContain('userId')
  })
})

describe('compact MCP expense projections', () => {
  const category = {
    id: 'c1',
    userId: 'u1',
    name: 'Grocery',
    slug: 'grocery',
    icon: 'tag',
    color: '#6B7280',
    isDefault: true,
    sortOrder: 2,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    expenseCount: 12,
  }
  const expense = {
    id: 'e1',
    userId: 'u1',
    categoryId: 'c1',
    name: 'Zepto order',
    amount: 320.5,
    date: '2026-12-20',
    tags: [],
    notes: null,
    source: 'manual',
    importRef: null,
    createdAt: '2026-12-20T05:00:00.000Z',
    updatedAt: '2026-12-20T05:00:00.000Z',
    category,
  }

  it('names the category and drops internals and empty values', () => {
    expect(compactExpense(expense)).toEqual({
      id: 'e1',
      name: 'Zepto order',
      amount: 320.5,
      date: '2026-12-20',
      category: 'Grocery',
    })
  })

  it('keeps tags and notes when present, and takes the category name when the row has none', () => {
    const bare = { ...expense, category: undefined, tags: ['home'], notes: 'weekly' }
    expect(compactExpense(bare, 'Cabs')).toEqual({
      id: 'e1',
      name: 'Zepto order',
      amount: 320.5,
      date: '2026-12-20',
      category: 'Cabs',
      tags: ['home'],
      notes: 'weekly',
    })
  })

  it('gives a category its id, name, slug, and expense count', () => {
    expect(compactExpenseCategory(category)).toEqual({
      id: 'c1',
      name: 'Grocery',
      slug: 'grocery',
      expenseCount: 12,
    })
  })
})
