import { z } from 'zod'
import { addDays, isValidDateKey, todayKey, userTimezone } from '@/lib/dates'
import type { AuthUser } from '@/lib/types/auth'

/** A calendar day as an assistant may write it: a date key, or a word for today or tomorrow. */
export const dayInput = z
  .string()
  .refine(
    (value) => value === 'today' || value === 'tomorrow' || isValidDateKey(value),
    'Use a real calendar day as YYYY-MM-DD, or "today" or "tomorrow"'
  )

/** Resolve a `dayInput` value to a date key in the user's timezone. */
export function resolveDay(value: string, user: AuthUser): string {
  if (value === 'today') return todayKey(userTimezone(user))
  if (value === 'tomorrow') return addDays(todayKey(userTimezone(user)), 1)
  return value
}

/** Like `resolveDay`, passing `undefined` (leave alone) and `null` (clear) through. */
export function resolveOptionalDay(
  value: string | null | undefined,
  user: AuthUser
): string | null | undefined {
  return typeof value === 'string' ? resolveDay(value, user) : value
}

/** A calendar month as an assistant may write it: `YYYY-MM`, or a word for this or last month. */
export const monthInput = z
  .string()
  .refine(
    (value) =>
      value === 'this_month' || value === 'last_month' || /^\d{4}-(0[1-9]|1[0-2])$/.test(value),
    'Use a month as YYYY-MM, or "this_month" or "last_month"'
  )

/** Resolve a `monthInput` value to a `YYYY-MM` key in the user's timezone. */
export function resolveMonth(value: string, user: AuthUser): string {
  if (value !== 'this_month' && value !== 'last_month') return value
  const current = todayKey(userTimezone(user)).slice(0, 7)
  return value === 'this_month' ? current : addDays(`${current}-01`, -1).slice(0, 7)
}

/** First and last day of a `YYYY-MM` month, as date keys. */
export function monthRange(month: string): { start: string; end: string } {
  const [year, monthNumber] = month.split('-').map(Number)
  const next =
    monthNumber === 12 ? `${year + 1}-01` : `${year}-${String(monthNumber + 1).padStart(2, '0')}`
  return { start: `${month}-01`, end: addDays(`${next}-01`, -1) }
}
