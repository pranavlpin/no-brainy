const FRAME_MAX = 200
const MESSAGE_MAX = 200

function cleanFrame(frame: string): string {
  return frame
    .replace(/https?:\/\/[^/\s)]+/g, '')
    .replace(/\?[^:)\s]*/g, '')
    .replace(/[-.][0-9a-f]{8,}(?=\.m?js)/g, '')
    .replace(/(:\d+){1,2}(?=\)?$)/, '')
    .slice(0, FRAME_MAX)
}

/**
 * The first frame of a stack trace without its line, column, origin, query,
 * or build hash, so the same code location reads the same across builds.
 * Understands both `at fn (file:1:2)` and `fn@file:1:2`. Empty when there is none.
 */
export function topFrame(stack: string): string {
  for (const raw of stack.split('\n')) {
    const line = raw.trim()
    const at = /^at\s+(.+)$/.exec(line)
    if (at) return cleanFrame(at[1])
    if (/^[^\s(]*@.+/.test(line)) return cleanFrame(line)
  }
  return ''
}

function errorType(stack: string): string {
  return /^([A-Za-z_$][\w$]*(?:Error|Exception))\b/.exec(stack.trimStart())?.[1] ?? 'Error'
}

function normaliseMessage(message: string): string {
  return message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '#')
    .replace(/\bc[a-z0-9]{20,}\b/g, '#')
    .replace(/\d+/g, '#')
    .slice(0, MESSAGE_MAX)
}

function fnv1a(text: string, seed: number): string {
  let hash = seed >>> 0
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/**
 * A 16-character id shared by crash reports that are the same problem: the
 * same error type, the same message once numbers and ids are masked, and the
 * same top stack frame. Not a security hash.
 */
export function fingerprintOf(input: { message: string; stack?: string | null }): string {
  const stack = input.stack ?? ''
  const key = `${errorType(stack)}|${normaliseMessage(input.message)}|${topFrame(stack)}`
  return fnv1a(key, 0x811c9dc5) + fnv1a(key, 0x1234abcd)
}
