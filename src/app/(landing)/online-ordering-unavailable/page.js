import React from "react";
import Navbar from "@/components/sections/Navbar";
import Footer from "@/components/sections/Footer";
import OnlineOrderingDisabled from "@/components/ordering/OnlineOrderingDisabled";

export const metadata = {
  title: "Online Ordering Temporarily Unavailable",
  description:
    "Online ordering is temporarily paused. Call the restaurant directly to place an order.",
};

export default function OnlineOrderingUnavailablePage() {
  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[var(--customer-surface)] text-[var(--customer-ink)] antialiased">
      <Navbar />
      <main className="flex-1">
        <OnlineOrderingDisabled />
      </main>
      <Footer />
    </div>
  );
}
