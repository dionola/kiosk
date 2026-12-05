"use client";

import { useCallback, useEffect, useState } from "react";
import type { CartView, Menu, MenuItem, OrderCreatedResponse, OrderType } from "@kiosk/contracts";
import { cn, formatMoney } from "@kiosk/ui";

import type { KioskApi } from "./api";
import { CartPanel } from "./CartPanel";
import { ItemCustomizer, type CustomizerResult } from "./ItemCustomizer";
import { MenuGrid } from "./MenuGrid";
import { OrderConfirmation } from "./OrderConfirmation";

export function KioskApp({
  api,
  tableId,
  collectSms = false,
}: {
  api: KioskApi;
  tableId?: string;
  collectSms?: boolean;
}) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [categoryId, setCategoryId] = useState("all");
  const [selected, setSelected] = useState<MenuItem | null>(null);
  const [orderType, setOrderType] = useState<OrderType>("dine-in");
  const [created, setCreated] = useState<OrderCreatedResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [smsConsent, setSmsConsent] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([api.getMenu(), api.createSession()])
      .then(([nextMenu, session]) => {
        if (!active) return;
        setMenu(nextMenu);
        setCart(session);
        setCategoryId(nextMenu.categories[0]?.id ?? "all");
      })
      .catch((reason: Error) => active && setError(reason.message));
    return () => {
      active = false;
    };
  }, []);

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }, []);

  const addLine = (result: CustomizerResult) => {
    if (!cart) return;
    void run(async () => {
      setCart(await api.addLine(cart.sessionId, result));
      setSelected(null);
    });
  };

  const changeQuantity = (lineId: string, quantity: number) => {
    if (!cart) return;
    void run(async () => setCart(await api.updateLine(cart.sessionId, lineId, { quantity })));
  };

  const removeLine = (lineId: string) => {
    if (!cart) return;
    void run(async () => setCart(await api.removeLine(cart.sessionId, lineId)));
  };

  const clear = () => {
    if (!cart) return;
    void run(async () => setCart(await api.clearCart(cart.sessionId)));
  };

  const checkout = () => {
    if (!cart) return;
    void run(async () => {
      setCreated(
        await api.createOrder({
          sessionId: cart.sessionId,
          orderType,
          tableId: tableId ?? null,
          customerPhone: collectSms ? phone.trim() || null : null,
          smsConsent: collectSms ? smsConsent : false,
        }),
      );
    });
  };

  const newOrder = () => {
    void run(async () => {
      setCreated(null);
      setCart(await api.createSession());
    });
  };

  if (created) return <OrderConfirmation created={created} onNewOrder={newOrder} />;
  if (!menu || !cart) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center text-neutral-500">
        {error ?? "Loading the menu…"}
      </div>
    );
  }

  const itemCount = cart.pricing.lines.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-4 p-4 lg:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-brand-red p-5 text-white shadow-lg">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-yellow">
            Kubo Kitchen {tableId ? `· Table ${tableId}` : ""}
          </p>
          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">Order here</h1>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden text-sm font-semibold text-white/80 sm:block">
            {itemCount} item{itemCount === 1 ? "" : "s"}
          </span>
          <span className="rounded-full bg-white px-4 py-2 text-lg font-black text-brand-red">
            {formatMoney(cart.pricing.total)}
          </span>
        </div>
      </header>

      {error && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-red-800">
          {error}
        </div>
      )}

      <div className="grid flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className="min-w-0 space-y-4">
          <nav aria-label="Menu categories" className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
            <CategoryButton
              active={categoryId === "all"}
              label="All"
              onClick={() => setCategoryId("all")}
            />
            {menu.categories.map((category) => (
              <CategoryButton
                key={category.id}
                active={categoryId === category.id}
                label={category.name}
                onClick={() => setCategoryId(category.id)}
              />
            ))}
          </nav>
          <MenuGrid menu={menu} categoryId={categoryId} onSelect={setSelected} />
        </section>
        <div className="lg:sticky lg:top-4 lg:h-[calc(100vh-10rem)]">
          <CartPanel
            cart={cart}
            orderType={orderType}
            busy={busy}
            onOrderType={setOrderType}
            onQuantity={changeQuantity}
            onRemove={removeLine}
            onClear={clear}
            onCheckout={checkout}
            sms={
              collectSms
                ? {
                    phone,
                    consent: smsConsent,
                    onPhone: setPhone,
                    onConsent: setSmsConsent,
                  }
                : undefined
            }
          />
        </div>
      </div>

      {selected && (
        <ItemCustomizer
          item={selected}
          groups={menu.optionGroups}
          onAdd={addLine}
          onClose={() => setSelected(null)}
        />
      )}
    </main>
  );
}

function CategoryButton({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "min-h-11 shrink-0 rounded-full border px-4 text-sm font-bold transition",
        active
          ? "border-brand-red bg-brand-red text-white"
          : "border-neutral-200 bg-white text-neutral-700 hover:border-brand-red",
      )}
    >
      {label}
    </button>
  );
}
