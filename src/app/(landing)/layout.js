import React from "react";
import OnlineOrderingGate from "@/components/ordering/OnlineOrderingGate";
import {
  getDefaultRestaurantSlug,
  getPublicRestaurantProfile,
} from "@/lib/public/resolveRestaurant";

export const dynamic = "force-dynamic";

export default async function LandingGroupLayout({ children }) {
  const profile = await getPublicRestaurantProfile(getDefaultRestaurantSlug()).catch(
    () => null
  );
  const initialDisabled = profile?.onlineOrderingEnabled === false;

  return (
    <OnlineOrderingGate
      initialDisabled={initialDisabled}
      initialRestaurant={profile}
    >
      {children}
    </OnlineOrderingGate>
  );
}
