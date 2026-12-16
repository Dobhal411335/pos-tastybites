import { createRequire } from "module";
import ExcelJS from "exceljs";
import Employee from "@/models/employee/Employee";
import { withAuth } from "@/utils/auth";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import { buildTodayStaffPerformance } from "@/lib/reports/employeeReports";

const require = createRequire(import.meta.url);
const PDFDocument = require("pdfkit");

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

const HEADER_FILL = "#FCE4D6";
const HEADER_TEXT = "#7C2D12";
const TOTAL_FILL = "#F4F4F5";
const ZEBRA = "#FFFBF7";
const BORDER = "#D4D4D8";
const ACCENT_BANNER = "#FFF7ED";

function money(val) {
  return `$${(Number(val) || 0).toFixed(2)}`;
}

function fmtTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function fmtDateTime(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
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

function num2(val) {
  return (Number(val) || 0).toFixed(2);
}

function formatTableDisplay(tableNo, guest) {
  const raw = String(tableNo || "").trim();
  if (!raw) return guest || "Takeaway";
  return /^table\b/i.test(raw) ? raw : `Table ${raw}`;
}

function safeSlug(name) {
  return (
    String(name || "staff")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "staff"
  );
}

async function buildExcelBuffer(data) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "TastyBites POS";
  wb.created = new Date();

  const sr = data.shiftReport || {};
  const st = sr.salesTaxTipSummary || {};
  const to = sr.tipOuts || {};
  const ts = sr.tipsSummary || {};
  const ps = sr.paymentsSummary || {};
  const pbt = sr.paymentByType || [];
  const sbc = sr.salesByCategory || [];

  const shiftSheet = wb.addWorksheet("Shift Report");
  shiftSheet.columns = Array.from({ length: 12 }, (_, idx) => ({
    key: `c${idx + 1}`,
    width: idx === 0 ? 24 : 18,
  }));

  const addSection = (title, headers, rows) => {
    const titleRow = shiftSheet.addRow([title]);
    titleRow.font = { bold: true, color: { argb: "FF7C2D12" } };
    const hdrRow = shiftSheet.addRow(headers);
    hdrRow.font = { bold: true };
    rows.forEach((r) => shiftSheet.addRow(r));
    shiftSheet.addRow([]);
  };

  const bannerRow = shiftSheet.addRow([`TastyBites - Shift Report - ${data.date}/${data.date}`]);
  bannerRow.font = { bold: true, size: 12 };

  const shiftRows =
    (data.attendance || []).length > 0
      ? data.attendance.map((att) => [
          data.employee.name,
          att.clockOut ? "Closed" : att.shiftStatus || "Active",
          fmtDateTime(att.clockIn),
          att.clockOut ? fmtDateTime(att.clockOut) : "Active",
          fmtDuration(att.workedMinutes, att.workedHours),
        ])
      : [[data.employee.name, "No Shift", "—", "—", "0 hrs, 0 mins"]];

  addSection(
    "SHIFT-INFORMATION",
    ["Employee", "Status", "Clock-in", "Clock-out", "Duration"],
    shiftRows
  );

  addSection(
    "SALES-TAX-AND-TIP-SUMMARY",
    [
      "Net Sales",
      "Gross Sales",
      "Total Discounts",
      "Total Refunds",
      "Total Sales Taxes",
      "Total Tips",
      "Total Net Sales, Taxes and Tips",
      "Total Voids",
      "Bills With Outstanding Balance",
      "Total Bill Count",
      "Total Guest Count",
      "Total Gift Card Sales",
    ],
    [
      [
        num2(st.netSales ?? data.salesSummary.sales),
        num2(st.grossSales ?? data.salesSummary.sales),
        num2(st.totalDiscounts ?? data.salesSummary.discounts),
        num2(st.totalRefunds),
        num2(st.totalSalesTaxes ?? data.salesSummary.tax),
        num2(st.totalTips ?? data.salesSummary.collectedTips),
        num2(st.totalNetSalesTaxesTips ?? (Number(data.salesSummary.grossTotal || 0) + Number(data.salesSummary.collectedTips || 0))),
        num2(st.totalVoids),
        String(st.billsWithOutstandingBalance ?? 0),
        String(st.totalBillCount ?? data.salesSummary.completedOrders ?? 0),
        String(st.totalGuestCount ?? 0),
        num2(st.totalGiftCardSales),
      ],
    ]
  );

  addSection(
    "TIP-OUTS",
    ["Cash Owed To House", "Cash Owed To Server"],
    [[num2(to.cashOwedToHouse), num2(to.cashOwedToServer)]]
  );

  addSection(
    "TIPS",
    ["Total Cash Tips", "Total Non-Cash Tips", "Total Gratuity", "Total Tips & Gratuity"],
    [
      [
        num2(ts.totalCashTips),
        num2(ts.totalNonCashTips),
        num2(ts.totalGratuity ?? data.salesSummary.serviceCharges),
        num2(ts.totalTipsAndGratuity ?? data.salesSummary.collectedTips),
      ],
    ]
  );

  addSection(
    "PAYMENTS-SUMMARY",
    ["Payment Count", "Total Payments", "Total Payments - Total Sales", "Total Cash Rounding"],
    [
      [
        String(ps.paymentCount ?? 0),
        num2(ps.totalPayments),
        num2(ps.totalPaymentsMinusTotalSales),
        num2(ps.totalCashRounding),
      ],
    ]
  );

  addSection(
    "PAYMENT-BY-PAYMENT-TYPE",
    ["Payment Type", "Payment Count", "Refunds", "Tips", "Payment Total"],
    pbt.length > 0
      ? pbt.map((pm) => [
          pm.paymentType,
          String(pm.paymentCount),
          num2(pm.refunds),
          num2(pm.tips),
          num2(pm.paymentTotal),
        ])
      : [["No completed payments today", "0", "0.00", "0.00", "0.00"]]
  );

  addSection(
    "SALES-BY-CATEGORY",
    ["Sales Category", "Quantity Sold", "Net Sales"],
    sbc.length > 0
      ? sbc.map((cat) => [cat.category, String(cat.quantitySold), num2(cat.netSales)])
      : [["No category sales today", "0", "0.00"]]
  );

  const summarySheet = wb.addWorksheet("Pay & Hours");
  summarySheet.columns = [
    { header: "Section / Metric", key: "label", width: 32 },
    { header: "Value", key: "value", width: 28 },
  ];
  summarySheet.getRow(1).font = { bold: true };
  [
    { label: "Report Date", value: data.date },
    { label: "Employee Name", value: data.employee.name },
    { label: "Role", value: data.employee.role },
    { label: "Employee ID", value: data.employee.employeeCode || "—" },
    { label: "Tip Mode", value: data.tips.receiveOwnTips ? "Keep Own Tips" : `${data.tips.tipPercent || 0}% Pool` },
    { label: "Hours Worked", value: Number(data.pay.hours) || 0 },
    { label: "Regular Hours", value: Number(data.pay.regularHours) || 0 },
    { label: "Overtime Hours", value: Number(data.pay.overtimeHours) || 0 },
    { label: "Hourly Rate", value: Number(data.pay.hourlyRate) || 0 },
    { label: "Labor Pay", value: Number(data.pay.laborPay) || 0 },
    { label: "Tips Earned", value: Number(data.pay.earnedTips) || 0 },
    { label: "Total Pay To Be Paid Today", value: Number(data.pay.totalPayDueToday) || 0 },
  ].forEach((r) => summarySheet.addRow(r));

  const ordersSheet = wb.addWorksheet("Orders Today");
  ordersSheet.columns = [
    { header: "Order #", key: "orderNumber", width: 18 },
    { header: "Time", key: "time", width: 12 },
    { header: "Table / Guest", key: "table", width: 22 },
    { header: "Type", key: "type", width: 14 },
    { header: "Items", key: "items", width: 34 },
    { header: "Payment", key: "payment", width: 16 },
    { header: "Tip", key: "tip", width: 12 },
    { header: "Total", key: "total", width: 12 },
  ];
  ordersSheet.getRow(1).font = { bold: true };
  (data.orders || []).forEach((ord) => {
    ordersSheet.addRow({
      orderNumber: ord.orderNumber,
      time: fmtTime(ord.createdAt),
      table: formatTableDisplay(ord.tableNo, ord.guest),
      type: ord.orderTypeLabel || "—",
      items: `${ord.itemCount} • ${ord.itemSummary || ""}`,
      payment: ord.paymentLabel || "Unpaid",
      tip: Number(ord.tipAmount) || 0,
      total: Number(ord.totalAmount) || 0,
    });
  });

  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

function cellText(doc, str, x, y, w, opts = {}) {
  doc.text(String(str ?? ""), x, y, {
    width: w,
    align: opts.align || "left",
    lineBreak: false,
    ellipsis: true,
  });
}

function drawBorderedTable(doc, headers, colW, rows, { alignRightFrom } = {}) {
  const left = doc.page.margins.left;
  const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const rowH = 21;
  const headerH = 23;
  const limit = doc.page.height - doc.page.margins.bottom;

  const drawVerticals = (y, h) => {
    let x = left;
    doc.strokeColor(BORDER).lineWidth(0.5);
    for (let i = 0; i <= colW.length; i += 1) {
      doc.moveTo(x, y).lineTo(x, y + h).stroke();
      if (i < colW.length) x += colW[i];
    }
  };

  const drawHeader = () => {
    const y = doc.y;
    doc.save();
    doc.rect(left, y, width, headerH).fillColor(HEADER_FILL).fill();
    doc.rect(left, y, width, headerH).strokeColor(BORDER).lineWidth(0.6).stroke();
    drawVerticals(y, headerH);
    doc.font("Helvetica-Bold").fontSize(8.5).fillColor(HEADER_TEXT);
    let x = left;
    headers.forEach((h, i) => {
      const align = alignRightFrom != null && i >= alignRightFrom ? "right" : "left";
      cellText(doc, h, x + 6, y + 7, colW[i] - 12, { align });
      x += colW[i];
    });
    doc.restore();
    doc.x = left;
    doc.y = y + headerH;
  };

  if (doc.y + headerH + rowH > limit) {
    doc.addPage();
  }
  drawHeader();

  rows.forEach((row, idx) => {
    if (doc.y + rowH > limit) {
      doc.addPage();
      drawHeader();
    }
    const y = doc.y;
    const isTotal = Boolean(row?._isTotal);
    const fill = isTotal ? TOTAL_FILL : idx % 2 === 1 ? ZEBRA : "#FFFFFF";
    const cells = Array.isArray(row) ? row : row.cells;

    doc.save();
    doc.rect(left, y, width, rowH).fillColor(fill).fill();
    doc.rect(left, y, width, rowH).strokeColor(BORDER).lineWidth(0.5).stroke();
    drawVerticals(y, rowH);
    doc.font(isTotal ? "Helvetica-Bold" : "Helvetica").fontSize(8.5).fillColor("#18181B");
    let x = left;
    cells.forEach((val, i) => {
      const align = alignRightFrom != null && i >= alignRightFrom ? "right" : "left";
      cellText(doc, val, x + 6, y + 6, colW[i] - 12, { align });
      x += colW[i];
    });
    doc.restore();
    doc.x = left;
    doc.y = y + rowH;
  });

  doc.moveDown(0.7);
}

function drawSectionHeading(doc, title) {
  const left = doc.page.margins.left;
  const limit = doc.page.height - doc.page.margins.bottom;
  if (doc.y + 44 > limit) doc.addPage();
  doc.x = left;
  doc.font("Helvetica-Bold").fontSize(10.5).fillColor("#18181B").text(title);
  doc.moveDown(0.35);
}

function buildPdfBuffer(data) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 36 });
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const left = doc.page.margins.left;
    const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;

    // 1. Branded Accent Banner
    const bannerY = doc.y;
    const bannerH = 56;
    doc.save();
    doc.rect(left, bannerY, width, bannerH).fillColor(ACCENT_BANNER).fill();
    doc.rect(left, bannerY, width, bannerH).strokeColor("#FDBA74").lineWidth(0.8).stroke();
    doc.font("Helvetica-Bold").fontSize(15).fillColor("#7C2D12");
    cellText(doc, "Staff Performance Report (Today Only)", left + 14, bannerY + 12, width - 28);
    doc.font("Helvetica").fontSize(9.5).fillColor("#52525B");
    cellText(
      doc,
      `Date: ${data.date}   •   Employee: ${data.employee.name} (${data.employee.role})${data.employee.employeeCode ? `   •   ID: ${data.employee.employeeCode}` : ""}`,
      left + 14,
      bannerY + 34,
      width - 28
    );
    doc.restore();
    doc.x = left;
    doc.y = bannerY + bannerH + 14;

    // 2. KPI Summary Cards (4 columns)
    const kpiW = (width - 18) / 4;
    const kpiH = 48;
    const kpiY = doc.y;
    const kpis = [
      { label: "TOTAL PAY DUE TODAY", value: money(data.pay.totalPayDueToday), accent: "#047857" },
      { label: "NET SALES", value: money(data.salesSummary.sales), accent: "#1D4ED8" },
      { label: "TIPS EARNED", value: money(data.pay.earnedTips), accent: "#B45309" },
      { label: "HOURS WORKED", value: `${data.pay.hours} hrs`, accent: "#18181B" },
    ];
    kpis.forEach((kpi, idx) => {
      const x = left + idx * (kpiW + 6);
      doc.save();
      doc.rect(x, kpiY, kpiW, kpiH).fillColor(ZEBRA).fill();
      doc.rect(x, kpiY, kpiW, kpiH).strokeColor(BORDER).lineWidth(0.6).stroke();
      doc.font("Helvetica-Bold").fontSize(7).fillColor("#71717A");
      cellText(doc, kpi.label, x + 8, kpiY + 9, kpiW - 16);
      doc.font("Helvetica-Bold").fontSize(12.5).fillColor(kpi.accent);
      cellText(doc, kpi.value, x + 8, kpiY + 23, kpiW - 16);
      doc.restore();
    });
    doc.x = left;
    doc.y = kpiY + kpiH + 16;

    const sr = data.shiftReport || {};
    const st = sr.salesTaxTipSummary || {};
    const to = sr.tipOuts || {};
    const ts = sr.tipsSummary || {};
    const ps = sr.paymentsSummary || {};
    const pbt = sr.paymentByType || [];
    const sbc = sr.salesByCategory || [];

    // 3. Shift Information
    drawSectionHeading(doc, "Shift Information");
    const attRows =
      (data.attendance || []).length > 0
        ? data.attendance.map((att) => [
            data.employee.name,
            att.clockOut ? "Closed" : att.shiftStatus || "Active",
            fmtTime(att.clockIn),
            att.clockOut ? fmtTime(att.clockOut) : "Active",
            fmtDuration(att.workedMinutes, att.workedHours),
          ])
        : [[data.employee.name, "No Shift", "—", "—", "0 hrs, 0 mins"]];
    drawBorderedTable(
      doc,
      ["Employee", "Status", "Clock-in", "Clock-out", "Duration"],
      [width * 0.24, width * 0.14, width * 0.18, width * 0.18, width * 0.26],
      attRows,
      { alignRightFrom: 4 }
    );

    // 4. Sales, Tax & Tip Summary
    drawSectionHeading(doc, "Sales, Tax & Tip Summary");
    drawBorderedTable(
      doc,
      ["Net Sales", "Gross Sales", "Discounts", "Refunds", "Sales Taxes", "Total Tips"],
      [width * 0.17, width * 0.17, width * 0.16, width * 0.16, width * 0.17, width * 0.17],
      [
        [
          money(st.netSales ?? data.salesSummary.sales),
          money(st.grossSales ?? data.salesSummary.sales),
          money(st.totalDiscounts ?? data.salesSummary.discounts),
          money(st.totalRefunds),
          money(st.totalSalesTaxes ?? data.salesSummary.tax),
          money(st.totalTips ?? data.salesSummary.collectedTips),
        ],
      ],
      { alignRightFrom: 0 }
    );
    drawBorderedTable(
      doc,
      ["Net + Tax + Tips", "Total Voids", "Outstanding Bills", "Bill Count", "Guest Count", "Gift Card Sales"],
      [width * 0.2, width * 0.16, width * 0.18, width * 0.14, width * 0.14, width * 0.18],
      [
        [
          money(st.totalNetSalesTaxesTips),
          money(st.totalVoids),
          String(st.billsWithOutstandingBalance ?? 0),
          String(st.totalBillCount ?? data.salesSummary.completedOrders ?? 0),
          String(st.totalGuestCount ?? 0),
          money(st.totalGiftCardSales),
        ],
      ],
      { alignRightFrom: 0 }
    );

    // 5. Tip-Outs & Tips
    drawSectionHeading(doc, "Tip-Outs & Tips");
    drawBorderedTable(
      doc,
      ["Cash Owed To House", "Cash Owed To Server", "Cash Tips", "Non-Cash Tips", "Gratuity", "Tips & Gratuity"],
      [width * 0.18, width * 0.18, width * 0.15, width * 0.17, width * 0.15, width * 0.17],
      [
        [
          money(to.cashOwedToHouse),
          money(to.cashOwedToServer),
          money(ts.totalCashTips),
          money(ts.totalNonCashTips),
          money(ts.totalGratuity),
          money(ts.totalTipsAndGratuity),
        ],
      ],
      { alignRightFrom: 0 }
    );

    // 6. Payments Summary & Payment By Payment Type
    drawSectionHeading(doc, "Payments Summary");
    drawBorderedTable(
      doc,
      ["Payment Count", "Total Payments", "Payments - Total Sales", "Cash Rounding"],
      [width * 0.2, width * 0.27, width * 0.3, width * 0.23],
      [
        [
          String(ps.paymentCount ?? 0),
          money(ps.totalPayments),
          money(ps.totalPaymentsMinusTotalSales),
          money(ps.totalCashRounding),
        ],
      ],
      { alignRightFrom: 0 }
    );

    if (pbt.length > 0) {
      const pmRows = pbt.map((pm) => [
        pm.paymentType,
        String(pm.paymentCount),
        money(pm.refunds),
        money(pm.tips),
        money(pm.paymentTotal),
      ]);
      const sumCnt = pbt.reduce((s, r) => s + r.paymentCount, 0);
      const sumTips = pbt.reduce((s, r) => s + r.tips, 0);
      const sumTot = pbt.reduce((s, r) => s + r.paymentTotal, 0);
      pmRows.push({
        cells: ["Total", String(sumCnt), "$0.00", money(sumTips), money(sumTot)],
        _isTotal: true,
      });
      drawBorderedTable(
        doc,
        ["Payment Type", "Payment Count", "Refunds", "Tips", "Payment Total"],
        [width * 0.32, width * 0.16, width * 0.16, width * 0.16, width * 0.2],
        pmRows,
        { alignRightFrom: 1 }
      );
    }

    // 7. Sales By Category
    drawSectionHeading(doc, "Sales By Category");
    const catRows =
      sbc.length > 0
        ? sbc.map((cat) => [cat.category, String(cat.quantitySold), money(cat.netSales)])
        : [["No category sales today", "0", "$0.00"]];
    drawBorderedTable(
      doc,
      ["Sales Category", "Quantity Sold", "Net Sales"],
      [width * 0.5, width * 0.25, width * 0.25],
      catRows,
      { alignRightFrom: 1 }
    );

    // 8. Same-Day Hours & Payout Table
    drawSectionHeading(doc, "Same-Day Hours & Payout Summary");
    drawBorderedTable(
      doc,
      ["Regular Hrs", "Overtime Hrs", "Hourly Rate", "Labor Pay", "Tips Earned", "Total Pay Due"],
      [width * 0.15, width * 0.15, width * 0.17, width * 0.17, width * 0.17, width * 0.19],
      [
        {
          cells: [
            `${data.pay.regularHours}h`,
            `${data.pay.overtimeHours}h`,
            `${money(data.pay.hourlyRate)}/hr`,
            money(data.pay.laborPay),
            money(data.pay.earnedTips),
            money(data.pay.totalPayDueToday),
          ],
          _isTotal: true,
        },
      ],
      { alignRightFrom: 0 }
    );

    // 6. Orders Processed Today Table
    drawSectionHeading(doc, `Orders Processed Today (${(data.orders || []).length})`);
    const orderRows =
      (data.orders || []).length > 0
        ? data.orders.map((ord) => [
            ord.orderNumber,
            fmtTime(ord.createdAt),
            formatTableDisplay(ord.tableNo, ord.guest),
            ord.paymentLabel || "Unpaid",
            money(ord.tipAmount),
            money(ord.totalAmount),
          ])
        : [["—", "—", "No orders processed today", "—", "$0.00", "$0.00"]];

    if ((data.orders || []).length > 0) {
      const sumTip = data.orders.reduce((s, o) => s + (Number(o.tipAmount) || 0), 0);
      const sumTotal = data.orders.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
      orderRows.push({
        cells: [`Total (${data.orders.length})`, "", "", "", money(sumTip), money(sumTotal)],
        _isTotal: true,
      });
    }

    drawBorderedTable(
      doc,
      ["Order #", "Time", "Table / Guest", "Payment", "Tip", "Total"],
      [width * 0.13, width * 0.13, width * 0.28, width * 0.18, width * 0.13, width * 0.15],
      orderRows,
      { alignRightFrom: 4 }
    );

    doc.end();
  });
}

export const GET = withAuth(async (request) => {
  try {
    const { searchParams } = new URL(request.url);
    const format = String(searchParams.get("format") || "pdf").toLowerCase();
    const requestedEmployeeId = searchParams.get("employeeId")?.trim() || null;
    const canSwitch = PRIVILEGED_ROLES.has(String(request.role || "").trim().toUpperCase());

    let targetEmployeeId = canSwitch
      ? requestedEmployeeId || request.employeeId || null
      : request.employeeId || request.user?.id || null;

    if (!targetEmployeeId && canSwitch) {
      const firstEmp = await Employee.findOne({ restaurant: request.restaurant })
        .sort({ firstName: 1, lastName: 1 })
        .select("_id")
        .lean();
      targetEmployeeId = firstEmp?._id ? String(firstEmp._id) : null;
    }

    if (!targetEmployeeId) {
      return sendError(new Error("Not Found"), "No employee profile found", 404);
    }

    const data = await buildTodayStaffPerformance({
      restaurantId: request.restaurant,
      employeeId: targetEmployeeId,
    });

    const filenameBase = `staff-performance-${safeSlug(data.employee.name)}-${data.date}`;

    if (format === "excel" || format === "xlsx") {
      const buffer = await buildExcelBuffer(data);
      return new Response(buffer, {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="${filenameBase}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const pdfBuffer = await buildPdfBuffer(data);
    return new Response(pdfBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filenameBase}.pdf"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    const status = Number(error?.status) || 500;
    if (status >= 400 && status < 500) {
      return sendError(error, error.message || "Invalid export request", status);
    }
    logger.error("Failed to export staff performance", error);
    return sendError(error, "Failed to export staff performance", 500);
  }
}, ALLOWED_ROLES);
