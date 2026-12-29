"use client";

import React from "react";
import { Clock, MapPin, Phone } from "lucide-react";
import { useRestaurantPublic } from "@/context/RestaurantPublicContext";

const FALLBACK_PHONE_DISPLAY = "(519) 235-0050";
const FALLBACK_PHONE_DIGITS = "5192350050";
const FALLBACK_ADDRESS = "345 Main Street South, Exeter, ON";
const FALLBACK_HOURS = "Tue–Sun: 11:30 AM – 10:00 PM (Mon: Closed)";

function formatHoursLabel(restaurant) {
  const hours = restaurant?.restaurantHours;
  if (Array.isArray(hours) && hours.length > 0) {
    const today = restaurant?.todayHours;
    if (today?.is24Hours) return "Open 24 hours today";
    if (today?.closed) return "Closed today — please call ahead for updates";
    if (today?.open && today?.close) {
      return `Today: ${today.open} – ${today.close}`;
    }
  }
  return FALLBACK_HOURS;
}

export default function OnlineOrderingDisabled({ initialRestaurant = null }) {
  const { restaurant } = useRestaurantPublic();
  const active = restaurant || initialRestaurant;

  const phoneDisplay =
    active?.phoneDisplay ||
    active?.contactNumbers?.[0] ||
    FALLBACK_PHONE_DISPLAY;
  const phoneDigits = String(active?.phone || phoneDisplay).replace(/\D/g, "") || FALLBACK_PHONE_DIGITS;
  const telHref = `tel:${phoneDigits.length === 10 ? `+1${phoneDigits}` : `+${phoneDigits}`}`;
  const address = active?.address || active?.officeAddresses?.[0] || FALLBACK_ADDRESS;
  const hoursLabel = formatHoursLabel(active);
  const customMessage = String(active?.onlineOrderingMessage || "").trim();
  const restaurantName = active?.name || "Tasty Bites";

  return (
    <div className="w-full bg-[var(--customer-surface)] text-[var(--customer-ink)]">
      {/* Hero Section */}
      <section className="relative flex min-h-[460px] w-full items-center overflow-hidden bg-zinc-950 md:min-h-[540px]">
        <img
          src="/online-ordering-paused.jpg"
          alt={`${restaurantName} freshly prepared dishes`}
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0d1c2e]/95 via-[#0d1c2e]/80 to-[#0d1c2e]/45" />

        <div className="relative z-10 mx-auto w-full max-w-7xl px-5 py-16 sm:px-8 md:px-12 md:py-24">
          <div className="max-w-2xl">
            <div className="mb-7 inline-flex items-center gap-2.5 rounded-full border border-white/20 bg-white/10 px-4 py-2 backdrop-blur-sm">
              <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
              <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-white">
                Online Ordering Temporarily Unavailable
              </span>
            </div>

            <h1 className="text-balance text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl md:text-5xl md:leading-[1.12]">
              We&apos;re Taking a Little Break from Online Orders
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-white/85 sm:text-lg">
              {customMessage ||
                "We're sorry for the inconvenience! We're currently not accepting online orders. Our team is working hard to serve you the best food and experience."}
            </p>
          </div>
        </div>
      </section>

      {/* Customer Information & Direct Contact Section */}
      <section className="py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 md:px-12">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-16">
            {/* Left Column: Call to Action */}
            <div className="space-y-5 lg:col-span-6">
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">
                Order by Phone or Visit Us
              </p>
              <h2 className="text-balance text-3xl font-bold tracking-tight text-[var(--customer-ink)] sm:text-4xl">
                Craving something delicious?
              </h2>
              <p className="max-w-lg text-base leading-relaxed text-[var(--customer-muted)] sm:text-lg">
                We&apos;d still love to serve you! Please contact {restaurantName}{" "}
                directly to check today&apos;s availability or place your order over the phone.
              </p>
              <div className="pt-2">
                <a
                  href={telHref}
                  className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-primary px-7 py-4 text-sm font-bold uppercase tracking-wide text-white shadow-sm transition-all hover:bg-primary-hover active:scale-[0.98] sm:w-auto"
                >
                  <Phone className="h-4 w-4" />
                  <span>Call the Restaurant</span>
                </a>
              </div>
            </div>

            {/* Right Column: Restaurant Details Card */}
            <div className="lg:col-span-6">
              <div className="divide-y divide-border rounded-2xl border border-border bg-white p-6 shadow-sm sm:p-8">
                <div className="flex items-start gap-4 pb-6">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <Phone className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--customer-muted)]">
                      Phone
                    </p>
                    <a
                      href={telHref}
                      className="mt-1 block text-xl font-semibold text-[var(--customer-ink)] transition-colors hover:text-primary"
                    >
                      {phoneDisplay}
                    </a>
                  </div>
                </div>

                <div className="flex items-start gap-4 py-6">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <MapPin className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--customer-muted)]">
                      Address
                    </p>
                    <p className="mt-1 text-lg font-semibold leading-snug text-[var(--customer-ink)]">
                      {address}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4 pt-6">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--customer-muted)]">
                      Opening Hours
                    </p>
                    <p className="mt-1 text-lg font-semibold leading-snug text-[var(--customer-ink)]">
                      {hoursLabel}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Closing Thank-You Note */}
      <section className="pb-16 sm:pb-24">
        <div className="mx-auto max-w-4xl px-5 sm:px-8 md:px-12">
          <div className="border-y border-border/80 py-9 text-center">
            <p className="text-balance text-base italic leading-relaxed text-[var(--customer-muted)] sm:text-lg">
              Thank you for your understanding and continued support. We look
              forward to serving you again soon!
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
