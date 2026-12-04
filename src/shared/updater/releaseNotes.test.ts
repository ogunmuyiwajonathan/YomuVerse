import { describe, expect, it } from 'vitest'

import {
  MAX_BLOCKS,
  MAX_BULLET_ITEMS,
  MAX_PARAGRAPH_CHARS,
  parseInline,
  parseReleaseNotes
} from './releaseNotes'

describe('parseInline', () => {
  it('returns no tokens for empty text', () => {
    expect(parseInline('')).toEqual([])
  })

  it('keeps plain text as a single token, character for character', () => {
    const plain = 'Plain text with 100% and [brackets] and a stray `tick'
    expect(parseInline(plain)).toEqual([{ type: 'text', text: plain }])
  })

  it('parses bold, code and a link between plain runs', () => {
    expect(parseInline('Hello **world** and `code` and [docs](https://example.com)')).toEqual([
      { type: 'text', text: 'Hello ' },
      { type: 'bold', text: 'world' },
      { type: 'text', text: ' and ' },
      { type: 'code', text: 'code' },
      { type: 'text', text: ' and ' },
      { type: 'link', text: 'docs', href: 'https://example.com' }
    ])
  })

  it('accepts http links and in-app relative targets', () => {
    expect(parseInline('[a](http://example.com)')).toEqual([
      { type: 'link', text: 'a', href: 'http://example.com' }
    ])
    expect(parseInline('[top](#top)')).toEqual([{ type: 'link', text: 'top', href: '#top' }])
    expect(parseInline('[docs](/docs)')).toEqual([{ type: 'link', text: 'docs', href: '/docs' }])
  })

  it('keeps a javascript: link visible as its original markdown', () => {
    expect(parseInline('[bad](javascript:evil)')).toEqual([
      { type: 'text', text: '[bad](javascript:evil)' }
    ])
  })

  it('rejects data: and vbscript: links too', () => {
    expect(parseInline('[x](data:text/html;base64,abc)')).toEqual([
      { type: 'text', text: '[x](data:text/html;base64,abc)' }
    ])
    expect(parseInline('[x](vbscript:msgbox)')).toEqual([
      { type: 'text', text: '[x](vbscript:msgbox)' }
    ])
  })

  it('rejects a protocol-relative href that resolves off-site', () => {
    expect(parseInline('[x](//evil.example)')).toEqual([
      { type: 'text', text: '[x](//evil.example)' }
    ])
  })

  it('rejects a backslash href that Windows would normalise into an off-site path', () => {
    expect(parseInline('[x](/\\evil.example)')).toEqual([
      { type: 'text', text: '[x](/\\evil.example)' }
    ])
  })

  it('keeps one balanced pair of parentheses inside a URL', () => {
    expect(parseInline('[wiki](https://en.wikipedia.org/wiki/Foo_(bar))')).toEqual([
      { type: 'link', text: 'wiki', href: 'https://en.wikipedia.org/wiki/Foo_(bar)' }
    ])
  })

  it('leaves an unmatched marker alone', () => {
    expect(parseInline('a **b')).toEqual([{ type: 'text', text: 'a **b' }])
  })
})

describe('parseReleaseNotes', () => {
  it('returns no blocks for empty or whitespace-only notes', () => {
    expect(parseReleaseNotes('')).toEqual([])
    expect(parseReleaseNotes('   \n\n \t \n')).toEqual([])
  })

  it('parses heading levels one to three', () => {
    expect(parseReleaseNotes('# One\n\n## Two\n\n### Three')).toEqual([
      { type: 'heading', level: 1, text: 'One' },
      { type: 'heading', level: 2, text: 'Two' },
      { type: 'heading', level: 3, text: 'Three' }
    ])
  })

  it('treats four or more hashes as a paragraph', () => {
    expect(parseReleaseNotes('#### Not a heading')).toEqual([
      { type: 'paragraph', text: '#### Not a heading' }
    ])
  })

  it('requires a space after the hashes', () => {
    expect(parseReleaseNotes('#NoSpace')).toEqual([{ type: 'paragraph', text: '#NoSpace' }])
  })

  it('merges consecutive bullets into one block', () => {
    expect(parseReleaseNotes('- one\n- two\n* three')).toEqual([
      { type: 'bullet', items: ['one', 'two', 'three'] }
    ])
  })

  it('ends a bullet block at a blank line', () => {
    expect(parseReleaseNotes('- one\n- two\n\n- three')).toEqual([
      { type: 'bullet', items: ['one', 'two'] },
      { type: 'bullet', items: ['three'] }
    ])
  })

  it('parses a fenced code block without inline parsing', () => {
    expect(parseReleaseNotes('```ts\nconst a = **not bold**\n```')).toEqual([
      { type: 'code', text: 'const a = **not bold**' }
    ])
  })

  it('ends an unterminated fence at the end of the notes', () => {
    expect(parseReleaseNotes('```\nline one\nline two')).toEqual([
      { type: 'code', text: 'line one\nline two' }
    ])
  })

  it('keeps soft-wrapped lines together as one paragraph', () => {
    expect(parseReleaseNotes('line one\nline two')).toEqual([
      { type: 'paragraph', text: 'line one\nline two' }
    ])
  })

  it('starts a new block when a heading follows a paragraph without a blank line', () => {
    expect(parseReleaseNotes('intro\n# Fixed')).toEqual([
      { type: 'paragraph', text: 'intro' },
      { type: 'heading', level: 1, text: 'Fixed' }
    ])
  })

  it('caps the number of blocks', () => {
    const markdown = Array.from({ length: MAX_BLOCKS + 5 }, (_, i) => `p${i}`).join('\n\n')
    expect(parseReleaseNotes(markdown)).toHaveLength(MAX_BLOCKS)
  })

  it('caps the length of a bullet list and drops the rest of that run', () => {
    const markdown = Array.from({ length: 60 }, (_, i) => `- item ${i}`).join('\n')
    const blocks = parseReleaseNotes(markdown)
    expect(blocks).toHaveLength(1)
    const block = blocks[0]
    expect(block.type).toBe('bullet')
    if (block.type !== 'bullet') throw new Error('expected a bullet block')
    expect(block.items).toHaveLength(MAX_BULLET_ITEMS)
    expect(block.items[0]).toBe('item 0')
    expect(block.items[MAX_BULLET_ITEMS - 1]).toBe('item 49')
  })

  it('truncates an over-long code block with the same ellipsis', () => {
    const blocks = parseReleaseNotes(`\`\`\`\n${'x'.repeat(3000)}\n\`\`\``)
    expect(blocks).toHaveLength(1)
    const block = blocks[0]
    expect(block.type).toBe('code')
    if (block.type !== 'code') throw new Error('expected a code block')
    expect(block.text).toHaveLength(MAX_PARAGRAPH_CHARS)
    expect(block.text.endsWith('…')).toBe(true)
  })

  it('truncates an over-long paragraph with an ellipsis', () => {
    const blocks = parseReleaseNotes('a'.repeat(MAX_PARAGRAPH_CHARS + 10))
    expect(blocks).toHaveLength(1)
    const block = blocks[0]
    expect(block.type).toBe('paragraph')
    if (block.type !== 'paragraph') throw new Error('expected a paragraph')
    expect(block.text).toHaveLength(MAX_PARAGRAPH_CHARS)
    expect(block.text.endsWith('…')).toBe(true)
  })

  it('truncates an over-long bullet item', () => {
    const blocks = parseReleaseNotes(`- ${'b'.repeat(MAX_PARAGRAPH_CHARS + 10)}`)
    const block = blocks[0]
    expect(block.type).toBe('bullet')
    if (block.type !== 'bullet') throw new Error('expected a bullet block')
    expect(block.items[0]).toHaveLength(MAX_PARAGRAPH_CHARS)
    expect(block.items[0].endsWith('…')).toBe(true)
  })

  it('parses a mixed release body in order', () => {
    const markdown = [
      '## Fixed',
      '',
      '- Crash on launch',
      '- Reader zoom reset',
      '',
      'A paragraph with `code`.',
      '',
      '```',
      'log line',
      '```'
    ].join('\n')
    expect(parseReleaseNotes(markdown)).toEqual([
      { type: 'heading', level: 2, text: 'Fixed' },
      { type: 'bullet', items: ['Crash on launch', 'Reader zoom reset'] },
      { type: 'paragraph', text: 'A paragraph with `code`.' },
      { type: 'code', text: 'log line' }
    ])
  })
})
