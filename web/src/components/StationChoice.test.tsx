import {describe, expect, it} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {ToolResult} from '@/app/ask/Chat'
import {choiceMessage, type StationCandidate} from './StationChoice'

const q: StationCandidate = {id: '1', slug: '72-st-1', name: '72 St', complexId: '1', lines: ['Q'], borough: 'Manhattan', ada: 'full', label: '72 St (Q in Manhattan)'}

describe('choiceMessage', () => {
  it('names the ambiguous end and carries the exact station id', () => {
    expect(choiceMessage('from', q)).toBe('Start at 72 St (Q in Manhattan) (station id 1)')
    expect(choiceMessage('to', q)).toBe('Go to 72 St (Q in Manhattan) (station id 1)')
    expect(choiceMessage('station', q)).toBe('Check 72 St (Q in Manhattan) (station id 1)')
  })
})

describe('chat tool results', () => {
  it('offers same-name stations instead of guessing', () => {
    const html = renderToStaticMarkup(<ToolResult onSelect={() => {}} output={{ok: false, ambiguous: true, reason: 'x', field: 'from', query: '72 St', candidates: [q, {...q, complexId: '2', ada: 'none', lines: ['1']}]}} />)
    expect(html).toContain('Which 72 St?')
    expect(html).toContain('Stairs only')
  })
  it('shows the reason when there is no answer', () => {
    expect(renderToStaticMarkup(<ToolResult onSelect={() => {}} output={{ok: false, reason: 'No station matched "Narnia".'}} />)).toContain('No station matched')
  })
})
