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
  const [selectionMode, setSelectionMode] = React.useState("range"); // "range" | "single"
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

  const handleDaySelect = (clickedDate, modifiers) => {
    if (modifiers?.disabled || modifiers?.outside) return;
    const day = startOfDay(clickedDate);

    // Single Date mode: 1 click selects that exact day immediately
    if (selectionMode === "single") {
      setDraftRange({ from: day, to: day });
      setHoveredDay(undefined);
      onChange({ from: day, to: day });
      setOpen(false);
      return;
    }

    // Date Range mode: 2-click From → To selection
    if (!draftRange?.from || draftRange?.to) {
      setDraftRange({ from: day, to: undefined });
      return;
    }

    const start = draftRange.from;
    const from = day < start ? day : start;
    const to = day < start ? start : day;

    setDraftRange({ from, to });
    setHoveredDay(undefined);
  };

  // Compute preview range while selecting the end date in range mode
  const displayRange = React.useMemo(() => {
    if (
      selectionMode === "range" &&
      draftRange?.from &&
      !draftRange?.to &&
      hoveredDay
    ) {
      const start = draftRange.from;
      const hover = startOfDay(hoveredDay);
      return hover < start
        ? { from: hover, to: start }
        : { from: start, to: hover };
    }
    return draftRange ?? committedRange;
  }, [selectionMode, draftRange, hoveredDay, committedRange]);

  const isSelectingEnd =
    selectionMode === "range" && Boolean(draftRange?.from && !draftRange?.to);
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
        <div className="space-y-2.5 border-b border-zinc-100 bg-zinc-50/70 px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => {
                  setSelectionMode("single");
                  setHoveredDay(undefined);
                }}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-semibold leading-none transition-colors",
                  selectionMode === "single"
                    ? "bg-blue-600 text-white"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                )}
              >
                Single Date
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectionMode("range");
                  setHoveredDay(undefined);
                }}
                className={cn(
                  "rounded-md px-3 py-1.5 text-xs font-semibold leading-none transition-colors",
                  selectionMode === "range"
                    ? "bg-blue-600 text-white"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                )}
              >
                Date Range
              </button>
            </div>
            <span className="text-[11px] font-medium text-zinc-500 whitespace-nowrap">
              {selectionMode === "single"
                ? "Click any date"
                : isSelectingEnd
                  ? "Now pick end date"
                  : "Pick start & end date"}
            </span>
          </div>

          {selectionMode === "range" && (
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div
                className={cn(
                  "rounded-lg border px-3 py-1.5 transition-colors",
                  draftRange?.from
                    ? "border-blue-200 bg-blue-50/70"
                    : "border-zinc-200 bg-white"
                )}
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  From
                </p>
                <p className="font-bold text-zinc-900">
                  {draftRange?.from
                    ? format(draftRange.from, "MMM d, yyyy")
                    : "Select date"}
                </p>
              </div>
              <div
                className={cn(
                  "rounded-lg border px-3 py-1.5 transition-colors",
                  draftRange?.to
                    ? "border-blue-200 bg-blue-50/70"
                    : isSelectingEnd
                      ? "border-blue-400 bg-white ring-1 ring-blue-200"
                      : "border-zinc-200 bg-white"
                )}
              >
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  To
                </p>
                <p className="font-bold text-zinc-900">
                  {draftRange?.to
                    ? format(draftRange.to, "MMM d, yyyy")
                    : isSelectingEnd
                      ? "Pick end date"
                      : "Select date"}
                </p>
              </div>
            </div>
          )}
        </div>

        <Calendar
          mode="range"
          selected={displayRange}
          onDayMouseEnter={(day, modifiers) => {
            if (isSelectingEnd && !modifiers?.outside && !modifiers?.disabled) {
              setHoveredDay(startOfDay(day));
            }
          }}
          onDayMouseLeave={() => {
            if (isSelectingEnd) setHoveredDay(undefined);
          }}
          numberOfMonths={selectionMode === "single" ? 1 : numberOfMonths}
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
            DayButton: ({ className, day, modifiers, onClick, ...props }) => {
              const dayMs = startOfDay(day.date).getTime();
              const fromMs = displayRange?.from
                ? startOfDay(displayRange.from).getTime()
                : null;
              const toMs = displayRange?.to
                ? startOfDay(displayRange.to).getTime()
                : null;
              const hasRange = fromMs != null && toMs != null && fromMs !== toMs;
              const isStart = hasRange && dayMs === fromMs;
              const isEnd = hasRange && dayMs === toMs;
              const isMiddle = hasRange && dayMs > fromMs && dayMs < toMs;
              const isSingle =
                (fromMs != null && toMs == null && dayMs === fromMs) ||
                (fromMs != null &&
                  toMs != null &&
                  fromMs === toMs &&
                  dayMs === fromMs);
              const isEndpoint = isStart || isEnd || isSingle;

              return (
                <div
                  className={cn(
                    "relative flex h-9 w-9 items-center justify-center",
                    isMiddle && "bg-blue-100",
                    isStart &&
                      "bg-gradient-to-r from-transparent from-50% to-blue-100 to-50%",
                    isEnd &&
                      "bg-gradient-to-l from-transparent from-50% to-blue-100 to-50%"
                  )}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    data-day={day.date.toLocaleDateString()}
                    data-range-start={isStart}
                    data-range-end={isEnd}
                    data-range-middle={isMiddle}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDaySelect(day.date, modifiers);
                    }}
                    className={cn(
                      "h-9 w-9 rounded-full p-0 font-medium text-zinc-700 transition-colors hover:bg-blue-100 hover:text-blue-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40",
                      isMiddle &&
                        "rounded-none bg-transparent text-blue-900 font-semibold hover:bg-blue-200/70",
                      isEndpoint &&
                        "rounded-full bg-blue-600 text-white font-bold shadow-sm hover:bg-blue-700 hover:text-white",
                      modifiers.today &&
                        !isEndpoint &&
                        "font-bold text-blue-700 ring-2 ring-blue-500/60 ring-inset",
                      modifiers.disabled && "text-zinc-300 opacity-50",
                      className
                    )}
                    {...props}
                  />
                </div>
              );
            },
          }}
        />
        <div className="flex items-center justify-between gap-3 border-t border-zinc-100 bg-zinc-50/70 px-4 py-3 text-xs">
          <button
            type="button"
            onClick={() => {
              const today = startOfDay(new Date());
              setDraftRange({ from: today, to: today });
              setHoveredDay(undefined);
              onChange({ from: today, to: today });
              setOpen(false);
            }}
            className="rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50 hover:border-blue-200"
          >
            Today
          </button>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              className="rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-600 hover:bg-zinc-100"
            >
              Cancel
            </button>
            {selectionMode === "range" && draftRange?.from && (
              <button
                type="button"
                onClick={() => {
                  const from = startOfDay(draftRange.from);
                  const to = draftRange.to ? startOfDay(draftRange.to) : from;
                  setDraftRange({ from, to });
                  setHoveredDay(undefined);
                  onChange({ from, to });
                  setOpen(false);
                }}
                className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-bold text-white shadow-sm hover:bg-blue-700"
              >
                {draftRange.to
                  ? "Apply Range"
                  : `Apply ${format(draftRange.from, "MMM d")}`}
              </button>
            )}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
