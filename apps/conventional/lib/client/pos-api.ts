/* eslint-disable complexity -- thin fetch adapter */
import type {
  DiscountGrant,
  OrderView,
  PaymentTender,
  QrPayment,
  Role,
} from "@kiosk/contracts";
import type { PosApi } from "@kiosk/pos";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message ?? "Request failed");
  return body as T;
}

export const posApi: PosApi = {
  listOrders: (role: Role) =>
    request<OrderView[]>("/api/orders?status=placed,preparing,ready", {
      headers: { "X-Actor-Role": role },
    }),
  transition: (orderId, event, expectedVersion, role, reason) =>
    request<OrderView>(`/api/orders/${orderId}/transitions`, {
      method: "POST",
      headers: { "X-Actor-Role": role, "X-Actor-Id": `${role}-pos` },
      body: JSON.stringify({ event, expectedVersion, reason }),
    }),
  applyDiscount: (orderId: string, discount: DiscountGrant, expectedVersion: number, role: Role) =>
    request<OrderView>(`/api/orders/${orderId}/discount`, {
      method: "POST",
      headers: { "X-Actor-Role": role, "X-Actor-Id": `${role}-pos` },
      body: JSON.stringify({ discount, expectedVersion }),
    }),
  recordPayment: (orderId: string, tenders: PaymentTender[], expectedVersion: number, role: Role) =>
    request<OrderView>(`/api/orders/${orderId}/payments`, {
      method: "POST",
      headers: { "X-Actor-Role": role, "X-Actor-Id": `${role}-pos` },
      body: JSON.stringify({ tenders, expectedVersion }),
    }),
  createQrPayment: (orderId: string, role: Role) =>
    request<QrPayment>(`/api/orders/${orderId}/payments/qr`, {
      method: "POST",
      headers: { "X-Actor-Role": role, "X-Actor-Id": `${role}-pos` },
    }),
  simulateQrPayment: (orderId: string, intentId: string, role: Role) =>
    request<OrderView>(`/api/orders/${orderId}/payments/qr/simulate`, {
      method: "POST",
      headers: { "X-Actor-Role": role, "X-Actor-Id": `${role}-pos` },
      body: JSON.stringify({ intentId }),
    }),
};
