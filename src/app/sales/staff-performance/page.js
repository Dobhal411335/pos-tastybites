"use client";

import React from "react";
import StaffPerformanceView from "@/components/reports/employees/StaffPerformanceView";

export default function SalesStaffPerformancePage() {
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <StaffPerformanceView mode="sales" />
    </div>
  );
}
