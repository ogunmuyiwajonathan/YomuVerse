/**
 * SYS-09: a closed stdout/stderr pipe must not kill the main process. The regression this guards
 * is the "A JavaScript error occurred in the main process / EPIPE: broken pipe, write" dialog
 * raised by a `console.log` in the engine status broadcast after its terminal went away.
 */
import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { ignoreBrokenPipe, installConsoleGuard } from './consoleGuard'

function errno(code: string): NodeJS.ErrnoException {
  const error: NodeJS.ErrnoException = new Error(`${code}: test`)
  error.code = code
  return error
}

describe('console guard', () => {
  it('swallows a broken pipe on stdout', () => {
    const stdout = new EventEmitter()
    ignoreBrokenPipe(stdout)
    expect(() => stdout.emit('error', errno('EPIPE'))).not.toThrow()
  })

  it('still surfaces any other stdout error', () => {
    const stdout = new EventEmitter()
    ignoreBrokenPipe(stdout)
    const other = errno('EACCES')
    expect(() => stdout.emit('error', other)).toThrow(other)
  })

  it('guards both streams and tolerates a missing one', () => {
    const stdout = new EventEmitter()
    const stderr = new EventEmitter()
    expect(() => installConsoleGuard(stdout, stderr)).not.toThrow()
    expect(() => stdout.emit('error', errno('EPIPE'))).not.toThrow()
    expect(() => stderr.emit('error', errno('EPIPE'))).not.toThrow()
    expect(() => installConsoleGuard(null, undefined)).not.toThrow()
  })
})
