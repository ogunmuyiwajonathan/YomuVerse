import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ConfirmDialog } from './ConfirmDialog'

const noop = (): void => undefined

describe('ConfirmDialog', () => {
  it('renders nothing while closed', () => {
    const html = renderToStaticMarkup(
      <ConfirmDialog open={false} title="Remove?" onConfirm={noop} onCancel={noop} />
    )
    expect(html).toBe('')
  })

  it('marks the confirm button as the tour anchor', () => {
    // The app tour's repo-add script clicks this anchor (steps.ts extensions step). Without the
    // attribute the script logs "did not mount within 2000ms" and the confirmation never opens.
    const html = renderToStaticMarkup(
      <ConfirmDialog open title="Add example.com?" confirmLabel="Add repo" onConfirm={noop} onCancel={noop} />
    )
    expect(html).toContain('data-tour="confirm-dialog-confirm"')
    expect(html).toContain('>Add repo</button>')
  })
})
