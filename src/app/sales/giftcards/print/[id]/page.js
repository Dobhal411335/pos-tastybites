"use client";

import React, { useEffect, useState, use } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Printer, ArrowLeft, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import GiftCardTemplate from "@/components/giftcards/GiftCardTemplate";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/components/providers/AuthProvider";
import { canManageGiftCards } from "@/utils/floorRoles";
import { employeeFetch } from "@/lib/employeeFetch";

export default function SalesPrintGiftCardsPage({ params }) {
  const router = useRouter();
  const { user } = useAuth();
  const allowed = canManageGiftCards(user?.role);
  const { id: batchId } = use(params);

  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!allowed) return undefined;
    let active = true;
    async function fetchCards() {
      try {
        const res = await employeeFetch(`/api/menu/giftcards/${batchId}`);
        const json = await res.json();
        if (!active) return;
        if (json.success) {
          setCards(json.data || []);
        } else {
          toast.error(json.message || "Failed to load gift cards");
        }
      } catch {
        if (active) toast.error("Failed to load gift cards for printing");
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchCards();
    return () => {
      active = false;
    };
  }, [batchId, allowed]);

  if (!allowed) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-border bg-surface p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive-soft text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-foreground">Access Restricted</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Only Managers and Master Terminal accounts can print gift card batches.
          </p>
          <Button asChild className="mt-6 bg-primary text-primary-foreground hover:bg-primary-hover">
            <Link href="/floor">
              <ArrowLeft className="mr-1.5 h-4 w-4" /> Back to Floor
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  const pages = [];
  for (let i = 0; i < cards.length; i += 4) {
    pages.push(cards.slice(i, i + 4));
  }

  const handlePrint = () => {
    const printRoot = document.getElementById("print-root");
    const originalParent = printRoot.parentNode;
    const placeholder = document.createElement("div");
    placeholder.id = "print-placeholder";

    document.body.classList.add("printing");
    originalParent.replaceChild(placeholder, printRoot);
    document.body.appendChild(printRoot);
    window.print();
    document.body.removeChild(printRoot);
    originalParent.replaceChild(printRoot, placeholder);
    document.body.classList.remove("printing");
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (cards.length === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-background">
        <p className="mb-4 text-lg text-muted-foreground">No gift cards found for this batch.</p>
        <Button onClick={() => router.back()}>
          <ArrowLeft className="mr-2 h-4 w-4" /> Go Back
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface-muted text-foreground">
      <div className="sticky top-0 z-50 flex items-center justify-between border-b border-border bg-surface p-4 shadow-sm print:hidden">
        <div className="flex items-center gap-4">
          <Button variant="outline" onClick={() => router.back()}>
            <ArrowLeft className="mr-2 h-4 w-4" /> Back
          </Button>
          <div>
            <h1 className="text-lg font-bold text-foreground">Print Gift Cards</h1>
            <p className="text-sm text-muted-foreground">
              Batch ID: {batchId} • {cards.length} Cards
            </p>
          </div>
        </div>
        <Button
          onClick={handlePrint}
          className="bg-secondary text-secondary-foreground hover:bg-secondary-hover"
        >
          <Printer className="mr-2 h-4 w-4" /> Print Now
        </Button>
      </div>

      <div id="print-root" className="flex flex-col items-center gap-8 p-8 print:m-0 print:p-0">
        <style
          dangerouslySetInnerHTML={{
            __html: `
              @media print {
                @page { size: A4 landscape; margin: 0; }
                body { background: white !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
              }
              body.printing > *:not(#print-root) { display: none !important; }
            `,
          }}
        />

        {pages.map((pageCards, pageIndex) => (
          <div
            key={pageIndex}
            className="mx-auto box-border h-[210mm] w-[297mm] bg-white px-[5mm] pt-[10mm] shadow-lg print:shadow-none"
            style={{ pageBreakAfter: "always" }}
          >
            <div className="grid w-full grid-cols-2 place-items-center gap-x-[3mm] gap-y-[15mm]">
              {pageCards.map((card, cardIndex) => (
                <div key={card._id} className="h-[65mm] w-full">
                  <GiftCardTemplate card={card} index={pageIndex * 4 + cardIndex} />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
