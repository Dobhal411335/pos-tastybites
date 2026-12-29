"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Percent, Sparkles } from "lucide-react";
import { usePublicMenu } from "@/hooks/usePublicMenu";
import { productImageSrc } from "@/lib/public/productImage";
import { LANDING_CATEGORY_LIMIT } from "@/lib/public/landingMenu";

export default function CategoryCarousel() {
  const {
    categories,
    products,
    todaySpecials,
    dayDiscountContext,
    loading,
  } = usePublicMenu();
  const [track, setTrack] = useState(null);
  const visible = categories.slice(0, LANDING_CATEGORY_LIMIT);
  const hasTodaySpecials =
    Array.isArray(todaySpecials) && todaySpecials.length > 0;
  const dayDiscountCount = products.filter((p) =>
    Boolean(p.dayDiscount),
  ).length;
  const weekdayLabel = dayDiscountContext?.weekday || "Today";

  const cards = (() => {
    const list = visible.map((cat) => ({ type: "category", cat }));
    const breakfastIdx = visible.findIndex((c) =>
      /all\s*day\s*breakfast/i.test(String(c.name || "")),
    );
    let insertAt = breakfastIdx >= 0 ? breakfastIdx + 1 : 0;
    if (hasTodaySpecials) {
      list.splice(insertAt, 0, {
        type: "today-special",
        count: todaySpecials.length,
      });
      insertAt += 1;
    }
    if (dayDiscountCount > 0) {
      list.splice(insertAt, 0, {
        type: "day-discount",
        count: dayDiscountCount,
        label: `${weekdayLabel} Discount`,
      });
    }
    return list;
  })();

  const scrollBy = useCallback(
    (delta) => {
      track?.scrollBy({ left: delta, behavior: "smooth" });
    },
    [track]
  );

  if (!loading && categories.length === 0) return null;

  return (
    <section className="w-full bg-[var(--customer-surface)] py-10" id="explore-menu">
      <div className="mx-auto max-w-[1320px] px-5 lg:px-12">
        <div className="mb-6 flex items-end justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-primary">
              Browse Selections
            </span>
            <h2 className="text-2xl font-extrabold text-[var(--customer-ink)] sm:text-3xl">
              Explore Our Menu
            </h2>
            <p className="text-sm text-[var(--customer-muted)]">
              Find something you&apos;ll love — then pick up the same day.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Previous categories"
              onClick={() => scrollBy(-300)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)]/30 bg-white text-[var(--customer-ink)] shadow-sm transition-colors hover:bg-[var(--customer-surface-container)]"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Next categories"
              onClick={() => scrollBy(300)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)]/30 bg-white text-[var(--customer-ink)] shadow-sm transition-colors hover:bg-[var(--customer-surface-container)]"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex gap-4 overflow-hidden">
            {Array.from({ length: 5 }).map((_, i) => (
              <div
                key={i}
                className="h-48 w-44 shrink-0 animate-pulse rounded-xl bg-[var(--customer-surface-container)]"
              />
            ))}
          </div>
        ) : (
          <div
            ref={setTrack}
            className="flex gap-4 overflow-x-auto scroll-smooth pb-2 scrollbar-none"
          >
            {cards.map((entry) => {
              if (entry.type === "day-discount") {
                return (
                  <Link
                    key="day-discount"
                    href="/menu?filter=day-discount"
                    className="group w-48 shrink-0 overflow-hidden rounded-xl border border-emerald-200 bg-white shadow-sm transition-all hover:border-emerald-400 hover:shadow-md sm:w-48"
                  >
                    <div className="flex h-32 items-center justify-center bg-gradient-to-br from-emerald-50 to-emerald-100/80 text-emerald-700 transition-colors group-hover:from-emerald-100 group-hover:to-emerald-200/70">
                      <Percent className="h-12 w-12 transition-transform duration-300 group-hover:scale-110" />
                    </div>
                    <div className="p-3 text-center">
                      <h3 className="text-sm font-bold text-emerald-800 transition-colors group-hover:text-emerald-900">
                        {entry.label}
                      </h3>
                      <span className="mt-1 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        {entry.count} {entry.count === 1 ? "item" : "items"}
                      </span>
                    </div>
                  </Link>
                );
              }

              if (entry.type === "today-special") {
                return (
                  <Link
                    key="today-special"
                    href="/menu?filter=today-special"
                    className="group w-48 shrink-0 overflow-hidden rounded-xl border border-rose-200 bg-white shadow-sm transition-all hover:border-rose-400 hover:shadow-md sm:w-48"
                  >
                    <div className="flex h-32 items-center justify-center bg-gradient-to-br from-rose-50 to-rose-100/80 text-rose-600 transition-colors group-hover:from-rose-100 group-hover:to-rose-200/70">
                      <Sparkles className="h-12 w-12 transition-transform duration-300 group-hover:scale-110" />
                    </div>
                    <div className="p-3 text-center">
                      <h3 className="text-sm font-bold text-rose-700 transition-colors group-hover:text-rose-800">
                        Today Special
                      </h3>
                      <span className="mt-1 inline-block rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                        {entry.count} {entry.count === 1 ? "item" : "items"}
                      </span>
                    </div>
                  </Link>
                );
              }

              const cat = entry.cat;
              return (
                <Link
                  key={cat.id}
                  href={`/menu?category=${encodeURIComponent(cat.slug)}`}
                  className="group w-48 shrink-0 overflow-hidden rounded-xl border border-[var(--border)]/20 bg-white shadow-sm transition-all hover:shadow-md sm:w-48"
                >
                  <div className="relative h-32 overflow-hidden bg-[var(--customer-surface-container)]">
                    <Image
                      src={productImageSrc(cat)}
                      alt={cat.name}
                      fill
                      sizes="192px"
                      className="object-cover transition-transform duration-500 group-hover:scale-110"
                    />
                  </div>
                  <div className="p-3 text-center">
                    <h3 className="text-sm font-bold text-[var(--customer-ink)] transition-colors group-hover:text-primary">
                      {cat.name}
                    </h3>
                    <span className="mt-1 inline-block rounded-full bg-[var(--customer-surface-container)] px-2 py-0.5 text-[11px] font-semibold text-[var(--customer-muted)]">
                      {cat.items} {cat.items === 1 ? "item" : "items"}
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
