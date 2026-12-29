import React from "react";
import "./print.css";
import { isOfferItem } from "@/utils/offerDetails";
import {
  getReceiptModifierLines,
  groupOrderItemsForDisplay,
} from "@/utils/productChoices";
import {
  isDirectSaleOrder,
  joinTableNumbers,
  getOrderTypeLabel,
} from "@/utils/orderDisplay";
import { formatReceiptDateTimeInRestaurantTz } from "@/lib/restaurantTime";

/**
 * Hardware-independent Kitchen Order Ticket for 80mm thermal paper.
 * Intentionally omits prices, tax, and payment info.
 */
const KitchenOrderTicket = ({
  order,
  kotItems = [],
  restaurantName,
  serverName,
  guestCount,
  specialNote,
  isReprint = false,
  jobMetadata = null,
}) => {
  const items = kotItems && kotItems.length > 0 ? kotItems : (order?.items || []);
  if (!order || !items.length) {
    return (
      <div
        className="thermal-receipt receipt-font p-6 bg-white text-black text-center"
        style={{ width: "var(--print-width, 80mm)" }}
      >
        <div className="text-[11px] receipt-bold uppercase mb-1">
          {restaurantName || order?.restaurantName || "TASTY BITES"}
        </div>
        <h1 className="text-sm receipt-bold underline mb-2 uppercase">KOT</h1>
        <p className="text-xs text-zinc-500 font-medium">No items found for this KOT ticket.</p>
      </div>
    );
  }

  const { orderNumber, tableNo, guestName, partyName, createdAt } = order;
  const floorName = order.floorName || order.floor?.name || "";
  const formatKotTableOnly = (rawTableNo, rawFloorName) => {
    let cleaned = String(rawTableNo ?? "").trim();
    if (!cleaned) return "";
    if (rawFloorName) {
      const escaped = String(rawFloorName)
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (escaped) {
        cleaned = cleaned.replace(
          new RegExp(`\\s*[.·]\\s*${escaped}`, "gi"),
          "",
        );
      }
    }
    const nums = joinTableNumbers([cleaned.split(".")[0]]);
    return nums ? `Table ${nums}` : "";
  };
  const formatKotPartyOnly = (rawParty, rawFloorName) => {
    let text = String(rawParty ?? "").trim();
    if (!text) return "";
    if (rawFloorName) {
      const escaped = String(rawFloorName)
        .trim()
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (escaped) {
        text = text.replace(new RegExp(`\\s*[.·]\\s*${escaped}`, "gi"), "");
      }
    }
    text = text.replace(
      /(^|\b)(Table\s+[0-9A-Za-z,\s-]+?)\s*\.\s*(?!\d+\s*guests?\b)[^.·]+/gi,
      "$1$2",
    );
    return text.replace(/\s{2,}/g, " ").trim();
  };
  const tableLabel = formatKotTableOnly(tableNo, floorName);
  const note = specialNote || order.specialNote;
  const orderTypeLabel = getOrderTypeLabel(order);
  const rawPartyLabel =
    partyName || guestName || (isDirectSaleOrder(order) ? orderTypeLabel : "");
  const partyLabel = formatKotPartyOnly(rawPartyLabel, floorName);
  const directSale = isDirectSaleOrder(order);
  const brand = restaurantName || "TASTY BITES";
  const resolvedGuestCount =
    guestCount != null && guestCount !== ""
      ? guestCount
      : order.guestCount != null && order.guestCount !== ""
        ? order.guestCount
        : null;

  const normalizeSeat = (item) => {
    if (item?.seatNumber != null && item.seatNumber !== "") {
      const n = Number(item.seatNumber);
      return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
    }
    if (item?.seat != null && item.seat !== "" && !/^table$/i.test(String(item.seat))) {
      const n = Number(item.seat);
      return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
    }
    return null;
  };

  const renderModifierLines = (modifierLines, indentClass = "pl-6") =>
    modifierLines.length > 0 ? (
      <div className={`${indentClass} mt-1.5 space-y-1.5`}>
        {modifierLines.map((line, lineIdx) => (
          <div
            key={`${line.kind}-${lineIdx}`}
            className={`text-[13px] leading-snug font-semibold ${line.kind === "choice-sub-option"
                ? "pl-5 text-[12px] font-medium"
                : line.kind === "addon-choice-item" ||
                  line.kind === "choice-item" ||
                  line.kind === "custom-data-item" ||
                  line.kind === "dressing-sub-option"
                  ? "pl-2.5"
                  : line.kind === "custom-extra"
                    ? "not-italic flex justify-between gap-2"
                    : "italic"
              }`}
          >
            {/* KOT: modifiers name-only; custom extras also show price */}
            <span>{line.text}</span>
            {line.kind === "custom-extra" && Number(line.price) > 0 ? (
              <span className="shrink-0 tabular-nums">
                +${Number(line.price).toFixed(2)}
              </span>
            ) : null}
          </div>
        ))}
      </div>
    ) : null;

  const showSeatHeaders = items.some((it) => normalizeSeat(it) != null);
  const seatGroups = (() => {
    const map = new Map();
    for (const item of items) {
      const seat = normalizeSeat(item);
      const key = seat == null ? "table" : String(seat);
      if (!map.has(key)) {
        map.set(key, {
          seat,
          label: seat == null ? "TABLE" : `SEAT ${seat}`,
          items: [],
        });
      }
      map.get(key).items.push(item);
    }
    const numbered = [...map.values()]
      .filter((g) => g.seat != null)
      .sort((a, b) => a.seat - b.seat);
    const table = map.get("table");
    return table ? [...numbered, table] : numbered;
  })();

  return (
    <div
      className="thermal-receipt receipt-font kot-ticket p-3.5 bg-white text-black"
      style={{ width: "var(--print-width, 80mm)" }}
    >
      <div className="text-center mb-3.5">
        <div className="text-xs receipt-bold uppercase mb-1">
          {brand}
        </div>
        <h1 className="text-lg receipt-bold underline mb-1.5 uppercase">
          {Boolean(
            jobMetadata?.isWaiveKot ||
              String(order?.status || "").toUpperCase() === "WAIVED",
          )
            ? "WAIVED KOT"
            : Boolean(jobMetadata?.isOnlineOrderAlert)
              ? "ONLINE ORDER"
              : "KOT"}
        </h1>
        {Boolean(jobMetadata?.isWaiveKot || String(order?.status || "").toUpperCase() === "WAIVED") && (
          <div className="my-2 rounded border-2 border-black px-2 py-1.5 text-center">
            {order?.orderNumber || jobMetadata?.orderNumber ? (
              <div className="text-xs receipt-bold tracking-wider">
                ORDER #{order?.orderNumber || jobMetadata?.orderNumber}
              </div>
            ) : null}
            <div className="text-base receipt-bold uppercase tracking-widest">
              *** WAIVED OFF ***
            </div>
          </div>
        )}
        {Boolean(jobMetadata?.isOnlineOrderAlert) &&
          (order?.orderNumber || jobMetadata?.orderNumber) && (
            <div className="text-xs receipt-bold tracking-wider mb-1">
              ORDER #{order?.orderNumber || jobMetadata?.orderNumber}
            </div>
          )}
        {isReprint && (
          <div className="text-xs receipt-bold tracking-wider text-center mb-1.5">
            *** REPRINT ***
          </div>
        )}

        {!jobMetadata?.isOnlineOrderAlert && (
          <>
            <div className="text-base receipt-bold mb-1">
              {directSale
                ? partyLabel || orderTypeLabel
                : tableLabel
                  ? `${tableLabel}`
                  : orderTypeLabel}
            </div>
            <div className="text-xs receipt-bold uppercase tracking-wide">
              {orderTypeLabel}
            </div>
          </>
        )}
      </div>

      <div className="receipt-divider border-t-2 border-black border-solid my-2.5" />

      <div className="text-left text-[13px] leading-snug space-y-1.5 mb-3.5">
        <div>
          <span className="receipt-bold">Sent:</span>{" "}
          {formatReceiptDateTimeInRestaurantTz(createdAt || new Date())}
        </div>
        {serverName && (
          <div>
            <span className="receipt-bold">Server:</span> {serverName}
          </div>
        )}
        {resolvedGuestCount != null && (
          <div>
            <span className="receipt-bold">Guests:</span> {resolvedGuestCount}
          </div>
        )}
        {partyLabel && (
          <div>
            <span className="receipt-bold">Party:</span> {partyLabel}
          </div>
        )}
        {Boolean(jobMetadata?.isOnlineOrderAlert) &&
          (jobMetadata?.contactNumber || order?.contactNumber) && (
            <div>
              <span className="receipt-bold">Phone:</span>{" "}
              {jobMetadata?.contactNumber || order?.contactNumber}
            </div>
          )}
        {Boolean(jobMetadata?.isOnlineOrderAlert) && jobMetadata?.pickupLabel && (
          <div>
            <span className="receipt-bold">Pickup:</span>{" "}
            {jobMetadata.pickupLabel}
          </div>
        )}
      </div>

      <div className="receipt-divider border-t border-black border-dashed my-2.5" />

      <div className="text-base">
        {seatGroups.map((seatGroup, seatIdx) => (
          <div key={seatGroup.label || seatIdx} className={seatIdx > 0 ? "mt-4" : ""}>
            {showSeatHeaders ? (
              <div className="mb-2.5">
                {seatIdx > 0 && <div className="receipt-seat-rule" />}
                <div className="receipt-seat-label">
                  {seatGroup.label}:
                </div>
              </div>
            ) : null}
            <div className="space-y-4 mt-2 mb-4">
              {groupOrderItemsForDisplay(seatGroup.items, {
                includeSeatInKey: false,
              }).map((entry, entryIdx) => {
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
                  return (
                    <div key={entry.key || entryIdx} className="space-y-3">
                      {entry.mainItems.map((it, mIdx) => {
                        const modifierLines = getReceiptModifierLines(it, {
                          includeSubOptions: true,
                          includeDressingOptions: true,
                        });
                        const linkedExtras = it.groupSectionId
                          ? extrasBySection.get(it.groupSectionId) || []
                          : [];
                        return (
                          <div
                            key={it.cartId || `m-${mIdx}`}
                            className={`space-y-1.5 ${
                              mIdx > 0
                                ? "pt-2.5 border-t border-dashed border-black/40"
                                : ""
                            }`}
                          >
                            <div className="leading-snug receipt-bold text-[15px]">
                              {entry.displayCode ? `${entry.displayCode} ` : ""}
                              {entry.displayName}
                            </div>
                            <div className="pl-2 border-l-2 border-black/40">
                              <div className="flex items-start leading-snug">
                                <span className="receipt-bold mr-1.5 text-[14px] whitespace-nowrap">
                                  {it.qty} ×
                                </span>
                                <span className="receipt-bold text-[14px] leading-snug">
                                  {it.size || "Standard"}
                                </span>
                              </div>
                              {it.course && (
                                <div className="pl-5 mt-0.5 text-xs italic">
                                  Course: {it.course}
                                </div>
                              )}
                              {renderModifierLines(modifierLines, "pl-5")}
                              {linkedExtras.length > 0 && (
                                <div className="pl-5 mt-1.5 space-y-1">
                                  <div className="text-[11px] receipt-bold uppercase tracking-wide">
                                    Addons:
                                  </div>
                                  {linkedExtras.map((ex, exIdx) => {
                                    const exModLines = getReceiptModifierLines(ex, {
                                      includeSubOptions: true,
                                      includeDressingOptions: true,
                                    });
                                    return (
                                      <div key={ex.cartId || `lex-${exIdx}`}>
                                        <div className="flex items-start text-[13px] font-semibold leading-snug">
                                          <span className="mr-1.5 whitespace-nowrap">
                                            + {ex.qty} ×
                                          </span>
                                          <span>{ex.name || ex.productName || "Extra"}</span>
                                        </div>
                                        {renderModifierLines(exModLines, "pl-4")}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              {(it.notes || it.specialInstructions) && (
                                <div className="pl-5 mt-1 text-[13px] leading-snug italic receipt-bold text-zinc-900 whitespace-pre-line">
                                  {it.notes || it.specialInstructions}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {unlinkedExtras.length > 0 && (
                        <div className="space-y-1.5 pt-2 border-t border-dashed border-black/40">
                          <div className="leading-snug receipt-bold text-[15px]">
                            {entry.displayCode ? `${entry.displayCode} ` : ""}
                            {entry.displayName}
                          </div>
                          <div className="pl-2 space-y-2 border-l-2 border-black/40">
                            {unlinkedExtras.map((it, eIdx) => {
                              const modifierLines = getReceiptModifierLines(it, {
                                includeSubOptions: true,
                                includeDressingOptions: true,
                              });
                              return (
                                <div key={it.cartId || `e-${eIdx}`}>
                                  <div className="flex items-start leading-snug">
                                    <span className="receipt-bold mr-1.5 text-[14px] whitespace-nowrap">
                                      + {it.qty} ×
                                    </span>
                                    <span className="receipt-bold text-[14px] leading-snug">
                                      {it.name || it.productName || "Extra"}
                                    </span>
                                  </div>
                                  {renderModifierLines(modifierLines, "pl-5")}
                                  {(it.notes || it.specialInstructions) && (
                                    <div className="pl-5 mt-1 text-[13px] leading-snug italic receipt-bold text-zinc-900 whitespace-pre-line">
                                      {it.notes || it.specialInstructions}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                }

                const item = entry.item;
                const modifierLines = getReceiptModifierLines(item, {
                  includeSubOptions: true,
                  includeDressingOptions: true,
                });
                const hasVariantSize = Boolean(item.size) && !isOfferItem(item);

                return (
                  <div key={entry.key || entryIdx} className={hasVariantSize ? "space-y-1.5" : ""}>
                    {hasVariantSize ? (
                      <>
                        <div className="leading-snug receipt-bold text-[15px]">
                          {item.productCode ? `${item.productCode} ` : ""}
                          {item.name || item.productName || "Item"}
                        </div>
                        <div className="pl-2 border-l-2 border-black/40">
                          <div className="flex items-start leading-snug">
                            <span className="receipt-bold mr-1.5 text-[14px] whitespace-nowrap">
                              {item.qty} ×
                            </span>
                            <span className="receipt-bold text-[14px] leading-snug">
                              {item.size}
                            </span>
                          </div>
                          {item.course && (
                            <div className="pl-5 mt-0.5 text-xs italic">
                              Course: {item.course}
                            </div>
                          )}
                          {renderModifierLines(modifierLines, "pl-5")}
                          {(item.notes || item.specialInstructions) && (
                            <div className="pl-5 mt-1 text-[13px] leading-snug italic receipt-bold text-zinc-900 whitespace-pre-line">
                              {item.notes || item.specialInstructions}
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start leading-snug">
                          <span className="receipt-bold mr-2 text-[15px] whitespace-nowrap">
                            {item.qty} ×
                          </span>
                          <span className="receipt-bold text-[15px] leading-snug">
                            {item.productCode ? `${item.productCode} ` : ""}
                            {item.name || item.productName || "Item"}
                          </span>
                        </div>
                        {item.course && (
                          <div className="pl-6 mt-1 text-xs italic">
                            Course: {item.course}
                          </div>
                        )}
                        {renderModifierLines(modifierLines, "pl-6")}
                        {(item.notes || item.specialInstructions) && (
                          <div className="pl-6 mt-1.5 text-[13px] leading-snug italic receipt-bold text-zinc-900 whitespace-pre-line">
                            {item.notes || item.specialInstructions}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="h-8" aria-hidden="true" />

      {note && (
        <>
          <div className="receipt-divider border-t border-black border-dashed my-3" />
          <div className="p-2.5 border-2 border-black border-dashed rounded text-sm bg-zinc-50">
            <div className="receipt-bold uppercase text-xs tracking-wider mb-1">
              SPECIAL INSTRUCTIONS / NOTES:
            </div>
            <div className="receipt-bold text-sm leading-snug">{note}</div>
          </div>
        </>
      )}

      <div className="receipt-divider border-t-2 border-black border-solid mt-4 mb-1.5" />
      <div className="text-center text-xs mt-1.5 italic">
        ***{" "}
        {(() => {
          const isOnlineSource =
            Boolean(jobMetadata?.isOnlineOrderAlert) ||
            String(order?.source || "").toUpperCase() === "ONLINE";
          const isBarKot =
            String(jobMetadata?.printType || "").toUpperCase() === "BAR_RECEIPT" ||
            String(order?.orderType || "").toUpperCase() === "BAR";
          if (isBarKot) return "Bar";
          if (tableLabel) return tableLabel;
          if (isOnlineSource) return "Online";
          if (String(orderTypeLabel || "").toUpperCase().includes("TAKE")) {
            return "Takeaway";
          }
          return orderTypeLabel || "KOT";
        })()}{" "}
        ***
      </div>
    </div>
  );
};

export default KitchenOrderTicket;
