export type WritableCalendar = {
  id: string
  summary: string
  primary: boolean
  accessRole: 'owner' | 'writer'
  backgroundColor?: string
  timeZone?: string
}

export type CalendarEvent = {
  id: string
  calendarId: string
  title: string
  description: string
  location: string
  start: string
  end: string
  timeZone: string
  allDay: boolean
  etag?: string
  recurringEventId?: string
}

export type EventDraft = {
  source: 'new' | 'existing'
  eventId?: string
  calendarId: string
  title: string
  date: string
  startTime: string
  endTime: string
  timeZone: string
  allDay: boolean
  location: string
  description: string
  originalEtag?: string
  recurringEventId?: string
}

export type ExtractionResult = {
  title?: string
  start?: string
  end?: string
  timeZone?: string
  location?: string
  description?: string
  confidence?: Record<string, number>
  warnings?: string[]
}

export type ExtractionState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; result: ExtractionResult; changedFields: string[] }
  | { status: 'error'; message: string }

export type CalendarClient = {
  listWritableCalendars(signal?: AbortSignal): Promise<WritableCalendar[]>
  listEvents(calendarId: string, start: Date, end: Date, signal?: AbortSignal): Promise<CalendarEvent[]>
  createEvent(calendarId: string, draft: EventDraft): Promise<CalendarEvent>
  updateEvent(calendarId: string, draft: EventDraft): Promise<CalendarEvent>
}
