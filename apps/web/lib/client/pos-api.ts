/* eslint-disable complexity -- thin fetch adapter */
import type {
  DiscountGrant,
  OrderView,
  PaymentTender,
  QrPayment,
  Role,
} from "@kiosk/contracts";
import type { PosApi } from "@kiosk/pos";

const BASE = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const response = await fetch(`${BASE}${path}`, { ...init, headers });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message ?? "Request failed");
  return body as T;
}

export const posApi: PosApi = {
  listOrders: (role: Role) =>
    request<OrderView[]>("/v1/orders?statuses=placed,preparing,ready", {
      headers: { "X-Actor-Role": role },
    }),
  transition: (orderId, event, expectedVersion, role, reason) =>
    request<{ order: OrderView }>(`/v1/orders/${orderId}/transitions`, {
      method: "POST",
      headers: { "X-Actor-Role": role, "X-Actor-Id": `${role}-pos` },
      body: JSON.stringify({ event, expectedVersion, reason }),
    }).then((body) => body.order),
  applyDiscount: (orderId: string, discount: DiscountGrant, expectedVersion: number, role: Role) =>
    request<OrderView>(`/v1/orders/${orderId}/discount`, {
      method: "POST",
      headers: { "X-Actor-Role": role, "X-Actor-Id": `${role}-pos` },
      body: JSON.stringify({ discount, expectedVersion }),
    }),
  recordPayment: (orderId: string, tenders: PaymentTender[], expectedVersion: number, role: Role) =>
    request<OrderView>(`/v1/orders/${orderId}/payments`, {
      method: "POST",
      headers: { "X-Actor-Role": role, "X-Actor-Id": `${role}-pos` },
      body: JSON.stringify({ tenders, expectedVersion }),
    }),
  createQrPayment: (orderId: string, role: Role) =>
    request<QrPayment>(`/v1/orders/${orderId}/payments/qr`, {
      method: "POST",
      headers: { "X-Actor-Role": role, "X-Actor-Id": `${role}-pos` },
    }),
  simulateQrPayment: (orderId: string, intentId: string, role: Role) =>
    request<OrderView>(`/v1/orders/${orderId}/payments/qr/simulate`, {
      method: "POST",
      headers: { "X-Actor-Role": role, "X-Actor-Id": `${role}-pos` },
      body: JSON.stringify({ intentId }),
    }),
};
