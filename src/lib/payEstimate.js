const MINUTES_PER_HOUR = 60;

export function buildPayEstimateFields() {
  return [
    {
      $addFields: {
        hourlyRate: { $ifNull: ["$employee.hourlyPaid.amountPerHour", 0] },
        regularMinutes: {
          $max: [0, { $subtract: ["$totalWorkedMinutes", "$totalOvertimeMinutes"] }],
        },
      },
    },
    {
      $addFields: {
        overtimeRate: {
          $ifNull: ["$employee.hourlyPaid.overtimeAmountPerHour", "$hourlyRate"],
        },
        regularHours: { $divide: ["$regularMinutes", MINUTES_PER_HOUR] },
        overtimeHours: { $divide: ["$totalOvertimeMinutes", MINUTES_PER_HOUR] },
        totalWorkedHours: { $divide: ["$totalWorkedMinutes", MINUTES_PER_HOUR] },
      },
    },
    {
      $addFields: {
        regularPay: {
          $round: [{ $multiply: ["$regularHours", "$hourlyRate"] }, 2],
        },
        overtimePay: {
          $round: [{ $multiply: ["$overtimeHours", "$overtimeRate"] }, 2],
        },
      },
    },
    {
      $addFields: {
        estimatedTotalPay: {
          $round: [{ $add: ["$regularPay", "$overtimePay"] }, 2],
        },
      },
    },
  ];
}

export function effectiveWorkedMinutes(log, now = new Date()) {
  const stored = Number(log?.workedMinutes) || 0;
  if (stored > 0) return stored;
  if (!log?.logoutTime && log?.loginTime) {
    const loginMs = new Date(log.loginTime).getTime();
    const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
    if (Number.isFinite(loginMs) && Number.isFinite(nowMs) && nowMs > loginMs) {
      return Math.max(0, Math.round((nowMs - loginMs) / 60000));
    }
  }
  return 0;
}

export function buildWorkingHoursSummaryPipeline(match, { now = new Date() } = {}) {
  const asOf = now instanceof Date ? now : new Date(now);
  return [
    { $match: match },
    {
      $addFields: {
        effectiveWorkedMinutes: {
          $cond: [
            { $gt: [{ $ifNull: ["$workedMinutes", 0] }, 0] },
            { $ifNull: ["$workedMinutes", 0] },
            {
              $cond: [
                {
                  $and: [
                    { $eq: [{ $ifNull: ["$logoutTime", null] }, null] },
                    { $ne: [{ $ifNull: ["$loginTime", null] }, null] },
                  ],
                },
                {
                  $max: [
                    0,
                    {
                      $round: [
                        {
                          $divide: [{ $subtract: [asOf, "$loginTime"] }, 60000],
                        },
                        0,
                      ],
                    },
                  ],
                },
                0,
              ],
            },
          ],
        },
      },
    },
    {
      $group: {
        _id: "$employee",
        totalWorkedMinutes: { $sum: "$effectiveWorkedMinutes" },
        totalLateMinutes: { $sum: "$lateMinutes" },
        totalEarlyLeaveMinutes: { $sum: "$earlyLeaveMinutes" },
        totalOvertimeMinutes: { $sum: "$overtimeMinutes" },
        daysWorked: { $sum: { $cond: [{ $gt: ["$effectiveWorkedMinutes", 0] }, 1, 0] } },
        incompleteDays: { $sum: { $cond: ["$isIncomplete", 1, 0] } },
      },
    },
    {
      $lookup: {
        from: "employees",
        localField: "_id",
        foreignField: "_id",
        as: "employee",
      },
    },
    { $unwind: "$employee" },
    ...buildPayEstimateFields(),
    { $sort: { "employee.firstName": 1, "employee.lastName": 1 } },
  ];
}

export function buildDateRangeMatch(restaurantId, startDate, endDate) {
  const match = { restaurant: restaurantId };
  if (startDate && endDate) {
    const start = new Date(startDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(endDate);
    end.setHours(23, 59, 59, 999);
    match.date = { $gte: start, $lte: end };
  }
  return match;
}
