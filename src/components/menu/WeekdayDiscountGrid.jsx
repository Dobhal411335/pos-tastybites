"use client";

import React, { useState } from "react";
import { Plus, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useCart } from "@/context/CartContext";
import ProductConfigModal from "@/components/menu/ProductConfigModal";
import LoadingSkeleton from "@/components/menu/LoadingSkeleton";
import EmptyState from "@/components/menu/EmptyState";

function productNeedsConfig(product) {
  if (!product) return false;
  if (product.hasModifiers) return true;
  const variants = product.variants || [];
  const addons = product.addons || [];
  const choices = product.choiceOptions || [];
  const dressings = product.dressingOptions || [];
  const customData = product.customData || [];
  const prep = product.preparationStyles || [];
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

export default function WeekdayDiscountGrid({
  products = [],
  isLoading = false,
  gridClassName = "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3",
}) {
  const { addToCart } = useCart();
  const [activeProduct, setActiveProduct] = useState(null);

  if (isLoading) {
    return <LoadingSkeleton />;
  }

  if (!products || products.length === 0) {
    return <EmptyState />;
  }

  const handleQuickAdd = (product) => {
    const firstVar = product.variants?.[0] || {};
    const sizeName = firstVar.size || "Standard";
    const rawPrice = Number(firstVar.price ?? product.price) || 0;
    const discPrice =
      firstVar.discountedPrice != null
        ? Number(firstVar.discountedPrice)
        : product.discountedPrice != null
          ? Number(product.discountedPrice)
          : rawPrice;
    const cartKey = `dd-${product.id}-${sizeName}`.replace(/\s+/g, "-");
    addToCart(
      {
        cartKey,
        id: product.id,
        menuItemId: product.id,
        name: product.name,
        price: discPrice,
        originalPrice: discPrice < rawPrice ? rawPrice : null,
        dayDiscount: product.dayDiscount || null,
        image: product.image || "",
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
        category: product.category,
        categoryName: product.categoryName,
        productType: product.productType || "KITCHEN",
        productCode: product.productCode || "",
      },
      1,
    );
    toast.success(`${product.name} added to bag`);
  };

  return (
    <>
      <div className={gridClassName}>
        {products.map((product) => {
          const rule = product.dayDiscount;
          const variants = Array.isArray(product.variants)
            ? product.variants
            : [];
          const addons = Array.isArray(product.addons) ? product.addons : [];
          const dressings = Array.isArray(product.dressingOptions)
            ? product.dressingOptions
            : [];
          const choices = Array.isArray(product.choiceOptions)
            ? product.choiceOptions
            : [];
          const customData = Array.isArray(product.customData)
            ? product.customData
            : [];
          const prepStyles = (
            Array.isArray(product.preparationStyles)
              ? product.preparationStyles
              : []
          ).filter(Boolean);
          const needsConfig = productNeedsConfig(product);
          const rawBase = Number(product.price) || 0;
          const discBase =
            product.discountedPrice != null
              ? Number(product.discountedPrice)
              : rawBase;
          const hasDiscount = discBase < rawBase;

          return (
            <article
              key={product.id}
              className="flex h-full flex-col rounded-2xl border border-emerald-200/80 bg-white p-4 shadow-sm transition-all hover:border-emerald-400 hover:shadow-md"
            >
              {/* Row 1: product code + name */}
              <div className="flex items-center gap-2">
                {product.productCode ? (
                  <span className="shrink-0 rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {product.productCode}
                  </span>
                ) : null}
                <h3 className="min-w-0 truncate text-base font-bold leading-snug text-[var(--customer-ink)]">
                  {product.name}
                </h3>
              </div>

              {/* Row 2: price + discount text/percent */}
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="whitespace-nowrap text-base font-black tabular-nums text-emerald-700">
                    {variants.length > 1 ? "From " : ""}${discBase.toFixed(2)}
                  </span>
                  {hasDiscount ? (
                    <span className="text-[11px] font-semibold tabular-nums text-zinc-400 line-through">
                      ${rawBase.toFixed(2)}
                    </span>
                  ) : null}
                </div>
                {rule ? (
                  <span className="inline-flex shrink-0 items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-800">
                    {rule.badge || rule.shortLabel}
                  </span>
                ) : null}
              </div>

              {/* Description */}
              {product.description ? (
                <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--customer-muted)]">
                  {product.description}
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
                      {variants.slice(0, 2).map((v, idx) => {
                        const vRaw = Number(v.price) || 0;
                        const vDisc =
                          v.discountedPrice != null
                            ? Number(v.discountedPrice)
                            : vRaw;
                        const vHasDisc = vDisc < vRaw;
                        return (
                          <li
                            key={`${product.id}-sz-${idx}`}
                            className="flex items-center justify-between gap-2 text-zinc-700"
                          >
                            <span className="truncate font-medium">
                              {v.size || "Standard"}
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5 tabular-nums">
                              {vHasDisc ? (
                                <span className="text-[10px] font-medium text-zinc-400 line-through">
                                  ${vRaw.toFixed(2)}
                                </span>
                              ) : null}
                              <span className="font-semibold text-emerald-700">
                                ${vDisc.toFixed(2)}
                              </span>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                    {variants.length > 2 ? (
                      <p className="text-[10px] font-bold text-emerald-700">
                        +{variants.length - 2}{" "}
                        {variants.length - 2 === 1 ? "item" : "items"} more
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {prepStyles.length > 0 ? (
                  <div className="space-y-0.5">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-zinc-500">
                      {product.preparationStyleLabel?.trim() || "Sides"}
                    </p>
                    <ul className="space-y-0.5">
                      {prepStyles.slice(0, 2).map((style) => (
                        <li
                          key={`${product.id}-side-${style}`}
                          className="truncate font-medium text-zinc-700"
                        >
                          • {style}
                        </li>
                      ))}
                    </ul>
                    {prepStyles.length > 2 ? (
                      <p className="text-[10px] font-bold text-emerald-700">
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
                          key={`${product.id}-addon-${idx}`}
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
                      <p className="text-[10px] font-bold text-emerald-700">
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
                        key={`${product.id}-dr-${g.name}`}
                        className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800"
                      >
                        {g.name}
                      </span>
                    ))}
                    {choices.map((g) => (
                      <span
                        key={`${product.id}-ch-${g.name}`}
                        className="rounded bg-orange-50 px-1.5 py-0.5 text-[10px] font-semibold text-orange-800"
                      >
                        {g.name}
                      </span>
                    ))}
                    {customData.map((g) => (
                      <span
                        key={`${product.id}-cd-${g.name}`}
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
                    onClick={() => setActiveProduct(product)}
                    className="h-10 w-full rounded-xl bg-emerald-600 text-xs font-bold uppercase tracking-wide text-white hover:bg-emerald-700"
                  >
                    <SlidersHorizontal className="mr-1.5 h-3.5 w-3.5" />
                    Customize &amp; Add
                  </Button>
                ) : (
                  <Button
                    type="button"
                    onClick={() => handleQuickAdd(product)}
                    className="h-10 w-full rounded-xl bg-emerald-600 text-xs font-bold uppercase tracking-wide text-white hover:bg-emerald-700"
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
        isOpen={Boolean(activeProduct)}
        onClose={() => setActiveProduct(null)}
        product={activeProduct}
      />
    </>
  );
}
