import React from "react";
import "./print.css";
import { isOfferItem } from "@/utils/offerDetails";
import { formatReceiptDateTimeInRestaurantTz } from "@/lib/restaurantTime";
import {
  getReceiptModifierLines,
  getItemLineTotal,
  groupOrderItemsForDisplay,
} from "@/utils/productChoices";
import {
  shouldShowTable,
  joinTableNumbers,
  getOrderTypeLabel,
} from "@/utils/orderDisplay";
import {
  filterItemsBySeat,
  filterItemsBySeats,
  filterItemsBySplitRefs,
  proportionalOrderTotalsForItems,
  resolveSplitReceiptItemFilter,
  resolveSplitReceiptSeatFilter,
} from "@/lib/orders/seatHelpers";

const money = (n) => `$${(Number(n) || 0).toFixed(2)}`;

const Row = ({ label, value, bold = false, muted = false }) => (
  <div className="w-full flex justify-between gap-2">
    <span className={muted ? "text-zinc-500" : bold ? "receipt-bold" : ""}>
      {label}
    </span>
    <span className={bold ? "receipt-bold" : ""}>{value}</span>
  </div>
);

/**
 * Hardware-independent customer receipt template for 80mm thermal paper.
 * Used by PrintJob preview and (optionally) browser print fallback.
 */
const CustomerReceipt = ({
  order,
  restaurantDetails,
  taxBreakdown = [],
  serverName,
  guestCount,
  isReprint = false,
  jobMetadata = null,
  hidePaymentSection = false,
}) => {
  if (!order) return null;

  const meta = jobMetadata && typeof jobMetadata === "object" ? jobMetadata : {};
  const hidePayment =
    Boolean(hidePaymentSection) ||
    Boolean(meta.hidePaymentSection) ||
    Boolean(meta.isPrePaymentBill);
  const isSplitReceipt = Boolean(meta.isSplitReceipt);
  const splitName = meta.splitName ? String(meta.splitName) : "";
  const splitAmount = Number(meta.splitAmount) || 0;
  const splitMethod = String(meta.splitMethod || meta.paymentMethod || "").trim();

  const seatFilter = resolveSplitReceiptSeatFilter(meta, order);
  const itemFilter = resolveSplitReceiptItemFilter(meta, order);
  const allOrderItems = order.items || [];
  const items = itemFilter.filter
    ? filterItemsBySplitRefs(allOrderItems, itemFilter.itemRefs)
    : seatFilter.filter
      ? Array.isArray(seatFilter.seatNumbers) && seatFilter.seatNumbers.length > 1
        ? filterItemsBySeats(allOrderItems, seatFilter.seatNumbers)
        : filterItemsBySeat(allOrderItems, seatFilter.seatNumber)
      : allOrderItems;
  const seatScopedTotals =
    (itemFilter.filter || seatFilter.filter) &&
      isSplitReceipt &&
      !meta.totalsAlreadyScoped
      ? proportionalOrderTotalsForItems(order, items)
      : null;

  const {
    orderNumber,
    invoiceNumber,
    subTotal = 0,
    taxTotal = 0,
    discountTotal = 0,
    dayDiscountTotal = 0,
    discountCode,
    giftcardUsedAmount = 0,
    totalAmount = 0,
    tipAmount = 0,
    tipMethod,
    serviceChargeTotal = 0,
    serviceChargeName,
    paymentMethod,
    cashAmount,
    cardAmount,
    guestName,
    tableNo,
    createdAt,
  } = order;

  const resolvedSubTotal = seatScopedTotals?.subTotal ?? subTotal;
  const resolvedTaxTotal = seatScopedTotals?.taxTotal ?? taxTotal;
  const resolvedDiscountTotal = seatScopedTotals?.discountTotal ?? discountTotal;
  const resolvedServiceChargeTotal =
    seatScopedTotals?.serviceChargeTotal ?? serviceChargeTotal;
  const resolvedTotalAmount = isSplitReceipt
    ? Number(meta.splitAmount) || seatScopedTotals?.totalAmount || totalAmount
    : seatScopedTotals?.totalAmount ?? totalAmount;
  // Split slips: prefer the payer name saved on the print job (set at payment),
  // not the order-level party name (often table/seat default or last payer).
  const partyLabel = isSplitReceipt
    ? splitName ||
    String(meta.partyName || meta.guestName || "").trim() ||
    order.partyName ||
    guestName
    : order.partyName ||
    guestName ||
    String(meta.partyName || meta.guestName || "").trim() ||
    "";
  const tableLabel = joinTableNumbers([String(tableNo ?? "").split(".")[0]]);

  const restName = restaurantDetails?.name || "TASTY BITES";
  const restPhone = restaurantDetails?.phone || "519 235 0050";
  const hstNumber = restaurantDetails?.hstNumber || "740811146";
  const thankYou =
    restaurantDetails?.thankYouMessage || "Thank You! Please Come Again!";

  const resolvedTaxBreakdown = (() => {
    if (seatScopedTotals?.taxBreakdown?.length) {
      return seatScopedTotals.taxBreakdown;
    }
    const fromProp = Array.isArray(taxBreakdown) ? taxBreakdown : [];
    const fromOrder = Array.isArray(order.taxBreakdown)
      ? order.taxBreakdown
      : [];
    const lines = fromProp.length ? fromProp : fromOrder;
    return lines;
  })();

  const hstAmount = (() => {
    if (resolvedTaxBreakdown.length > 0) {
      return resolvedTaxBreakdown.reduce(
        (sum, t) => sum + Number(t.amount || 0),
        0,
      );
    }
    return Number(resolvedTaxTotal || 0);
  })();

  const resolvedGuests =
    guestCount != null && guestCount !== ""
      ? guestCount
      : order.guestCount != null && order.guestCount !== ""
        ? order.guestCount
        : null;

  const tip = Number(isSplitReceipt ? meta.tipAmount ?? 0 : tipAmount || 0);
  const discount = Number(resolvedDiscountTotal || 0);
  const serviceCharge = Number(resolvedServiceChargeTotal || 0);
  const orderTotal = Number(resolvedTotalAmount || 0);
  const grandTotal = orderTotal + tip;

  const discountPct = (() => {
    if (order.discountPercent != null && Number(order.discountPercent) > 0) {
      return Number(order.discountPercent);
    }
    const numSub = Number(resolvedSubTotal || 0);
    const numDisc = Number(discount || 0);
    if (numSub > 0 && numDisc > 0) {
      return Math.round((numDisc / numSub) * 1000) / 10;
    }
    return null;
  })();

  const discountLabel = (() => {
    if (discountPct != null && discountPct > 0) {
      return `Discount (${discountPct}%)`;
    }
    if (discount > 0) {
      return `Discount ($${discount.toFixed(2)})`;
    }
    return "Discount";
  })();

  const totalHstRate = (() => {
    const breakdownRatesSum = resolvedTaxBreakdown.reduce(
      (sum, t) => sum + (Number(t.rate) || 0),
      0,
    );
    if (breakdownRatesSum > 0) {
      return Math.round(breakdownRatesSum * 10) / 10;
    }
    const taxableBase = Math.max(
      0,
      Number(resolvedSubTotal || 0) - Number(discount || 0),
    );
    if (taxableBase > 0 && hstAmount > 0) {
      return Math.round((hstAmount / taxableBase) * 1000) / 10;
    }
    if (
      Number(resolvedSubTotal || 0) > 0 &&
      (hstAmount > 0 || Number(resolvedTaxTotal || 0) > 0)
    ) {
      return (
        Math.round(
          (Number(resolvedTaxTotal || hstAmount) / Number(resolvedSubTotal)) *
          1000,
        ) / 10
      );
    }
    return null;
  })();

  const hstLabel =
    totalHstRate != null && totalHstRate > 0
      ? `HST (${totalHstRate}%)`
      : "HST";

  const methodStr = String(
    isSplitReceipt
      ? splitMethod || meta.paymentMethod || ""
      : order.paymentMethod || paymentMethod || "",
  ).trim();
  const cash = isSplitReceipt
    ? Number(meta.cashAmount ?? 0)
    : Number(cashAmount || 0);
  const card = isSplitReceipt
    ? Number(meta.cardAmount ?? 0)
    : Number(cardAmount || 0);
  const giftUsed = isSplitReceipt
    ? 0
    : Number(
      order.giftcardUsedAmount ??
      order.giftCardUsedAmount ??
      order.giftCardUsed ??
      giftcardUsedAmount ??
      0,
    );
  const cardLabelMatch = methodStr.match(/Card\s*-\s*([^+/]+)/i);
  const cardLabel = cardLabelMatch
    ? `Card (${cardLabelMatch[1].trim()})`
    : "Card";

  const tipLabel = (() => {
    if (!(tip > 0)) return "Tip";
    const raw = String(
      (isSplitReceipt ? meta.tipMethod : null) || tipMethod || "",
    ).trim();
    if (/gift/i.test(raw)) return "Tip (Gift Card)";
    if (/cash/i.test(raw) && !/card/i.test(raw)) return "Tip (Cash)";
    if (/card/i.test(raw) && !/cash/i.test(raw)) return "Tip (Card)";
    if (/cash/i.test(raw) && /card/i.test(raw)) return "Tip";
    // Fallback from payment method when tipMethod missing on older orders
    if (/gift\s*card/i.test(methodStr) && !/cash|card\s*-/i.test(methodStr)) {
      return "Tip (Gift Card)";
    }
    if (/cash/i.test(methodStr) && !/card/i.test(methodStr)) return "Tip (Cash)";
    if (/card/i.test(methodStr) && !/cash/i.test(methodStr)) return "Tip (Card)";
    if (/card/i.test(methodStr)) return "Tip (Card)";
    if (/cash/i.test(methodStr)) return "Tip (Cash)";
    return "Tip";
  })();

  const hasPaymentSplit =
    giftUsed > 0 || cash > 0 || card > 0 || Boolean(methodStr);

  const normalizeSeat = (item) => {
    if (item?.seatNumber != null && item.seatNumber !== "") {
      const n = Number(item.seatNumber);
      return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
    }
    if (
      item?.seat != null &&
      item.seat !== "" &&
      !/^table$/i.test(String(item.seat))
    ) {
      const n = Number(item.seat);
      return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
    }
    return null;
  };

  const showSeatHeaders =
    !seatFilter.filter &&
    !itemFilter.filter &&
    items.some((it) => normalizeSeat(it) != null);
  const seatGroups = (() => {
    const map = new Map();
    for (const item of items) {
      const seat = normalizeSeat(item);
      const key = seat == null ? "table" : String(seat);
      if (!map.has(key)) {
        map.set(key, {
          seat,
          label: seat == null ? "Table" : `Seat ${seat}`,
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

  const renderReceiptModifierLines = (modifierLines, indentClass = "pl-3") =>
    modifierLines.length > 0 ? (
      <div className={`${indentClass} mt-0.5 space-y-0.5 text-[9px] text-zinc-600`}>
        {modifierLines.map((line, lineIdx) => (
          <div
            key={`${line.kind}-${lineIdx}`}
            className={
              line.kind === "addon-choice-item" ||
                line.kind === "choice-item" ||
                line.kind === "custom-data-item" ||
                line.kind === "dressing-sub-option"
                ? Number(line.price) > 0
                  ? "pl-2 font-semibold flex justify-between gap-2"
                  : "pl-2 font-semibold"
                : line.kind === "custom-extra" ||
                    (line.kind === "dressing-option" && Number(line.price) > 0)
                  ? "flex justify-between gap-2"
                  : ""
            }
          >
            <span>{line.text}</span>
            {(line.kind === "custom-extra" ||
              line.kind === "choice-item" ||
              line.kind === "addon-choice-item" ||
              line.kind === "dressing-option") &&
              Number(line.price) > 0 ? (
              <span className="shrink-0">
                +${Number(line.price).toFixed(2)}
              </span>
            ) : null}
          </div>
        ))}
      </div>
    ) : null;

  const renderReceiptGroup = (entry, idx) => {
    const groupTotal = [...entry.mainItems, ...entry.extraItems].reduce(
      (sum, it) => sum + getItemLineTotal(it),
      0,
    );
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
      <div key={entry.key || idx} className="mb-2.5 space-y-1.5 text-[11px]">
        <div className="flex justify-between items-start gap-2 receipt-bold">
          <div className="flex-1 pr-1">
            {entry.displayCode ? `${entry.displayCode} ` : ""}
            {entry.displayName}
          </div>
          <span className="shrink-0 tabular-nums">
            ${groupTotal.toFixed(2)}
          </span>
        </div>
        <div className="pl-2 space-y-1.5 border-l border-zinc-400">
          {entry.mainItems.map((it, mIdx) => {
            const modifierLines = getReceiptModifierLines(it, {
              includeGroupNames: false,
              includeDressingOptions: true,
              paidOnly: true,
            });
            const linkedExtras = it.groupSectionId
              ? extrasBySection.get(it.groupSectionId) || []
              : [];
            const sectionTotal =
              getItemLineTotal(it) +
              linkedExtras.reduce((sum, ex) => sum + getItemLineTotal(ex), 0);
            return (
              <div
                key={it.cartId || `m-${mIdx}`}
                className={mIdx > 0 ? "pt-1 border-t border-dashed border-zinc-300" : ""}
              >
                <div className="flex justify-between items-start gap-2 text-[10px] font-semibold">
                  <div className="flex-1 pr-1">
                    {it.qty > 1 ? `${it.qty} × ` : "1 × "}
                    {it.size || "Standard"}
                  </div>
                  <span className="shrink-0 tabular-nums">
                    ${sectionTotal.toFixed(2)}
                  </span>
                </div>
                <div className="text-[10px]">
                  {renderReceiptModifierLines(modifierLines, "pl-2")}
                  {linkedExtras.length > 0 && (
                    <div className="pl-2 mt-0.5 space-y-0.5">
                      {linkedExtras.map((ex, exIdx) => (
                        <div
                          key={ex.cartId || `lex-${exIdx}`}
                          className="flex justify-between gap-2 text-[9.5px]"
                        >
                          <span>
                            + {Number(ex.qty) > 1 ? `${ex.qty} × ` : ""}
                            {ex.name || ex.productName || "Extra"}
                          </span>
                          <span className="shrink-0 tabular-nums">
                            +${getItemLineTotal(ex).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {it.notes ? (
                    <div className="pl-2 mt-0.5 text-[9px] italic text-zinc-700">
                      Note: {it.notes}
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
        {unlinkedExtras.length > 0 && (
          <div className="pl-2.5 space-y-1 border-l border-zinc-300">
            {unlinkedExtras.map((it, eIdx) => {
              const modifierLines = getReceiptModifierLines(it, {
                includeGroupNames: false,
                includeDressingOptions: true,
                paidOnly: true,
              });
              return (
                <div key={it.cartId || `e-${eIdx}`} className="text-[10px]">
                  <div className="flex justify-between items-start gap-2">
                    <div className="flex-1 pr-1">
                      + {it.qty > 1 ? `${it.qty} × ` : ""}
                      {it.name}
                    </div>
                    <span className="shrink-0 text-[9px] text-zinc-600 tabular-nums">
                      ${getItemLineTotal(it).toFixed(2)}
                    </span>
                  </div>
                  {renderReceiptModifierLines(modifierLines, "pl-2")}
                  {it.notes ? (
                    <div className="pl-2 mt-0.5 text-[9px] italic text-zinc-700">
                      Note: {it.notes}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderReceiptItem = (item, idx) => {
    const modifierLines = getReceiptModifierLines(item, {
      includeGroupNames: false,
      includeDressingOptions: true,
      paidOnly: true,
    });
    const hasVariantSize = Boolean(item.size) && !isOfferItem(item);
    return (
      <div key={idx} className="mb-2 text-[11px]">
        {hasVariantSize ? (
          <>
            <div className="flex justify-between items-start gap-2 receipt-bold">
              <div className="flex-1 pr-1">
                {item.productCode ? `${item.productCode} ` : ""}
                {item.name}
              </div>
              <span className="shrink-0 tabular-nums">
                ${getItemLineTotal(item).toFixed(2)}
              </span>
            </div>
            <div className="pl-2 mt-0.5 border-l border-zinc-400">
              <div className="text-[10px] font-semibold">
                {item.qty > 1 ? `${item.qty} × ` : "1 × "}
                {item.size}
              </div>
              {renderReceiptModifierLines(modifierLines, "pl-2")}
              {item.notes ? (
                <div className="pl-2 mt-0.5 text-[9px] italic text-zinc-700">
                  Note: {item.notes}
                </div>
              ) : null}
            </div>
          </>
        ) : (
          <>
            <div className="flex justify-between items-start gap-2">
              <div className="flex-1 pr-1">
                {item.qty > 1 ? `${item.qty} × ` : ""}
                {item.productCode ? `${item.productCode} ` : ""}
                {item.name}
              </div>
              <span className="shrink-0">
                ${getItemLineTotal(item).toFixed(2)}
              </span>
            </div>
            {renderReceiptModifierLines(modifierLines, "pl-3")}
            {item.notes ? (
              <div className="pl-3 mt-0.5 text-[9px] italic text-zinc-700">
                Note: {item.notes}
              </div>
            ) : null}
          </>
        )}
      </div>
    );
  };

  return (
    <div
      className="thermal-receipt receipt-font text-xs p-3 bg-white"
      style={{ width: "var(--print-width, 80mm)" }}
    >
      <div className="text-center mb-3">
        <h1 className="text-base receipt-bold mb-1 uppercase tracking-wide">
          {restName}
        </h1>
        {isReprint && (
          <div className="text-xs receipt-bold tracking-wider text-center mb-1">
            *** REPRINT ***
          </div>
        )}
        <div className="text-[9px] mt-0.5">{restPhone}</div>
        <div className="mt-2 text-[10px]">
          {formatReceiptDateTimeInRestaurantTz(createdAt || new Date())}
        </div>
      </div>

      <div className="receipt-divider" />

      <div className="mb-3 space-y-1 text-[10px]">
        <div>
          <span className="text-zinc-500">Invoice No:</span>{" "}
          <span className="receipt-bold">{invoiceNumber || "—"}</span>
        </div>
        {!isSplitReceipt && (
          <div>
            <span className="text-zinc-500">Order type:</span>{" "}
            <span className="receipt-bold">{getOrderTypeLabel(order)}</span>
          </div>
        )}
        <div className="flex justify-between gap-2">
          <span>
            <span className="text-zinc-500">Server:</span>{" "}
            <span className="receipt-bold">{serverName || "Server"}</span>
          </span>
          {resolvedGuests != null && (
            <span>
              <span className="text-zinc-500">Guests:</span>{" "}
              <span className="receipt-bold">{resolvedGuests}</span>
            </span>
          )}
        </div>
        <div className="flex justify-between gap-2">
          {shouldShowTable(order) && tableLabel && (
            <span>
              <span className="text-zinc-500">Table:</span>{" "}
              <span className="receipt-bold">{tableLabel}</span>
            </span>
          )}
        </div>
        {partyLabel && (
          <div>
            <span className="text-zinc-500">Party:</span>{" "}
            <span className="receipt-bold">{partyLabel}</span>
          </div>
        )}
        <div>
          <span className="text-zinc-500">HST:</span>{" "}
          <span className="receipt-bold">{hstNumber}</span>
        </div>
      </div>

      <div className="receipt-divider" />

      <div className="mb-3">
        <div className="flex justify-between receipt-bold mb-2 text-[10px]">
          <span>ITEM</span>
          <span>AMOUNT</span>
        </div>
        {seatGroups.map((group, gIdx) => {
          const regularItems = group.items.filter((item) => !isOfferItem(item));
          const offerItems = group.items.filter((item) => isOfferItem(item));
          return (
            <div key={group.label || gIdx} className={gIdx > 0 ? "mt-3" : ""}>
              {showSeatHeaders ? (
                <div className="mb-2">
                  {gIdx > 0 && <div className="receipt-seat-rule" />}
                  <div className="receipt-seat-label" style={{ fontSize: 11 }}>
                    {group.label}:
                  </div>
                </div>
              ) : null}
              {groupOrderItemsForDisplay(regularItems, {
                includeSeatInKey: false,
              }).map((entry, idx) =>
                entry.type === "group"
                  ? renderReceiptGroup(entry, `${group.label}-rg-${idx}`)
                  : renderReceiptItem(entry.item, `${group.label}-r-${idx}`),
              )}
              {offerItems.length > 0 ? (
                <div className={regularItems.length > 0 ? "mt-2" : ""}>
                  {regularItems.length > 0 && (
                    <div className="receipt-divider mb-2" />
                  )}
                  <div className="receipt-category-title">
                    Offers
                  </div>
                  {offerItems.map((item, idx) =>
                    renderReceiptItem(item, `${group.label}-o-${idx}`),
                  )}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="receipt-divider" />

      {/* Totals */}
      <div className="mb-2 space-y-1 text-[11px]">
        <Row label="Subtotal" value={money(resolvedSubTotal)} muted />
        {Number(dayDiscountTotal || 0) > 0 && (
          <Row
            label="Day Discount Saved"
            value={`-${money(Number(dayDiscountTotal)).slice(1)}`}
            muted
          />
        )}
        {discount > 0 && (
          <>
            <Row
              label={discountLabel}
              value={`-${money(discount).slice(1)}`}
              muted
            />
            <Row
              label="Net Amount"
              value={money(
                Math.max(0, Number(resolvedSubTotal || 0) - discount),
              )}
              muted
            />
          </>
        )}
        {(hstAmount > 0 || (discount > 0 && totalHstRate > 0)) && (
          <Row label={hstLabel} value={money(hstAmount)} muted />
        )}
        {serviceCharge > 0 && (
          <Row
            label={serviceChargeName || "Server Charge"}
            value={money(serviceCharge)}
            muted
          />
        )}
        {tip > 0 && (
          <>
            <Row label="Order Total" value={money(orderTotal)} muted />
            <Row label={tipLabel} value={money(tip)} muted />
          </>
        )}
      </div>

      <div className="receipt-divider border-t border-black my-1" />
      <div className="mb-2 text-[12px]">
        <Row label="TOTAL" value={money(grandTotal)} bold />
      </div>

      {!hidePayment && isSplitReceipt ? (
        <>
          <div className="receipt-divider border-t border-black border-dashed my-1.5" />
          <div className="mb-2 space-y-1 text-[11px]">
            {/* Prefer explicit tender amounts — method strings like "Card + Cash"
                must not force a Cash label when cashAmount was stripped. */}
            {(() => {
              const splitCardBreakdown = Array.isArray(meta.cardBreakdown)
                ? meta.cardBreakdown.filter((c) => Number(c?.amount) > 0)
                : [];
              const renderCardRows = () =>
                splitCardBreakdown.length >= 2 ? (
                  splitCardBreakdown.map((c, idx) => {
                    const typeLabel = String(c?.cardType || "").trim();
                    const label = typeLabel ? `Card (${typeLabel})` : "Card";
                    return (
                      <Row
                        key={`split-card-${idx}-${typeLabel}`}
                        label={label}
                        value={money(Number(c.amount) || 0)}
                        bold
                      />
                    );
                  })
                ) : card > 0 ? (
                  <Row label={cardLabel} value={money(card)} bold />
                ) : null;

              if (cash > 0 && (card > 0 || splitCardBreakdown.length >= 2)) {
                return (
                  <>
                    <Row label="Cash" value={money(cash)} bold />
                    {renderCardRows()}
                  </>
                );
              }
              if (cash > 0) {
                return <Row label="Cash" value={money(cash)} bold />;
              }
              if (card > 0 || splitCardBreakdown.length >= 2) {
                return renderCardRows();
              }
              return (
                <Row
                  label={
                    /cash/i.test(splitMethod) && !/card/i.test(splitMethod)
                      ? "Cash"
                      : cardLabelMatch
                        ? cardLabel
                        : /card/i.test(splitMethod)
                          ? "Card"
                          : /cash/i.test(splitMethod)
                            ? "Cash"
                            : splitMethod || "Paid"
                  }
                  value={money(splitAmount || cash || card)}
                  bold
                />
              );
            })()}
          </div>
        </>
      ) : !hidePayment && hasPaymentSplit ? (
        <>
          <div className="receipt-divider border-t border-black border-dashed my-1.5" />
          <div className="mb-2 space-y-1 text-[11px]">
            <div className="receipt-bold uppercase text-[10px] mb-1">
              Payment Method
            </div>
            {giftUsed > 0 && (
              <Row label="Gift Card" value={money(giftUsed)} />
            )}
            {cash > 0 && <Row label="Cash" value={money(cash)} />}
            {(() => {
              const cardSplits = (
                Array.isArray(order.paymentSplits) ? order.paymentSplits : []
              ).filter((s) => Number(s?.cardAmount) > 0);
              if (cardSplits.length >= 2) {
                return cardSplits.map((s, idx) => {
                  const typeLabel =
                    String(s.cardType || "").trim() ||
                    String(s.method || "").match(/Card\s*-\s*([^+/]+)/i)?.[1]?.trim() ||
                    "";
                  const label = typeLabel ? `Card (${typeLabel})` : "Card";
                  return (
                    <Row
                      key={`card-split-${idx}-${typeLabel}`}
                      label={label}
                      value={money(Number(s.cardAmount) || 0)}
                    />
                  );
                });
              }
              return card > 0 ? <Row label={cardLabel} value={money(card)} /> : null;
            })()}
            {giftUsed <= 0 && cash <= 0 && card <= 0 && methodStr && (
              <Row
                label={
                  methodStr.includes('+')
                    ? methodStr
                    : /gift/i.test(methodStr)
                      ? "Gift Card"
                      : /cash/i.test(methodStr)
                        ? "Cash"
                        : /card/i.test(methodStr)
                          ? cardLabel
                          : methodStr
                }
                value={money(grandTotal > 0 ? grandTotal : orderTotal)}
              />
            )}
          </div>
        </>
      ) : null}

      <div className="receipt-divider" />
      <div className="text-center text-[10px] space-y-1 pb-6">
        <div className="receipt-bold">{thankYou}</div>
      </div>
    </div>
  );
};

export default CustomerReceipt;
