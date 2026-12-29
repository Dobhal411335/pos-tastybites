"use client";

import React from "react";
import { useRestaurantPublic } from "@/context/RestaurantPublicContext";
import Navbar from "@/components/sections/Navbar";
import Footer from "@/components/sections/Footer";
import OnlineOrderingDisabled from "@/components/ordering/OnlineOrderingDisabled";

/**
 * Wraps public landing / ordering pages and displays OnlineOrderingDisabled
 * whenever the admin has turned off online ordering for the restaurant.
 * Pass `initialDisabled` + `initialRestaurant` from a Server Component so
 * the correct view renders on frame 1 with zero flash.
 */
export default function OnlineOrderingGate({
  children,
  withChrome = true,
  initialDisabled = false,
  initialRestaurant = null,
}) {
  const { restaurant, loading } = useRestaurantPublic();
  const isDisabled = loading
    ? Boolean(initialDisabled)
    : restaurant?.onlineOrderingEnabled === false;

  if (isDisabled) {
    if (!withChrome) {
      return <OnlineOrderingDisabled initialRestaurant={initialRestaurant} />;
    }

    return (
      <div className="flex min-h-screen flex-col overflow-x-hidden bg-[var(--customer-surface)] text-[var(--customer-ink)] antialiased">
        <Navbar />
        <main className="flex-1">
          <OnlineOrderingDisabled initialRestaurant={initialRestaurant} />
        </main>
        <Footer />
      </div>
    );
  }

  return children;
}
