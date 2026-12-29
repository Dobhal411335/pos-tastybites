"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { ArrowRight, Percent, Sparkles } from "lucide-react";
import { usePublicMenu } from "@/hooks/usePublicMenu";
import WeekdayDiscountGrid from "@/components/menu/WeekdayDiscountGrid";
import TodaySpecialGrid from "@/components/menu/TodaySpecialGrid";

export default function LandingSpecialSections() {
  const { products, todaySpecials, dayDiscountContext, loading } =
    usePublicMenu();

  const weekdayLabel = dayDiscountContext?.weekday || "Today";

  const dayDiscountProducts = useMemo(
    () =>
      Array.isArray(products)
        ? products.filter((p) => Boolean(p?.dayDiscount))
        : [],
    [products],
  );

  const specialsList = useMemo(
    () => (Array.isArray(todaySpecials) ? todaySpecials : []),
    [todaySpecials],
  );

  if (loading) return null;
  if (dayDiscountProducts.length === 0 && specialsList.length === 0) {
    return null;
  }

  return (
    <>
      {dayDiscountProducts.length > 0 ? (
        <section
          className="w-full bg-[var(--customer-surface)] py-14"
          id="weekday-discounts"
        >
          <div className="mx-auto max-w-[1320px] px-5 lg:px-12">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-col">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-emerald-700">
                  <Percent className="h-3.5 w-3.5" />
                  Limited-Time Deal
                </span>
                <h2 className="text-2xl font-extrabold text-[var(--customer-ink)] sm:text-3xl">
                  {weekdayLabel} Discounts
                </h2>
                <p className="text-sm text-[var(--customer-muted)]">
                  Special pricing available for {weekdayLabel} orders.
                </p>
              </div>
              <Link
                href="/menu?filter=day-discount"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700 hover:text-emerald-800"
              >
                View all
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <WeekdayDiscountGrid
              products={dayDiscountProducts}
              isLoading={false}
              gridClassName="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4"
            />
          </div>
        </section>
      ) : null}

      {specialsList.length > 0 ? (
        <section
          className="w-full bg-[var(--customer-surface)] py-14"
          id="today-specials"
        >
          <div className="mx-auto max-w-[1320px] px-5 lg:px-12">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-col">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-rose-600">
                  <Sparkles className="h-3.5 w-3.5" />
                  Chef&apos;s Pick
                </span>
                <h2 className="text-2xl font-extrabold text-[var(--customer-ink)] sm:text-3xl">
                  Today&apos;s Special
                </h2>
                <p className="text-sm text-[var(--customer-muted)]">
                  Freshly prepared specials available today.
                </p>
              </div>
              <Link
                href="/menu?filter=today-special"
                className="inline-flex items-center gap-1.5 text-sm font-bold text-rose-600 hover:text-rose-700"
              >
                View all
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
            <TodaySpecialGrid
              specials={specialsList}
              isLoading={false}
              gridClassName="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4"
            />
          </div>
        </section>
      ) : null}
    </>
  );
}
