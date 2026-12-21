"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function GiftCardRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/admin/giftcard/create");
  }, [router]);
  return null;
}
