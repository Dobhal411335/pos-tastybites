"use client";

import React, { useState } from "react";
import { Plus, SlidersHorizontal, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useCart } from "@/context/CartContext";
import ProductConfigModal from "@/components/menu/ProductConfigModal";
import LoadingSkeleton from "@/components/menu/LoadingSkeleton";
import EmptyState from "@/components/menu/EmptyState";

function specialNeedsConfig(special) {
  if (!special) return false;
  if (special.hasModifiers) return true;
  const variants = special.variants || [];
  const addons = special.addons || [];
  const choices = special.choiceOptions || [];
  const dressings = special.dressingOptions || [];
  const customData = special.customData || [];
  const prep = special.preparationStyles || [];
  return (
    variants.length > 1 ||
    addons.length > 0 ||
    choices.length > 0 ||
    dressings.length > 0 ||
    customData.length > 0 ||
    prep.length > 0 ||
    variants.some(
      (v) =>
        (v.choiceOptions || []).length > 0 ||
        (v.dressingOptions || []).length > 0,
    )
  );
}

export default function TodaySpecialGrid({
  specials = [],
  isLoading = false,
  gridClassName = "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3",
}) {
  const { addToCart } = useCart();
  const [activeSpecial, setActiveSpecial] = useState(null);

  if (isLoading) {
    return <LoadingSkeleton />;
  }

  if (!specials || specials.length === 0) {
    return <EmptyState />;
  }

  const handleQuickAdd = (special) => {
    const sizeName = special.variants?.[0]?.size || "Standard";
    const unitPrice =
      Number(special.variants?.[0]?.price ?? special.price) || 0;
    const cartKey = `ts-${special.id}-${sizeName}`.replace(/\s+/g, "-");
    addToCart(
      {
        cartKey,
        id: special.id,
        menuItemId: special.id,
        name: special.name,
        price: unitPrice,
        image: special.image || "",
        selectedSize: sizeName,
        size: sizeName,
        sizes: sizeName && !/^standard$/i.test(sizeName) ? [sizeName] : [],
        selectedAddons: [],
        options: [],
        choiceSelections: [],
        dressingSelections: [],
        customDataSelections: [],
        addonChoiceSelections: [],
        preparationStyle: null,
        preparationStyleLabel: null,
        isTodaySpecial: true,
        category: "today-special",
        categoryName: "Today Special",
        productType: special.productType || "KITCHEN",
        productCode: special.productCode || "",
      },
      1,
    );
    toast.success(`${special.name} added to bag`);
  };

  return (
    <>
      <div className={gridClassName}>
        {specials.map((special) => {
          const variants = Array.isArray(special.variants)
            ? special.variants
            : [];
          const addons = Array.isArray(special.addons) ? special.addons : [];
          const dressings = Array.isArray(special.dressingOptions)
            ? special.dressingOptions
            : [];
          const choices = Array.isArray(special.choiceOptions)
            ? special.choiceOptions
            : [];
          const customData = Array.isArray(special.customData)
            ? special.customData
            : [];
          const prepStyles = (
            Array.isArray(special.preparationStyles)
              ? special.preparationStyles
              : []
          ).filter(Boolean);
          const needsConfig = specialNeedsConfig(special);
          const minPrice = Number(special.price) || 0;

          return (
            <article
              key={special.id}
              className="flex h-full flex-col rounded-2xl border border-rose-200/80 bg-white p-4 shadow-sm transition-all hover:border-rose-300 hover:shadow-md"
            >
              {/* Top row: code + Today Special badge */}
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  {special.productCode ? (
                    <span className="shrink-0 rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                      {special.productCode}
                    </span>
                  ) : null}
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-rose-700">
                    <Sparkles className="h-2.5 w-2.5" />
                    Today Special
                  </span>
                </div>
                <span className="shrink-0 text-base font-black tabular-nums text-primary">
                  {variants.length > 1 ? "From " : ""}${minPrice.toFixed(2)}
                </span>
              </div>

              {/* Name */}
              <h3 className="text-base font-bold leading-snug text-[var(--customer-ink)]">
                {special.name}
              </h3>

              {/* Description */}
              {special.description ? (
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--customer-muted)]">
                  {special.description}
                </p>
              ) : null}

              {/* Small text: sizes, sides, addons (one by one, max 2 + more) */}
              <div className="mt-2.5 space-y-2 text-[11px] text-zinc-600">
                {variants.length > 0 ? (
                  <div className="space-y-0.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">
                      Sizes
                    </p>
                    <ul className="space-y-0.5">
                      {variants.slice(0, 2).map((v, idx) => (
                        <li
                          key={`${special.id}-sz-${idx}`}
                          className="flex items-center justify-between gap-2 text-zinc-700"
                        >
                          <span className="truncate font-medium">
                            {v.size || "Standard"}
                          </span>
                          <span className="shrink-0 font-semibold tabular-nums text-zinc-900">
                            ${(Number(v.price) || 0).toFixed(2)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {variants.length > 2 ? (
                      <p className="text-[10px] font-bold text-rose-600">
                        +{variants.length - 2}{" "}
                        {variants.length - 2 === 1 ? "item" : "items"} more
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {prepStyles.length > 0 ? (
                  <div className="space-y-0.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">
                      {special.preparationStyleLabel?.trim() || "Sides"}
                    </p>
                    <ul className="space-y-0.5">
                      {prepStyles.slice(0, 2).map((style) => (
                        <li
                          key={`${special.id}-side-${style}`}
                          className="truncate font-medium text-zinc-700"
                        >
                          • {style}
                        </li>
                      ))}
                    </ul>
                    {prepStyles.length > 2 ? (
                      <p className="text-[10px] font-bold text-rose-600">
                        +{prepStyles.length - 2}{" "}
                        {prepStyles.length - 2 === 1 ? "item" : "items"} more
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {addons.length > 0 ? (
                  <div className="space-y-0.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">
                      Addons
                    </p>
                    <ul className="space-y-0.5">
                      {addons.slice(0, 2).map((addon, idx) => (
                        <li
                          key={`${special.id}-addon-${idx}`}
                          className="flex items-center justify-between gap-2 text-zinc-700"
                        >
                          <span className="truncate font-medium">
                            + {addon.name}
                          </span>
                          {Number(addon.price) > 0 ? (
                            <span className="shrink-0 font-semibold tabular-nums text-zinc-900">
                              +${Number(addon.price).toFixed(2)}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                    {addons.length > 2 ? (
                      <p className="text-[10px] font-bold text-rose-600">
                        +{addons.length - 2}{" "}
                        {addons.length - 2 === 1 ? "item" : "items"} more
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {(dressings.length > 0 ||
                  choices.length > 0 ||
                  customData.length > 0) ? (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {dressings.map((g) => (
                      <span
                        key={`${special.id}-dr-${g.name}`}
                        className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800"
                      >
                        {g.name}
                      </span>
                    ))}
                    {choices.map((g) => (
                      <span
                        key={`${special.id}-ch-${g.name}`}
                        className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-800"
                      >
                        {g.name}
                      </span>
                    ))}
                    {customData.map((g) => (
                      <span
                        key={`${special.id}-cd-${g.name}`}
                        className="rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-800"
                      >
                        {g.name}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>

              {/* Action button pinned at bottom */}
              <div className="mt-auto pt-4">
                {needsConfig ? (
                  <Button
                    type="button"
                    onClick={() => setActiveSpecial(special)}
                    className="h-10 w-full rounded-xl bg-rose-600 text-xs font-bold uppercase tracking-wide text-white hover:bg-rose-700"
                  >
                    <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
                    Customize &amp; Add
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={() => handleQuickAdd(special)}
                    className="h-10 w-full rounded-xl bg-primary text-xs font-bold uppercase tracking-wide text-white hover:bg-primary-hover"
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" />
                    Add to Bag
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <ProductConfigModal
        isOpen={Boolean(activeSpecial)}
        onClose={() => setActiveSpecial(null)}
        product={activeSpecial}
      />
    </>
  );
}
