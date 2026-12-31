import React from "react";
import "./print.css";

const SECTION_HEADER_PATTERN =
  /^(ATTENDANCE & PAY|SALES, TAX & TIP SUMMARY|TIP-OUTS & TIPS|PAYMENTS SUMMARY|PAYMENTS BY PAYMENT TYPE|ORDERS \/ INVOICES HANDLED|SHIFT \/ LOGIN PUNCHES)/;

function stripSalesByCategoryLines(rawLines = []) {
  const out = [];
  let skipping = false;
  for (const raw of rawLines) {
    const line = String(raw ?? "");
    const trimmed = line.trim();
    if (/^SALES BY CATEGORY$/i.test(trimmed)) {
      skipping = true;
      continue;
    }
    if (skipping) {
      if (/^[-=]{4,}$/.test(trimmed)) {
        skipping = false;
      }
      continue;
    }
    out.push(line);
  }
  return out;
}

/**
 * Hardware-independent Staff Performance thermal report preview for 80mm paper.
 * Mirrors buildStaffPerformanceTicket() in @/lib/printing/escpos.
 */
const StaffPerformanceReceipt = ({
  metadata = null,
  restaurantName = null,
  isReprint = false,
}) => {
  const payload = metadata && typeof metadata === "object" ? metadata : {};
  const rawLines =
    Array.isArray(payload.lines) && payload.lines.length > 0
      ? payload.lines
      : String(payload.slipText || "")
          .split(/\r?\n/)
          .filter((l) => l.length > 0);
  const lines = stripSalesByCategoryLines(rawLines);

  const brand = restaurantName || payload.restaurantName || null;

  return (
    <div
      className="thermal-receipt receipt-font p-3 bg-white text-black"
      style={{ width: "var(--print-width, 80mm)" }}
    >
      <div className="text-center mb-2">
        {brand && (
          <div className="text-[11px] receipt-bold uppercase tracking-wide mb-0.5">
            {brand}
          </div>
        )}
        <h1 className="text-sm receipt-bold uppercase tracking-wide">
          STAFF PERFORMANCE
        </h1>
        {isReprint && (
          <div className="text-[10px] receipt-bold uppercase text-center mt-0.5">
            *** REPRINT ***
          </div>
        )}
        {payload.date && (
          <div className="text-[11px] mt-0.5">Date: {payload.date}</div>
        )}
        {payload.employeeName && (
          <div className="text-[12px] receipt-bold mt-0.5">
            {String(payload.employeeName)}
          </div>
        )}
      </div>

      <div className="receipt-divider border-t border-black border-solid my-1.5" />

      {lines.length > 0 ? (
        <div className="text-[10.5px] leading-[1.4] space-y-0.5 font-mono">
          {lines.map((rawLine, idx) => {
            const line = String(rawLine ?? "");
            const trimmed = line.trim();

            if (/^={4,}$/.test(trimmed)) {
              return (
                <div
                  key={idx}
                  className="receipt-divider border-t-2 border-black border-double my-1.5"
                />
              );
            }
            if (/^-{4,}$/.test(trimmed)) {
              return (
                <div
                  key={idx}
                  className="receipt-divider border-t border-black border-dashed my-1.5"
                />
              );
            }

            const isTotalDue = line.startsWith("TOTAL DUE");
            const isSectionHeader = SECTION_HEADER_PATTERN.test(trimmed);

            return (
              <div
                key={idx}
                className={`whitespace-pre-wrap break-words ${
                  isTotalDue
                    ? "receipt-bold text-[11px] pt-0.5"
                    : isSectionHeader
                      ? "receipt-bold pt-0.5"
                      : ""
                }`}
              >
                {line}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-zinc-500 text-center py-4 font-medium">
          No performance summary lines.
        </p>
      )}
    </div>
  );
};

export default StaffPerformanceReceipt;
