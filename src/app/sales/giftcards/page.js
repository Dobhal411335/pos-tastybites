"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ShieldAlert, ArrowLeft, Gift, CreditCard, ClipboardList, PlusCircle } from "lucide-react";
import { useAuth } from "@/components/providers/AuthProvider";
import { canAccessGiftCards, canManageGiftCards } from "@/utils/floorRoles";
import { Button } from "@/components/ui/button";
import CreateGiftCardTab from "@/components/giftcards/sales/CreateGiftCardTab";
import IssueGiftCardTab from "@/components/giftcards/sales/IssueGiftCardTab";
import GiftCardDetailsTab from "@/components/giftcards/sales/GiftCardDetailsTab";

const TABS = [
  { id: "create", label: "Create Gift Card", icon: PlusCircle },
  { id: "issue", label: "Issue Gift Card", icon: CreditCard },
  { id: "details", label: "Gift Card Details", icon: ClipboardList },
];

export default function SalesGiftCardsPage() {
  const { user } = useAuth();
  const role = user?.role || "";
  const allowed = canAccessGiftCards(role);
  const canCreateGiftCards = canManageGiftCards(role);
  const visibleTabs = canCreateGiftCards ? TABS : TABS.filter((t) => t.id !== "create");
  const [activeTab, setActiveTab] = useState("issue");

  if (!allowed) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive-soft text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-foreground">Access Restricted</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Only Managers, Master Terminal, and Staff accounts can access gift cards.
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
    <div className="min-h-full bg-background px-4 pb-12 pt-16 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              <Gift className="h-7 w-7 text-foreground" />
              Create / Issue Gift Card
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Generate gift card batches, issue cards to customers, and view balances &amp; history.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 rounded-xl border border-border bg-surface p-1.5 shadow-sm">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-1 min-w-[160px] cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-all ${
                  isActive
                    ? "sales-tab-active bg-surface-muted text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:bg-surface-muted hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div>
          {canCreateGiftCards && activeTab === "create" && <CreateGiftCardTab />}
          {activeTab === "issue" && <IssueGiftCardTab />}
          {activeTab === "details" && <GiftCardDetailsTab />}
        </div>
      </div>
    </div>
  );
}
