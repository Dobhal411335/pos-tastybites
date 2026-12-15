"use client";

import React from "react";
import PrinterManagementView from "@/components/printing/PrinterManagementView";

export default function SalesPrintersPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <PrinterManagementView mode="sales" />
    </div>
  );
}
