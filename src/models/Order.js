import mongoose from 'mongoose';

const OrderItemSchema = new mongoose.Schema({
  menuItemId: { type: String }, // Can be reference to MenuItem later
  name: { type: String, required: true },
  productCode: { type: String, default: "" },
  category: { type: String },
  size: { type: String, default: "Standard" },
  sizes: [{ type: String }],
  qty: { type: Number, required: true, default: 1 },
  price: { type: Number, required: true },
  originalPrice: { type: Number, default: null },
  dayDiscount: {
    discountId: { type: mongoose.Schema.Types.ObjectId, ref: 'DayDiscount', default: null },
    dayOfWeek: { type: String, default: null },
    targetType: { type: String, default: null },
    discountType: { type: String, default: null },
    value: { type: Number, default: null },
    amountDeducted: { type: Number, default: 0 },
  },
  tax: { type: Number, default: 0 },
  serviceCharge: { type: Number, default: 0 },
  options: [{ type: String }],
  preparationStyle: { type: String, default: null },
  preparationStyleLabel: { type: String, default: null },
  productType: { type: String, enum: ['KITCHEN', 'BAR'], default: 'KITCHEN' },
  isOffer: { type: Boolean, default: false },
  isTodaySpecial: { type: Boolean, default: false },
  inclusions: [{ type: String }],
  choices: [{ type: String }],
  choiceSelections: [
    {
      name: { type: String, trim: true },
      // [{ name, price, qty }] — legacy plain / "Ranch ×3" strings still accepted via normalize
      subChoices: { type: [mongoose.Schema.Types.Mixed], default: [] },
    },
  ],
  /** Custom data: group name → one selected option string (radio) */
  customDataSelections: [
    {
      name: { type: String, trim: true },
      subChoices: [{ type: String, trim: true }],
    },
  ],
  addonChoiceSelections: [
    {
      name: { type: String, trim: true },
      // Nested addon options: [{ name, price, qty }] (legacy "Ranch ×3" strings ok)
      // Totals across a group must equal this line's qty when options exist.
      subChoices: { type: [mongoose.Schema.Types.Mixed], default: [] },
    },
  ],
  /** Variant dressing options: multi-select checkboxes with optional flat sub-section price */
  dressingSelections: [
    {
      name: { type: String, trim: true },
      options: [
        {
          name: { type: String, trim: true },
          price: { type: Number, default: 0 },
          subOptions: [{ type: String, trim: true }],
        },
      ],
    },
  ],
  drinks: [{ type: String }],
  notes: { type: String, default: "" },
  /** Free-text extras from POS (name + unit price × qty not in catalog addons). */
  customExtras: [
    {
      name: { type: String, trim: true },
      price: { type: Number, default: 0 },
      qty: { type: Number, default: 1 },
    },
  ],
  sentQty: { type: Number, default: 0 },
  cartId: { type: String }, // To match incoming items reliably
  groupSectionId: { type: String, default: null }, // Links addons to a specific customized sub-section
  /** 1-based seat within guestCount; null = shared Table bucket */
  seatNumber: { type: Number, default: null },
});

const OrderSchema = new mongoose.Schema(
  {
    restaurantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Restaurant', index: true },
    orderNumber: { type: String, required: true },
    /** First assigned order # at create (historical reference). */
    originalOrderNumber: { type: String, default: null },
    invoiceNumber: { type: String },
    /** First assigned invoice # at create (historical reference). */
    originalInvoiceNumber: { type: String, default: null },
    items: [OrderItemSchema],
    /** Soft-delete: inactive orders are excluded from active reports. */
    isActive: { type: Boolean, default: true, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    deletionReason: { type: String, default: null },
    restoredAt: { type: Date, default: null },
    restoredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    permanentlyDeletedAt: { type: Date, default: null },
    permanentlyDeletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    /**
     * Soft-remove cash tender from a mixed (cash+card/gift) order.
     * Order stays active; card/gift payment data is preserved.
     */
    cashTenderRemovedAt: { type: Date, default: null },
    cashTenderRemovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    cashTenderRemovalReason: { type: String, default: null },
    /** Snapshot of payment fields before cash tender soft-removal (for restore). */
    removedCashSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    subTotal: { type: Number, required: true },
    taxTotal: { type: Number, default: 0 },
    serviceChargeTotal: { type: Number, default: 0 },
    serviceChargeName: { type: String, default: null },
    discountTotal: { type: Number, default: 0 },
    dayDiscountTotal: { type: Number, default: 0 },
    discountCode: { type: String, default: null },
    discountPercent: { type: Number, default: null },
    giftcardCode: { type: String, default: null },
    giftcardUsedAmount: { type: Number, default: 0 },
    totalAmount: { type: Number, required: true },
    tipAmount: { type: Number, default: 0 },
    tipMethod: { type: String, default: null }, // Cash | Card | Gift Card
    cashAmount: { type: Number, default: null },
    cardAmount: { type: Number, default: null },
    /** Named multi-payer amount splits (same orderNumber; one slip each). */
    paymentSplits: [
      {
        name: { type: String, required: true },
        amount: { type: Number, required: true },
        method: { type: String, required: true }, // Cash | Card | Cash + Card | Gift Card
        cardType: { type: String, default: null },
        /** Per-card breakdown when one payer/seat splits across multiple cards */
        cardBreakdown: {
          type: [
            {
              _id: false,
              cardType: { type: String, required: true },
              amount: { type: Number, required: true },
            },
          ],
          default: undefined,
        },
        tipAmount: { type: Number, default: 0 },
        tipMethod: { type: String, default: null }, // Cash | Card
        cashAmount: { type: Number, default: null },
        cardAmount: { type: Number, default: null },
        paidAt: { type: Date, default: Date.now },
        /** Set when paying via split-by-seat (first / primary seat) */
        seatNumber: { type: Number, default: null },
        /** Merged seats under one payer (number = seat; null = Table bucket) */
        seatNumbers: { type: [mongoose.Schema.Types.Mixed], default: undefined },
        /** Assigned food items for item-based split receipts */
        itemRefs: [
          {
            itemId: { type: String, default: null },
            itemIndex: { type: Number, default: null },
            qty: { type: Number, required: true, min: 1 },
          },
        ],
      },
    ],
    /** Seats cleared after pay (numbers; null entry = Table bucket). Table session stays open. */
    releasedSeats: { type: [mongoose.Schema.Types.Mixed], default: [] },
    taxBreakdown: [
      {
        taxId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tax' },
        name: { type: String },
        rate: { type: Number, default: 0 },
        amount: { type: Number, default: 0 },
      },
    ],
    specialNote: { type: String },
    guestName: { type: String }, // legacy; kept in sync with partyName
    partyName: { type: String }, // customer / party name for the bill
    guestCount: { type: Number, default: null }, // guests at the table when order was taken
    contactNumber: { type: String }, // optional guest phone (digits only)
    guestCountryCode: { type: String, default: null }, // e.g. +1
    guestEmail: { type: String, default: null }, // optional guest email
    tableNo: { type: String }, // Legacy string reference
    tableSession: { type: mongoose.Schema.Types.ObjectId, ref: 'TableSession', index: true },
    table: { type: mongoose.Schema.Types.ObjectId, ref: 'Table' },
    floor: { type: mongoose.Schema.Types.ObjectId, ref: 'Floor' },
    status: { type: String, enum: ['PENDING', 'CONFIRMED', 'COMPLETED', 'PAID', 'CANCELLED', 'WAIVED'], default: 'PENDING' },
    paymentStatus: { type: String, enum: ['UNPAID', 'PARTIAL', 'PAID', 'REFUNDED'], default: 'UNPAID' },
    paymentMethod: { type: String },
    waiveReason: { type: String, default: null },
    waivedAt: { type: Date, default: null },
    waivedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    source: { type: String, enum: ['POS', 'WALK_IN', 'STAFF', 'ONLINE'], default: 'POS' },
    staffFor: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    staffOrderReason: { type: String, default: null },
    processedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee' }, // Sales/tip credit owner; updated when a table session is transferred to another employee.
    /** Online pickup: when staff approved the order (PENDING → CONFIRMED). */
    onlineApprovedAt: { type: Date, default: null },
    onlineApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    /** Online pickup: when kitchen KOT was sent after approval. */
    onlineKotSentAt: { type: Date, default: null },
    onlineKotSentBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    /** Online pickup: marked ready for guest pickup. */
    onlineReadyAt: { type: Date, default: null },
    onlineReadyBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
    /**
     * Online offer-only booking day (restaurant-local YYYY-MM-DD).
     * Null for POS / walk-in / staff / mixed or non-offer online orders.
     * Future dates appear under Upcoming Offers until this day arrives.
     */
    offerFulfillmentDate: { type: String, default: null, index: true },
  },
  { timestamps: true }
);

// Partial unique among active orders only — name must differ from legacy full unique index.
OrderSchema.index(
  { restaurantId: 1, orderNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { isActive: true },
    name: "restaurantId_1_orderNumber_1_active",
  }
);
OrderSchema.index(
  { restaurantId: 1, invoiceNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { isActive: true },
    name: "restaurantId_1_invoiceNumber_1_active",
  }
);
OrderSchema.index({ restaurantId: 1, isActive: 1, createdAt: -1 });
OrderSchema.index({ restaurantId: 1, createdAt: -1 });
OrderSchema.index({ restaurantId: 1, status: 1, createdAt: -1 });
OrderSchema.index({ restaurantId: 1, paymentStatus: 1, createdAt: -1 });
OrderSchema.index({ restaurantId: 1, processedBy: 1, createdAt: -1 });
OrderSchema.index({ restaurantId: 1, updatedAt: 1, paymentStatus: 1 });
OrderSchema.index({ restaurantId: 1, updatedAt: 1, status: 1 });
OrderSchema.index({ restaurantId: 1, processedBy: 1, updatedAt: 1 });
OrderSchema.index({
  restaurantId: 1,
  source: 1,
  offerFulfillmentDate: 1,
  status: 1,
});

if (
  mongoose.models.Order &&
  (!mongoose.models.Order.schema.path('items')?.schema?.path('groupSectionId') ||
    !mongoose.models.Order.schema.path('items')?.schema?.path('preparationStyleLabel'))
) {
  delete mongoose.models.Order;
}

export default mongoose.models.Order || mongoose.model('Order', OrderSchema);
