"use client";

import React from "react";
import Link from "next/link";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import ColorPaletteManager from "@/components/theme/ColorPaletteManager";
import { useAuth } from "@/components/providers/AuthProvider";
import { canManageColorPalette } from "@/utils/floorRoles";
import { Button } from "@/components/ui/button";

export default function SalesColorPalettePage() {
  const { user } = useAuth();
  const role = user?.role || "";
  const allowed = canManageColorPalette(role);

  if (!allowed) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive-soft text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-foreground">Access Restricted</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Only Managers and Master Terminal accounts can customize the color
            palette.
          </p>
          <Button
            asChild
            className="mt-6 bg-primary text-primary-foreground hover:bg-primary-hover"
          >
            <Link href="/floor">
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Back to Floor
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-background px-4 pb-10 pt-16 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <ColorPaletteManager mode="sales" />
      </div>
    </div>
  );
}
