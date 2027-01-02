import { withAuth } from "@/utils/auth";
import PrinterConfig from "@/models/PrinterConfig";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import { buildTodayStaffPerformance } from "@/lib/reports/employeeReports";
import { paymentTypeContributions } from "@/lib/eod/eodHelpers";
import { createPrintJob } from "@/lib/printing/printJobService";

const ALLOWED_ROLES = [
  "STAFF",
  "MANAGER TERMINAL",
  "MASTER TERMINAL",
  "MANAGER",
  "ADMIN",
  "SUPER ADMIN",
];

const PRIVILEGED_ROLES = new Set([
  "ADMIN",
  "SUPER ADMIN",
  "MANAGER",
  "MANAGER TERMINAL",
  "MASTER TERMINAL",
]);

function money(val) {
  return `$${(Number(val) || 0).toFixed(2)}`;
}

function formatTablesForSlip(tableNames = []) {
  const cleaned = (tableNames || [])
    .map((name) => String(name || "").split(".")[0].trim())
    .filter(Boolean);
  if (!cleaned.length) return "N/A";
  return cleaned
    .map((name, idx) => (idx === 0 ? name : name.replace(/^table\s+/i, "")))
    .join(", ");
}

function fmtDuration(workedMinutes, workedHours) {
  const mins = Number(workedMinutes);
  if (Number.isFinite(mins) && mins > 0) {
    const h = Math.floor(mins / 60);
    const m = Math.round(mins % 60);
    return `${h} hrs, ${m} mins`;
  }
  const hrs = Number(workedHours) || 0;
  const h = Math.floor(hrs);
  const m = Math.round((hrs - h) * 60);
  return `${h} hrs, ${m} mins`;
}

function formatOrderPaymentBreakdown(ord) {
  try {
    const contribs = paymentTypeContributions(ord);
    if (!contribs?.length) return ord.paymentMethod || ord.paymentLabel || "Unpaid";
    return contribs
      .filter((c) => Number(c.paymentTotal) > 0)
      .map((c) => {
        const label = String(c.paymentType || "Other")
          .replace(/^Credit\s+/i, "")
          .replace(/^Master\s+Card$/i, "Mastercard");
        return `${label}(${money(c.paymentTotal)})`;
      })
      .join(", ");
  } catch {
    return ord.paymentMethod || ord.paymentLabel || "Unpaid";
  }
}

function buildPerformanceSlipLines(data) {
  const sr = data.shiftReport || {};
  const st = sr.salesTaxTipSummary || {};
  const to = sr.tipOuts || {};
  const ts = sr.tipsSummary || {};
  const ps = sr.paymentsSummary || {};
  const pbt = sr.paymentByType || [];
  const empName = String(data.employee?.name || "Server").trim();
  const shortEmpName = empName.slice(0, 14);
  const pbtTotalCount = pbt.reduce((s, r) => s + (Number(r.paymentCount) || 0), 0);
  const pbtTotalTips = pbt.reduce((s, r) => s + (Number(r.tips) || 0), 0);
  const pbtTotalAmt = pbt.reduce((s, r) => s + (Number(r.paymentTotal) || 0), 0);
  const printedAt = new Date().toLocaleString([], {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

  const lines = [
    "ATTENDANCE & PAY (TODAY)",
    `Hours Worked : ${data.pay.hours} hrs (Reg ${data.pay.regularHours} / OT ${data.pay.overtimeHours})`,
    `Hourly Rate  : ${money(data.pay.hourlyRate)}`,
    `Labor Pay    : ${money(data.pay.laborPay)}`,
    `Tips Earned  : ${money(data.pay.earnedTips)}`,
    `TOTAL DUE    : ${money(data.pay.totalPayDueToday)}`,
    "----------------------------------------",
    "SALES, TAX & TIP SUMMARY",
    `Bills / Guest: ${st.totalBillCount ?? data.salesSummary.completedOrders} bills / ${st.totalGuestCount ?? 0} guests`,
    `Tables       : ${data.salesSummary.tablesServed} (${formatTablesForSlip(data.salesSummary.tableNames)})`,
    `Gross Sales  : ${money(st.grossSales ?? data.salesSummary.sales)}`,
    `Discounts    : ${money(st.totalDiscounts ?? data.salesSummary.discounts)}`,
    `Net Sales    : ${money(st.netSales ?? data.salesSummary.sales)}`,
    `Sales Taxes  : ${money(st.totalSalesTaxes ?? data.salesSummary.tax)}`,
    `Total Tips   : ${money(st.totalTips ?? data.salesSummary.collectedTips)}`,
    `Net+Tax+Tips : ${money(st.totalNetSalesTaxesTips ?? (Number(data.salesSummary.grossTotal || 0) + Number(data.salesSummary.collectedTips || 0)))}`,
    `Total Voids  : ${money(st.totalVoids)}`,
    `Total Refunds: ${money(st.totalRefunds)}`,
    `GC Sales     : ${money(st.totalGiftCardSales)}`,
    `Outstanding  : ${st.billsWithOutstandingBalance ?? 0} bills`,
    "----------------------------------------",
    "TIP-OUTS & TIPS",
    `Owed To House: ${money(to.cashOwedToHouse)}`,
    `Owed To ${shortEmpName}: ${money(to.cashOwedToServer)}`,
    `Cash Tips    : ${money(ts.totalCashTips)}`,
    `Non-Cash Tips: ${money(ts.totalNonCashTips)}`,
    `Gratuity     : ${money(ts.totalGratuity)}`,
    `Tips+Gratuity: ${money(ts.totalTipsAndGratuity)}`,
    "----------------------------------------",
    "PAYMENTS SUMMARY",
    `Pay Count/Tot: ${ps.paymentCount ?? 0} / ${money(ps.totalPayments)}`,
    `Pay - Sales  : ${money(ps.totalPaymentsMinusTotalSales)}`,
    `Cash Rounding: ${money(ps.totalCashRounding)}`,
    "----------------------------------------",
    "PAYMENTS BY PAYMENT TYPE",
    "Type         Cnt    Tip      Total",
    ...(pbt.length
      ? [
          ...pbt.map((pm) => {
            const label = String(pm.paymentType || "Other").slice(0, 12).padEnd(12);
            const cnt = String(pm.paymentCount ?? 0).padStart(3);
            const tip = money(pm.tips).padStart(8);
            const tot = money(pm.paymentTotal).padStart(10);
            return `${label} ${cnt} ${tip} ${tot}`;
          }),
          `${"TOTAL".padEnd(12)} ${String(pbtTotalCount).padStart(3)} ${money(pbtTotalTips).padStart(8)} ${money(pbtTotalAmt).padStart(10)}`,
        ]
      : ["No completed payments today"]),
    "----------------------------------------",
    "ORDERS / INVOICES HANDLED",
    ...((data.orders || []).length
      ? (data.orders || []).flatMap((ord) => {
          const inv = `#${ord.invoiceNumber || ord.orderNumber || "-"}`.padEnd(7);
          const tip = `Tip ${money(ord.tipAmount)}`.padEnd(11);
          const total = `Tot ${money(ord.totalAmount)}`;
          const payText = formatOrderPaymentBreakdown(ord);
          return [`${inv} ${tip} ${total}`, `  ${payText}`];
        })
      : ["No orders handled today"]),
    "----------------------------------------",
    "SHIFT / LOGIN PUNCHES",
    ...(data.attendance.length
      ? data.attendance.map((att) => {
          const inTime = att.clockIn ? new Date(att.clockIn).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--";
          const outTime = att.clockOut ? new Date(att.clockOut).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Active";
          const status = att.clockOut ? "Closed" : "Active";
          return `${status}: ${inTime}-${outTime} (${fmtDuration(att.workedMinutes, att.workedHours)})`;
        })
      : ["No clock-in records today"]),
    "========================================",
    `Printed at ${printedAt}`,
  ];
  return lines;
}

/**
 * POST /api/sales/staff-performance/print
 * Queues a real PrintJob for the selected PrinterConfig so it appears in Print Jobs
 * and is picked up by Electron / Mobile print agents (plus emits NEW_PRINT_JOB).
 */
export const POST = withAuth(async (request) => {
  try {
    const body = await request.json();
    const { printerId, employeeId, date } = body || {};

    if (!printerId) {
      return sendError(new Error("Bad Request"), "printerId is required", 400);
    }

    const printer = await PrinterConfig.findOne({
      _id: printerId,
      restaurant: request.restaurant,
      enabled: true,
    }).lean();

    if (!printer) {
      return sendError(new Error("Not Found"), "Enabled printer not found", 404);
    }

    const canSwitch = PRIVILEGED_ROLES.has(String(request.role || "").trim().toUpperCase());
    const targetEmployeeId = canSwitch
      ? employeeId || request.employeeId || request.user?.id
      : request.employeeId || request.user?.id;

    if (!targetEmployeeId) {
      return sendError(new Error("Bad Request"), "Employee ID is required", 400);
    }

    const data = await buildTodayStaffPerformance({
      restaurantId: request.restaurant,
      employeeId: targetEmployeeId,
      date: date ? String(date).trim() : null,
    });

    const lines = buildPerformanceSlipLines(data);
    const printerTarget = ["RECEIPT", "KITCHEN", "COUNTER"].includes(String(printer.target || "").toUpperCase())
      ? String(printer.target).toUpperCase()
      : "RECEIPT";

    const { job } = await createPrintJob({
      restaurantId: request.restaurant,
      orderId: null,
      printType: "STAFF_PERFORMANCE",
      printerTarget,
      printerId: printer._id,
      requestedBy: request.employeeId || targetEmployeeId,
      orderNumber: `STAFF (${data.employee.name})`,
      metadata: {
        employeeId: data.employee.id,
        employeeName: data.employee.name,
        date: data.date,
        paperWidthMm: printer.paperWidthMm ?? null,
        lines,
        slipText: lines.join("\n"),
        summary: {
          pay: data.pay,
          salesSummary: data.salesSummary,
          paymentMethods: data.paymentMethods,
          tips: data.tips,
        },
      },
    });

    return sendSuccess(
      {
        printJobId: String(job._id),
        printerId: String(printer._id),
        printerName: printer.name,
        status: job.status,
      },
      `Print job queued for ${printer.name}`
    );
  } catch (error) {
    const status = Number(error?.status) || 500;
    if (status >= 400 && status < 500) {
      return sendError(error, error.message || "Invalid print request", status);
    }
    logger.error("Failed to queue staff performance print job", error);
    return sendError(error, "Failed to queue staff performance print job", 500);
  }
}, ALLOWED_ROLES);
