import { sendSuccess } from "@/utils/apiResponse";
import { sendError } from "@/utils/errorHandler";
import { getPublicRestaurantProfile } from "@/lib/public/resolveRestaurant";
import { buildSameDayPickupSlots } from "@/lib/public/pickup";
import { timeToMinutes } from "@/lib/public/restaurantHours";
import { getRestaurantTimezone } from "@/lib/restaurantTime";
import OfferDetails from "@/models/Web/OfferDetails";
import PopupBanner from "@/models/Web/popupBanner";
import ManageBanner from "@/models/Web/ManageBanners";
import FooterSection from "@/models/Web/FooterSection";
import connectDB from "@/lib/db";

export async function GET(_request, { params }) {
  try {
    const { slug } = await params;
    const profile = await getPublicRestaurantProfile(slug);
    if (!profile) {
      return sendError(new Error("Restaurant not found"), "Restaurant not found", 404);
    }

    await connectDB();
    const [offerDetails, popupBanners, heroBanners, footerDoc] = await Promise.all([
      OfferDetails.findOne({ restaurant: profile.id }).lean(),
      PopupBanner.find({ restaurant: profile.id }).sort({ createdAt: -1 }).limit(5).lean(),
      ManageBanner.find({
        restaurant: profile.id,
        "image.url": { $exists: true, $ne: "" },
        link: { $exists: true, $ne: "" },
      })
        .sort({ createdAt: -1 })
        .select("image link title")
        .lean(),
      FooterSection.findOne({ restaurant: profile.id }).lean(),
    ]);

    const todayHours = profile.todayHours || null;
    const pickupOptions = {};
    // Whole day closed, or today's open window already ended → no pickup slots.
    // 24h restaurants never force-close on pastClose.
    if (
      todayHours?.closed ||
      (!todayHours?.is24Hours && todayHours?.pastClose)
    ) {
      pickupOptions.forceClosed = true;
    } else if (todayHours?.is24Hours) {
      pickupOptions.openMinutes = 0;
      pickupOptions.endMinutes = 23 * 60 + 45;
      pickupOptions.is24Hours = true;
    } else if (todayHours) {
      const openMin = timeToMinutes(todayHours.open);
      const closeMin = timeToMinutes(todayHours.close);
      // Online ordering opens 30 min after restaurant opens and closes 30 min before close.
      const onlineOpenMin = openMin != null ? openMin + 30 : null;
      const onlineCloseMin = closeMin != null ? closeMin - 30 : null;
      if (
        onlineOpenMin != null &&
        onlineCloseMin != null &&
        onlineOpenMin > onlineCloseMin
      ) {
        pickupOptions.forceClosed = true;
      } else {
        if (onlineOpenMin != null) pickupOptions.openMinutes = onlineOpenMin;
        if (onlineCloseMin != null) pickupOptions.endMinutes = Math.max(0, onlineCloseMin);
      }
    }

    return sendSuccess(
      {
        ...profile,
        pickupSlots: pickupOptions.forceClosed
          ? []
          : buildSameDayPickupSlots(undefined, undefined, pickupOptions),
        timezone: getRestaurantTimezone(),
        todayHours,
        promotions: offerDetails
          ? {
              moreOffers: offerDetails.moreOffers || null,
              lastMinuteDeal: offerDetails.lastMinuteDeal || null,
              promoBanner: offerDetails.promoBanner || null,
            }
          : null,
        popups: (popupBanners || []).map((b) => ({
          id: String(b._id),
          heading: b.heading,
          paragraph: b.paragraph,
          buttonLink: b.buttonLink,
          image:
            typeof b.image === "string"
              ? b.image
              : b.image?.url
                ? { url: b.image.url, key: b.image.key || "" }
                : null,
        })),
        banners: (heroBanners || []).map((b) => ({
          id: String(b._id),
          imageUrl: b.image?.url || "",
          link: b.link || "",
          title: b.title || "",
        })),
        footer: footerDoc
          ? {
              thankYou: footerDoc.thankYou || "Thank you for visiting",
              description: footerDoc.description || "",
              columns: (footerDoc.columns || []).map((col) => ({
                title: col.title || "",
                order: col.order || 0,
                active: col.active ?? true,
                links: (col.links || []).map((lnk) => ({
                  label: lnk.label || "",
                  url: lnk.url || "#",
                  order: lnk.order || 0,
                  active: lnk.active ?? true,
                })),
              })),
            }
          : null,
      },
      "Restaurant retrieved",
      200,
      {
        "Cache-Control": "no-store, no-cache, must-revalidate",
      }
    );
  } catch (error) {
    return sendError(error, "Failed to load restaurant", 500);
  }
}
