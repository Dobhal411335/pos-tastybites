import React from "react";
import "./print.css";
import { formatReceiptDateTimeInRestaurantTz } from "@/lib/restaurantTime";

const money = (n) => `$${(Number(n) || 0).toFixed(2)}`;

const Row = ({ label, value, bold = false, muted = false }) => (
  <div className="w-full flex justify-between gap-2">
    <span className={muted ? "text-zinc-500" : bold ? "receipt-bold" : ""}>
      {label}
    </span>
    <span className={`text-right ${bold ? "receipt-bold" : ""}`}>{value}</span>
  </div>
);

const formatShortDate = (val) => {
  if (!val) return "";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

/**
 * Hardware-independent Gift Card issue confirmation receipt for 80mm thermal paper.
 * Mirrors buildGiftCardReceiptTicket() in @/lib/printing/escpos.
 * Intentionally omits the gift card code.
 */
const GiftCardReceipt = ({
  giftcard,
  restaurantDetails = null,
  issuedBy = "",
  isReprint = false,
  printedAt = null,
}) => {
  if (!giftcard) return null;

  const restName = restaurantDetails?.name || giftcard.restaurantName || "TASTY BITES";
  const restPhone = restaurantDetails?.phone || "";
  const restAddress = restaurantDetails?.address || "";

  const cardName = giftcard.cardName || giftcard.name || "Gift Card";
  const amount = Number(giftcard.value ?? giftcard.amount ?? 0);
  const paymentMethod = String(giftcard.paymentMethod || "").trim();
  const cardType = String(giftcard.cardType || "").trim();
  const paymentLabel =
    paymentMethod === "Card"
      ? cardType
        ? `Card (${cardType})`
        : "Card"
      : paymentMethod || "—";

  const recipientName = String(giftcard.recipientName || "").trim();
  const recipientPhone = String(giftcard.recipientPhone || "").trim();
  const recipientEmail = String(giftcard.recipientEmail || "").trim();
  const status = String(giftcard.status || "Active").trim();

  const issueDateText =
    giftcard.issueDateFormatted ||
    formatShortDate(giftcard.issueDate || giftcard.createdAt);
  const validFromText = formatShortDate(giftcard.validFrom);
  const validUntilText = formatShortDate(giftcard.validUntil);
  const staffLabel = String(issuedBy || giftcard.issuedBy || "").trim();

  const printedAtText =
    giftcard.printedAtFormatted ||
    formatReceiptDateTimeInRestaurantTz(printedAt || new Date());

  return (
    <div
      className="thermal-receipt receipt-font text-xs p-3 bg-white text-black"
      style={{ width: "var(--print-width, 80mm)" }}
    >
      <div className="text-center mb-3">
        <h1 className="text-base receipt-bold mb-1 uppercase tracking-wide">
          {restName}
        </h1>
        {restAddress ? <div className="text-[9px]">{restAddress}</div> : null}
        {restPhone ? <div className="text-[9px] mt-0.5">{restPhone}</div> : null}
        <div className="mt-2 text-xs receipt-bold tracking-wider uppercase">
          GIFT CARD RECEIPT
        </div>
        <div className="text-[10px]">Issue Confirmation</div>
        {isReprint && (
          <div className="text-[10px] receipt-bold tracking-wider text-center mt-1">
            *** REPRINT ***
          </div>
        )}
        <div className="mt-1.5 text-[10px]">{printedAtText}</div>
      </div>

      <div className="receipt-divider" />

      <div className="mb-2 space-y-1 text-[10px]">
        <div className="receipt-bold uppercase text-[10px] mb-1">
          Gift Card Details
        </div>
        {cardName ? <Row label="Card" value={cardName} muted /> : null}
        {issueDateText ? <Row label="Issue Date" value={issueDateText} muted /> : null}
        {validFromText ? <Row label="Valid From" value={validFromText} muted /> : null}
        {validUntilText ? <Row label="Valid Until" value={validUntilText} muted /> : null}
        {status ? <Row label="Status" value={status} muted /> : null}
        {staffLabel ? <Row label="Issued By" value={staffLabel} muted /> : null}
      </div>

      {(recipientName || recipientPhone || recipientEmail) && (
        <>
          <div className="receipt-divider" />
          <div className="mb-2 space-y-1 text-[10px]">
            <div className="receipt-bold uppercase text-[10px] mb-1">
              Recipient Details
            </div>
            {recipientName ? <Row label="Name" value={recipientName} /> : null}
            {recipientPhone ? <Row label="Phone" value={recipientPhone} muted /> : null}
            {recipientEmail ? (
              <div className="text-[10px] break-all">
                <span className="text-zinc-500">Email:</span> {recipientEmail}
              </div>
            ) : null}
          </div>
        </>
      )}

      <div className="receipt-divider" />

      <div className="mb-2 space-y-1 text-[11px]">
        <div className="receipt-bold uppercase text-[10px] mb-1">
          Payment Details
        </div>
        <Row label="Mode of Payment" value={paymentLabel} />
      </div>

      <div className="receipt-divider border-t border-black my-1" />
      <div className="mb-2 text-[12px]">
        <Row label="GIFT CARD AMOUNT" value={money(amount)} bold />
      </div>

      <div className="receipt-divider" />

      <div className="text-center text-[10px] space-y-1 pb-6">
        <p className="leading-snug">
          This receipt confirms that the above gift card amount has been issued to the customer.
        </p>
        <div className="receipt-bold pt-1">Thank You! Please Come Again!</div>
      </div>
    </div>
  );
};

export default GiftCardReceipt;
