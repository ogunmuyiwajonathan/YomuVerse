import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { ChapterPageThumb } from './ChapterPageThumb'

/** Effects do not run in static markup, so this pins the stable placeholder the row reserves. */
describe('chapter page thumbnail', () => {
  it('reserves a labelled square before the first page arrives', () => {
    const html = renderToStaticMarkup(<ChapterPageThumb chapterId={42} label="#3" />)
    expect(html).toContain('data-testid="chapter-page-thumb-42"')
    expect(html).toContain('aria-hidden="true"')
    expect(html).toContain('#3')
    expect(html).toContain('size-12')
  })
})
