import type { CalendarEvent, EventDraft } from './types'

const pad = (value: number) => String(value).padStart(2, '0')

export const toDateKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

export const monthKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`

export const startOfMonthGrid = (date: Date) => {
  const first = new Date(date.getFullYear(), date.getMonth(), 1)
  first.setDate(first.getDate() - first.getDay())
  first.setHours(0, 0, 0, 0)
  return first
}

export const endOfMonthGrid = (date: Date) => {
  const start = startOfMonthGrid(date)
  const end = new Date(start)
  end.setDate(end.getDate() + 42)
  return end
}

export const monthDays = (date: Date) => {
  const start = startOfMonthGrid(date)
  return Array.from({ length: 42 }, (_, index) => {
    const day = new Date(start)
    day.setDate(start.getDate() + index)
    return day
  })
}

export const addMonths = (date: Date, amount: number) =>
  new Date(date.getFullYear(), date.getMonth() + amount, 1)

export const monthLabel = (date: Date) =>
  new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(date)

export const displayTime = (iso: string, allDay: boolean) =>
  allDay
    ? 'All day'
    : new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(iso))

export const detectTimeZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || import.meta.env.VITE_DEFAULT_TIME_ZONE || 'Asia/Singapore'

export const localDateTime = (date: string, time: string) => new Date(`${date}T${time}:00`)

export const timeFromDate = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`

export const createNewDraft = (calendarId: string, date = new Date()): EventDraft => {
  const roundedStart = new Date(date)
  if (date.getHours() === 0 && date.getMinutes() === 0) {
    roundedStart.setHours(9, 0, 0, 0)
  } else {
    roundedStart.setMinutes(Math.ceil(roundedStart.getMinutes() / 15) * 15, 0, 0)
  }
  const end = new Date(roundedStart.getTime() + 60 * 60 * 1000)
  return {
    source: 'new',
    calendarId,
    title: '',
    date: toDateKey(roundedStart),
    startTime: timeFromDate(roundedStart),
    endTime: timeFromDate(end),
    timeZone: detectTimeZone(),
    allDay: false,
    location: '',
    description: '',
  }
}

export const eventToDraft = (event: CalendarEvent): EventDraft => {
  const start = new Date(event.start)
  const end = new Date(event.end)
  return {
    source: 'existing',
    eventId: event.id,
    calendarId: event.calendarId,
    title: event.title,
    date: event.allDay ? event.start.slice(0, 10) : toDateKey(start),
    startTime: event.allDay ? '09:00' : timeFromDate(start),
    endTime: event.allDay ? '10:00' : timeFromDate(end),
    timeZone: event.timeZone || detectTimeZone(),
    allDay: event.allDay,
    location: event.location,
    description: event.description,
    originalEtag: event.etag,
    recurringEventId: event.recurringEventId,
  }
}

export const draftMonth = (draft: EventDraft) => {
  const [year, month] = draft.date.split('-').map(Number)
  return new Date(year, month - 1, 1)
}
