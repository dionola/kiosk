"use client";

import { useEffect, useState } from "react";
import type { OrderStatus, OrderView } from "@kiosk/contracts";
import { cn, formatMoney } from "@kiosk/ui";

import type { StatusApi } from "./api";

const STEPS: Array<{ status: OrderStatus; label: string }> = [
  { status: "placed", label: "Placed" },
  { status: "preparing", label: "Preparing" },
  { status: "ready", label: "Ready" },
  { status: "served", label: "Served" },
];

function stepIndex(status: OrderStatus): number {
  return STEPS.findIndex((step) => step.status === status);
}

export function OrderStatusApp({
  api,
  orderId,
  token,
}: {
  api: StatusApi;
  orderId: string;
  token: string;
}) {
  const [order, setOrder] = useState<OrderView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const next = await api.getOrder(orderId, token);
        if (active) {
          setOrder(next);
          setError(null);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load the order");
      }
    };
    void load();
    const timer = setInterval(() => void load(), 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [api, orderId, token]);

  if (error) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center p-6 text-center text-red-700">
        {error}
      </main>
    );
  }
  if (!order) {
    return (
      <main className="mx-auto flex min-h-screen max-w-xl items-center justify-center p-6 text-neutral-500">
        Loading your order…
      </main>
    );
  }

  const current = stepIndex(order.status);
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col gap-5 p-5">
      <header className="rounded-3xl bg-brand-red p-6 text-white shadow-lg">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-yellow">Kubo Kitchen</p>
        <h1 className="text-4xl font-black">Order #{order.orderNumberDisplay}</h1>
        <p className="mt-1 text-white/80">
          {order.orderType === "dine-in" ? "Dine in" : "Take out"}
          {order.tableId ? ` · Table ${order.tableId}` : ""}
        </p>
      </header>

      {order.status === "cancelled" ? (
        <p className="rounded-2xl bg-red-50 p-4 font-semibold text-red-800">
          This order was cancelled{order.cancelReason ? `: ${order.cancelReason}` : "."}
        </p>
      ) : (
        <ol className="grid grid-cols-4 gap-2" aria-label="Order progress">
          {STEPS.map((step, index) => (
            <li key={step.status} className="text-center">
              <span
                className={cn(
                  "mx-auto flex h-10 w-10 items-center justify-center rounded-full text-sm font-black",
                  index <= current ? "bg-brand-red text-white" : "bg-neutral-200 text-neutral-500",
                )}
              >
                {index + 1}
              </span>
              <span className="mt-1 block text-xs font-bold uppercase tracking-wide text-neutral-500">
                {step.label}
              </span>
            </li>
          ))}
        </ol>
      )}

      <section className="rounded-3xl border border-neutral-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-black">Your items</h2>
        <ul className="space-y-2 text-sm">
          {order.pricing.lines.map((line) => (
            <li key={line.lineId} className="flex justify-between gap-3">
              <span>
                {line.quantity}× {line.name}
                {line.optionNames.length > 0 && (
                  <span className="block text-xs text-neutral-500">{line.optionNames.join(", ")}</span>
                )}
                {line.notes && <span className="block text-xs italic text-neutral-500">{line.notes}</span>}
              </span>
              <span className="font-semibold">{formatMoney(line.lineTotal)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl border border-neutral-200 bg-white p-5 text-sm">
        <h2 className="mb-3 text-lg font-black">Receipt</h2>
        <Row label="VATable sale" value={formatMoney(order.pricing.vatableSale)} />
        <Row label="VAT-exempt sale" value={formatMoney(order.pricing.vatExemptSale)} />
        <Row label="VAT (12%)" value={formatMoney(order.pricing.vatAmount)} />
        <Row label="Discount" value={`−${formatMoney(order.pricing.discount)}`} />
        <div className="mt-3 flex justify-between border-t border-neutral-200 pt-3 text-lg font-black">
          <span>Total</span>
          <span>{formatMoney(order.pricing.total)}</span>
        </div>
        <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
          Payment: {order.paymentStatus}
        </p>
      </section>
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between py-1 text-neutral-600">
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}
