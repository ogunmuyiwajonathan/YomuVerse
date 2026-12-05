/**
 * The release notes body renderer (FR-ABOUT-05h).
 *
 * The GitHub release body is untrusted markdown. `parseReleaseNotes` and `parseInline` only ever
 * produce plain tokens, and every token becomes a React child here — never
 * `dangerouslySetInnerHTML` — so a body containing HTML shows as text instead of running.
 *
 * Headings start at `h4`: the panel owns the section title, so a release's own `#` must never
 * outrank it in the document outline.
 */

import type { ReactElement, ReactNode } from 'react'

import { parseInline, parseReleaseNotes } from '@shared/updater/releaseNotes'

export interface ReleaseNotesProps {
  markdown: string
  className?: string
}

/** A release heading's class, by the markdown level it came from (1 → h4, 2 → h5, 3 → h6). */
const HEADING_CLASS: Record<1 | 2 | 3, string> = {
  1: 'mt-3 text-sm font-semibold text-text',
  2: 'text-xs font-semibold uppercase tracking-wide text-text-subtle',
  3: 'text-xs text-text-subtle'
}

/**
 * One line of markdown as React children. A rejected link (for example `javascript:`) arrives
 * from the parser as plain text, so an unsafe href can never reach the DOM as an `href`.
 */
function inlineNodes(text: string, keyPrefix: string): ReactNode[] {
  return parseInline(text).map((token, index) => {
    const key = `${keyPrefix}-${index}`
    switch (token.type) {
      case 'text':
        return token.text
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-text">
            {token.text}
          </strong>
        )
      case 'code':
        return (
          // A chip, not a block: it sits inline in a sentence. `rounded` matches the existing
          // shortcut chip (AppShortcutOverlay), so inline code looks the same everywhere.
          <code key={key} className="rounded bg-surface px-1 py-0.5 font-mono text-xs text-text">
            {token.text}
          </code>
        )
      case 'link':
        return (
          // FR-ABOUT-05h: "View on GitHub" style links leave the app, so they open a system
          // browser and the release body must never reach back through `window.opener`.
          <a
            key={key}
            href={token.href}
            target="_blank"
            rel="noreferrer noopener"
            className="text-accent underline"
          >
            {token.text}
          </a>
        )
    }
  })
}

/**
 * A block's text can hold soft-wrapped lines (the parser keeps the newline). Rendering them one
 * line at a time keeps inline tokens working and an explicit `<br />` keeps the author's breaks,
 * which a collapsed newline in HTML would otherwise swallow.
 */
function lineNodes(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  text.split('\n').forEach((line, index) => {
    if (index > 0) nodes.push(<br key={`${keyPrefix}-br-${index}`} />)
    nodes.push(...inlineNodes(line, `${keyPrefix}-l${index}`))
  })
  return nodes
}

export function ReleaseNotes({ markdown, className }: ReleaseNotesProps): ReactElement | null {
  const blocks = parseReleaseNotes(markdown)
  // A blank body is a release without notes, not an empty box (FR-ABOUT-05h).
  if (blocks.length === 0) return null

  return (
    <div
      className={
        className === undefined
          ? 'space-y-2 text-sm leading-relaxed'
          : `space-y-2 text-sm leading-relaxed ${className}`
      }
    >
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'heading': {
            const children = lineNodes(block.text, `h${index}`)
            if (block.level === 1) {
              return (
                <h4 key={index} className={HEADING_CLASS[1]}>
                  {children}
                </h4>
              )
            }
            if (block.level === 2) {
              return (
                <h5 key={index} className={HEADING_CLASS[2]}>
                  {children}
                </h5>
              )
            }
            return (
              <h6 key={index} className={HEADING_CLASS[3]}>
                {children}
              </h6>
            )
          }
          case 'paragraph':
            return <p key={index}>{lineNodes(block.text, `p${index}`)}</p>
          case 'bullet':
            // Tailwind's preflight clears list markers, and a bullet list without bullets reads
            // as broken prose, so the markers and the indent are restored here.
            return (
              <ul key={index} className="list-disc space-y-1 pl-5">
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex}>{inlineNodes(item, `b${index}-${itemIndex}`)}</li>
                ))}
              </ul>
            )
          case 'code':
            return (
              <pre
                key={index}
                className="overflow-x-auto rounded-card bg-surface p-2 font-mono text-xs"
              >
                <code>{block.text}</code>
              </pre>
            )
        }
      })}
    </div>
  )
}
