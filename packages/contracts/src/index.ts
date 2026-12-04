/** Shared wire types. The Python API and the Drizzle API both return these. */

export type Currency = "PHP";

export interface Option {
  id: string;
  name: string;
  priceDelta: number;
}

export interface OptionGroup {
  id: string;
  name: string;
  kind: string;
  required: boolean;
  minSelect: number;
  maxSelect: number;
  defaultOptionId: string | null;
  options: Option[];
}

export interface Category {
  id: string;
  name: string;
  image: string | null;
  sequence: number;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  price: number;
  image: string | null;
  available: boolean;
  sequence: number;
  optionGroupIds: string[];
  aliases: string[];
  station: string;
  discountEligible: boolean;
}

export interface Menu {
  version: string;
  currency: Currency;
  categories: Category[];
  optionGroups: Record<string, OptionGroup>;
  items: MenuItem[];
}

export interface PricedLine {
  lineId: string;
  itemId: string;
  name: string;
  image: string | null;
  quantity: number;
  optionIds: string[];
  optionNames: string[];
  notes: string | null;
  unitPrice: number;
  lineTotal: number;
  discountEligible: boolean;
  station: string;
}

export interface PriceBreakdown {
  currency: Currency;
  subtotal: number;
  vatableSale: number;
  vatExemptSale: number;
  zeroRatedSale: number;
  vatAmount: number;
  discount: number;
  total: number;
  lines: PricedLine[];
}

export interface SessionResponse {
  sessionId: string;
  branchId: string;
  expiresAt: string;
}

export interface CartView {
  sessionId: string;
  branchId: string;
  version: number;
  expiresAt: string;
  pricing: PriceBreakdown;
}

export type OrderStatus = "placed" | "preparing" | "ready" | "served" | "completed" | "cancelled";
export type PaymentStatus = "unpaid" | "paid" | "refunded" | "voided";
export type OrderType = "dine-in" | "take-out";
export type OrderSource = "kiosk" | "phone" | "pos" | "agent";
export type OrderEvent =
  | "start_preparing"
  | "mark_ready"
  | "mark_served"
  | "complete"
  | "cancel"
  | "pay"
  | "refund"
  | "void";
export type Role = "cashier" | "kitchen" | "manager" | "system";

export type DiscountType = "senior" | "pwd";

export interface DiscountGrant {
  type: DiscountType;
  idNumber: string;
  name: string;
  covers: number;
  diners: number;
}

export interface OrderView {
  orderId: string;
  orderNumber: number;
  orderNumberDisplay: string;
  branchId: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  orderType: OrderType;
  source: OrderSource;
  tableId: string | null;
  pricing: PriceBreakdown;
  payLaterAllowed: boolean;
  cancelReason: string | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface OrderCreatedResponse {
  order: OrderView;
  token: string;
  tokenExpiresAt: string;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details: unknown;
    requestId: string;
  };
}

export interface AddLineInput {
  itemId: string;
  quantity: number;
  optionIds?: string[];
  notes?: string | null;
}

export interface UpdateLineInput {
  quantity?: number;
  optionIds?: string[];
  notes?: string | null;
}

export interface CreateOrderInput {
  sessionId: string;
  orderType: OrderType;
  source?: OrderSource;
  tableId?: string | null;
  discount?: DiscountGrant | null;
}

export interface BoardOrder {
  orderId: string;
  orderNumber: number;
  orderNumberDisplay: string;
  status: "preparing" | "ready";
  updatedAt: string;
}
