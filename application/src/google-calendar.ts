import { localDateTime } from './date-utils'
import type { CalendarClient, CalendarEvent, EventDraft, WritableCalendar } from './types'

type GoogleDate = { date?: string; dateTime?: string; timeZone?: string }
type GoogleEvent = {
  id: string
  summary?: string
  description?: string
  location?: string
  start: GoogleDate
  end: GoogleDate
  status?: string
  etag?: string
  recurringEventId?: string
}

const api = 'https://www.googleapis.com/calendar/v3'

const eventFromGoogle = (calendarId: string, event: GoogleEvent): CalendarEvent => ({
  id: event.id,
  calendarId,
  title: event.summary || '(Untitled event)',
  description: event.description || '',
  location: event.location || '',
  start: event.start.dateTime || event.start.date || '',
  end: event.end.dateTime || event.end.date || '',
  timeZone: event.start.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
  allDay: Boolean(event.start.date),
  etag: event.etag,
  recurringEventId: event.recurringEventId,
})

const payloadFromDraft = (draft: EventDraft) => ({
  summary: draft.title.trim(),
  description: draft.description.trim() || undefined,
  location: draft.location.trim() || undefined,
  start: draft.allDay
    ? { date: draft.date }
    : { dateTime: localDateTime(draft.date, draft.startTime).toISOString(), timeZone: draft.timeZone },
  end: draft.allDay
    ? { date: (() => { const day = new Date(`${draft.date}T12:00:00`); day.setDate(day.getDate() + 1); return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}` })() }
    : { dateTime: localDateTime(draft.date, draft.endTime).toISOString(), timeZone: draft.timeZone },
})

export class GoogleApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}

export const createGoogleCalendarClient = (getToken: () => string | null): CalendarClient => {
  const request = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const token = getToken()
    if (!token) throw new GoogleApiError(401, 'Reconnect Google Calendar to continue.')
    const response = await fetch(`${api}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers },
    })
    if (!response.ok) {
      let message = `Google Calendar request failed (${response.status}).`
      try { message = (await response.json()).error?.message || message } catch { /* use safe fallback */ }
      throw new GoogleApiError(response.status, message)
    }
    return response.json() as Promise<T>
  }

  return {
    async listWritableCalendars(signal) {
      const calendars: WritableCalendar[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams({ maxResults: '250' })
        if (pageToken) params.set('pageToken', pageToken)
        const result = await request<{ items?: Array<WritableCalendar & { accessRole: string }>; nextPageToken?: string }>(`/users/me/calendarList?${params}`, { signal })
        calendars.push(...(result.items || []).filter((item) => item.accessRole === 'owner' || item.accessRole === 'writer').map((item) => ({ ...item, accessRole: item.accessRole as 'owner' | 'writer' })))
        pageToken = result.nextPageToken
      } while (pageToken)
      return calendars
    },
    async listEvents(calendarId, start, end, signal) {
      const events: CalendarEvent[] = []
      let pageToken: string | undefined
      do {
        const params = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '2500' })
        if (pageToken) params.set('pageToken', pageToken)
        const result = await request<{ items?: GoogleEvent[]; nextPageToken?: string }>(`/calendars/${encodeURIComponent(calendarId)}/events?${params}`, { signal })
        events.push(...(result.items || []).filter((event) => event.status !== 'cancelled').map((event) => eventFromGoogle(calendarId, event)))
        pageToken = result.nextPageToken
      } while (pageToken)
      return events
    },
    async createEvent(calendarId, draft) {
      const event = await request<GoogleEvent>(`/calendars/${encodeURIComponent(calendarId)}/events`, { method: 'POST', body: JSON.stringify(payloadFromDraft(draft)) })
      return eventFromGoogle(calendarId, event)
    },
    async updateEvent(calendarId, draft) {
      if (!draft.eventId) throw new Error('The event ID is missing.')
      const headers: HeadersInit = draft.originalEtag ? { 'If-Match': draft.originalEtag } : {}
      const event = await request<GoogleEvent>(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(draft.eventId)}`, { method: 'PATCH', headers, body: JSON.stringify(payloadFromDraft(draft)) })
      return eventFromGoogle(calendarId, event)
    },
  }
}
