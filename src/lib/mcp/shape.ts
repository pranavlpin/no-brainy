import { keyFromDbDate } from '@/lib/dates'
import { planCapacity } from '@/lib/planner/capacity'
import type { TodayPayload } from '@/lib/planner/today'
import type { ExpenseCategoryResponse, ExpenseResponse } from '@/lib/types/expenses'
import type { GoalResponse } from '@/lib/types/goals'
import type { CaptureResponse } from '@/lib/types/inbox'
import type { NoteResponse } from '@/lib/types/notes'
import type { ProjectResponse } from '@/lib/types/projects'
import type { SearchResult } from '@/lib/types/search'
import type { TaskResponse } from '@/lib/types/tasks'

const SNIPPET_LENGTH = 240

/** Drop null, undefined, empty-string, and empty-array values to keep tool results small. */
export function prune<T extends Record<string, unknown>>(value: T): Partial<T> {
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    if (item === null || item === undefined || item === '') continue
    if (Array.isArray(item) && item.length === 0) continue
    out[key] = item
  }
  return out as Partial<T>
}

const dayOf = (iso: string | null | undefined) => (iso ? keyFromDbDate(new Date(iso)) : null)

/** A task as an assistant sees it. */
export interface CompactTask {
  id: string
  title: string
  status: string
  priority: string
  dueDate?: string
  plannedDate?: string
  estimatedMinutes?: number
  effort?: string
  context?: string
  tags?: string[]
  goalId?: string
  projectId?: string
  parentTaskId?: string
  completedAt?: string
  description?: string
  recurrence?: string
  updatedAt?: string
  subtasks?: CompactTask[]
}

/** Trim a task to what an assistant needs; `detail` adds the description and subtasks. */
export function compactTask(task: TaskResponse, detail = false): CompactTask {
  return prune({
    id: task.id,
    title: task.title,
    status: task.status,
    priority: task.priority,
    dueDate: dayOf(task.dueDate),
    plannedDate: task.plannedDate,
    estimatedMinutes: task.estimatedMinutes,
    effort: task.effort,
    context: task.context,
    tags: task.tags,
    goalId: task.goalId,
    projectId: task.projectId,
    parentTaskId: task.parentTaskId,
    completedAt: task.completedAt,
    ...(detail && {
      description: task.descriptionMd,
      recurrence: task.isRecurring ? task.rrule : null,
      updatedAt: task.updatedAt,
      subtasks: task.subtasks?.map((subtask) => compactTask(subtask)),
    }),
  }) as CompactTask
}

function snippetOf(markdown: string): string {
  const flat = markdown.replace(/\s+/g, ' ').trim()
  return flat.length > SNIPPET_LENGTH ? `${flat.slice(0, SNIPPET_LENGTH)}…` : flat
}

/** A note as an assistant sees it: a snippet in lists, the whole body on request. */
export interface CompactNote {
  id: string
  title?: string
  tags?: string[]
  pinned?: boolean
  wordCount: number
  updatedAt: string
  snippet?: string
  contentMd?: string
}

/** Trim a note; lists carry a snippet, `full` carries the whole Markdown body. */
export function compactNote(note: NoteResponse, full = false): CompactNote {
  return prune({
    id: note.id,
    title: note.title,
    tags: note.tags,
    pinned: note.isPinned || undefined,
    wordCount: note.wordCount,
    updatedAt: note.updatedAt,
    ...(full ? { contentMd: note.contentMd } : { snippet: snippetOf(note.contentMd) }),
  }) as CompactNote
}

/** Today's plan with the same capacity arithmetic the Today page shows. */
export function compactToday(payload: TodayPayload, day: { date: string; timezone: string }) {
  const open = new Map(
    [...payload.focusTasks, ...payload.plannedTasks, ...payload.tasksDueToday]
      .filter((task) => task.status !== 'completed' && task.status !== 'cancelled')
      .map((task) => [task.id, task])
  )
  const load = planCapacity({
    tasks: [...open.values()],
    blocks: payload.timeBlocks.filter((block) => !block.isCompleted),
    availableMinutes: payload.availableMinutes,
    bufferMinutes: payload.bufferMinutes,
    workStart: payload.workStart,
    workEnd: payload.workEnd,
  })
  return {
    date: day.date,
    timezone: day.timezone,
    intent: payload.intentMd,
    focusTasks: payload.focusTasks.map((task) => compactTask(task)),
    plannedTasks: payload.plannedTasks.map((task) => compactTask(task)),
    dueToday: payload.tasksDueToday.map((task) => compactTask(task)),
    leftovers: payload.carryForward.map((task) => compactTask(task)),
    capacity: prune({
      availableMinutes: load.availableMinutes,
      bufferMinutes: payload.bufferMinutes,
      plannedMinutes: load.plannedMinutes,
      overBy: load.overBy,
      tasksWithoutEstimate: load.unknownTaskIds,
      overlappingBlockIds: load.overlaps,
      workStart: payload.workStart,
      workEnd: payload.workEnd,
    }),
    timeBlocks: payload.timeBlocks,
    goals: payload.goals.map((goal) => prune({ ...goal })),
  }
}

/** Trim a goal to what is needed to pick one and link work to it. */
export function compactGoal(goal: GoalResponse) {
  return prune({
    id: goal.id,
    title: goal.title,
    category: goal.category,
    status: goal.status,
    targetDate: dayOf(goal.targetDate),
    successCriteria: goal.successCriteria,
    taskCount: goal.taskCount,
    completedTaskCount: goal.completedTaskCount,
  })
}

/** Trim a project to what is needed to pick one and link work to it. */
export function compactProject(project: ProjectResponse) {
  return prune({
    id: project.id,
    title: project.title,
    outcome: project.outcome,
    context: project.context,
    status: project.status,
    goalId: project.goalId,
    nextAction: project.nextAction
      ? { id: project.nextAction.id, title: project.nextAction.title }
      : null,
    taskCount: project.taskCount,
    completedTaskCount: project.completedTaskCount,
  })
}

/** Trim an inbox capture. */
export function compactCapture(capture: CaptureResponse) {
  return prune({
    id: capture.id,
    content: capture.content,
    sourceUrl: capture.sourceUrl,
    state: capture.state,
    createdAt: capture.createdAt,
  })
}

/** Trim a global search hit. */
export function compactSearchResult(result: SearchResult) {
  return prune({
    id: result.id,
    type: result.entityType,
    title: result.title,
    excerpt: result.excerpt,
    tags: result.tags,
    updatedAt: result.updatedAt,
  })
}

/** Trim an expense. The category is given by name; pass it when the row does not carry one. */
export function compactExpense(expense: ExpenseResponse, categoryName?: string) {
  return prune({
    id: expense.id,
    name: expense.name,
    amount: expense.amount,
    date: expense.date,
    category: expense.category?.name ?? categoryName,
    tags: expense.tags,
    notes: expense.notes,
  })
}

/** Trim an expense category to what is needed to file an expense under it. */
export function compactExpenseCategory(category: ExpenseCategoryResponse) {
  return prune({
    id: category.id,
    name: category.name,
    slug: category.slug,
    expenseCount: category.expenseCount,
  })
}
