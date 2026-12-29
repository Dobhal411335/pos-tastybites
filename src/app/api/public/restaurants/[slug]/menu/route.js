import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { resolveRestaurantBySlug } from "@/lib/public/resolveRestaurant";
import { mapMenuForPublic, slugify } from "@/lib/public/mapMenuForPublic";
import Category from "@/models/menu/Category";
import Product from "@/models/menu/Product";
import Offer from "@/models/menu/Offer";
import TodaySpecial from "@/models/menu/TodaySpecial";
import DayDiscount from "@/models/menu/DayDiscount";
import {
  getTodayDayContext,
  isDayDiscountActiveForDate,
} from "@/lib/orders/dayDiscount";
import connectDB from "@/lib/db";

export async function GET(_request, { params }) {
  try {
    const { slug } = await params;
    const restaurant = await resolveRestaurantBySlug(slug);
    if (!restaurant) {
      return sendError(new Error("Restaurant not found"), "Restaurant not found", 404);
    }

    await connectDB();

    let categories = await Category.find({
      restaurant: restaurant._id,
      status: "Active",
    }).lean();

    // Filter out Beer and Wine for public pages
    categories = categories.filter(
      (c) =>
        !c.name.toLowerCase().includes("beer") &&
        !c.name.toLowerCase().includes("wine")
    );

    const categoryIds = categories.map((c) => c._id);

    const dayContext = getTodayDayContext();

    const [products, offers, todaySpecials, dayDiscountDocs] = await Promise.all([
      Product.find({
        restaurant: restaurant._id,
        status: "Active",
        category: { $in: categoryIds },
      })
        .populate("category", "name status")
        .lean(),
      Offer.find({
        restaurant: restaurant._id,
        status: true,
      })
        .select(
          "name slug price totalPrice description inclusions choices drinks validFrom validTo image status"
        )
        .sort({ createdAt: -1 })
        .lean(),
      TodaySpecial.find({
        restaurant: restaurant._id,
        status: "Active",
        activeDays: dayContext.weekday,
      })
        .sort({ displayOrder: 1, createdAt: -1 })
        .lean(),
      DayDiscount.find({
        restaurant: restaurant._id,
        isActive: true,
      }).lean(),
    ]);

    const activeDayDiscounts = (dayDiscountDocs || []).filter((d) =>
      isDayDiscountActiveForDate(d, dayContext),
    );

    // Ensure every offer has a slug for /menu?offer=<slug> deep-links
    const offersWithSlug = offers.map((o) => ({
      ...o,
      slug: o.slug || slugify(o.name) || String(o._id),
    }));

    const menu = mapMenuForPublic({
      categories,
      products,
      offers: offersWithSlug,
      todaySpecials,
      activeDayDiscounts,
      dayDiscountContext: dayContext,
    });

    return sendSuccess(
      {
        restaurant: {
          id: String(restaurant._id),
          slug: restaurant.slug,
          name: restaurant.name,
        },
        ...menu,
        meta: {
          offersCount: menu.offers.length,
          todaySpecialsCount: menu.todaySpecials.length,
          dayDiscountsCount: menu.dayDiscountProductsCount,
        },
      },
      "Menu retrieved",
      200,
      {
        // Menu items are mostly write-once; long CDN/browser cache is fine.
        "Cache-Control":
          "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      }
    );
  } catch (error) {
    return sendError(error, "Failed to load menu", 500);
  }
}
