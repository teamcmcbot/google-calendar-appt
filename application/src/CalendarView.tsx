import { useRef } from "react";
import { displayTime, monthDays, toDateKey } from "./date-utils";
import type { CalendarEvent } from "./types";

type Props = {
  visibleMonth: Date;
  events: CalendarEvent[];
  loading: boolean;
  selectedDate: string | null;
  onSelectDay(date: Date): void;
  onAddEvent(date: Date): void;
};

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarView({
  visibleMonth,
  events,
  loading,
  selectedDate,
  onSelectDay,
  onAddEvent,
}: Props) {
  const lastTap = useRef<{ dateKey: string; timestamp: number } | null>(null);
  const today = toDateKey(new Date());
  const grouped = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const key = event.allDay
      ? event.start.slice(0, 10)
      : toDateKey(new Date(event.start));
    grouped.set(key, [...(grouped.get(key) || []), event]);
  }

  return (
    <section
      className="calendar-card"
      aria-label="Month calendar"
      aria-busy={loading}
    >
      <div className="weekday-row" aria-hidden="true">
        {weekdays.map((day) => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div className="month-grid">
        {monthDays(visibleMonth).map((day) => {
          const key = toDateKey(day);
          const dayEvents = grouped.get(key) || [];
          const outside = day.getMonth() !== visibleMonth.getMonth();
          return (
            <div
              className={`day-cell${outside ? " outside" : ""}${key === today ? " today" : ""}${key === selectedDate ? " selected" : ""}`}
              key={key}
              role="button"
              tabIndex={0}
              aria-label={`Select ${day.toLocaleDateString(undefined, { dateStyle: "full" })}`}
              aria-pressed={key === selectedDate}
              onClick={() => {
                const timestamp = Date.now();
                if (
                  lastTap.current?.dateKey === key &&
                  timestamp - lastTap.current.timestamp <= 350
                ) {
                  lastTap.current = null;
                  onAddEvent(day);
                  return;
                }
                lastTap.current = { dateKey: key, timestamp };
                onSelectDay(day);
              }}
              onKeyDown={(keyboardEvent) => {
                if (
                  keyboardEvent.key === "Enter" ||
                  keyboardEvent.key === " "
                ) {
                  keyboardEvent.preventDefault();
                  onSelectDay(day);
                }
              }}
            >
              <span className="day-number" aria-hidden="true">
                {day.getDate()}
              </span>
              <div className="day-events">
                {dayEvents.slice(0, 3).map((event) => (
                  <span
                    className="event-chip"
                    data-event-id={event.id}
                    key={event.id}
                    title={`${displayTime(event.start, event.allDay)} · ${event.title}`}
                  >
                    <span>
                      {event.allDay ? "" : displayTime(event.start, false)}
                    </span>
                    {event.title}
                  </span>
                ))}
                {dayEvents.length > 3 && (
                  <span className="more-events">
                    +{dayEvents.length - 3} more
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {loading && (
        <div className="calendar-loading" role="status">
          Refreshing events…
        </div>
      )}
    </section>
  );
}
