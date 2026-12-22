"use client";

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Printer, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import GiftCardReceipt from "./GiftCardReceipt";

/**
 * Preview modal for Gift Card issue confirmation receipt.
 * Queues a GIFT_CARD_RECEIPT print job to the customer receipt printer (target: RECEIPT).
 */
const GiftCardReceiptModal = ({
  isOpen,
  onClose,
  giftcard,
  fetchFn = fetch,
}) => {
  const [printing, setPrinting] = useState(false);
  const [restaurantDetails, setRestaurantDetails] = useState(null);

  useEffect(() => {
    if (!isOpen || !giftcard) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen, giftcard]);

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    fetchFn("/api/menu/giftcards/print")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json?.success && json.data?.restaurantDetails) {
          setRestaurantDetails(json.data.restaurantDetails);
        }
      })
      .catch(() => {
        // Fallback defaults render inside GiftCardReceipt
      });
    return () => {
      active = false;
    };
  }, [isOpen, fetchFn]);

  if (!isOpen || !giftcard) return null;

  const handleClose = () => {
    if (printing) return;
    onClose?.();
  };

  const handlePrint = async () => {
    if (!giftcard._id) {
      toast.error("Invalid gift card selected");
      return;
    }

    setPrinting(true);
    try {
      const res = await fetchFn("/api/menu/giftcards/print", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ giftcardId: giftcard._id }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to queue gift card receipt");
      }
      toast.success("Gift card receipt queued to customer printer!");
      onClose?.();
    } catch (err) {
      toast.error(err.message || "Failed to print gift card receipt");
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-zinc-900/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Gift Card Receipt Preview"
    >
      <div className="bg-zinc-100 rounded-lg w-full max-w-xl max-h-[90vh] shadow-2xl flex flex-col overflow-hidden">
        <div className="p-4 border-b bg-white shrink-0 flex items-center justify-between gap-3">
          <h2 className="text-xl font-bold flex items-center gap-2 text-zinc-900">
            <Printer className="w-5 h-5 text-orange-500" />
            Gift Card Receipt Preview
          </h2>
          <button
            type="button"
            onClick={handleClose}
            disabled={printing}
            className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-500 hover:bg-zinc-100 disabled:opacity-50"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 flex justify-center items-start bg-zinc-100">
          <div
            className="shadow-lg bg-white rounded-sm overflow-hidden"
            style={{ width: "80mm" }}
          >
            <GiftCardReceipt
              giftcard={giftcard}
              restaurantDetails={restaurantDetails}
            />
          </div>
        </div>

        <div className="p-4 bg-white border-t shrink-0 flex justify-between w-full gap-3">
          <Button
            variant="outline"
            onClick={handleClose}
            disabled={printing}
            className="flex-1"
          >
            Close
          </Button>
          <Button
            onClick={handlePrint}
            disabled={printing}
            className="flex-1 bg-orange-500 hover:bg-orange-600 text-white shadow-none font-bold gap-2"
          >
            {printing ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Printer className="w-4 h-4" />
            )}
            {printing ? "Sending to Printer..." : "Print Receipt"}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default GiftCardReceiptModal;
