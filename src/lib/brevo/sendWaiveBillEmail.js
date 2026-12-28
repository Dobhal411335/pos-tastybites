import { sendTemplateEmail } from "@/lib/brevo/sendTemplateEmail";
import { getOrderTypeLabel } from "@/utils/orderDisplay";
import { formatSeatLabel, groupItemsBySeat } from "@/lib/orders/seatHelpers";

const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const money = (n) =>
  `$${(Math.round((Number(n) || 0) * 100) / 100).toFixed(2)}`;

function resolveTableTypeDisplay(order) {
  const rawType = String(order?.orderType || "").trim().toUpperCase();
  const typeLabel = getOrderTypeLabel(order);
  const tableNo = String(order?.tableNo || "").trim();
  const isStaff =
    rawType === "STAFF" ||
    rawType === "STAFF_ORDER" ||
    Boolean(order?.isStaffOrder);
  const isTakeaway =
    rawType === "TAKEAWAY" ||
    rawType === "TAKE_AWAY" ||
    rawType === "TAKEOUT" ||
    rawType === "PICKUP";

  if (isStaff) {
    return order?.partyName || order?.guestName
      ? `Staff Order · ${order.partyName || order.guestName}`
      : "Staff Order";
  }
  if (order?.source === "ONLINE") {
    return tableNo ? `${typeLabel} · ${tableNo}` : typeLabel || "Online Pickup";
  }
  if (isTakeaway) {
    return tableNo ? `${typeLabel || "Takeaway"} · ${tableNo}` : typeLabel || "Takeaway";
  }
  if (tableNo) {
    return typeLabel && typeLabel.toUpperCase() !== "DINE-IN"
      ? `${typeLabel} · ${tableNo}`
      : tableNo;
  }
  return typeLabel || "—";
}

function buildItemRowHtml(it) {
  const qty = Math.max(1, Number(it?.qty) || 1);
  const unitPrice = Number(it?.price) || 0;
  const base = unitPrice * qty;
  const tax = Number(it?.tax) || 0;
  const total = base + tax;
  const code = String(it?.productCode || "").trim();
  const title = code ? `${code} ${it?.name || "Item"}` : it?.name || "Item";
  const variant = String(it?.size || "").trim();
  const notes = String(it?.notes || it?.specialInstructions || "").trim();

  return `
    <tr>
      <td style="padding:10px 0;border-bottom:1px solid #F4F4F5;vertical-align:top;width:62%;">
        <div style="font-size:14px;font-weight:700;color:#18181B;">
          ${qty}&times;&nbsp;&nbsp;${escapeHtml(title)}
        </div>
        ${
          variant
            ? `<div style="font-size:12px;color:#52525B;margin-top:2px;padding-left:26px;">Variant: ${escapeHtml(variant)}</div>`
            : ""
        }
        ${
          notes
            ? `<div style="font-size:11px;color:#71717A;margin-top:2px;padding-left:26px;">Note: ${escapeHtml(notes)}</div>`
            : ""
        }
      </td>
      <td style="padding:10px 0;border-bottom:1px solid #F4F4F5;vertical-align:top;width:38%;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <tr>
            <td style="color:#71717A;padding:1px 0;">Base</td>
            <td style="text-align:right;color:#18181B;padding:1px 0;font-variant-numeric:tabular-nums;">${money(base)}</td>
          </tr>
          <tr>
            <td style="color:#71717A;padding:1px 0;">Tax</td>
            <td style="text-align:right;color:#18181B;padding:1px 0;font-variant-numeric:tabular-nums;">${money(tax)}</td>
          </tr>
          <tr>
            <td style="font-weight:700;color:#18181B;padding:3px 0 0;border-top:1px solid #E4E4E7;">Total</td>
            <td style="text-align:right;font-weight:700;color:#18181B;padding:3px 0 0;border-top:1px solid #E4E4E7;font-variant-numeric:tabular-nums;">${money(total)}</td>
          </tr>
        </table>
      </td>
    </tr>`;
}

function buildItemsSectionHtml(items = []) {
  if (!items.length) {
    return `<p style="padding:12px;border:1px dashed #E4E4E7;border-radius:8px;text-align:center;color:#71717A;font-size:13px;margin:0;">No items recorded</p>`;
  }

  const seatGroups = groupItemsBySeat(items);
  const hasAnySeat = seatGroups.some((g) => g.seatNumber != null);

  if (!hasAnySeat) {
    return `
      <table style="width:100%;border-collapse:collapse;">
        ${items.map(buildItemRowHtml).join("")}
      </table>`;
  }

  return seatGroups
    .map(
      (group, gIdx) => `
      <div style="margin-top:${gIdx === 0 ? "0" : "14px"};">
        <div style="font-size:11px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#4F46E5;margin-bottom:4px;">
          ${escapeHtml(formatSeatLabel(group.seatNumber))}
        </div>
        <table style="width:100%;border-collapse:collapse;">
          ${(group.items || []).map(buildItemRowHtml).join("")}
        </table>
      </div>`,
    )
    .join("");
}

/**
 * Sends a waive-off bill alert strictly to process.env.BREVO_SENDER_EMAIL.
 */
export async function sendWaiveBillEmail({
  order,
  reason,
  waivedByName,
  waivedByRole,
  restaurantName = "Tasty Bites",
}) {
  const adminEmail = String(process.env.BREVO_SENDER_EMAIL || "").trim();
  if (!adminEmail) {
    return { skipped: true, reason: "BREVO_SENDER_EMAIL not configured" };
  }

  const orderNumber = order?.orderNumber || String(order?._id || "");
  const tableTypeText = resolveTableTypeDisplay(order);
  const items = Array.isArray(order?.items) ? order.items : [];
  const itemsHtml = buildItemsSectionHtml(items);

  const htmlContent = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #E4E4E7;border-radius:10px;overflow:hidden;">
      <div style="background:#DC2626;color:#FFFFFF;padding:18px 22px;">
        <h2 style="margin:0;font-size:20px;">Bill Waived Off — Order #${escapeHtml(orderNumber)}</h2>
        <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">${escapeHtml(restaurantName)}</p>
      </div>
      <div style="padding:20px 22px;color:#18181B;">
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px;font-size:13px;">
          <tr>
            <td style="padding:6px 0;color:#71717A;width:140px;">Order Number:</td>
            <td style="padding:6px 0;font-weight:700;">#${escapeHtml(orderNumber)}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#71717A;">Table / Type:</td>
            <td style="padding:6px 0;font-weight:700;">${escapeHtml(tableTypeText)}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#71717A;">Waived By:</td>
            <td style="padding:6px 0;font-weight:700;">${escapeHtml(waivedByName || "Staff")}${waivedByRole ? ` (${escapeHtml(waivedByRole)})` : ""}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#71717A;">Waived At:</td>
            <td style="padding:6px 0;">${escapeHtml(new Date(order?.waivedAt || Date.now()).toLocaleString())}</td>
          </tr>
          <tr>
            <td style="padding:6px 0;color:#71717A;">Reason:</td>
            <td style="padding:6px 0;font-weight:700;color:#B91C1C;">${escapeHtml(reason || "—")}</td>
          </tr>
        </table>

        <div style="border-top:1px solid #E4E4E7;padding-top:14px;margin-bottom:16px;">
          <div style="font-size:11px;font-weight:800;letter-spacing:0.06em;text-transform:uppercase;color:#18181B;margin-bottom:10px;">
            Order Items
          </div>
          ${itemsHtml}
        </div>

        <table style="width:100%;border-collapse:collapse;font-size:13px;border-top:1px solid #E4E4E7;padding-top:8px;">
          <tr>
            <td style="padding:6px 0 3px;color:#71717A;">Subtotal</td>
            <td style="padding:6px 0 3px;text-align:right;font-variant-numeric:tabular-nums;">${money(order?.subTotal)}</td>
          </tr>
          <tr>
            <td style="padding:3px 0;color:#71717A;">Tax</td>
            <td style="padding:3px 0;text-align:right;font-variant-numeric:tabular-nums;">${money(order?.taxTotal)}</td>
          </tr>
          ${
            Number(order?.discountTotal) > 0
              ? `<tr><td style="padding:3px 0;color:#71717A;">Discount</td><td style="padding:3px 0;text-align:right;font-variant-numeric:tabular-nums;">-${money(order.discountTotal)}</td></tr>`
              : ""
          }
          <tr>
            <td style="padding:8px 0 0;font-size:15px;font-weight:700;border-top:1px solid #E4E4E7;">Total Waived</td>
            <td style="padding:8px 0 0;font-size:15px;font-weight:700;text-align:right;color:#DC2626;border-top:1px solid #E4E4E7;font-variant-numeric:tabular-nums;">${money(order?.totalAmount)}</td>
          </tr>
        </table>
      </div>
    </div>
  `;

  return sendTemplateEmail({
    to: adminEmail,
    subject: `[Waived Off] Order #${orderNumber} — ${money(order?.totalAmount)} waived by ${waivedByName || "Staff"}`,
    htmlContent,
  });
}
