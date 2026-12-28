"use client";

import * as React from "react";
import { format, isSameDay, startOfDay } from "date-fns";
import { CalendarDays } from "lucide-react";

import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

function formatRangeLabel(from, to) {
  if (from && to) {
    if (isSameDay(from, to)) {
      return format(from, "MMM d, yyyy");
    }
    const sameYear = from.getFullYear() === to.getFullYear();
    if (sameYear && from.getMonth() === to.getMonth()) {
      return `${format(from, "MMM d")} – ${format(to, "d, yyyy")}`;
    }
    if (sameYear) {
      return `${format(from, "MMM d")} – ${format(to, "MMM d, yyyy")}`;
    }
    return `${format(from, "MMM d, yyyy")} – ${format(to, "MMM d, yyyy")}`;
  }
  if (from) return format(from, "MMM d, yyyy");
  return "Select date range";
}

export function DateRangePicker({
  dateFrom,
  dateTo,
  onChange,
  className,
  align = "start",
  numberOfMonths = 2,
}) {
  const [open, setOpen] = React.useState(false);
  const [draftRange, setDraftRange] = React.useState(undefined);
  const [hoveredDay, setHoveredDay] = React.useState(undefined);

  const committedRange = React.useMemo(() => {
    if (!dateFrom && !dateTo) return undefined;
    return {
      from: dateFrom ? startOfDay(dateFrom) : undefined,
      to: dateTo ? startOfDay(dateTo) : undefined,
    };
  }, [dateFrom, dateTo]);

  const handleOpenChange = (nextOpen) => {
    setOpen(nextOpen);
    if (nextOpen) {
      setDraftRange(committedRange);
      setHoveredDay(undefined);
    } else {
      setDraftRange(undefined);
      setHoveredDay(undefined);
    }
  };

  // Explicit 2-click range selection so starting a new range never gets
  // prematurely completed or auto-closed by react-day-picker.
  const handleDayClick = (clickedDate, modifiers) => {
    if (modifiers?.disabled || modifiers?.outside) return;
    const day = startOfDay(clickedDate);

    // First click (no start yet, or previous range is already complete):
    if (!draftRange?.from || draftRange?.to) {
      setDraftRange({ from: day, to: undefined });
      return;
    }

    // Second click: complete range (swap automatically if picked earlier date)
    const start = draftRange.from;
    const from = day < start ? day : start;
    const to = day < start ? start : day;

    setDraftRange({ from, to });
    setHoveredDay(undefined);
    onChange({ from, to });
    setOpen(false);
  };

  // Compute preview range while selecting the end date
  const displayRange = React.useMemo(() => {
    if (draftRange?.from && !draftRange?.to && hoveredDay) {
      const start = draftRange.from;
      const hover = startOfDay(hoveredDay);
      return hover < start
        ? { from: hover, to: start }
        : { from: start, to: hover };
    }
    return draftRange ?? committedRange;
  }, [draftRange, hoveredDay, committedRange]);

  const isSelectingEnd = Boolean(draftRange?.from && !draftRange?.to);
  const label = formatRangeLabel(dateFrom, dateTo);

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className={cn(
            "h-9 justify-start gap-2 px-3 text-left font-normal bg-white border-zinc-200 shadow-sm hover:bg-zinc-50",
            !dateFrom && "text-zinc-500",
            className
          )}
        >
          <CalendarDays className="h-4 w-4 shrink-0 text-zinc-500" />
          <span className="text-sm truncate">{label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-auto p-0 bg-white border-zinc-200 shadow-lg rounded-xl overflow-hidden"
        align={align}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <Calendar
          mode="range"
          selected={displayRange}
          onDayClick={handleDayClick}
          onDayMouseEnter={(day, modifiers) => {
            if (isSelectingEnd && !modifiers?.outside && !modifiers?.disabled) {
              setHoveredDay(startOfDay(day));
            }
          }}
          onDayMouseLeave={() => {
            if (isSelectingEnd) setHoveredDay(undefined);
          }}
          numberOfMonths={numberOfMonths}
          weekStartsOn={1}
          defaultMonth={dateFrom || dateTo || new Date()}
          showOutsideDays={false}
          className="p-4"
          classNames={{
            months: "flex flex-col sm:flex-row gap-6 sm:gap-10 relative",
            month: "flex flex-col gap-3",
            month_caption: "flex h-8 items-center justify-center",
            caption_label: "text-sm font-semibold text-zinc-800",
            nav: "absolute inset-x-0 top-0 flex items-center justify-between px-1 pointer-events-none",
            button_previous: cn(
              "pointer-events-auto h-8 w-8 rounded-full text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
            ),
            button_next: cn(
              "pointer-events-auto h-8 w-8 rounded-full text-blue-600 hover:bg-blue-50 hover:text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40"
            ),
            weekdays: "flex",
            weekday: "w-9 text-[11px] font-semibold uppercase text-zinc-500",
            week: "mt-1 flex w-full",
            day: "relative h-9 w-9 p-0 text-center text-sm",
            range_start: "rounded-l-full bg-blue-50",
            range_middle: "rounded-none bg-blue-50",
            range_end: "rounded-r-full bg-blue-50",
            today:
              "[&_button]:ring-2 [&_button]:ring-blue-500/70 [&_button]:ring-inset",
            outside: "pointer-events-none opacity-0",
          }}
          components={{
            DayButton: ({ className, day, modifiers, ...props }) => {
              const isStart = Boolean(modifiers.range_start);
              const isEnd = Boolean(modifiers.range_end);
              const isMiddle = Boolean(modifiers.range_middle);
              const isSingle = Boolean(
                modifiers.selected && !isStart && !isEnd && !isMiddle
              );
              const isEndpoint = isStart || isEnd || isSingle;

              return (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  data-day={day.date.toLocaleDateString()}
                  data-range-start={isStart}
                  data-range-end={isEnd}
                  data-range-middle={isMiddle}
                  className={cn(
                    "h-9 w-9 rounded-full p-0 font-medium text-zinc-700 transition-colors hover:bg-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40",
                    isMiddle &&
                      "rounded-none bg-blue-50 text-blue-900 hover:bg-blue-100",
                    isEndpoint &&
                      "rounded-full bg-blue-600 text-white hover:bg-blue-700 hover:text-white",
                    modifiers.today && !isEndpoint && "font-bold text-blue-700",
                    modifiers.disabled && "text-zinc-300 opacity-50",
                    className
                  )}
                  {...props}
                />
              );
            },
          }}
        />
        <div className="flex items-center justify-between border-t border-zinc-100 bg-zinc-50/70 px-4 py-2.5 text-xs">
          <span className="font-medium text-zinc-600">
            {isSelectingEnd
              ? `Start: ${format(draftRange.from, "MMM d, yyyy")} — select end date`
              : draftRange?.from && draftRange?.to
                ? formatRangeLabel(draftRange.from, draftRange.to)
                : "Select a start date"}
          </span>
          <button
            type="button"
            onClick={() => {
              const today = startOfDay(new Date());
              setDraftRange({ from: today, to: today });
              setHoveredDay(undefined);
              onChange({ from: today, to: today });
              setOpen(false);
            }}
            className="font-semibold text-blue-600 hover:text-blue-700 hover:underline"
          >
            Today
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
