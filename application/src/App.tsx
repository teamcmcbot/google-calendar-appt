import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import { CalendarView } from "./CalendarView";
import { EventEditor } from "./EventEditor";
import {
  addMonths,
  createNewDraft,
  displayTime,
  draftMonth,
  endOfMonthGrid,
  eventToDraft,
  monthKey,
  monthLabel,
  startOfMonthGrid,
  toDateKey,
} from "./date-utils";
import { createGoogleCalendarClient, GoogleApiError } from "./google-calendar";
import {
  loadGoogleProfile,
  requestGoogleToken,
  revokeGoogleToken,
  type GoogleProfile,
} from "./google-identity";
import { demoClient } from "./mock-data";
import type {
  CalendarClient,
  CalendarEvent,
  EventDraft,
  WritableCalendar,
} from "./types";

type Session = { accessToken: string; expiresAt: number };
type Notice = { kind: "success" | "error"; message: string };

const authSessionKey = "appt:google-auth-session";

const readStoredSession = (): Session | null => {
  try {
    const value = sessionStorage.getItem(authSessionKey);
    if (!value) return null;
    const session = JSON.parse(value) as Partial<Session>;
    if (
      typeof session.accessToken !== "string" ||
      typeof session.expiresAt !== "number" ||
      session.expiresAt <= Date.now() + 30_000
    ) {
      sessionStorage.removeItem(authSessionKey);
      return null;
    }
    return session as Session;
  } catch {
    sessionStorage.removeItem(authSessionKey);
    return null;
  }
};

const storeSession = (session: Session) =>
  sessionStorage.setItem(authSessionKey, JSON.stringify(session));

const clearStoredSession = () => sessionStorage.removeItem(authSessionKey);

const monthNames = Array.from({ length: 12 }, (_, month) =>
  new Intl.DateTimeFormat(undefined, { month: "short" }).format(
    new Date(2026, month, 1),
  ),
);

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as
  | string
  | undefined;

function App() {
  const [session, setSession] = useState<Session | null>(readStoredSession);
  const [demoMode, setDemoMode] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [calendars, setCalendars] = useState<WritableCalendar[]>([]);
  const [selectedCalendarId, setSelectedCalendarId] = useState("");
  const [visibleMonth, setVisibleMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const [selectedDate, setSelectedDate] = useState<string | null>(() =>
    toDateKey(new Date()),
  );
  const [profile, setProfile] = useState<GoogleProfile | null>(null);
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(() => new Date().getFullYear());
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [expandedEventIds, setExpandedEventIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [editorDraft, setEditorDraft] = useState<EventDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const cache = useRef(new Map<string, CalendarEvent[]>());
  const requestId = useRef(0);
  const tokenRef = useRef<string | null>(null);
  const monthPickerRef = useRef<HTMLDivElement | null>(null);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);
  const daySummaryRef = useRef<HTMLElement | null>(null);
  tokenRef.current = session?.accessToken || null;

  const googleClient = useMemo(
    () => createGoogleCalendarClient(() => tokenRef.current),
    [],
  );
  const client: CalendarClient | null = demoMode
    ? demoClient
    : session
      ? googleClient
      : null;
  const connected = Boolean(client);

  const handleError = useCallback((error: unknown) => {
    if (error instanceof GoogleApiError && error.status === 401) {
      setSession(null);
      clearStoredSession();
      tokenRef.current = null;
      setCalendars([]);
      setSelectedCalendarId("");
      cache.current.clear();
      setNotice({
        kind: "error",
        message:
          "Your Google Calendar connection expired. Reconnect to continue.",
      });
      return;
    }
    setNotice({
      kind: "error",
      message:
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.",
    });
  }, []);

  const loadCalendars = useCallback(async (calendarClient: CalendarClient) => {
    const available = await calendarClient.listWritableCalendars();
    setCalendars(available);
    if (!available.length)
      throw new Error("No writable calendars were found for this account.");
    const stored = localStorage.getItem("appt:selected-calendar");
    const selected =
      available.find((calendar) => calendar.id === stored) ||
      available.find((calendar) => calendar.primary) ||
      available[0];
    setSelectedCalendarId(selected.id);
  }, []);

  const connectGoogle = async () => {
    if (!googleClientId) {
      setNotice({
        kind: "error",
        message:
          "Add VITE_GOOGLE_CLIENT_ID to connect Google, or use demo mode.",
      });
      return;
    }
    setConnecting(true);
    setNotice(null);
    try {
      const nextSession = await requestGoogleToken(googleClientId);
      tokenRef.current = nextSession.accessToken;
      storeSession(nextSession);
      setSession(nextSession);
      setDemoMode(false);
      setProfileMenuOpen(false);
      setVisibleMonth(
        new Date(new Date().getFullYear(), new Date().getMonth(), 1),
      );
      setSelectedDate(toDateKey(new Date()));
      cache.current.clear();
    } catch (error) {
      handleError(error);
    } finally {
      setConnecting(false);
    }
  };

  const startDemo = async () => {
    setDemoMode(true);
    setProfileMenuOpen(false);
    setSession(null);
    clearStoredSession();
    setProfile(null);
    setVisibleMonth(
      new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    );
    setSelectedDate(toDateKey(new Date()));
    cache.current.clear();
    setNotice(null);
    await loadCalendars(demoClient);
  };

  const signOut = () => {
    if (session?.accessToken) revokeGoogleToken(session.accessToken);
    clearStoredSession();
    setProfileMenuOpen(false);
    setSession(null);
    setProfile(null);
    setDemoMode(false);
    setCalendars([]);
    setSelectedCalendarId("");
    setEvents([]);
    setVisibleMonth(
      new Date(new Date().getFullYear(), new Date().getMonth(), 1),
    );
    setSelectedDate(toDateKey(new Date()));
    setEditorDraft(null);
    cache.current.clear();
  };

  const loadEvents = useCallback(
    async (force = false) => {
      if (!client || !selectedCalendarId) return;
      const key = `${selectedCalendarId}:${monthKey(visibleMonth)}`;
      if (!force && cache.current.has(key)) {
        setEvents(cache.current.get(key) || []);
        return;
      }
      const currentRequest = ++requestId.current;
      setLoadingEvents(true);
      try {
        const result = await client.listEvents(
          selectedCalendarId,
          startOfMonthGrid(visibleMonth),
          endOfMonthGrid(visibleMonth),
        );
        if (currentRequest !== requestId.current) return;
        cache.current.set(key, result);
        setEvents(result);
      } catch (error) {
        if (currentRequest === requestId.current) handleError(error);
      } finally {
        if (currentRequest === requestId.current) setLoadingEvents(false);
      }
    },
    [client, handleError, selectedCalendarId, visibleMonth],
  );

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    if (!session || demoMode || calendars.length) return;
    void loadGoogleProfile(session.accessToken)
      .then(setProfile)
      .catch(() => setProfile(null));
    void loadCalendars(googleClient).catch(handleError);
  }, [
    calendars.length,
    demoMode,
    googleClient,
    handleError,
    loadCalendars,
    session,
  ]);

  useEffect(() => {
    setExpandedEventIds(new Set());
  }, [selectedDate]);

  useEffect(() => {
    if (!monthPickerOpen) return;
    const dismissPicker = (event: PointerEvent) => {
      if (
        monthPickerRef.current &&
        !monthPickerRef.current.contains(event.target as Node)
      ) {
        setMonthPickerOpen(false);
      }
    };
    document.addEventListener("pointerdown", dismissPicker);
    return () => document.removeEventListener("pointerdown", dismissPicker);
  }, [monthPickerOpen]);

  useEffect(() => {
    if (!profileMenuOpen) return;
    const dismissMenu = (event: PointerEvent) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(event.target as Node)
      ) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", dismissMenu);
    return () => document.removeEventListener("pointerdown", dismissMenu);
  }, [profileMenuOpen]);

  const changeCalendar = (id: string) => {
    requestId.current += 1;
    setSelectedCalendarId(id);
    setSelectedDate(null);
    localStorage.setItem("appt:selected-calendar", id);
    setEvents([]);
  };

  const saveEvent = async (draft: EventDraft) => {
    if (!client) return;
    setSaving(true);
    setNotice(null);
    try {
      const oldMonth =
        draft.source === "existing"
          ? events.find((event) => event.id === draft.eventId)?.start
          : undefined;
      const saved =
        draft.source === "new"
          ? await client.createEvent(draft.calendarId, draft)
          : await client.updateEvent(draft.calendarId, draft);
      if (oldMonth)
        cache.current.delete(
          `${draft.calendarId}:${monthKey(new Date(oldMonth))}`,
        );
      const targetMonth = draftMonth(draft);
      cache.current.delete(`${draft.calendarId}:${monthKey(targetMonth)}`);
      setEditorDraft(null);
      setVisibleMonth(targetMonth);
      setSelectedDate(draft.date);
      setNotice({
        kind: "success",
        message: `${saved.title} was ${draft.source === "new" ? "created" : "updated"}.`,
      });
      window.setTimeout(
        () =>
          document
            .querySelector<HTMLElement>(
              `[data-event-id="${CSS.escape(saved.id)}"]`,
            )
            ?.focus(),
        200,
      );
    } catch (error) {
      handleError(error);
    } finally {
      setSaving(false);
    }
  };

  const selectedDayEvents = selectedDate
    ? events.filter(
        (event) =>
          (event.allDay
            ? event.start.slice(0, 10)
            : toDateKey(new Date(event.start))) === selectedDate,
      )
    : [];
  const selectedDayLabel = selectedDate
    ? new Intl.DateTimeFormat(undefined, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date(`${selectedDate}T12:00:00`))
    : "";
  const newEventDate = selectedDate
    ? new Date(`${selectedDate}T00:00:00`)
    : new Date();
  const selectCalendarDay = (date: Date) => {
    const dateKey = toDateKey(date);
    setSelectedDate(dateKey);
    const hasEvents = events.some(
      (event) =>
        (event.allDay
          ? event.start.slice(0, 10)
          : toDateKey(new Date(event.start))) === dateKey,
    );
    if (hasEvents) {
      window.requestAnimationFrame(() =>
        daySummaryRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        }),
      );
    }
  };

  if (!connected) {
    return (
      <main className="welcome-shell">
        <div className="brand">
          <img className="brand-mark" src="/favicon.svg" alt="" />
          <span>Appt.</span>
        </div>
        <section className="welcome-card">
          <span className="eyebrow">Calendar entry, simplified</span>
          <h1>Appointment Screenshot to Calendar.</h1>
          <p>
            Upload a screenshot of your appointment, and this app will create a
            calendar event for you.
          </p>
          {notice && (
            <div className={`notice ${notice.kind}`} role="alert">
              {notice.message}
            </div>
          )}
          <div className="welcome-actions">
            <button
              className="primary-button large"
              type="button"
              onClick={connectGoogle}
              disabled={connecting}
            >
              {connecting ? "Connecting…" : "Connect Google Calendar"}
            </button>
            <button
              className="secondary-button large"
              type="button"
              onClick={startDemo}
            >
              Explore demo
            </button>
          </div>
          <div className="privacy-note">
            <span>Private by design</span> Your Calendar token, events, and
            appointment drafts stay in this browser session.
          </div>
        </section>
      </main>
    );
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <img className="brand-mark" src="/favicon.svg" alt="" />
          <span>Appt.</span>
        </div>
        <div className="header-actions" ref={profileMenuRef}>
          <button
            type="button"
            className="avatar-button"
            onClick={() => setProfileMenuOpen((open) => !open)}
            title={profile?.email || (demoMode ? "Demo account" : undefined)}
            aria-label="Open account menu"
            aria-haspopup="menu"
            aria-expanded={profileMenuOpen}
          >
            <img
              src={profile?.picture || "/favicon.svg"}
              alt=""
              referrerPolicy="no-referrer"
            />
          </button>
          {profileMenuOpen && (
            <div className="profile-menu" role="menu">
              {profile?.email && <span>{profile.email}</span>}
              <button type="button" role="menuitem" onClick={signOut}>
                {demoMode ? "Exit demo" : "Sign out"}
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="calendar-page">
        <div className="page-intro">
          <label className="calendar-select">
            <span>Calendar</span>
            <select
              aria-label="Selected calendar"
              value={selectedCalendarId}
              onChange={(e) => changeCalendar(e.target.value)}
            >
              {calendars.map((calendar) => (
                <option key={calendar.id} value={calendar.id}>
                  {calendar.summary}
                </option>
              ))}
            </select>
          </label>
          <button
            className="primary-button add-button"
            type="button"
            onClick={() =>
              setEditorDraft(createNewDraft(selectedCalendarId, newEventDate))
            }
          >
            <span>＋</span>Add event
          </button>
        </div>

        {notice && (
          <div className={`notice toast ${notice.kind}`} role="status">
            <span>{notice.message}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss message"
            >
              ×
            </button>
          </div>
        )}

        <section className="calendar-controls">
          <div className="month-controls" ref={monthPickerRef}>
            <button
              className="icon-button"
              type="button"
              onClick={() => {
                setVisibleMonth(addMonths(visibleMonth, -1));
                setSelectedDate(null);
              }}
              aria-label="Previous month"
            >
              ‹
            </button>
            <button
              className="month-title"
              type="button"
              aria-expanded={monthPickerOpen}
              aria-haspopup="dialog"
              onClick={() => {
                setPickerYear(visibleMonth.getFullYear());
                setMonthPickerOpen((open) => !open);
              }}
            >
              {monthLabel(visibleMonth)}
            </button>
            {monthPickerOpen && (
              <div
                className="month-picker-panel"
                role="dialog"
                aria-label="Choose month and year"
                onKeyDown={(event) => {
                  if (event.key === "Escape") setMonthPickerOpen(false);
                }}
              >
                <div className="year-controls">
                  <button
                    type="button"
                    onClick={() => setPickerYear((year) => year - 1)}
                    aria-label="Previous year"
                  >
                    ‹
                  </button>
                  <strong aria-live="polite">{pickerYear}</strong>
                  <button
                    type="button"
                    onClick={() => setPickerYear((year) => year + 1)}
                    aria-label="Next year"
                  >
                    ›
                  </button>
                </div>
                <div className="month-options">
                  {monthNames.map((name, month) => {
                    const selected =
                      pickerYear === visibleMonth.getFullYear() &&
                      month === visibleMonth.getMonth();
                    return (
                      <button
                        type="button"
                        key={name}
                        className={selected ? "selected" : ""}
                        aria-pressed={selected}
                        onClick={() => {
                          setVisibleMonth(new Date(pickerYear, month, 1));
                          setSelectedDate(null);
                          setMonthPickerOpen(false);
                        }}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            <button
              className="icon-button"
              type="button"
              onClick={() => {
                setVisibleMonth(addMonths(visibleMonth, 1));
                setSelectedDate(null);
              }}
              aria-label="Next month"
            >
              ›
            </button>
          </div>
          <div className="utility-controls">
            <button
              className="icon-button"
              type="button"
              onClick={() => void loadEvents(true)}
              aria-label="Refresh events"
            >
              ↻
            </button>
          </div>
        </section>

        {events.length === 0 && !loadingEvents && (
          <div className="empty-hint">
            No events in this view. Tap a day or add an appointment.
          </div>
        )}
        <CalendarView
          visibleMonth={visibleMonth}
          events={events}
          loading={loadingEvents}
          selectedDate={selectedDate}
          onSelectDay={selectCalendarDay}
          onAddEvent={(date) => {
            setSelectedDate(toDateKey(date));
            setEditorDraft(createNewDraft(selectedCalendarId, date));
          }}
        />
        {selectedDate && (
          <section
            className="day-summary"
            aria-labelledby="selected-day-heading"
            ref={daySummaryRef}
          >
            <div className="day-summary-heading">
              <div>
                <span className="eyebrow">Selected day</span>
                <h2 id="selected-day-heading">{selectedDayLabel}</h2>
              </div>
              <span>
                {selectedDayEvents.length}{" "}
                {selectedDayEvents.length === 1 ? "event" : "events"}
              </span>
            </div>
            {selectedDayEvents.length ? (
              <div className="summary-events">
                {selectedDayEvents.map((event) => {
                  const expanded = expandedEventIds.has(event.id);
                  const detailsId = `event-details-${event.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
                  return (
                    <article className="summary-event" key={event.id}>
                      <div className="summary-event-row">
                        <time>{displayTime(event.start, event.allDay)}</time>
                        <button
                          type="button"
                          className="event-title-link"
                          onClick={() => setEditorDraft(eventToDraft(event))}
                        >
                          {event.title}
                        </button>
                        <button
                          type="button"
                          className="event-expand-button"
                          aria-expanded={expanded}
                          aria-controls={detailsId}
                          aria-label={`${expanded ? "Collapse" : "Expand"} details for ${event.title}`}
                          onClick={() =>
                            setExpandedEventIds((current) => {
                              const next = new Set(current);
                              if (next.has(event.id)) next.delete(event.id);
                              else next.add(event.id);
                              return next;
                            })
                          }
                        >
                          <span aria-hidden="true">›</span>
                        </button>
                      </div>
                      {expanded && (
                        <div className="event-details" id={detailsId}>
                          <dl>
                            <div>
                              <dt>Ends</dt>
                              <dd>
                                {event.allDay
                                  ? new Intl.DateTimeFormat(undefined, {
                                      dateStyle: "medium",
                                    }).format(new Date(`${event.end}T12:00:00`))
                                  : new Intl.DateTimeFormat(undefined, {
                                      dateStyle: "medium",
                                      timeStyle: "short",
                                    }).format(new Date(event.end))}
                              </dd>
                            </div>
                            {event.location && (
                              <div>
                                <dt>Location</dt>
                                <dd>{event.location}</dd>
                              </div>
                            )}
                            {event.description && (
                              <div>
                                <dt>Description</dt>
                                <dd>{event.description}</dd>
                              </div>
                            )}
                          </dl>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            ) : (
              <p className="no-day-events">
                No events scheduled. Use Add event to create one for this day.
              </p>
            )}
          </section>
        )}
      </main>

      {editorDraft && (
        <EventEditor
          initialDraft={editorDraft}
          saving={saving}
          onClose={() => setEditorDraft(null)}
          onSave={saveEvent}
        />
      )}
    </div>
  );
}

export default App;
