import { withAuth } from "@/utils/auth";
import PrinterConfig from "@/models/PrinterConfig";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import { buildTodayStaffPerformance } from "@/lib/reports/employeeReports";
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

function buildPerformanceSlipLines(data) {
  const sr = data.shiftReport || {};
  const st = sr.salesTaxTipSummary || {};
  const to = sr.tipOuts || {};
  const ts = sr.tipsSummary || {};
  const ps = sr.paymentsSummary || {};
  const pbt = sr.paymentByType || [];
  const sbc = sr.salesByCategory || [];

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
    `Voids / Ref  : ${money(st.totalVoids)} / ${money(st.totalRefunds)}`,
    `Outstanding  : ${st.billsWithOutstandingBalance ?? 0} bills`,
    "----------------------------------------",
    "TIP-OUTS & TIPS",
    `Cash->House  : ${money(to.cashOwedToHouse)}`,
    `Cash->Server : ${money(to.cashOwedToServer)}`,
    `Cash Tips    : ${money(ts.totalCashTips)}`,
    `Non-Cash Tips: ${money(ts.totalNonCashTips)}`,
    `Gratuity     : ${money(ts.totalGratuity)}`,
    `Tips+Gratuity: ${money(ts.totalTipsAndGratuity)}`,
    "----------------------------------------",
    "PAYMENTS SUMMARY",
    `Pay Count/Tot: ${ps.paymentCount ?? 0} / ${money(ps.totalPayments)}`,
    `Pay - Sales  : ${money(ps.totalPaymentsMinusTotalSales)}`,
    ...(pbt.length
      ? pbt.map(
          (pm) =>
            `${String(pm.paymentType).slice(0, 10).padEnd(10)} (${String(pm.paymentCount).padStart(2)}) ${money(pm.paymentTotal)} (Tip ${money(pm.tips)})`
        )
      : ["No completed payments today"]),
    "----------------------------------------",
    "SALES BY CATEGORY",
    ...(sbc.length
      ? sbc.map(
          (cat) =>
            `${String(cat.category).slice(0, 18).padEnd(18)} x${String(cat.quantitySold).padStart(3)} ${money(cat.netSales)}`
        )
      : ["No category sales today"]),
    "----------------------------------------",
    "ORDERS / INVOICES HANDLED",
    ...((data.orders || []).length
      ? (data.orders || []).map((ord) => {
          const inv = `#${ord.invoiceNumber || ord.orderNumber || "-"}`.padEnd(7);
          const tip = `Tip ${money(ord.tipAmount)}`.padEnd(11);
          const total = `Tot ${money(ord.totalAmount)}`;
          return `${inv} ${tip} ${total}`;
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
    const { printerId, employeeId } = body || {};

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
