import {describe, expect, it} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {MarkdownText} from './MarkdownText'

describe('MarkdownText', () => {
  it('renders markdown links as clickable anchor tags with target _blank', () => {
    const html = renderToStaticMarkup(
      <MarkdownText content="Check [MTA Elevator Status](https://new.mta.info/elevators) for details." />
    )
    expect(html).toContain('<a href="https://new.mta.info/elevators"')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).toContain('MTA Elevator Status</a>')
  })

  it('renders bold text inside strong tags', () => {
    const html = renderToStaticMarkup(<MarkdownText content="Elevator **EL293** is operational." />)
    expect(html).toContain('<strong class="font-semibold text-foreground">EL293</strong>')
  })

  it('renders bullet lists properly', () => {
    const html = renderToStaticMarkup(
      <MarkdownText content={"- Take the L train to Union Sq\n- Transfer to the 4/5/6 via elevator"} />
    )
    expect(html).toContain('<ul class="list-disc')
    expect(html).toContain('<li>Take the L train to Union Sq</li>')
    expect(html).toContain('<li>Transfer to the 4/5/6 via elevator</li>')
  })

  it('renders blockquotes properly', () => {
    const html = renderToStaticMarkup(
      <MarkdownText content="> MTA Detour: Take the M14A bus to 4th Ave." />
    )
    expect(html).toContain('<blockquote')
    expect(html).toContain('MTA Detour: Take the M14A bus to 4th Ave.')
  })
})

describe('MarkdownText same-origin links', () => {
  it('links a root-relative document but not a protocol-relative URL', () => {
    const html = renderToStaticMarkup(<MarkdownText content={'[PDF](/docs/a.pdf) and [x](//evil.example)'} />)
    expect(html).toContain('href="/docs/a.pdf"')
    expect(html).not.toContain('href="//evil.example"')
  })
})

describe('MarkdownText tables', () => {
  const table = '| Station | Elevator |\n|---|:---:|\n| **Union Sq** | EL217 |\n| Canal St | EL340 |'

  it('renders a pipe table as a table', () => {
    const html = renderToStaticMarkup(<MarkdownText content={table} />)
    expect(html.match(/<th[ >]/g)).toHaveLength(2)
    expect(html.match(/<td[ >]/g)).toHaveLength(4)
    expect(html).toContain('Union Sq</strong>')
    expect(html).not.toContain('|')
  })

  it('keeps a line written directly above or below the table', () => {
    const html = renderToStaticMarkup(<MarkdownText content={`Out now:\n${table}\nCheck before you go.`} />)
    expect(html).toContain('<p class="leading-relaxed">Out now:</p>')
    expect(html).toContain('<table')
    expect(html).toContain('<p class="leading-relaxed">Check before you go.</p>')
  })

  it('fills a short row and keeps an escaped pipe', () => {
    const html = renderToStaticMarkup(<MarkdownText content={'| A | B |\n|---|---|\n| x \\| y |'} />)
    expect(html.match(/<td[ >]/g)).toHaveLength(2)
    expect(html).toContain('x | y')
  })

  it('leaves a sentence with a pipe alone', () => {
    const html = renderToStaticMarkup(<MarkdownText content={'Use A | B here.\nThen go.'} />)
    expect(html).not.toContain('<table')
  })
})
