import type {
  Menu,
  MenuItem,
  MenuItemCreateInput,
  MenuItemPatch,
  MenuItemUpdateResult,
} from "@kiosk/contracts";

export interface AdminApi {
  getMenu(): Promise<Menu>;
  setAvailability(itemId: string, available: boolean): Promise<MenuItemUpdateResult>;
  updateItem(itemId: string, patch: MenuItemPatch): Promise<MenuItemUpdateResult>;
  createItem(input: MenuItemCreateInput): Promise<MenuItem>;
  archiveItem(itemId: string): Promise<MenuItemUpdateResult>;
}
