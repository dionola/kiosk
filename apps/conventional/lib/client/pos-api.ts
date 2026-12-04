/* eslint-disable complexity -- thin fetch adapter */
import type { OrderEvent, OrderView, Role } from "@kiosk/contracts";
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
  async transition(
    orderId: string,
    event: OrderEvent,
    expectedVersion: number,
    role: Role,
    reason?: string | null,
  ) {
    return request<OrderView>(`/api/orders/${orderId}/transitions`, {
      method: "POST",
      headers: { "X-Actor-Role": role, "X-Actor-Id": `${role}-pos` },
      body: JSON.stringify({ event, expectedVersion, reason }),
    });
  },
};
