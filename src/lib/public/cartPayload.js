import { isHiddenKotDressingSubOption } from "@/utils/productChoices";

/**
 * Convert public cart lines into the shape expected by repricePosCartItems.
 */
export function cartItemsToRepricePayload(cartItems = []) {
  return (Array.isArray(cartItems) ? cartItems : []).map((item, index) => {
    const sizes = [];
    const rawSize = item.size || item.selectedSize;
    const isExtra = String(rawSize || "").toUpperCase() === "EXTRA";
    if (rawSize && !isExtra) {
      if (
        !/^standard$/i.test(rawSize) &&
        !/^regular(\s+size)?$/i.test(rawSize)
      ) {
        sizes.push(rawSize);
      }
    }
    if (!isExtra && Array.isArray(item.sizes)) {
      for (const s of item.sizes) {
        if (s && !sizes.includes(s)) sizes.push(s);
      }
    }

    const options = Array.isArray(item.options)
      ? item.options.filter(Boolean)
      : Array.isArray(item.selectedAddons)
        ? item.selectedAddons.map((a) => (typeof a === "string" ? a : a.name)).filter(Boolean)
        : [];

    // Preserve nested addon choice qty labels (e.g. "Ranch ×3") for quote/order/KOT
    const choiceSelections = Array.isArray(item.choiceSelections)
      ? item.choiceSelections
      : [];
    const customDataSelections = Array.isArray(item.customDataSelections)
      ? item.customDataSelections
      : [];
    const addonChoiceSelections = Array.isArray(item.addonChoiceSelections)
      ? item.addonChoiceSelections
      : [];
    // Strip default/implicit dressing sub-options (e.g. "With Butter") on submission
    // so only the option name (or explicit overrides like "No Butter") reach order/KOT.
    const dressingSelections = Array.isArray(item.dressingSelections)
      ? item.dressingSelections
          .map((group) => {
            const name = String(group?.name || "").trim();
            const options = (Array.isArray(group?.options) ? group.options : [])
              .map((opt) => {
                const optName = String(opt?.name || "").trim();
                if (!optName) return null;
                const subOptions = (
                  Array.isArray(opt?.subOptions) ? opt.subOptions : []
                ).filter((sub) => !isHiddenKotDressingSubOption(sub));
                return {
                  name: optName,
                  price: Number(opt?.price) > 0 ? Number(opt.price) : 0,
                  subOptions,
                };
              })
              .filter(Boolean);
            if (!name || !options.length) return null;
            return { name, options };
          })
          .filter(Boolean)
      : [];

    return {
      id: item.id || item.menuItemId,
      menuItemId: item.id || item.menuItemId,
      name: item.name,
      qty: Math.max(1, Math.floor(Number(item.quantity ?? item.qty) || 1)),
      size: isExtra ? "Extra" : sizes.length ? sizes.join(", ") : item.size || "Standard",
      sizes: isExtra ? [] : sizes,
      options,
      choiceSelections,
      customDataSelections,
      addonChoiceSelections,
      dressingSelections,
      preparationStyle: item.preparationStyle || null,
      preparationStyleLabel: item.preparationStyleLabel || null,
      isOffer: Boolean(item.isOffer),
      isTodaySpecial: Boolean(item.isTodaySpecial),
      inclusions: item.inclusions || [],
      choices: item.choices || [],
      drinks: item.drinks || [],
      notes: String(item.notes || "").trim(),
      validFrom: item.validFrom || null,
      validTo: item.validTo || null,
      category: item.isOffer
        ? "Offers"
        : item.isTodaySpecial
          ? "Today Special"
          : item.categoryName || item.category || "",
      cartId: item.cartKey || item.cartId || `online-${index}`,
    };
  });
}

export function normalizeGuestPhone(phone) {
  return String(phone || "").replace(/\D/g, "").slice(0, 15);
}
