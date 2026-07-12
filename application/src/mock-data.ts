import type {
  CalendarEvent,
  EventDraft,
  ExtractionResult,
  WritableCalendar,
} from "./types";
import { detectTimeZone, localDateTime, toDateKey } from "./date-utils";

export const demoCalendar: WritableCalendar = {
  id: "family-demo",
  summary: "Family Calendar (Demo)",
  primary: true,
  accessRole: "owner",
  backgroundColor: "#3e7b67",
  timeZone: detectTimeZone(),
};

const now = new Date();
const nextMonthAppointment = new Date(
  now.getFullYear(),
  now.getMonth() + 1,
  10,
  14,
  25,
);
const thisMonth = (day: number, hour: number, minutes = 0) =>
  new Date(now.getFullYear(), now.getMonth(), day, hour, minutes);

let demoEvents: CalendarEvent[] = [
  {
    id: "demo-dental",
    calendarId: demoCalendar.id,
    title: "Dental check-up",
    description: "Bring referral letter",
    location: "Novena Medical Centre",
    start: thisMonth(8, 10).toISOString(),
    end: thisMonth(8, 11).toISOString(),
    timeZone: detectTimeZone(),
    allDay: false,
  },
  {
    id: "demo-audiology",
    calendarId: demoCalendar.id,
    title: "Audiology appointment",
    description: "Pure tone audiometry",
    location: "TTSH Clinic 1B",
    start: thisMonth(16, 14, 30).toISOString(),
    end: thisMonth(16, 15, 30).toISOString(),
    timeZone: detectTimeZone(),
    allDay: false,
  },
  {
    id: "demo-school",
    calendarId: demoCalendar.id,
    title: "School holiday",
    description: "",
    location: "",
    start: toDateKey(thisMonth(24, 0)),
    end: toDateKey(thisMonth(25, 0)),
    timeZone: detectTimeZone(),
    allDay: true,
  },
];

const fromDraft = (draft: EventDraft, id: string): CalendarEvent => ({
  id,
  calendarId: draft.calendarId,
  title: draft.title,
  description: draft.description,
  location: draft.location,
  start: draft.allDay
    ? draft.date
    : localDateTime(draft.date, draft.startTime).toISOString(),
  end: draft.allDay
    ? draft.date
    : localDateTime(draft.date, draft.endTime).toISOString(),
  timeZone: draft.timeZone,
  allDay: draft.allDay,
});

export const demoClient = {
  async listWritableCalendars() {
    return [demoCalendar];
  },
  async listEvents(calendarId: string, start: Date, end: Date) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    return demoEvents.filter(
      (event) =>
        event.calendarId === calendarId &&
        new Date(event.start) >= start &&
        new Date(event.start) < end,
    );
  },
  async createEvent(_calendarId: string, draft: EventDraft) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    const event = fromDraft(draft, `demo-${crypto.randomUUID()}`);
    demoEvents = [...demoEvents, event];
    return event;
  },
  async updateEvent(_calendarId: string, draft: EventDraft) {
    await new Promise((resolve) => setTimeout(resolve, 450));
    const event = fromDraft(draft, draft.eventId ?? "");
    demoEvents = demoEvents.map((item) =>
      item.id === event.id ? event : item,
    );
    return event;
  },
};

const scenarios: ExtractionResult[] = [
  {
    title: "ENT Audiometry Appointment",
    start: `${toDateKey(nextMonthAppointment)}T14:25:00`,
    end: `${toDateKey(nextMonthAppointment)}T15:25:00`,
    timeZone: detectTimeZone(),
    location: "TTSH Medical Centre, Clinic 1B (ENT), Level 1",
    description: "Pure tone audiometry\nPlease arrive 15 minutes early.",
    confidence: { title: 0.96, dateTime: 0.99, location: 0.94 },
  },
  {
    title: "Follow-up appointment",
    start: `${toDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7))}T09:30:00`,
    description: "Bring the latest test results.",
    confidence: { title: 0.72, dateTime: 0.88 },
    warnings: ["No end time was found.", "The clinic address was not visible."],
  },
  {
    title: "Specialist consultation",
    location: "Level 3, Specialist Clinic",
    confidence: { title: 0.81, dateTime: 0.42, location: 0.67 },
    warnings: [
      "The date could be 6 August or 8 June.",
      "Please verify the appointment time.",
    ],
  },
];

export const extractMockAppointment = async (
  file: File,
  signal?: AbortSignal,
): Promise<ExtractionResult> => {
  await new Promise<void>((resolve, reject) => {
    const id = window.setTimeout(resolve, 850);
    signal?.addEventListener(
      "abort",
      () => {
        window.clearTimeout(id);
        reject(new DOMException("Cancelled", "AbortError"));
      },
      { once: true },
    );
  });
  const name = file.name.toLowerCase();
  if (name.includes("fail") || name.includes("unreadable"))
    throw new Error("We could not read appointment details from this image.");
  const index = name.includes("partial")
    ? 1
    : name.includes("ambiguous")
      ? 2
      : file.size % scenarios.length;
  return scenarios[index];
};
