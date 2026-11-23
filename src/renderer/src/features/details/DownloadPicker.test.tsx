import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { DownloadPicker, type DownloadPickerRow } from './DownloadPicker'

const rows: DownloadPickerRow[] = [
  { id: 1, name: 'Ch 1', isRead: true },
  { id: 2, name: 'Ch 2', isRead: false },
  { id: 3, name: 'Ch 3', isRead: false }
]

function render(open = true, busy = false): string {
  return renderToStaticMarkup(
    <DownloadPicker rows={rows} open={open} busy={busy} onClose={() => {}} onQueue={() => {}} />
  )
}

describe('DownloadPicker (owner download-all chooser)', () => {
  it('renders nothing when closed', () => {
    expect(render(false)).toBe('')
  })

  it('offers all / unread / pick with the count each would queue', () => {
    const html = render()
    expect(html).toContain('data-testid="download-picker"')
    expect(html).toContain('All chapters')
    expect(html).toContain('Unread only')
    expect(html).toContain('Pick chapters…')
    // default mode is unread -> 2; the All option prints 3.
    expect(html).toContain('data-testid="download-picker-mode-all"')
    expect(html).toContain('data-testid="download-picker-mode-unread"')
    expect(html).toContain('data-testid="download-picker-mode-selected"')
    expect(html).toContain('Queue 2 chapters')
  })

  it('is a labelled modal dialog with a radiogroup of intents', () => {
    const html = render()
    expect(html).toContain('role="dialog"')
    expect(html).toContain('aria-modal="true"')
    expect(html).toContain('role="radiogroup"')
    expect(html).toContain('aria-checked="true"')
  })

  it('disables queueing while a batch is in flight', () => {
    const html = render(true, true)
    expect(html).toMatch(/data-testid="download-picker-queue"[^>]*disabled=""/)
    expect(html).toContain('Queuing…')
  })

  it('does not show the checkbox list until Pick is chosen', () => {
    const html = render()
    expect(html).not.toContain('data-testid="download-picker-list"')
  })
})
