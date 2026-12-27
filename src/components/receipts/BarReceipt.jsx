import React from "react";
import "./print.css";
import {
  isDirectSaleOrder,
  joinTableNumbers,
  getOrderTypeLabel,
} from "@/utils/orderDisplay";
import {
  getReceiptModifierLines,
  groupOrderItemsForDisplay,
} from "@/utils/productChoices";
import { formatReceiptDateTimeInRestaurantTz } from "@/lib/restaurantTime";

/**
 * Hardware-independent Bar / Counter ticket for small thermal printers.
 * Intentionally omits prices, tax, and payment info.
 */
const BarReceipt = ({
  order,
  barItems = [],
  restaurantName,
  serverName,
  guestCount,
  specialNote,
  isReprint = false,
}) => {
  const items = barItems?.length ? barItems : (order?.items || []);
  if (!order || !items.length) {
    return (
      <div
        className="thermal-receipt receipt-font p-6 bg-white text-black text-center"
        style={{ width: "var(--print-width, 80mm)" }}
      >
        <div className="text-[11px] receipt-bold uppercase mb-1">
          {restaurantName || order?.restaurantName || "TASTY BITES"}
        </div>
        <h1 className="text-sm receipt-bold underline mb-2 uppercase">Bar Receipt</h1>
        <p className="text-xs text-zinc-500 font-medium">No items found for this bar ticket.</p>
      </div>
    );
  }

  const { orderNumber, tableNo, guestName, partyName, createdAt } = order;
  const tableLabel = joinTableNumbers([String(tableNo ?? "").split(".")[0]]);
  const note = specialNote || order.specialNote;
  const orderTypeLabel = getOrderTypeLabel(order);
  const partyLabel = String(partyName || guestName || "").trim();
  const directSale = isDirectSaleOrder(order);
  const covers =
    guestCount != null && guestCount !== ""
      ? Number(guestCount)
      : order?.guestCount != null && order.guestCount !== ""
        ? Number(order.guestCount)
        : null;
  const brand = restaurantName || "TASTY BITES";

  return (
    <div
      className="thermal-receipt receipt-font p-3 bg-white text-black"
      style={{ width: "var(--print-width, 80mm)" }}
    >
      <div className="text-center mb-2">
        <div className="text-[14px] receipt-bold uppercase mb-1">
          {brand}
        </div>
        <h1 className="text-base receipt-bold underline mb-1 uppercase">
          Bar Receipt
        </h1>
        {isReprint && (
          <div className="text-[10px] receipt-bold uppercase text-center mb-1">
            *** REPRINT ***
          </div>
        )}
        <div className="text-[11px] receipt-bold uppercase tracking-wide">
          {orderTypeLabel}
        </div>
      </div>

      <div className="text-left text-[12px] space-y-0.5 mb-2">
        {partyLabel && (
          <div className="receipt-bold uppercase">
            Party: {partyLabel}
            {covers != null ? ` (${covers})` : ""}
          </div>
        )}
        {!directSale && (
          <div className="receipt-bold uppercase">
            Table: {tableLabel || orderTypeLabel}
          </div>
        )}
      </div>

      <div className="receipt-divider border-t border-black border-solid my-2" />

      <div className="text-left text-[11px] space-y-0.5 mb-3">
        <div>
          <span className="receipt-bold">Sent:</span>{" "}
          {formatReceiptDateTimeInRestaurantTz(createdAt || new Date())}
        </div>
        {!directSale && tableLabel && (
          <div>
            <span className="receipt-bold">Table:</span> {tableLabel}
            {covers != null ? `, ${covers} Cover${covers === 1 ? "" : "s"}` : ""}
          </div>
        )}
        <div>
          <span className="receipt-bold">Order type:</span> {orderTypeLabel}
        </div>
        {partyLabel && (
          <div>
            <span className="receipt-bold">Party Name:</span> {partyLabel}
          </div>
        )}
        {serverName && (
          <div>
            <span className="receipt-bold">Server:</span> {serverName}
          </div>
        )}
      </div>

      {note && (
        <>
          <div className="receipt-divider border-t border-black border-dashed my-2" />
          <div className="p-2 border-2 border-black border-dashed rounded text-xs bg-zinc-50 mb-2">
            <div className="receipt-bold uppercase text-[10px] tracking-wider mb-0.5">
              SPECIAL INSTRUCTIONS / NOTES:
            </div>
            <div className="receipt-bold text-xs">{note}</div>
          </div>
        </>
      )}

      <div className="receipt-divider border-t-2 border-black border-solid mb-2" />

      <div className="receipt-bold uppercase text-xs mb-2">Drinks</div>

      <div className="text-sm space-y-3 mb-2">
        {groupOrderItemsForDisplay(items).map((entry, entryIdx) => {
          if (entry.type === "group") {
            const mainSectionIds = new Set(
              entry.mainItems.map((m) => m.groupSectionId).filter(Boolean),
            );
            const extrasBySection = new Map();
            const unlinkedExtras = [];
            for (const ex of entry.extraItems) {
              const secId = ex.groupSectionId;
              if (secId && mainSectionIds.has(secId)) {
                if (!extrasBySection.has(secId)) extrasBySection.set(secId, []);
                extrasBySection.get(secId).push(ex);
              } else {
                unlinkedExtras.push(ex);
              }
            }
            const renderBarSub = (it, isExtra, key, extraClass = "") => {
              const modifierLines = getReceiptModifierLines(it, {
                includeDressingOptions: true,
                paidOnly: true,
              });
              const linkedExtras =
                !isExtra && it.groupSectionId
                  ? extrasBySection.get(it.groupSectionId) || []
                  : [];
              const seatBits = [];
              if (it.seat != null && it.seat !== "") seatBits.push(it.seat);
              else if (it.seatNumber != null && it.seatNumber !== "") {
                seatBits.push(it.seatNumber);
              }
              if (Array.isArray(it.seats)) {
                it.seats.filter(Boolean).forEach((s) => seatBits.push(s));
              }
              return (
                <div key={key} className={extraClass}>
                  <div className="flex items-start text-xs">
                    <span className="receipt-bold mr-1.5 whitespace-nowrap">
                      {isExtra ? `+ ${it.qty} x` : `${it.qty} x`}
                    </span>
                    <span className="receipt-bold leading-tight">
                      {isExtra
                        ? it.name || it.productName || "Extra"
                        : it.size || "Standard"}
                      {seatBits.length > 0
                        ? ` (${seatBits.map((s) => `S${String(s).replace(/^S/i, "")}`).join(", ")})`
                        : ""}
                    </span>
                  </div>
                  {modifierLines.length > 0 && (
                    <div className="pl-5 mt-0.5 space-y-0.5">
                      {modifierLines.map((line, lineIdx) => (
                        <div
                          key={`${line.kind}-${lineIdx}`}
                          className={`text-[11px] font-semibold ${line.kind === "addon-choice-item" ||
                              line.kind === "choice-item" ||
                              line.kind === "custom-data-item"
                              ? Number(line.price) > 0
                                ? "pl-2 flex justify-between gap-2 not-italic"
                                : "pl-2"
                              : line.kind === "custom-extra"
                                ? "flex justify-between gap-2 not-italic"
                                : "italic"
                            }`}
                        >
                          <span>{line.text}</span>
                          {(line.kind === "custom-extra" ||
                            line.kind === "choice-item" ||
                            line.kind === "addon-choice-item") &&
                            Number(line.price) > 0 ? (
                            <span className="shrink-0">
                              +${Number(line.price).toFixed(2)}
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                  {linkedExtras.length > 0 && (
                    <div className="pl-5 mt-1 space-y-1">
                      <div className="text-[10px] receipt-bold uppercase tracking-wide">
                        Addons:
                      </div>
                      {linkedExtras.map((ex, exIdx) =>
                        renderBarSub(ex, true, ex.cartId || `${key}-lex-${exIdx}`),
                      )}
                    </div>
                  )}
                  {(it.notes || it.specialInstructions) && (
                    <div className="pl-5 mt-0.5 text-[10px] italic receipt-bold text-zinc-800">
                      Note: {it.notes || it.specialInstructions}
                    </div>
                  )}
                </div>
              );
            };
            return (
              <div key={entry.key || entryIdx} className="space-y-2">
                {entry.mainItems.map((it, mIdx) => (
                  <div
                    key={it.cartId || `m-${mIdx}`}
                    className={
                      mIdx > 0
                        ? "pt-2 border-t border-dashed border-black/30"
                        : ""
                    }
                  >
                    <div className="text-xs receipt-bold leading-tight">
                      {entry.displayCode ? `${entry.displayCode} ` : ""}
                      {entry.displayName}
                    </div>
                    <div className="pl-3 mt-1 border-l border-black/40">
                      {renderBarSub(it, false, `sub-${it.cartId || mIdx}`)}
                    </div>
                  </div>
                ))}
                {unlinkedExtras.length > 0 && (
                  <div className="pt-2 border-t border-dashed border-black/30">
                    <div className="text-xs receipt-bold leading-tight">
                      {entry.displayCode ? `${entry.displayCode} ` : ""}
                      {entry.displayName}
                    </div>
                    <div className="pl-3 mt-1 space-y-1.5 border-l border-black/40">
                      {unlinkedExtras.map((it, eIdx) =>
                        renderBarSub(it, true, it.cartId || `e-${eIdx}`),
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          }

          const item = entry.item;
          const modifierLines = getReceiptModifierLines(item, {
            includeDressingOptions: true,
            paidOnly: true,
          });
          const seatBits = [];
          if (item.seat != null && item.seat !== "") seatBits.push(item.seat);
          else if (item.seatNumber != null && item.seatNumber !== "") {
            seatBits.push(item.seatNumber);
          }
          if (Array.isArray(item.seats)) {
            item.seats.filter(Boolean).forEach((s) => seatBits.push(s));
          }
          const seatSuffix =
            seatBits.length > 0
              ? ` (${seatBits.map((s) => `S${String(s).replace(/^S/i, "")}`).join(", ")})`
              : "";
          const hasVariantSize = Boolean(item.size);

          return (
            <div key={entry.key || entryIdx}>
              {hasVariantSize ? (
                <>
                  <div className="text-xs receipt-bold leading-tight">
                    {item.productCode ? `${item.productCode} ` : ""}
                    {item.name || item.productName || "Item"}
                  </div>
                  <div className="pl-3 mt-1 border-l border-black/40">
                    <div className="flex items-start text-xs">
                      <span className="receipt-bold mr-1.5 whitespace-nowrap">
                        {item.qty} x
                      </span>
                      <span className="receipt-bold leading-tight">
                        {item.size}
                        {seatSuffix}
                      </span>
                    </div>
                    {item.course && (
                      <div className="pl-5 text-[10px] italic">
                        Course: {item.course}
                      </div>
                    )}
                    {modifierLines.length > 0 && (
                      <div className="pl-5 mt-0.5 space-y-0.5">
                        {modifierLines.map((line, lineIdx) => (
                          <div
                            key={`${line.kind}-${lineIdx}`}
                            className={`text-[11px] font-semibold ${line.kind === "addon-choice-item" ||
                                line.kind === "choice-item" ||
                                line.kind === "custom-data-item"
                                ? Number(line.price) > 0
                                  ? "pl-2 flex justify-between gap-2 not-italic"
                                  : "pl-2"
                                : line.kind === "custom-extra"
                                  ? "flex justify-between gap-2 not-italic"
                                  : "italic"
                              }`}
                          >
                            <span>{line.text}</span>
                            {(line.kind === "custom-extra" ||
                              line.kind === "choice-item" ||
                              line.kind === "addon-choice-item") &&
                              Number(line.price) > 0 ? (
                              <span className="shrink-0">
                                +${Number(line.price).toFixed(2)}
                              </span>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    )}
                    {(item.notes || item.specialInstructions) && (
                      <div className="pl-5 mt-0.5 text-[10px] italic receipt-bold text-zinc-800">
                        Note: {item.notes || item.specialInstructions}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-start text-xs">
                    <span className="receipt-bold mr-2 whitespace-nowrap">
                      {item.qty} x
                    </span>
                    <span className="receipt-bold leading-tight">
                      {item.productCode ? `${item.productCode} ` : ""}
                      {item.name || item.productName || "Item"}
                      {seatSuffix}
                    </span>
                  </div>
                  {item.course && (
                    <div className="pl-7 text-[10px] italic">
                      Course: {item.course}
                    </div>
                  )}
                  {modifierLines.length > 0 && (
                    <div className="pl-7 mt-0.5 space-y-0.5">
                      {modifierLines.map((line, lineIdx) => (
                        <div
                          key={`${line.kind}-${lineIdx}`}
                          className={`text-[11px] font-semibold ${line.kind === "addon-choice-item" ||
                              line.kind === "choice-item" ||
                              line.kind === "custom-data-item"
                              ? Number(line.price) > 0
                                ? "pl-2 flex justify-between gap-2 not-italic"
                                : "pl-2"
                              : line.kind === "custom-extra"
                                ? "flex justify-between gap-2 not-italic"
                                : "italic"
                            }`}
                        >
                          <span>{line.text}</span>
                          {(line.kind === "custom-extra" ||
                            line.kind === "choice-item" ||
                            line.kind === "addon-choice-item") &&
                            Number(line.price) > 0 ? (
                            <span className="shrink-0">
                              +${Number(line.price).toFixed(2)}
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  )}
                  {(item.notes || item.specialInstructions) && (
                    <div className="pl-7 mt-0.5 text-[10px] italic receipt-bold text-zinc-800">
                      Note: {item.notes || item.specialInstructions}
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="receipt-divider border-t-2 border-black border-solid mt-3 mb-1" />
      <div className="text-center text-[10px] mt-1 italic">
        *** BAR ***
      </div>
    </div>
  );
};

export default BarReceipt;
