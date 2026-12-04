/* eslint-disable complexity -- thin fetch adapter */
import type { Menu } from "@kiosk/contracts";
import type { AdminApi } from "@kiosk/admin";

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json");
  const response = await fetch(path, { ...init, headers });
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new Error(body?.error?.message ?? "Request failed");
  return body as T;
}

export const adminApi: AdminApi = {
  getMenu: () => request<Menu>("/api/menu"),
  setAvailability: (itemId, available) =>
    request<{ id: string; available: boolean }>(`/api/menu/items/${itemId}`, {
      method: "PATCH",
      headers: { "X-Actor-Role": "manager" },
      body: JSON.stringify({ available }),
    }),
};
