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

function buildPerformanceSlipLines(data) {
  const lines = [
    "========================================",
    "       STAFF PERFORMANCE REPORT",
    `Date: ${data.date}`,
    `Staff: ${data.employee.name} (${data.employee.role})`,
    ...(data.employee.employeeCode ? [`ID: ${data.employee.employeeCode}`] : []),
    "----------------------------------------",
    "ATTENDANCE & PAY (TODAY)",
    `Hours Worked : ${data.pay.hours} hrs (Reg ${data.pay.regularHours} / OT ${data.pay.overtimeHours})`,
    `Hourly Rate  : ${money(data.pay.hourlyRate)}`,
    `Labor Pay    : ${money(data.pay.laborPay)}`,
    `Tips Earned  : ${money(data.pay.earnedTips)}`,
    `TOTAL DUE    : ${money(data.pay.totalPayDueToday)}`,
    "----------------------------------------",
    "SALES SUMMARY",
    `Orders       : ${data.salesSummary.completedOrders} completed / ${data.salesSummary.totalOrders} total`,
    `Tables       : ${data.salesSummary.tablesServed} (${data.salesSummary.tableNames.join(", ") || "N/A"})`,
    `Net Sales    : ${money(data.salesSummary.sales)}`,
    `Discounts    : ${money(data.salesSummary.discounts)}`,
    `Tax / Svc    : ${money(data.salesSummary.tax)} / ${money(data.salesSummary.serviceCharges)}`,
    `Gross Total  : ${money(data.salesSummary.grossTotal)}`,
    "----------------------------------------",
    "PAYMENT METHODS",
    ...(data.paymentMethods.length
      ? data.paymentMethods.map(
          (pm) => `${pm.method.padEnd(12)} : ${String(pm.orders).padStart(3)} ord  ${money(pm.amount)}`
        )
      : ["No completed payments today"]),
    "----------------------------------------",
    "LOGIN / LOGOUT PUNCHES",
    ...(data.attendance.length
      ? data.attendance.map((att) => {
          const inTime = att.clockIn ? new Date(att.clockIn).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--";
          const outTime = att.clockOut ? new Date(att.clockOut).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Active";
          return `${inTime} - ${outTime} (${att.workedHours}h)`;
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
