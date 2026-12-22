"use client";

import React, { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Toaster, toast } from "sonner";
import {
  getToastScopeFromPathname,
  getToastsEnabled,
  subscribeToastsEnabled,
} from "@/lib/notifications/toastPreferences";

export default function ToastGate({ position = "top-right", richColors = true }) {
  const pathname = usePathname();
  const scope = getToastScopeFromPathname(pathname);
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    const sync = () => {
      const next = getToastsEnabled(scope);
      setEnabled(next);
      if (!next) {
        toast.dismiss();
      }
    };
    const frame = requestAnimationFrame(sync);
    const unsub = subscribeToastsEnabled(scope, (next) => {
      setEnabled(next);
      if (!next) {
        toast.dismiss();
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      unsub();
    };
  }, [scope]);

  if (!enabled) {
    return null;
  }

  return <Toaster position={position} richColors={richColors} />;
}
