import type { OrderEvent, OrderView, Role } from "@kiosk/contracts";

export interface PosApi {
  listOrders(role: Role): Promise<OrderView[]>;
  transition(
    orderId: string,
    event: OrderEvent,
    expectedVersion: number,
    role: Role,
    reason?: string | null,
  ): Promise<OrderView>;
}
