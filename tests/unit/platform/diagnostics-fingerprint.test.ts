// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { fingerprintOf, topFrame } from '@/lib/diagnostics/fingerprint'

const stack = (frame: string, message = 'Cannot read properties of undefined') =>
  `TypeError: ${message}\n    at ${frame}\n    at renderWithHooks (https://nobrainy.com/_next/static/chunks/main-1a2b3c4d5e6f.js:10:20)`

describe('topFrame', () => {
  it('takes the first frame without its line and column', () => {
    expect(
      topFrame(stack('TaskList (https://nobrainy.com/_next/static/chunks/app/page.js:120:15)'))
    ).toBe('TaskList (/_next/static/chunks/app/page.js)')
  })

  it('reads the function@file form other browsers use', () => {
    expect(topFrame('TaskList@https://nobrainy.com/app/page.js:120:15\nrender@x.js:1:1')).toBe(
      'TaskList@/app/page.js'
    )
  })

  it('is empty when there is no stack', () => {
    expect(topFrame('')).toBe('')
  })
})

describe('fingerprintOf', () => {
  const base = { message: 'Cannot read properties of undefined' }

  it('is a short stable hex id', () => {
    const print = fingerprintOf({ ...base, stack: stack('TaskList (app/page.js:120:15)') })
    expect(print).toMatch(/^[0-9a-f]{16}$/)
    expect(fingerprintOf({ ...base, stack: stack('TaskList (app/page.js:120:15)') })).toBe(print)
  })

  it('groups the same error when only line and column differ', () => {
    expect(fingerprintOf({ ...base, stack: stack('TaskList (app/page.js:120:15)') })).toBe(
      fingerprintOf({ ...base, stack: stack('TaskList (app/page.js:133:9)') })
    )
  })

  it('groups messages that differ only in numbers or ids', () => {
    const at = 'load (app/tasks.js:1:1)'
    expect(
      fingerprintOf({ message: 'Task 123 not found', stack: stack(at, 'Task 123 not found') })
    ).toBe(
      fingerprintOf({ message: 'Task 4567 not found', stack: stack(at, 'Task 4567 not found') })
    )
  })

  it('separates a different top frame, message, or error type', () => {
    const one = fingerprintOf({ ...base, stack: stack('TaskList (app/page.js:120:15)') })
    expect(fingerprintOf({ ...base, stack: stack('NoteList (app/notes.js:120:15)') })).not.toBe(one)
    expect(
      fingerprintOf({ message: 'x is not a function', stack: stack('TaskList (app/page.js:1:1)') })
    ).not.toBe(one)
    expect(
      fingerprintOf({
        ...base,
        stack: stack('TaskList (app/page.js:120:15)').replace('TypeError', 'RangeError'),
      })
    ).not.toBe(one)
  })

  it('still works without a stack', () => {
    expect(fingerprintOf({ message: 'boom', stack: null })).toMatch(/^[0-9a-f]{16}$/)
  })
})
