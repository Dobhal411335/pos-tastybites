import { withAuth } from "@/utils/auth";
import Employee from "@/models/employee/Employee";
import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { logger } from "@/utils/logger";
import { buildTodayStaffPerformance } from "@/lib/reports/employeeReports";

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

function canViewAllEmployees(role) {
  return PRIVILEGED_ROLES.has(String(role || "").trim().toUpperCase());
}

/**
 * GET /api/sales/staff-performance
 * Returns today-only staff performance data.
 * Staff users only see their own data; Manager/Master Terminal and Admin can query any employeeId.
 */
export const GET = withAuth(async (request) => {
  try {
    const { searchParams } = new URL(request.url);
    const requestedEmployeeId = searchParams.get("employeeId")?.trim() || null;
    const requestedDate = searchParams.get("date")?.trim() || null;
    const skipFilters = searchParams.get("skipFilters") === "1";
    const canSwitchEmployee = canViewAllEmployees(request.role);

    let targetEmployeeId = canSwitchEmployee
      ? requestedEmployeeId || request.employeeId || null
      : request.employeeId || request.user?.id || null;

    if (!targetEmployeeId && canSwitchEmployee) {
      const firstEmp = await Employee.findOne({ restaurant: request.restaurant })
        .sort({ firstName: 1, lastName: 1 })
        .select("_id")
        .lean();
      targetEmployeeId = firstEmp?._id ? String(firstEmp._id) : null;
    }

    if (!targetEmployeeId) {
      return sendError(new Error("Not Found"), "No employee profile found for this account", 404);
    }

    const data = await buildTodayStaffPerformance({
      restaurantId: request.restaurant,
      employeeId: targetEmployeeId,
      date: requestedDate,
      skipFilters,
    });

    return sendSuccess(
      {
        ...data,
        canSwitchEmployee,
      },
      "Today staff performance retrieved"
    );
  } catch (error) {
    const status = Number(error?.status) || 500;
    if (status >= 400 && status < 500) {
      return sendError(error, error.message || "Invalid request", status);
    }
    logger.error("Failed to fetch staff performance", error);
    return sendError(error, "Failed to retrieve staff performance", 500);
  }
}, ALLOWED_ROLES);
