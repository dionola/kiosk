import type { Menu } from "@kiosk/contracts";

export interface AdminApi {
  getMenu(): Promise<Menu>;
  setAvailability(itemId: string, available: boolean): Promise<{ id: string; available: boolean }>;
}
