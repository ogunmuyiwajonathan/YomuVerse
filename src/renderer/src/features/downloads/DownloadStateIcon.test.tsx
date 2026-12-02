import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { DownloadStateCount, DownloadStateIcon } from './DownloadStateIcon'

/** The status pill is the one place the download vocabulary is named: pin icons, words and tokens. */
describe('Download status icons', () => {
  it('uses a check for stored chapters, a clock for queued ones and a warning for failures', () => {
    const done = renderToStaticMarkup(<DownloadStateIcon state="downloaded" />)
    const queued = renderToStaticMarkup(<DownloadStateIcon state="queued" />)
    const failed = renderToStaticMarkup(<DownloadStateIcon state="failed" />)
    expect(done).toContain('data-testid="download-state-downloaded"')
    expect(done).toContain('Downloaded')
    expect(done).toContain('text-success')
    expect(queued).toContain('Queued')
    expect(queued).toContain('text-text-muted')
    expect(failed).toContain('Failed')
    expect(failed).toContain('text-warning')
    // Every state renders an svg (or none for "available"), and icons never announce themselves.
    for (const html of [done, queued, failed]) expect(html).toContain('aria-hidden="true"')
  })

  it('shows the live percentage instead of the label while downloading', () => {
    const html = renderToStaticMarkup(<DownloadStateIcon state="downloading" percent={62} />)
    expect(html).toContain('data-testid="download-state-downloading"')
    expect(html).toContain('62%')
    expect(html).not.toContain('>Downloading<')
    expect(html).toContain('text-accent')
  })

  it('keeps the card badges readable with an icon and a count', () => {
    const html = renderToStaticMarkup(<DownloadStateCount state="downloaded" count={10} />)
    expect(html).toContain('10 stored')
    expect(html).toContain('aria-hidden="true"')
    expect(renderToStaticMarkup(<DownloadStateCount state="queued" count={2} />)).toContain('2 queued')
  })
})
