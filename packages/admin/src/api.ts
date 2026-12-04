import type { Menu, MenuItemPatch, MenuItemUpdateResult } from "@kiosk/contracts";

export interface AdminApi {
  getMenu(): Promise<Menu>;
  setAvailability(itemId: string, available: boolean): Promise<MenuItemUpdateResult>;
  updateItem(itemId: string, patch: MenuItemPatch): Promise<MenuItemUpdateResult>;
}
