"use client";

import React, { useMemo, useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { useCart } from "@/context/CartContext";
import { toast } from "sonner";
import {
  normalizeChoiceOptions,
  normalizeCustomData,
  normalizeDressingOptions,
  cartChoiceSelectionsKey,
  cartCustomDataSelectionsKey,
  cartDressingSelectionsKey,
  dressingSelectionsUnitTotal,
  mergeDressingSelections,
  normalizeAddonChoiceQtyMap,
  sumAddonChoiceQtyMap,
  buildAddonChoiceSelectionsFromQtyMaps,
  validateAddonNestedChoiceQtys,
  mergeChoiceSelections,
  choiceSelectionsUnitTotal,
  addonChoiceSelectionsLineTotal,
  getSubChoiceName,
  formatChoiceLabelWithQty,
} from "@/utils/productChoices";
import { cn } from "@/lib/utils";
import IngredientChips from "@/components/menu/IngredientChips";

function formatChoicePriceLabel(opt) {
  const name = getSubChoiceName(opt);
  const price = Math.round((Number(opt?.price) || 0) * 100) / 100;
  return price > 0 ? `${name} (+$${price.toFixed(2)})` : name;
}

const accordionItemClass =
  "min-w-0 overflow-hidden rounded border border-zinc-200 bg-white shadow-none";
const accordionTriggerClass =
  "px-3 py-3 text-md font-bold text-zinc-900 hover:no-underline hover:bg-zinc-50";
const accordionContentClass = "min-w-0 px-2.5 pt-2.5 pb-2.5";

function buildCartKey(parts) {
  return parts
    .map((part) => String(part ?? "").trim())
    .join("-")
    .replace(/\s+/g, "-");
}

function QtyStepper({
  value,
  onChange,
  min = 0,
  max = 99,
  disableIncrease = false,
  decreaseLabel = "Decrease quantity",
  increaseLabel = "Increase quantity",
}) {
  return (
    <div className="flex shrink-0 items-center justify-center gap-1">
      <button
        type="button"
        className="flex h-8 w-8 items-center justify-center rounded border bg-zinc-50 text-zinc-700 hover:bg-zinc-100 disabled:opacity-40"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={value <= min}
        aria-label={decreaseLabel}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="w-5 text-center text-sm font-bold tabular-nums text-zinc-900">
        {value}
      </span>
      <button
        type="button"
        className="flex h-8 w-8 items-center justify-center rounded border bg-zinc-50 text-zinc-700 hover:bg-zinc-100 disabled:opacity-40"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={disableIncrease || value >= max}
        aria-label={increaseLabel}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function addonKey(addon, index) {
  return String(addon?._id || addon?.id || addon?.name || index);
}

function buildDressingPayloadFromMap(groups, selectionMap = {}) {
  return groups
    .map((group, groupIndex) => {
      const groupMap = selectionMap[groupIndex] || {};
      const options = group.options
        .map((opt, optIndex) => {
          const picked = Array.isArray(groupMap[optIndex])
            ? groupMap[optIndex]
            : [];
          if (!picked.length) return null;
          return {
            name: opt.name,
            price: Number(opt.price) > 0 ? Number(opt.price) : 0,
            subOptions: picked,
          };
        })
        .filter(Boolean);
      if (!options.length) return null;
      return { name: group.name, options };
    })
    .filter(Boolean);
}

export default function ProductConfigModal({ isOpen, onClose, product }) {
  const { addToCart } = useCart();

  const variants = useMemo(() => {
    if (product?.variants?.length) return product.variants;
    if (product?.sizes?.length) {
      return product.sizes.map((s) => ({
        size: s.name,
        price:
          s.absolutePrice != null
            ? s.absolutePrice
            : (product.price || 0) + (s.price || 0),
        ingredients: Array.isArray(s.ingredients) ? s.ingredients : [],
        choiceOptions: Array.isArray(s.choiceOptions) ? s.choiceOptions : [],
        dressingOptions: Array.isArray(s.dressingOptions)
          ? s.dressingOptions
          : [],
      }));
    }
    return [
      {
        size: "Standard",
        price: Number(product?.price) || 0,
        ingredients: [],
        choiceOptions: [],
        dressingOptions: [],
      },
    ];
  }, [product]);

  const maxVariants = useMemo(() => {
    const raw = Math.floor(Number(product?.maxVariants) || 0);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  }, [product]);

  const addons = useMemo(
    () => (Array.isArray(product?.addons) ? product.addons : []),
    [product],
  );
  const dressingGroups = useMemo(
    () => normalizeDressingOptions(product?.dressingOptions),
    [product],
  );
  const customDataGroups = useMemo(
    () => normalizeCustomData(product?.customData),
    [product],
  );
  const choiceOptions = useMemo(
    () => normalizeChoiceOptions(product?.choiceOptions),
    [product],
  );
  const prepStyles = useMemo(
    () =>
      (Array.isArray(product?.preparationStyles)
        ? product.preparationStyles
        : []
      ).filter(Boolean),
    [product],
  );

  const [variantQtyBySize, setVariantQtyBySize] = useState({});
  const [addonQtyById, setAddonQtyById] = useState({});
  /** { [groupIndex]: { [optIndex]: string[] } } */
  const [dressingSelections, setDressingSelections] = useState({});
  /** { [variantKey]: { [groupIndex]: { [optIndex]: string[] } } } */
  const [variantDressingSelections, setVariantDressingSelections] = useState(
    {},
  );
  /** { [groupName]: string } single-select radio per custom-data group */
  const [customDataSelections, setCustomDataSelections] = useState({});
  /** { [groupName]: string[] } multi-select checkboxes per choice group */
  const [choiceSelections, setChoiceSelections] = useState({});
  /** { [groupName]: { [optName]: string } } */
  const [productSubOptions, setProductSubOptions] = useState({});
  /** { [variantKey]: { [groupName]: string[] } } */
  const [variantChoiceSelections, setVariantChoiceSelections] = useState({});
  /** { [variantKey]: { [groupName]: { [optName]: string } } } */
  const [variantSubOptions, setVariantSubOptions] = useState({});
  const [preparationStyle, setPreparationStyle] = useState("");
  const [configuredProductId, setConfiguredProductId] = useState(null);

  const productId = product?.id || product?._id || null;
  if (productId && productId !== configuredProductId) {
    const initialVariantQty = {};
    variants.forEach((_, idx) => {
      initialVariantQty[String(idx)] = variants.length === 1 ? 1 : 0;
    });
    setConfiguredProductId(productId);
    setVariantQtyBySize(initialVariantQty);
    setAddonQtyById({});
    setDressingSelections({});
    setVariantDressingSelections({});
    setCustomDataSelections({});
    setChoiceSelections({});
    setProductSubOptions({});
    setVariantChoiceSelections({});
    setVariantSubOptions({});
    setPreparationStyle("");
  }

  const variantEntries = Object.entries(variantQtyBySize).filter(
    ([, qty]) => Number(qty) > 0,
  );
  const selectedVariantCount = variantEntries.length;
  const addonEntries = Object.entries(addonQtyById).filter(
    ([, entry]) => entry?.qty > 0 && entry?.addon,
  );

  const addonChoiceErrors = useMemo(() => {
    const errors = [];
    for (const [, entry] of Object.entries(addonQtyById)) {
      if (!(entry?.qty > 0) || !entry?.addon) continue;
      const nested = normalizeChoiceOptions(entry.addon?.choiceOptions);
      if (!nested.length) continue;
      const check = validateAddonNestedChoiceQtys(
        entry.addon,
        entry.qty,
        entry.choicesByGroup || {},
      );
      if (!check.ok) {
        errors.push(
          ...(check.errors || []).map((err) => ({
            addonName: entry.addon?.name,
            ...err,
          })),
        );
      }
    }
    return errors;
  }, [addonQtyById]);

  const productCustomDataPayload = customDataGroups
    .map((group) => {
      const picked = String(customDataSelections[group.name] || "").trim();
      return {
        name: group.name,
        subChoices: picked ? [picked] : [],
      };
    })
    .filter((group) => group.subChoices.length > 0);

  const productChoicePayload = useMemo(
    () =>
      normalizeChoiceOptions(choiceOptions)
        .map((group) => {
          const labels = (choiceSelections[group.name] || [])
            .map((label) => getSubChoiceName(label))
            .filter(Boolean);
          const subChoices = labels
            .map((label) => {
              const opt = group.subChoices.find(
                (sub) => sub.name.toLowerCase() === label.toLowerCase(),
              );
              if (!opt) return null;
              const subOption = String(
                productSubOptions[group.name]?.[opt.name] || "",
              ).trim();
              return {
                name: opt.name,
                price: Number(opt.price) || 0,
                qty: 1,
                ...(subOption ? { subOption } : {}),
              };
            })
            .filter(Boolean);
          return { name: group.name, subChoices };
        })
        .filter((group) => group.subChoices.length > 0),
    [choiceOptions, choiceSelections, productSubOptions],
  );

  const productDressingPayload = useMemo(
    () => buildDressingPayloadFromMap(dressingGroups, dressingSelections),
    [dressingGroups, dressingSelections],
  );

  const previewTotal = useMemo(() => {
    let total = 0;
    for (const [key, qty] of Object.entries(variantQtyBySize)) {
      if (!(Number(qty) > 0)) continue;
      const variant = variants[Number(key)];
      const selected = variantChoiceSelections[key] || {};
      const variantPicks = normalizeChoiceOptions(variant?.choiceOptions)
        .map((group) => {
          const label = getSubChoiceName((selected[group.name] || [])[0]);
          if (!label) return null;
          const opt = group.subChoices.find(
            (sub) => sub.name.toLowerCase() === label.toLowerCase(),
          );
          if (!opt) return null;
          const subOption = String(
            variantSubOptions[key]?.[group.name]?.[opt.name] || "",
          ).trim();
          return {
            name: group.name,
            subChoices: [
              {
                name: opt.name,
                price: Number(opt.price) || 0,
                qty: 1,
                ...(subOption ? { subOption } : {}),
              },
            ],
          };
        })
        .filter(Boolean);
      const lineChoices = mergeChoiceSelections(
        productChoicePayload,
        variantPicks,
      );
      const variantDressingGroups = normalizeDressingOptions(
        variant?.dressingOptions,
      );
      const variantDressingPicks = buildDressingPayloadFromMap(
        variantDressingGroups,
        variantDressingSelections[key] || {},
      );
      const lineDressings = mergeDressingSelections(
        productDressingPayload,
        variantDressingPicks,
      );
      const variantRawPrice = Number(variant?.price) || 0;
      const variantDiscPrice =
        variant?.discountedPrice != null
          ? Number(variant.discountedPrice)
          : variantRawPrice;
      const unit =
        variantDiscPrice +
        choiceSelectionsUnitTotal({ choiceSelections: lineChoices }) +
        dressingSelectionsUnitTotal({ dressingSelections: lineDressings });
      total += unit * Number(qty);
    }
    for (const entry of Object.values(addonQtyById)) {
      if (!(entry?.qty > 0) || !entry?.addon) continue;
      const addonChoices = buildAddonChoiceSelectionsFromQtyMaps(
        entry.addon,
        entry.choicesByGroup || {},
      );
      total +=
        (Number(entry.addon?.price) || 0) * Number(entry.qty) +
        addonChoiceSelectionsLineTotal({
          addonChoiceSelections: addonChoices,
        });
    }
    return total;
  }, [
    variantQtyBySize,
    addonQtyById,
    variants,
    productChoicePayload,
    productDressingPayload,
    variantChoiceSelections,
    variantSubOptions,
    variantDressingSelections,
  ]);

  if (!product) return null;

  const canSelectVariant = (key) => {
    const current = Math.max(
      0,
      Math.floor(Number(variantQtyBySize[key]) || 0),
    );
    if (current > 0) return true;
    if (maxVariants <= 0) return true;
    return selectedVariantCount < maxVariants;
  };

  const setVariantQty = (key, qty) => {
    const nextQty = Math.max(0, Math.floor(Number(qty) || 0));
    if (nextQty > 0 && !canSelectVariant(key)) {
      toast.error(`You can select up to ${maxVariants} variant(s).`);
      return;
    }
    setVariantQtyBySize((prev) => ({ ...prev, [key]: nextQty }));
  };

  const ensureVariantSelected = (key) => {
    const current = Math.max(
      0,
      Math.floor(Number(variantQtyBySize[key]) || 0),
    );
    if (current > 0) return true;
    if (!canSelectVariant(key)) {
      toast.error(`You can select up to ${maxVariants} variant(s).`);
      return false;
    }
    setVariantQtyBySize((prev) => ({ ...prev, [key]: 1 }));
    return true;
  };

  const setAddonQty = (key, addon, qty) => {
    const nextQty = Math.max(0, qty);
    setAddonQtyById((prev) => {
      const prevEntry = prev[key] || { addon, qty: 0, choicesByGroup: {} };
      const nested = normalizeChoiceOptions(addon?.choiceOptions);
      let choicesByGroup = prevEntry.choicesByGroup || {};

      if (nextQty === 0) {
        choicesByGroup = {};
      } else if (nested.length > 0) {
        const clamped = {};
        for (let groupIndex = 0; groupIndex < nested.length; groupIndex += 1) {
          const map = normalizeAddonChoiceQtyMap(choicesByGroup[groupIndex]);
          let remaining = nextQty;
          const nextMap = {};
          for (const [sub, count] of Object.entries(map)) {
            if (remaining <= 0) break;
            const take = Math.min(count, remaining);
            if (take > 0) {
              nextMap[sub] = take;
              remaining -= take;
            }
          }
          clamped[groupIndex] = nextMap;
        }
        choicesByGroup = clamped;
      }

      return {
        ...prev,
        [key]: {
          addon,
          qty: nextQty,
          choicesByGroup,
        },
      };
    });
  };

  const toggleProductChoice = (groupName, subChoice) => {
    setChoiceSelections((prev) => {
      const current = prev[groupName] || [];
      if (current.includes(subChoice)) {
        setProductSubOptions((subPrev) => {
          const groupMap = { ...(subPrev[groupName] || {}) };
          delete groupMap[subChoice];
          return { ...subPrev, [groupName]: groupMap };
        });
        return { ...prev, [groupName]: current.filter((c) => c !== subChoice) };
      }
      return { ...prev, [groupName]: [...current, subChoice] };
    });
  };

  const selectProductSubOption = (groupName, optName, subOption) => {
    setProductSubOptions((prev) => {
      const groupMap = prev[groupName] || {};
      const nextVal = groupMap[optName] === subOption ? "" : subOption;
      const nextGroupMap = { ...groupMap };
      if (!nextVal) delete nextGroupMap[optName];
      else nextGroupMap[optName] = nextVal;
      return { ...prev, [groupName]: nextGroupMap };
    });
    setChoiceSelections((prev) => {
      const current = prev[groupName] || [];
      if (current.includes(optName)) return prev;
      return { ...prev, [groupName]: [...current, optName] };
    });
  };

  /** Per-variant choice groups are single-select (radio). */
  const selectVariantChoice = (variantKey, groupName, subChoice) => {
    if (!ensureVariantSelected(variantKey)) return;
    setVariantChoiceSelections((prev) => {
      const groupMap = prev[variantKey] || {};
      return {
        ...prev,
        [variantKey]: { ...groupMap, [groupName]: [subChoice] },
      };
    });
  };

  const selectVariantSubOption = (variantKey, groupName, optName, subOption) => {
    if (!ensureVariantSelected(variantKey)) return;
    setVariantSubOptions((prev) => {
      const varMap = prev[variantKey] || {};
      const groupMap = varMap[groupName] || {};
      const nextVal = groupMap[optName] === subOption ? "" : subOption;
      const nextGroupMap = { ...groupMap };
      if (!nextVal) delete nextGroupMap[optName];
      else nextGroupMap[optName] = nextVal;
      return {
        ...prev,
        [variantKey]: { ...varMap, [groupName]: nextGroupMap },
      };
    });
    setVariantChoiceSelections((prev) => {
      const groupMap = prev[variantKey] || {};
      return {
        ...prev,
        [variantKey]: { ...groupMap, [groupName]: [optName] },
      };
    });
  };

  const toggleDressingSubOption = (
    groupIndex,
    optIndex,
    subOption,
    maxSelect = 0,
  ) => {
    const groupMap = dressingSelections[groupIndex] || {};
    const currentList = Array.isArray(groupMap[optIndex])
      ? groupMap[optIndex]
      : [];
    const exists = currentList.includes(subOption);

    if (!exists && maxSelect > 0) {
      const totalSelected = Object.values(groupMap).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0,
      );
      if (totalSelected >= maxSelect) {
        toast.error(`You can select up to ${maxSelect} option(s).`);
        return;
      }
    }

    setDressingSelections((prev) => {
      const prevGroup = prev[groupIndex] || {};
      const prevList = Array.isArray(prevGroup[optIndex])
        ? prevGroup[optIndex]
        : [];
      const nextList = prevList.includes(subOption)
        ? prevList.filter((s) => s !== subOption)
        : [...prevList, subOption];
      const nextGroup = { ...prevGroup };
      if (nextList.length > 0) nextGroup[optIndex] = nextList;
      else delete nextGroup[optIndex];
      return {
        ...prev,
        [groupIndex]: nextGroup,
      };
    });
  };

  const toggleVariantDressingSubOption = (
    variantKey,
    groupIndex,
    optIndex,
    subOption,
    maxSelect = 0,
  ) => {
    if (!ensureVariantSelected(variantKey)) return;
    const varMap = variantDressingSelections[variantKey] || {};
    const groupMap = varMap[groupIndex] || {};
    const currentList = Array.isArray(groupMap[optIndex])
      ? groupMap[optIndex]
      : [];
    const exists = currentList.includes(subOption);

    if (!exists && maxSelect > 0) {
      const totalSelected = Object.values(groupMap).reduce(
        (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
        0,
      );
      if (totalSelected >= maxSelect) {
        toast.error(`You can select up to ${maxSelect} option(s).`);
        return;
      }
    }

    setVariantDressingSelections((prev) => {
      const prevVar = prev[variantKey] || {};
      const prevGroup = prevVar[groupIndex] || {};
      const prevList = Array.isArray(prevGroup[optIndex])
        ? prevGroup[optIndex]
        : [];
      const nextList = prevList.includes(subOption)
        ? prevList.filter((s) => s !== subOption)
        : [...prevList, subOption];
      const nextGroup = { ...prevGroup };
      if (nextList.length > 0) nextGroup[optIndex] = nextList;
      else delete nextGroup[optIndex];
      return {
        ...prev,
        [variantKey]: {
          ...prevVar,
          [groupIndex]: nextGroup,
        },
      };
    });
  };

  const toggleCustomDataChoice = (groupName, choice) => {
    setCustomDataSelections((prev) => {
      const current = prev[groupName] || "";
      return {
        ...prev,
        [groupName]: current === choice ? "" : choice,
      };
    });
  };

  const buildPricedSelections = (
    catalogGroups,
    pickedByName,
    { single = false, getSubOption } = {},
  ) =>
    normalizeChoiceOptions(catalogGroups)
      .map((group) => {
        const raw = pickedByName(group.name) || [];
        const labels = (single ? raw.slice(0, 1) : raw)
          .map((label) => getSubChoiceName(label))
          .filter(Boolean);
        const subChoices = labels
          .map((label) => {
            const opt = group.subChoices.find(
              (sub) => sub.name.toLowerCase() === label.toLowerCase(),
            );
            if (!opt) return null;
            const subOption = String(
              getSubOption?.(group.name, opt.name) || "",
            ).trim();
            return {
              name: opt.name,
              price: Number(opt.price) || 0,
              qty: 1,
              ...(subOption ? { subOption } : {}),
            };
          })
          .filter(Boolean);
        return { name: group.name, subChoices };
      })
      .filter((group) => group.subChoices.length > 0);

  const buildVariantChoicePayload = (variantKey, variant) => {
    const selected = variantChoiceSelections[variantKey] || {};
    return buildPricedSelections(
      variant?.choiceOptions,
      (groupName) => selected[groupName] || [],
      {
        single: true,
        getSubOption: (groupName, optName) =>
          variantSubOptions[variantKey]?.[groupName]?.[optName] || "",
      },
    );
  };

  const setAddonSubChoiceQty = (key, addon, groupIndex, subChoice, nextQty) => {
    setAddonQtyById((prev) => {
      const entry = prev[key] || { addon, qty: 0, choicesByGroup: {} };
      const addonQty = Number(entry.qty) || 0;
      if (addonQty <= 0) return prev;

      const groupMap = normalizeAddonChoiceQtyMap(
        entry.choicesByGroup?.[groupIndex],
      );
      const current = Number(groupMap[subChoice]) || 0;
      const others = sumAddonChoiceQtyMap(groupMap) - current;
      const capped = Math.max(
        0,
        Math.min(
          Math.floor(Number(nextQty) || 0),
          Math.max(0, addonQty - others),
        ),
      );

      const nextMap = { ...groupMap };
      if (capped <= 0) delete nextMap[subChoice];
      else nextMap[subChoice] = capped;

      return {
        ...prev,
        [key]: {
          ...entry,
          addon,
          choicesByGroup: {
            ...(entry.choicesByGroup || {}),
            [groupIndex]: nextMap,
          },
        },
      };
    });
  };

  const handleAddToCart = () => {
    if (variants.length > 0 && variantEntries.length === 0) {
      toast.error("Select at least one variant quantity.");
      return;
    }
    if (variantEntries.length === 0 && addonEntries.length === 0) {
      toast.error("Select a variant or extra.");
      return;
    }
    if (maxVariants > 0 && variantEntries.length > maxVariants) {
      toast.error(`You can select up to ${maxVariants} variant(s).`);
      return;
    }

    for (const [, entry] of addonEntries) {
      const nested = normalizeChoiceOptions(entry.addon?.choiceOptions);
      if (!nested.length) continue;
      const check = validateAddonNestedChoiceQtys(
        entry.addon,
        entry.qty,
        entry.choicesByGroup || {},
      );
      if (!check.ok) {
        toast.error(
          check.errors[0]?.message ||
            `Nested choices for ${entry.addon?.name || "addon"} must equal addon quantity.`,
        );
        return;
      }
    }

    const customDataKey = cartCustomDataSelectionsKey(productCustomDataPayload);
    const prep = preparationStyle || "";
    const prepLabel = product?.preparationStyleLabel?.trim() || null;

    variantEntries.forEach(([key, qty]) => {
      const variant = variants[Number(key)];
      if (!variant) return;
      const sizeName = variant.size || "Standard";
      const lineChoiceSelections = mergeChoiceSelections(
        productChoicePayload,
        buildVariantChoicePayload(key, variant),
      );
      const variantDressingGroups = normalizeDressingOptions(
        variant?.dressingOptions,
      );
      const variantDressingPayload = buildDressingPayloadFromMap(
        variantDressingGroups,
        variantDressingSelections[key] || {},
      );
      const lineDressingSelections = mergeDressingSelections(
        productDressingPayload,
        variantDressingPayload,
      );
      const choiceKey = cartChoiceSelectionsKey(lineChoiceSelections);
      const dressingKey = cartDressingSelectionsKey(lineDressingSelections);
      const cartKey = buildCartKey([
        product.id,
        sizeName,
        choiceKey,
        dressingKey,
        customDataKey,
        prep,
      ]);

      const rawVariantPrice = Number(variant.price) || 0;
      const discVariantPrice =
        variant.discountedPrice != null
          ? Number(variant.discountedPrice)
          : rawVariantPrice;
      addToCart(
        {
          cartKey,
          id: product.id,
          menuItemId: product.id,
          name: product.name,
          price: discVariantPrice,
          originalPrice:
            discVariantPrice < rawVariantPrice ? rawVariantPrice : null,
          dayDiscount: product.dayDiscount || null,
          image: product.image,
          selectedSize: sizeName,
          size: sizeName,
          sizes: sizeName && !/^standard$/i.test(sizeName) ? [sizeName] : [],
          selectedAddons: [],
          options: prep ? [prep] : [],
          choiceSelections: lineChoiceSelections,
          dressingSelections: lineDressingSelections,
          customDataSelections: productCustomDataPayload,
          addonChoiceSelections: [],
          preparationStyle: prep || null,
          preparationStyleLabel: prep ? prepLabel : null,
          noteWithout: "",
          noteAdd: "",
          notes: "",
          isTodaySpecial: Boolean(product.isTodaySpecial),
          category: product.isTodaySpecial
            ? "Today Special"
            : product.category,
          categoryName: product.isTodaySpecial
            ? "Today Special"
            : product.categoryName,
          productType: product.productType,
          productCode: product.productCode || "",
          modifier: [
            sizeName !== "Standard" ? `Size: ${sizeName}` : null,
            prep || null,
          ]
            .filter(Boolean)
            .join(" | "),
        },
        qty,
      );
    });

    addonEntries.forEach(([, entry]) => {
      const addon = entry.addon;
      const addonChoices = buildAddonChoiceSelectionsFromQtyMaps(
        addon,
        entry.choicesByGroup || {},
      );
      const addonChoiceKey = cartChoiceSelectionsKey(addonChoices);
      const choiceSummary = addonChoices
        .map(
          (group) =>
            `${group.name}: ${group.subChoices
              .map((opt) => {
                const label = formatChoiceLabelWithQty(opt.name, opt.qty);
                const linePrice =
                  Math.round(Number(opt.price) * Number(opt.qty) * 100) / 100;
                return linePrice > 0
                  ? `${label} (+$${linePrice.toFixed(2)})`
                  : label;
              })
              .join(", ")}`,
        )
        .join(" · ");
      const cartKey = buildCartKey([
        product.id,
        "Extra",
        addon.name,
        addonChoiceKey,
      ]);

      addToCart(
        {
          cartKey,
          id: product.id,
          menuItemId: product.id,
          name: addon.name || product.name,
          price: Number(addon.price) || 0,
          image: product.image,
          selectedSize: "Extra",
          size: "Extra",
          sizes: [],
          selectedAddons: [addon.name],
          options: [addon.name],
          choiceSelections: [],
          dressingSelections: [],
          customDataSelections: [],
          addonChoiceSelections: addonChoices,
          preparationStyle: null,
          preparationStyleLabel: null,
          noteWithout: "",
          noteAdd: "",
          notes: "",
          isTodaySpecial: Boolean(product.isTodaySpecial),
          category: product.isTodaySpecial
            ? "Today Special"
            : product.category,
          categoryName: product.isTodaySpecial
            ? "Today Special"
            : product.categoryName,
          productType: product.productType,
          productCode: product.productCode || "",
          modifier: choiceSummary || undefined,
          parentProductName: product.name,
        },
        entry.qty,
      );
    });

    toast.success(`${product.name} added to cart`);
    onClose();
  };

  const codeMatch = String(product.name || "").match(/^([A-Z]?\d+)\s+(.+)$/);
  const productCode = product.productCode || codeMatch?.[1] || "";
  const productTitle = codeMatch?.[2] || product.name;

  const sectionIds = [
    ...(variants.length > 0 ? ["variants"] : []),
    ...(prepStyles.length > 0 ? ["preparation"] : []),
    ...dressingGroups.map((group, i) => `dressing-${i}-${group.name}`),
    ...customDataGroups.map((group, i) => `custom-${i}-${group.name}`),
    ...choiceOptions.map((group, i) => `choice-${i}-${group.name}`),
    ...(addons.length > 0 ? ["addons"] : []),
  ];

  const defaultOpen = sectionIds.includes("variants")
    ? ["variants"]
    : sectionIds[0]
      ? [sectionIds[0]]
      : [];

  const sectionColumns = [
    sectionIds.filter((id) => id === "variants"),
    sectionIds.filter((id) => id !== "variants" && id !== "addons"),
    sectionIds.filter((id) => id === "addons"),
  ].filter((col) => col.length > 0);

  const columnCount = Math.max(1, sectionColumns.length);
  const modalMaxWidthClass =
    columnCount === 1
      ? "sm:max-w-[560px]"
      : columnCount === 2
        ? "sm:max-w-[1040px]"
        : "sm:max-w-[1440px]";
  const optionsGridClass =
    columnCount === 1
      ? "flex flex-col gap-3 md:grid md:h-full md:min-h-0 md:grid-cols-1"
      : columnCount === 2
        ? "flex flex-col gap-3 md:grid md:h-full md:min-h-0 md:grid-cols-2"
        : "flex flex-col gap-3 md:grid md:h-full md:min-h-0 md:grid-cols-2 lg:grid-cols-3";

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className={cn(
          "flex h-[85dvh] max-h-[calc(100dvh-1rem)] w-[calc(100vw-2rem)] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border-0 bg-white p-0 shadow-2xl",
          modalMaxWidthClass,
        )}
      >
        <div className="flex shrink-0 items-center justify-between rounded-t-2xl border-b border-zinc-200 bg-zinc-50 p-4">
          <div className="min-w-0 pr-4">
            <DialogTitle className="text-lg font-bold text-zinc-900">
              {productCode ? (
                <span className="mr-2 inline-block rounded border-2 border-zinc-900 bg-zinc-900 px-2 py-0.5 text-sm text-white align-middle">
                  {productCode}
                </span>
              ) : null}
              {product.isTodaySpecial ? (
                <span className="mr-2 inline-block rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-rose-700 align-middle">
                  Today Special
                </span>
              ) : null}
              <span className="align-middle">{productTitle}</span>
              {!product.isTodaySpecial && product.dayDiscount ? (
                <span className="ml-2 inline-flex items-center rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800 align-middle">
                  {product.dayDiscount.dayOfWeek} ·{" "}
                  {product.dayDiscount.badge || product.dayDiscount.shortLabel}
                </span>
              ) : null}
            </DialogTitle>
            <p className="mt-0.5 text-sm font-medium text-zinc-500">
              Select variations and extras
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-800"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 md:overflow-hidden md:p-5">
          <div className={optionsGridClass}>
            {sectionColumns.map((columnSectionIds, columnIndex) => (
              <div
                key={`${productId || "product"}-col-${columnIndex}`}
                className="min-w-0 shrink-0 md:h-full md:min-h-0 md:shrink md:overflow-y-auto md:pr-1"
              >
                <Accordion
                  key={`${productId || "product-config"}-${columnIndex}`}
                  type="multiple"
                  defaultValue={defaultOpen.filter((id) =>
                    columnSectionIds.includes(id),
                  )}
                  className="min-w-0 space-y-3"
                >
                  {variants.length > 0 &&
                    columnSectionIds.includes("variants") && (
                      <AccordionItem
                        value="variants"
                        className={accordionItemClass}
                      >
                        <AccordionTrigger className={accordionTriggerClass}>
                          <span className="flex flex-col items-start gap-0.5 text-left">
                            <span className="flex items-center gap-2">
                              <span>Variants</span>
                              {maxVariants > 0 ? (
                                <span className="rounded-full border border-zinc-300 bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-800">
                                  Max {maxVariants} ({selectedVariantCount}/
                                  {maxVariants})
                                </span>
                              ) : null}
                            </span>
                            {maxVariants > 0 ? (
                              <span className="text-[11px] font-medium text-zinc-500">
                                {maxVariants === 1
                                  ? "You can select only one variant"
                                  : `You can select up to ${maxVariants} variants`}
                              </span>
                            ) : null}
                          </span>
                        </AccordionTrigger>
                        <AccordionContent className={accordionContentClass}>
                          <div className="mb-2 flex min-w-0 gap-1 overflow-hidden border-b border-zinc-200 px-1 pb-2 text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                            <div className="min-w-0 flex-1">Option</div>
                            <div className="w-20 text-center">Qty</div>
                            <div className="w-16 text-right">Price</div>
                          </div>
                          <div className="grid min-w-0 gap-2">
                            {variants.map((v, idx) => {
                              const key = String(idx);
                              const qty = Number(variantQtyBySize[key]) || 0;
                              const isChecked = qty > 0;
                              const price = Number(v.price) || 0;
                              const discPrice =
                                v.discountedPrice != null
                                  ? Number(v.discountedPrice)
                                  : price;
                              const hasVariantDiscount = discPrice < price;
                              const isVariantLimitReached =
                                !isChecked &&
                                maxVariants > 0 &&
                                selectedVariantCount >= maxVariants;
                              const variantChoiceGroups =
                                normalizeChoiceOptions(v.choiceOptions);
                              const variantDressingGroups =
                                normalizeDressingOptions(v.dressingOptions);

                              return (
                                <div
                                  key={key}
                                  className={cn(
                                    "min-w-0 overflow-hidden rounded-lg border p-3 transition-colors",
                                    isChecked
                                      ? "border-primary bg-primary/5"
                                      : "border-zinc-200",
                                  )}
                                >
                                  <div className="flex min-w-0 items-center gap-1 overflow-hidden">
                                    <div className="min-w-0 flex-1 overflow-hidden text-[13px] font-bold text-zinc-900">
                                      <span className="line-clamp-2 break-words">
                                        {v.size || "Standard"}
                                      </span>
                                    </div>
                                    <QtyStepper
                                      value={qty}
                                      disableIncrease={isVariantLimitReached}
                                      decreaseLabel={`Decrease ${v.size || "Standard"}`}
                                      increaseLabel={`Increase ${v.size || "Standard"}`}
                                      onChange={(next) =>
                                        setVariantQty(key, next)
                                      }
                                    />
                                    <div className="w-16 shrink-0 text-right text-[13px] font-bold tabular-nums text-zinc-900">
                                      <div
                                        className={
                                          hasVariantDiscount
                                            ? "text-emerald-700"
                                            : undefined
                                        }
                                      >
                                        ${discPrice.toFixed(2)}
                                      </div>
                                      {hasVariantDiscount ? (
                                        <div className="text-[10px] font-semibold text-zinc-400 line-through">
                                          ${price.toFixed(2)}
                                        </div>
                                      ) : null}
                                    </div>
                                  </div>

                                  <IngredientChips
                                    ingredients={v.ingredients}
                                    label="Includes"
                                  />

                                  {variantChoiceGroups.length > 0 && (
                                    <div className="mt-3 space-y-3 border-t border-zinc-200 pt-3">
                                      <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                                        Choice Options
                                      </div>
                                      {variantChoiceGroups.map(
                                        (group, groupIndex) => {
                                          const selected =
                                            variantChoiceSelections[key]?.[
                                              group.name
                                            ] || [];
                                          return (
                                            <div
                                              key={`variant-${key}-choice-${groupIndex}-${group.name}`}
                                              className="space-y-2"
                                              role="radiogroup"
                                              aria-label={group.name}
                                            >
                                              <div className="text-[13px] font-semibold text-zinc-800">
                                                {group.name}
                                              </div>
                                              <div className="grid grid-cols-1 gap-2">
                                                {(group.subChoices || []).map(
                                                  (sub) => {
                                                    const optName =
                                                      getSubChoiceName(sub);
                                                    const optPrice =
                                                      Math.round(
                                                        (Number(sub?.price) ||
                                                          0) * 100,
                                                      ) / 100;
                                                    const checked =
                                                      selected[0] === optName;
                                                    const subOptionsList =
                                                      Array.isArray(
                                                        sub?.subOptions,
                                                      )
                                                        ? sub.subOptions
                                                        : [];
                                                    const activeSubOpt =
                                                      variantSubOptions[key]?.[
                                                        group.name
                                                      ]?.[optName] || "";
                                                    return (
                                                      <div
                                                        key={optName}
                                                        className="space-y-1.5"
                                                      >
                                                        <label
                                                          className={cn(
                                                            "flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-2.5 text-sm font-semibold",
                                                            checked
                                                              ? "border-primary bg-primary/5"
                                                              : "border-zinc-200",
                                                          )}
                                                        >
                                                          <span className="flex min-w-0 items-center gap-3">
                                                            <input
                                                              type="radio"
                                                              name={`variant-${key}-choice-${group.name}`}
                                                              checked={checked}
                                                              onChange={() =>
                                                                selectVariantChoice(
                                                                  key,
                                                                  group.name,
                                                                  optName,
                                                                )
                                                              }
                                                              className="h-4 w-4 shrink-0 accent-orange-500"
                                                            />
                                                            <span className="truncate">
                                                              {optName}
                                                            </span>
                                                          </span>
                                                          {optPrice > 0 ? (
                                                            <span className="shrink-0 tabular-nums text-zinc-900">
                                                              +$
                                                              {optPrice.toFixed(
                                                                2,
                                                              )}
                                                            </span>
                                                          ) : null}
                                                        </label>
                                                        {subOptionsList.length >
                                                          0 && (
                                                          <div className="flex flex-wrap gap-2 pl-3">
                                                            {subOptionsList.map(
                                                              (subOpt) => {
                                                                const isSubSelected =
                                                                  checked &&
                                                                  activeSubOpt ===
                                                                    subOpt;
                                                                return (
                                                                  <button
                                                                    key={`${optName}-${subOpt}`}
                                                                    type="button"
                                                                    onClick={() =>
                                                                      selectVariantSubOption(
                                                                        key,
                                                                        group.name,
                                                                        optName,
                                                                        subOpt,
                                                                      )
                                                                    }
                                                                    className={cn(
                                                                      "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
                                                                      isSubSelected
                                                                        ? "border-primary bg-primary/10 text-zinc-900"
                                                                        : "border-zinc-200 bg-white text-zinc-700 hover:border-primary/60",
                                                                    )}
                                                                  >
                                                                    <span
                                                                      className={cn(
                                                                        "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
                                                                        isSubSelected
                                                                          ? "border-primary"
                                                                          : "border-zinc-400",
                                                                      )}
                                                                    >
                                                                      {isSubSelected ? (
                                                                        <span className="h-2 w-2 rounded-full bg-primary" />
                                                                      ) : null}
                                                                    </span>
                                                                    <span>
                                                                      {subOpt}
                                                                    </span>
                                                                  </button>
                                                                );
                                                              },
                                                            )}
                                                          </div>
                                                        )}
                                                      </div>
                                                    );
                                                  },
                                                )}
                                              </div>
                                            </div>
                                          );
                                        },
                                      )}
                                    </div>
                                  )}

                                  {variantDressingGroups.length > 0 && (
                                    <div className="mt-3 space-y-3 border-t border-zinc-200 pt-3">
                                      {variantDressingGroups.map(
                                        (group, groupIndex) => {
                                          const groupMap =
                                            variantDressingSelections[key]?.[
                                              groupIndex
                                            ] || {};
                                          const totalChecked = Object.values(
                                            groupMap,
                                          ).reduce(
                                            (sum, arr) =>
                                              sum +
                                              (Array.isArray(arr)
                                                ? arr.length
                                                : 0),
                                            0,
                                          );
                                          const maxSelect =
                                            Number(group.maxSelect) || 0;
                                          return (
                                            <div
                                              key={`variant-${key}-dressing-${groupIndex}`}
                                              className="space-y-2.5"
                                            >
                                              <div className="space-y-0.5">
                                                <div className="flex items-center justify-between gap-2">
                                                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-800">
                                                    {group.name}
                                                  </div>
                                                  {maxSelect > 0 ? (
                                                    <span className="rounded-full border border-zinc-300 bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-700">
                                                      Max {maxSelect} (
                                                      {totalChecked}/{maxSelect})
                                                    </span>
                                                  ) : null}
                                                </div>
                                                {maxSelect > 0 ? (
                                                  <p className="text-[11px] font-medium text-zinc-500">
                                                    {maxSelect === 1
                                                      ? "You can select only one option"
                                                      : `You can select up to ${maxSelect} options`}
                                                  </p>
                                                ) : null}
                                              </div>
                                              <div className="space-y-2.5">
                                                {group.options.map(
                                                  (opt, optIndex) => {
                                                    const pickedList =
                                                      Array.isArray(
                                                        groupMap[optIndex],
                                                      )
                                                        ? groupMap[optIndex]
                                                        : [];
                                                    const optPrice =
                                                      Math.round(
                                                        (Number(opt.price) ||
                                                          0) * 100,
                                                      ) / 100;
                                                    return (
                                                      <div
                                                        key={`variant-${key}-dressing-${groupIndex}-opt-${optIndex}`}
                                                        className="space-y-1.5"
                                                      >
                                                        <div className="flex items-center justify-between gap-2 text-[13px] font-semibold text-zinc-800">
                                                          <span>
                                                            {opt.name}
                                                          </span>
                                                          {optPrice > 0 ? (
                                                            <span className="shrink-0 text-xs font-bold tabular-nums text-emerald-700">
                                                              +$
                                                              {optPrice.toFixed(
                                                                2,
                                                              )}
                                                            </span>
                                                          ) : null}
                                                        </div>
                                                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                                          {opt.subOptions.map(
                                                            (subOpt) => {
                                                              const isSubChecked =
                                                                pickedList.includes(
                                                                  subOpt,
                                                                );
                                                              const isLimitReached =
                                                                !isSubChecked &&
                                                                maxSelect > 0 &&
                                                                totalChecked >=
                                                                  maxSelect;
                                                              return (
                                                                <label
                                                                  key={`${opt.name}-${subOpt}`}
                                                                  className={cn(
                                                                    "flex items-center gap-2.5 rounded-lg border p-2 text-xs font-semibold transition-colors",
                                                                    isSubChecked
                                                                      ? "cursor-pointer border-emerald-500 bg-emerald-50/40 text-emerald-950"
                                                                      : isLimitReached
                                                                        ? "cursor-not-allowed border-zinc-200 bg-zinc-50 text-zinc-400"
                                                                        : "cursor-pointer border-zinc-200 bg-white text-zinc-800 hover:border-emerald-300",
                                                                  )}
                                                                >
                                                                  <input
                                                                    type="checkbox"
                                                                    checked={
                                                                      isSubChecked
                                                                    }
                                                                    disabled={
                                                                      isLimitReached
                                                                    }
                                                                    onChange={() =>
                                                                      toggleVariantDressingSubOption(
                                                                        key,
                                                                        groupIndex,
                                                                        optIndex,
                                                                        subOpt,
                                                                        maxSelect,
                                                                      )
                                                                    }
                                                                    className="h-4 w-4 shrink-0 rounded accent-emerald-600"
                                                                  />
                                                                  <span className="truncate">
                                                                    {subOpt}
                                                                  </span>
                                                                </label>
                                                              );
                                                            },
                                                          )}
                                                        </div>
                                                      </div>
                                                    );
                                                  },
                                                )}
                                              </div>
                                            </div>
                                          );
                                        },
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    )}

                  {prepStyles.length > 0 &&
                    columnSectionIds.includes("preparation") && (
                      <AccordionItem
                        value="preparation"
                        className={accordionItemClass}
                      >
                        <AccordionTrigger className={accordionTriggerClass}>
                          {product?.preparationStyleLabel?.trim() ||
                            "Preparation Style"}
                        </AccordionTrigger>
                        <AccordionContent className={accordionContentClass}>
                          <div className="space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              {prepStyles.map((style) => (
                                <label
                                  key={style}
                                  className={cn(
                                    "flex cursor-pointer items-center rounded-lg border p-3 transition-colors",
                                    preparationStyle === style
                                      ? "border-primary bg-primary/5"
                                      : "border-zinc-200 hover:border-primary/60",
                                  )}
                                >
                                  <div className="flex min-w-0 flex-1 items-center gap-3 text-[13px] font-bold text-zinc-900">
                                    <input
                                      type="radio"
                                      name="preparationStyle"
                                      checked={preparationStyle === style}
                                      onChange={() =>
                                        setPreparationStyle(style)
                                      }
                                      className="h-4 w-4 shrink-0 accent-orange-500"
                                    />
                                    <span className="min-w-0 line-clamp-2 break-words">
                                      {style}
                                    </span>
                                  </div>
                                </label>
                              ))}
                            </div>
                            {preparationStyle ? (
                              <button
                                type="button"
                                onClick={() => setPreparationStyle("")}
                                className="px-1 text-left text-xs font-semibold text-zinc-500 hover:text-zinc-900"
                              >
                                Clear style
                              </button>
                            ) : null}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    )}

                  {dressingGroups.map((group, groupIndex) => {
                    const value = `dressing-${groupIndex}-${group.name}`;
                    if (!columnSectionIds.includes(value)) return null;
                    const groupMap = dressingSelections[groupIndex] || {};
                    const totalChecked = Object.values(groupMap).reduce(
                      (sum, arr) =>
                        sum + (Array.isArray(arr) ? arr.length : 0),
                      0,
                    );
                    const maxSelect = Number(group.maxSelect) || 0;
                    return (
                      <AccordionItem
                        key={value}
                        value={value}
                        className={accordionItemClass}
                      >
                        <AccordionTrigger className={accordionTriggerClass}>
                          <span className="flex min-w-0 flex-col items-start gap-0.5 text-left">
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="truncate">{group.name}</span>
                              {maxSelect > 0 ? (
                                <span className="shrink-0 rounded-full border border-zinc-300 bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-700">
                                  Max {maxSelect} ({totalChecked}/{maxSelect})
                                </span>
                              ) : null}
                            </span>
                            {maxSelect > 0 ? (
                              <span className="text-[11px] font-medium text-zinc-500">
                                {maxSelect === 1
                                  ? "You can select only one option"
                                  : `You can select up to ${maxSelect} options`}
                              </span>
                            ) : null}
                          </span>
                        </AccordionTrigger>
                        <AccordionContent className={accordionContentClass}>
                          <div className="space-y-3">
                            {group.options.map((opt, optIndex) => {
                              const pickedList = Array.isArray(
                                groupMap[optIndex],
                              )
                                ? groupMap[optIndex]
                                : [];
                              const optPrice =
                                Math.round((Number(opt.price) || 0) * 100) /
                                100;
                              return (
                                <div
                                  key={`modal-dressing-${groupIndex}-opt-${optIndex}`}
                                  className="space-y-1.5"
                                >
                                  <div className="flex items-center justify-between gap-2 text-[13px] font-semibold text-zinc-800">
                                    <span>{opt.name}</span>
                                    {optPrice > 0 ? (
                                      <span className="shrink-0 text-xs font-bold tabular-nums text-emerald-700">
                                        +${optPrice.toFixed(2)}
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                                    {opt.subOptions.map((subOpt) => {
                                      const isSubChecked =
                                        pickedList.includes(subOpt);
                                      const isLimitReached =
                                        !isSubChecked &&
                                        maxSelect > 0 &&
                                        totalChecked >= maxSelect;
                                      return (
                                        <label
                                          key={`${opt.name}-${subOpt}`}
                                          className={cn(
                                            "flex items-center gap-2.5 rounded-lg border p-2.5 text-xs font-semibold transition-colors",
                                            isSubChecked
                                              ? "cursor-pointer border-emerald-500 bg-emerald-50/40 text-emerald-950"
                                              : isLimitReached
                                                ? "cursor-not-allowed border-zinc-200 bg-zinc-50 text-zinc-400"
                                                : "cursor-pointer border-zinc-300 bg-white text-zinc-800 hover:border-emerald-300",
                                          )}
                                        >
                                          <input
                                            type="checkbox"
                                            checked={isSubChecked}
                                            disabled={isLimitReached}
                                            onChange={() =>
                                              toggleDressingSubOption(
                                                groupIndex,
                                                optIndex,
                                                subOpt,
                                                maxSelect,
                                              )
                                            }
                                            className="h-4 w-4 shrink-0 rounded accent-emerald-600"
                                          />
                                          <span className="truncate">
                                            {subOpt}
                                          </span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}

                  {customDataGroups.map((group, groupIndex) => {
                    const value = `custom-${groupIndex}-${group.name}`;
                    if (!columnSectionIds.includes(value)) return null;
                    const selected = customDataSelections[group.name] || "";
                    return (
                      <AccordionItem
                        key={value}
                        value={value}
                        className={accordionItemClass}
                      >
                        <AccordionTrigger className={accordionTriggerClass}>
                          {group.name}
                        </AccordionTrigger>
                        <AccordionContent className={accordionContentClass}>
                          <div className="grid grid-cols-2 gap-2">
                            {(group.subChoices || []).map((choice) => {
                              const checked = selected === choice;
                              return (
                                <label
                                  key={`${group.name}-${choice}`}
                                  className={cn(
                                    "flex cursor-pointer items-center rounded-lg border p-3 transition-colors",
                                    checked
                                      ? "border-violet-500 bg-violet-50/30"
                                      : "border-zinc-200 hover:border-violet-300",
                                  )}
                                >
                                  <div className="flex flex-1 items-center gap-3 text-[14px] font-bold text-zinc-800">
                                    <input
                                      type="radio"
                                      name={`custom-${group.name}`}
                                      checked={checked}
                                      onChange={() =>
                                        toggleCustomDataChoice(
                                          group.name,
                                          choice,
                                        )
                                      }
                                      className="h-4 w-4 accent-violet-500"
                                    />
                                    <span className="line-clamp-2 break-words">
                                      {choice}
                                    </span>
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}

                  {choiceOptions.map((group, groupIndex) => {
                    const value = `choice-${groupIndex}-${group.name}`;
                    if (!columnSectionIds.includes(value)) return null;
                    const selected = choiceSelections[group.name] || [];
                    return (
                      <AccordionItem
                        key={value}
                        value={value}
                        className={accordionItemClass}
                      >
                        <AccordionTrigger className={accordionTriggerClass}>
                          {group.name}
                        </AccordionTrigger>
                        <AccordionContent className={accordionContentClass}>
                          <div className="grid grid-cols-1 gap-2">
                            {(group.subChoices || []).map((sub) => {
                              const optName = getSubChoiceName(sub);
                              const optPrice =
                                Math.round((Number(sub?.price) || 0) * 100) /
                                100;
                              const checked = selected.includes(optName);
                              const subOptionsList = Array.isArray(
                                sub?.subOptions,
                              )
                                ? sub.subOptions
                                : [];
                              const activeSubOpt =
                                productSubOptions[group.name]?.[optName] || "";
                              return (
                                <div key={optName} className="space-y-1.5">
                                  <label
                                    className={cn(
                                      "flex cursor-pointer items-center justify-between gap-3 rounded-lg border p-3 text-[14px] font-bold transition-colors",
                                      checked
                                        ? "border-primary bg-primary/5"
                                        : "border-zinc-200 hover:border-primary/60",
                                    )}
                                  >
                                    <span className="flex min-w-0 flex-1 items-center gap-3 text-zinc-900">
                                      <input
                                        type="checkbox"
                                        checked={checked}
                                        onChange={() =>
                                          toggleProductChoice(
                                            group.name,
                                            optName,
                                          )
                                        }
                                        className="h-4 w-4 shrink-0 accent-orange-500"
                                      />
                                      <span className="truncate">
                                        {optName}
                                      </span>
                                    </span>
                                    {optPrice > 0 ? (
                                      <span className="shrink-0 text-[13px] font-bold tabular-nums text-zinc-900">
                                        +${optPrice.toFixed(2)}
                                      </span>
                                    ) : null}
                                  </label>
                                  {subOptionsList.length > 0 && (
                                    <div className="flex flex-wrap gap-2 pl-3">
                                      {subOptionsList.map((subOpt) => {
                                        const isSubSelected =
                                          checked && activeSubOpt === subOpt;
                                        return (
                                          <button
                                            key={`${optName}-${subOpt}`}
                                            type="button"
                                            onClick={() =>
                                              selectProductSubOption(
                                                group.name,
                                                optName,
                                                subOpt,
                                              )
                                            }
                                            className={cn(
                                              "inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors",
                                              isSubSelected
                                                ? "border-primary bg-primary/10 text-zinc-900"
                                                : "border-zinc-200 bg-white text-zinc-700 hover:border-primary/60",
                                            )}
                                          >
                                            <span
                                              className={cn(
                                                "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border",
                                                isSubSelected
                                                  ? "border-primary"
                                                  : "border-zinc-400",
                                              )}
                                            >
                                              {isSubSelected ? (
                                                <span className="h-2 w-2 rounded-full bg-primary" />
                                              ) : null}
                                            </span>
                                            <span>{subOpt}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}

                  {addons.length > 0 && columnSectionIds.includes("addons") && (
                    <AccordionItem
                      value="addons"
                      className={accordionItemClass}
                    >
                      <AccordionTrigger className={accordionTriggerClass}>
                        Addons
                      </AccordionTrigger>
                      <AccordionContent className={accordionContentClass}>
                        <div className="mb-2 flex min-w-0 gap-1 overflow-hidden border-b border-zinc-200 px-1 pb-2 text-[10px] font-bold uppercase tracking-wider text-zinc-700">
                          <div className="min-w-0 flex-1">Option</div>
                          <div className="w-20 shrink-0 text-center">Qty</div>
                          <div className="w-16 shrink-0 text-right">Price</div>
                        </div>
                        <div className="grid gap-3">
                          {addons.map((addon, index) => {
                            const key = addonKey(addon, index);
                            const entry = addonQtyById[key];
                            const qty = Number(entry?.qty) || 0;
                            const price = Number(addon.price) || 0;
                            const nested = normalizeChoiceOptions(
                              addon.choiceOptions,
                            );
                            return (
                              <div
                                key={key}
                                className={cn(
                                  "rounded-lg border p-3 transition-colors",
                                  qty > 0
                                    ? "border-primary bg-primary/5"
                                    : "border-zinc-200",
                                )}
                              >
                                <div className="flex items-center gap-1">
                                  <div className="min-w-0 flex-1 overflow-hidden text-[13px] font-bold text-zinc-900">
                                    <div className="line-clamp-2 break-words">
                                      {addon.name}
                                    </div>
                                    {addon.fromCategory ? (
                                      <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                        Linked from category
                                      </span>
                                    ) : null}
                                  </div>
                                  <QtyStepper
                                    value={qty}
                                    decreaseLabel={`Decrease ${addon.name}`}
                                    increaseLabel={`Increase ${addon.name}`}
                                    onChange={(next) =>
                                      setAddonQty(key, addon, next)
                                    }
                                  />
                                  <div className="w-16 shrink-0 text-right text-[13px] font-bold tabular-nums text-zinc-900">
                                    +${price.toFixed(2)}
                                  </div>
                                </div>
                                <IngredientChips
                                  ingredients={addon.ingredients}
                                  label="Addon includes"
                                />

                                {nested.length > 0 && (
                                  <div className="mt-3 space-y-4 border-t border-zinc-200 pt-3">
                                    {qty <= 0 ? (
                                      <p className="text-[11px] font-semibold text-zinc-500">
                                        Set addon quantity above to choose
                                        options
                                      </p>
                                    ) : null}
                                    {nested.map((group, groupIndex) => {
                                      const qtyMap = normalizeAddonChoiceQtyMap(
                                        entry?.choicesByGroup?.[groupIndex],
                                      );
                                      const selectedTotal =
                                        sumAddonChoiceQtyMap(qtyMap);
                                      const mismatch =
                                        qty > 0 && selectedTotal !== qty;
                                      const over = selectedTotal > qty;
                                      return (
                                        <div
                                          key={`${key}-${group.name}-${groupIndex}`}
                                          className="space-y-2"
                                        >
                                          <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="text-[12px] font-bold text-zinc-800">
                                              {group.name}
                                            </span>
                                            <span
                                              className={cn(
                                                "text-[11px] font-bold tabular-nums",
                                                mismatch
                                                  ? "text-red-600"
                                                  : selectedTotal === qty &&
                                                      qty > 0
                                                    ? "text-emerald-600"
                                                    : "text-zinc-500",
                                              )}
                                            >
                                              {selectedTotal} / {qty} selected
                                            </span>
                                          </div>
                                          <div className="grid grid-cols-1 gap-2">
                                            {group.subChoices.map((sub) => {
                                              const optName =
                                                getSubChoiceName(sub);
                                              const optPrice =
                                                Math.round(
                                                  (Number(sub?.price) || 0) *
                                                    100,
                                                ) / 100;
                                              const subQty =
                                                Number(qtyMap[optName]) || 0;
                                              const others =
                                                selectedTotal - subQty;
                                              const maxForSub = Math.max(
                                                0,
                                                qty - Math.max(0, others),
                                              );
                                              return (
                                                <div
                                                  key={optName}
                                                  className={cn(
                                                    "flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2.5 transition-colors",
                                                    subQty > 0
                                                      ? "border-primary bg-primary/5"
                                                      : "border-zinc-200 bg-white",
                                                    qty <= 0 && "opacity-50",
                                                  )}
                                                >
                                                  <span className="min-w-0 flex-1 text-[13px] font-bold text-zinc-800 line-clamp-2 break-words">
                                                    {formatChoicePriceLabel(
                                                      sub,
                                                    )}
                                                    {optPrice > 0 && subQty > 1
                                                      ? ` ×${subQty}`
                                                      : ""}
                                                  </span>
                                                  <QtyStepper
                                                    value={subQty}
                                                    min={0}
                                                    max={maxForSub}
                                                    disableIncrease={
                                                      qty <= 0 ||
                                                      subQty >= maxForSub
                                                    }
                                                    decreaseLabel={`Decrease ${optName}`}
                                                    increaseLabel={`Increase ${optName}`}
                                                    onChange={(next) =>
                                                      setAddonSubChoiceQty(
                                                        key,
                                                        addon,
                                                        groupIndex,
                                                        optName,
                                                        next,
                                                      )
                                                    }
                                                  />
                                                </div>
                                              );
                                            })}
                                          </div>
                                          {mismatch ? (
                                            <p className="text-[11px] font-semibold text-red-600">
                                              {over
                                                ? `Too many selections (${selectedTotal}). Must equal addon qty (${qty}).`
                                                : `Select more options (${selectedTotal} of ${qty}). Nested choices must match addon quantity.`}
                                            </p>
                                          ) : null}
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  )}
                </Accordion>
              </div>
            ))}
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-2 rounded-b-2xl border-t border-zinc-200 bg-zinc-50 px-5 py-4">
          {addonChoiceErrors.length > 0 ? (
            <p className="text-[12px] font-semibold text-red-600">
              {addonChoiceErrors[0].message}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-[11px] font-semibold uppercase text-zinc-500">
                Selected total
              </span>
              <span className="text-2xl font-bold tabular-nums text-zinc-900">
                ${previewTotal.toFixed(2)}
              </span>
            </div>
            <div className="flex gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                className="h-11 rounded-xl border-zinc-200 bg-red-600 px-5 font-bold text-white hover:bg-red-700 hover:text-white"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleAddToCart}
                disabled={
                  (variantEntries.length === 0 && addonEntries.length === 0) ||
                  addonChoiceErrors.length > 0
                }
                className="h-11 rounded-xl bg-primary px-6 font-bold text-white hover:bg-primary-hover"
              >
                Add to Cart
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
