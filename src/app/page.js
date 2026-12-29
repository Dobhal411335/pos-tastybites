import React from "react";
import Navbar from "@/components/sections/Navbar";
import Hero from "@/components/sections/Hero";
import Footer from "@/components/sections/Footer";
import PopUpBanner from "@/components/sections/PopUpBanner";
import QuickOrderBar from "@/components/ordering/QuickOrderBar";
import CategoryCarousel from "@/components/ordering/CategoryCarousel";
import LandingSpecialSections from "@/components/ordering/LandingSpecialSections";
import BrowseMenuLanding from "@/components/ordering/BrowseMenuLanding";
import OnlineOrderingGate from "@/components/ordering/OnlineOrderingGate";
import SpecialOfferBanner from "@/components/ordering/SpecialOfferBanner";
import RestaurantStory from "@/components/ordering/RestaurantStory";
import PickupHowItWorks from "@/components/ordering/PickupHowItWorks";
import BookTableForm from "@/components/ordering/BookTableForm";
import FinalOrderCta from "@/components/ordering/FinalOrderCta";
import LocalBusinessJsonLd from "@/components/ordering/LocalBusinessJsonLd";
import SmoothScroll from "@/components/ordering/SmoothScroll";
import CustomerReviews from "@/components/ordering/CustomerReviews";
import GallerySection from "@/components/sections/GallerySection";
import {
  getDefaultRestaurantSlug,
  getPublicRestaurantProfile,
} from "@/lib/public/resolveRestaurant";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Order Online for Same-Day Pickup",
  description:
    "Order from Tasty Bites online. Browse the menu, customize your meal, and pick up the same day.",
};

export default async function Home() {
  const profile = await getPublicRestaurantProfile(getDefaultRestaurantSlug()).catch(
    () => null
  );
  const initialDisabled = profile?.onlineOrderingEnabled === false;

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-(--customer-surface) text-(--customer-ink) antialiased">
      <SmoothScroll />
      <LocalBusinessJsonLd />
      {!initialDisabled && <PopUpBanner />}
      <Navbar />
      <main className="flex-1">
        <OnlineOrderingGate
          withChrome={false}
          initialDisabled={initialDisabled}
          initialRestaurant={profile}
        >
          <Hero />
          <QuickOrderBar />
          <CategoryCarousel />
          <LandingSpecialSections />
          <BrowseMenuLanding />
          <SpecialOfferBanner />
          <RestaurantStory />
          <PickupHowItWorks />
          <CustomerReviews />
          <BookTableForm />
          <FinalOrderCta />
          <GallerySection />
        </OnlineOrderingGate>
      </main>
      <Footer />
    </div>
  );
}
