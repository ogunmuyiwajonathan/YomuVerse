import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { NovelCardMenuItems } from './NovelCardMenu'

/**
 * The menu renders without a portal here, so the rows can be asserted in the same server-rendered
 * style as the rest of the renderer's component tests. Focus and Escape handling need a DOM and
 * live in `menuFocusIndex` (src/renderer/src/lib/novelCardMenu.test.ts).
 */
describe('NovelCardMenuItems', () => {
  const html = renderToStaticMarkup(<NovelCardMenuItems onOpen={() => {}} onDelete={() => {}} />)

  it('offers exactly the two actions a novel card has', () => {
    expect(html.match(/role="menuitem"/g)).toHaveLength(2)
    expect(html).toContain('data-testid="novel-card-open"')
    expect(html).toContain('data-testid="novel-card-delete"')
    expect(html).toContain('Open')
    expect(html).toContain('Delete novel…')
  })

  it('reads the destructive action as dangerous, and separates it from Open', () => {
    expect(html).toContain('text-danger')
    expect(html).toContain('role="separator"')
  })
})
