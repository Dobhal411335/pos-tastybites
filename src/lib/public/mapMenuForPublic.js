import { PRODUCT_IMAGE_PLACEHOLDER } from "@/lib/public/productImage";
import {
  resolveProductDayDiscount,
  calcDayDiscountAmount,
  formatDayDiscountBadge,
  formatDayDiscountShort,
} from "@/lib/orders/dayDiscount";

/**
 * Map POS Product/Category documents into a safe public menu payload.
 */

function normalizeIngredientList(ingredients = []) {
  return [
    ...new Set(
      (Array.isArray(ingredients) ? ingredients : [])
        .map((i) => String(i || "").trim())
        .filter(Boolean),
    ),
  ];
}

function mapCatalogSubChoice(entry) {
  if (entry == null) return null;
  if (typeof entry === "string" || typeof entry === "number") {
    const name = String(entry).trim();
    return name ? { name, price: 0 } : null;
  }
  if (typeof entry === "object") {
    const name = String(entry.name || entry.label || "").trim();
    if (!name) return null;
    const price = Math.round((Number(entry.price) || 0) * 100) / 100;
    const subOptions = Array.isArray(entry.subOptions)
      ? [
          ...new Set(
            entry.subOptions
              .map((s) => String(s || "").trim())
              .filter(Boolean),
          ),
        ]
      : [];
    return {
      name,
      price: price >= 0 ? price : 0,
      ...(subOptions.length > 0 ? { subOptions } : {}),
    };
  }
  return null;
}

function mapChoiceOptions(choiceOptions = []) {
  return (Array.isArray(choiceOptions) ? choiceOptions : [])
    .map((c) => ({
      name: String(c?.name || "").trim(),
      subChoices: (Array.isArray(c?.subChoices) ? c.subChoices : [])
        .map(mapCatalogSubChoice)
        .filter(Boolean),
    }))
    .filter((c) => c.name && c.subChoices.length > 0);
}

function mapDressingOptions(dressingOptions = []) {
  return (Array.isArray(dressingOptions) ? dressingOptions : [])
    .map((group) => {
      const name = String(group?.name || "").trim();
      const rawMax = Math.floor(Number(group?.maxSelect) || 0);
      const maxSelect = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 0;
      const options = (Array.isArray(group?.options) ? group.options : [])
        .map((opt) => {
          const optName = String(opt?.name || "").trim();
          const price = Math.round((Number(opt?.price) || 0) * 100) / 100;
          const subOptions = Array.isArray(opt?.subOptions)
            ? [
                ...new Set(
                  opt.subOptions
                    .map((s) => String(s || "").trim())
                    .filter(Boolean),
                ),
              ]
            : [];
          if (!optName || subOptions.length === 0) return null;
          return {
            name: optName,
            price: price > 0 ? price : 0,
            subOptions,
          };
        })
        .filter(Boolean);
      if (!name || options.length === 0) return null;
      return { name, maxSelect, options };
    })
    .filter(Boolean);
}

function activeVariants(variants = []) {
  return (Array.isArray(variants) ? variants : [])
    .filter((v) => v && v.status !== false)
    .map((v) => ({
      size: v.size,
      price: Number(v.price) || 0,
      ingredients: normalizeIngredientList(v.ingredients),
      choiceOptions: mapChoiceOptions(v.choiceOptions),
      dressingOptions: mapDressingOptions(v.dressingOptions),
    }));
}

function activeAddons(addons = []) {
  return (Array.isArray(addons) ? addons : [])
    .filter((a) => a && a.status !== false)
    .map((a) => ({
      name: a.name,
      price: Number(a.price) || 0,
      size: a.size || "Regular",
      choiceOptions: mapChoiceOptions(a.choiceOptions),
      ingredients: normalizeIngredientList(a.ingredients),
    }));
}

function mapCustomData(customData = []) {
  return (Array.isArray(customData) ? customData : [])
    .map((group) => ({
      name: String(group?.name || "").trim(),
      subChoices: (Array.isArray(group?.subChoices) ? group.subChoices : [])
        .map((value) => String(value || "").trim())
        .filter(Boolean),
    }))
    .filter((group) => group.name && group.subChoices.length > 0);
}

export function displayBasePrice(product) {
  const variants = activeVariants(product.variants);
  if (variants.length === 0) return 0;
  if (variants.length === 1) return variants[0].price;
  return Math.min(...variants.map((v) => v.price));
}

function mapDayDiscountMeta(rule) {
  if (!rule) return null;
  return {
    discountId: rule._id ? String(rule._id) : null,
    dayOfWeek: rule.dayOfWeek || "",
    targetType: rule.targetType || "product",
    discountType: rule.discountType || "percent",
    value: Number(rule.value) || 0,
    badge: formatDayDiscountBadge(rule),
    shortLabel: formatDayDiscountShort(rule),
  };
}

export function mapProductForPublic(
  product,
  categoryMap = new Map(),
  activeDayDiscounts = [],
) {
  const categoryId = product.category?._id
    ? String(product.category._id)
    : String(product.category || "");
  const categoryName =
    product.category?.name ||
    categoryMap.get(categoryId)?.name ||
    "";
  const categorySlug = slugify(categoryName) || categoryId;

  const matchedRule = Array.isArray(activeDayDiscounts)
    ? resolveProductDayDiscount(product, activeDayDiscounts)
    : null;
  const dayDiscount = mapDayDiscountMeta(matchedRule);

  const variants = activeVariants(product.variants).map((v) => {
    const rawPrice = Number(v.price) || 0;
    const discountAmount = matchedRule
      ? calcDayDiscountAmount(rawPrice, matchedRule)
      : 0;
    const discountedPrice = Math.max(
      0,
      Math.round((rawPrice - discountAmount) * 100) / 100,
    );
    return {
      ...v,
      originalPrice: discountAmount > 0 ? rawPrice : null,
      discountAmount,
      discountedPrice,
    };
  });
  const addons = activeAddons(product.addons);
  const choiceOptions = mapChoiceOptions(product.choiceOptions);
  const dressingOptions = mapDressingOptions(product.dressingOptions);
  const customData = mapCustomData(product.customData);
  const rawMaxVariants = Math.floor(Number(product.maxVariants) || 0);
  const maxVariants = Number.isFinite(rawMaxVariants) && rawMaxVariants > 0 ? rawMaxVariants : 0;
  const imageUrl = product.image?.url || "";
  const basePrice = displayBasePrice(product);
  const baseDiscountAmount = matchedRule
    ? calcDayDiscountAmount(basePrice, matchedRule)
    : 0;
  const discountedBasePrice = Math.max(
    0,
    Math.round((basePrice - baseDiscountAmount) * 100) / 100,
  );

  return {
    id: String(product._id),
    name: product.name,
    description: product.description || "",
    desc: product.description || "",
    productCode: product.productCode || "",
    productType: product.productType || "KITCHEN",
    categoryId,
    category: categorySlug,
    categoryName,
    image: imageUrl || PRODUCT_IMAGE_PLACEHOLDER,
    imageUrl,
    available: product.status === "Active",
    price: basePrice,
    originalPrice: baseDiscountAmount > 0 ? basePrice : null,
    discountedPrice: discountedBasePrice,
    discountAmount: baseDiscountAmount,
    dayDiscount,
    maxVariants,
    variants,
    // Back-compat shape for existing ProductConfigModal (sizes as variants)
    sizes: variants.map((v) => ({
      name: v.size,
      price: 0,
      absolutePrice: v.price,
      originalPrice: v.originalPrice,
      discountAmount: v.discountAmount,
      discountedPrice: v.discountedPrice,
      tax: 0,
      ingredients: v.ingredients || [],
      choiceOptions: v.choiceOptions || [],
      dressingOptions: v.dressingOptions || [],
    })),
    addons: addons.map((a) => ({
      name: a.name,
      price: a.price,
      tax: 0,
      choiceOptions: a.choiceOptions,
      ingredients: a.ingredients || [],
    })),
    customData,
    choiceOptions,
    dressingOptions,
    preparationStyleLabel: product.preparationStyleLabel
      ? String(product.preparationStyleLabel).trim()
      : "Style of Preparation",
    preparationStyles: product.preparationStyles || [],
    hasModifiers:
      variants.length > 1 ||
      addons.length > 0 ||
      customData.length > 0 ||
      choiceOptions.length > 0 ||
      dressingOptions.length > 0 ||
      variants.some(
        (v) =>
          (v.choiceOptions || []).length > 0 ||
          (v.dressingOptions || []).length > 0,
      ) ||
      (product.preparationStyles || []).length > 0,
  };
}

function isOfferCurrentlyValid(offer, now = new Date()) {
  if (!offer || offer.status === false) return false;
  if (offer.validFrom && new Date(offer.validFrom) > now) return false;
  if (offer.validTo && new Date(offer.validTo) < now) return false;
  return true;
}

export function mapOfferForPublic(offer) {
  const imageUrl = offer.image?.url || "";
  const inclusions = Array.isArray(offer.inclusions)
    ? offer.inclusions.map((v) => String(v).trim()).filter(Boolean)
    : [];
  const choices = Array.isArray(offer.choices)
    ? offer.choices.map((v) => String(v).trim()).filter(Boolean)
    : [];
  const drinks = Array.isArray(offer.drinks)
    ? offer.drinks.map((v) => String(v).trim()).filter(Boolean)
    : [];

  return {
    id: String(offer._id),
    name: offer.name,
    slug:
      String(offer.slug || "").trim().toLowerCase() ||
      slugify(offer.name) ||
      String(offer._id),
    description: offer.description || "",
    price: Number(offer.price) || 0,
    totalPrice: Number(offer.totalPrice) || Number(offer.price) || 0,
    image: imageUrl || PRODUCT_IMAGE_PLACEHOLDER,
    imageUrl,
    inclusions,
    choices,
    drinks,
    validFrom: offer.validFrom || null,
    validTo: offer.validTo || null,
    status: offer.status !== false,
    isOffer: true,
    category: "Offers",
    categoryName: "Offers",
    hasOptions: inclusions.length > 0 || choices.length > 0 || drinks.length > 0,
  };
}

export function mapTodaySpecialForPublic(special) {
  const mapped = mapProductForPublic(special, new Map());
  return {
    ...mapped,
    categoryId: "today-special",
    category: "today-special",
    categoryName: "Today Special",
    isTodaySpecial: true,
    activeDays: Array.isArray(special.activeDays) ? special.activeDays : [],
  };
}

export function mapMenuForPublic({
  categories = [],
  products = [],
  offers = [],
  todaySpecials = [],
  activeDayDiscounts = [],
  dayDiscountContext = null,
}) {
  const categoryMap = new Map(
    categories.map((c) => [String(c._id), c])
  );

  const publicCategories = categories
    .filter((c) => c.status === "Active")
    .map((c) => {
      const categoryProducts = products.filter(
        (p) => String(p.category?._id || p.category) === String(c._id)
      );
      const withImage = categoryProducts.find((p) => p.image?.url);
      const imageUrl = withImage?.image?.url || "";
      return {
        id: String(c._id),
        name: c.name,
        slug: slugify(c.name) || String(c._id),
        items: categoryProducts.length,
        image: imageUrl || PRODUCT_IMAGE_PLACEHOLDER,
        imageUrl,
      };
    })
    .filter((c) => c.items > 0);

  const publicProducts = products
    .filter((p) => p.status === "Active")
    .map((p) => mapProductForPublic(p, categoryMap, activeDayDiscounts));

  const now = new Date();
  const publicOffers = offers
    .filter((o) => isOfferCurrentlyValid(o, now))
    .map(mapOfferForPublic);

  const publicTodaySpecials = (Array.isArray(todaySpecials) ? todaySpecials : [])
    .filter((s) => s && s.status === "Active")
    .map(mapTodaySpecialForPublic);

  const dayDiscountProductsCount = publicProducts.filter((p) =>
    Boolean(p.dayDiscount),
  ).length;

  return {
    categories: publicCategories,
    products: publicProducts,
    offers: publicOffers,
    todaySpecials: publicTodaySpecials,
    dayDiscountContext,
    dayDiscountProductsCount,
  };
}

export function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
