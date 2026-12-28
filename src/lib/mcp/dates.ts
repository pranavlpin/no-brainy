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
