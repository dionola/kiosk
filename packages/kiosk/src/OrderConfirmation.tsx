"use client";

import type { OrderCreatedResponse } from "@kiosk/contracts";
import { Button, formatMoney } from "@kiosk/ui";

export function OrderConfirmation({
  created,
  onNewOrder,
}: {
  created: OrderCreatedResponse;
  onNewOrder: () => void;
}) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-xl flex-col items-center justify-center gap-6 p-6 text-center">
      <p className="text-sm font-bold uppercase tracking-[0.2em] text-brand-red">Order placed</p>
      <div className="rounded-full bg-brand-red px-10 py-8 text-white shadow-xl">
        <p className="text-sm font-semibold uppercase tracking-wide">Queue number</p>
        <p className="text-7xl font-black tabular-nums">{created.order.orderNumberDisplay}</p>
      </div>
      <div className="space-y-1">
        <h1 className="text-3xl font-black">Salamat! Your order is in.</h1>
        <p className="text-neutral-600">
          {created.order.orderType === "dine-in" ? "Dine in" : "Take out"}
          {created.order.tableId ? ` · Table ${created.order.tableId}` : ""} ·{" "}
          {formatMoney(created.order.pricing.total)}
        </p>
        <p className="text-sm text-neutral-500">
          Watch the board for “Preparing” and “Ready to serve”.
        </p>
      </div>
      <Button size="lg" onClick={onNewOrder}>
        Start another order
      </Button>
    </div>
  );
}
