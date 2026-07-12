import { describe, expect, it } from 'vitest'
import { addMonths, createNewDraft, draftMonth, endOfMonthGrid, monthDays, monthKey, startOfMonthGrid, toDateKey } from './date-utils'

describe('calendar date utilities', () => {
  it('builds a six-week Sunday-to-Saturday month grid', () => {
    const month = new Date(2026, 6, 1)
    const days = monthDays(month)
    expect(days).toHaveLength(42)
    expect(days[0].getDay()).toBe(0)
    expect(startOfMonthGrid(month)).toEqual(days[0])
    expect(endOfMonthGrid(month).getTime() - days[0].getTime()).toBe(42 * 24 * 60 * 60 * 1000)
  })

  it('crosses year boundaries when navigating', () => {
    expect(monthKey(addMonths(new Date(2026, 11, 1), 1))).toBe('2027-01')
    expect(monthKey(addMonths(new Date(2026, 0, 1), -1))).toBe('2025-12')
  })

  it('creates a new timed draft with a 60-minute duration', () => {
    const draft = createNewDraft('family', new Date(2026, 6, 12, 9, 15))
    expect(draft.date).toBe('2026-07-12')
    expect(draft.startTime).toBe('09:15')
    expect(draft.endTime).toBe('10:15')
  })

  it('formats local dates without UTC shifting', () => {
    expect(toDateKey(new Date(2026, 0, 2, 23, 0))).toBe('2026-01-02')
  })

  it('selects the draft month after an event is saved', () => {
    const draft = createNewDraft('family', new Date(2026, 7, 20, 14, 0))
    expect(monthKey(draftMonth(draft))).toBe('2026-08')
  })
})
