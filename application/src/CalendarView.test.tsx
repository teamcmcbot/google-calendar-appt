import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CalendarView } from "./CalendarView";
import type { CalendarEvent } from "./types";

const event: CalendarEvent = {
  id: "event-1",
  calendarId: "family",
  title: "Audiology appointment",
  description: "",
  location: "",
  start: new Date(2026, 6, 10, 14, 0).toISOString(),
  end: new Date(2026, 6, 10, 15, 0).toISOString(),
  timeZone: "Asia/Singapore",
  allDay: false,
};

describe("CalendarView", () => {
  it("renders event labels without making them clickable", () => {
    render(
      <CalendarView
        visibleMonth={new Date(2026, 6, 1)}
        events={[event]}
        loading={false}
        selectedDate={null}
        onSelectDay={vi.fn()}
        onAddEvent={vi.fn()}
      />,
    );
    expect(screen.getByText("Audiology appointment")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /audiology appointment/i }),
    ).not.toBeInTheDocument();
  });

  it("offers a selectable cell for every day", () => {
    render(
      <CalendarView
        visibleMonth={new Date(2026, 6, 1)}
        events={[]}
        loading={false}
        selectedDate={null}
        onSelectDay={vi.fn()}
        onAddEvent={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("button", { name: /^select /i })).toHaveLength(
      42,
    );
  });

  it("opens a new event after tapping the same day twice", () => {
    const onAddEvent = vi.fn();
    render(
      <CalendarView
        visibleMonth={new Date(2026, 6, 1)}
        events={[]}
        loading={false}
        selectedDate={null}
        onSelectDay={vi.fn()}
        onAddEvent={onAddEvent}
      />,
    );
    const day = screen.getByRole("button", {
      name: "Select Sunday, July 12, 2026",
    });
    fireEvent.click(day);
    fireEvent.click(day);
    expect(onAddEvent).toHaveBeenCalledTimes(1);
    expect(onAddEvent.mock.calls[0][0]).toEqual(new Date(2026, 6, 12));
  });
});
