"use client";

import { useEffect, useRef, useState } from "react";
import type { AgentReply, CartView, OrderView } from "@kiosk/contracts";
import { Button, formatMoney } from "@kiosk/ui";

import type { KioskApi } from "./api";

interface Message {
  role: "user" | "agent";
  text: string;
}

export function KioskChat({
  api,
  sessionId,
  cart,
  onCart,
  onOrder,
  onClose,
}: {
  api: KioskApi;
  sessionId: string;
  cart: CartView;
  onCart: (cart: CartView) => void;
  onOrder: (order: OrderView, token: string | null) => void;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "agent",
      text: "Kumusta! Tell me what you'd like to order — English, Tagalog, or Taglish.",
    },
  ]);
  const [latest, setLatest] = useState<AgentReply | null>(null);
  const [current, setCurrent] = useState(cart);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = async (text: string, confirm = false) => {
    if (busy || text.trim().length === 0) return;
    setBusy(true);
    setError(null);
    setInput("");
    setMessages((items) => [...items, { role: "user", text }]);
    try {
      const reply = await api.agentChat({ sessionId, message: text, confirm });
      setLatest(reply);
      setCurrent(reply.cart);
      onCart(reply.cart);
      setMessages((items) => [...items, { role: "agent", text: reply.message }]);
      if (reply.order) onOrder(reply.order, reply.orderToken);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The assistant could not reply");
    } finally {
      setBusy(false);
    }
  };

  const lines = current.pricing.lines;
  const hasConversation = latest !== null;

  return (
    <div className="fixed inset-0 z-[70] bg-gradient-to-br from-brand-red to-red-700 p-0 sm:p-4">
      <div className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden bg-white shadow-2xl sm:rounded-3xl">
        <header className="flex shrink-0 items-center justify-between gap-4 bg-brand-red px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-yellow text-3xl shadow-inner">
              🤖
            </div>
            <div>
              <h1 className="text-2xl font-black uppercase italic leading-none tracking-tight">
                Jollibee AI
              </h1>
              <span className="mt-1 flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-green-300">
                <span className="h-2 w-2 animate-pulse rounded-full bg-green-300" />
                Ready to order
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden rounded-full bg-white/15 px-4 py-2 text-sm font-black sm:block">
              {formatMoney(current.pricing.total)}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close assistant"
              className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-3xl leading-none text-white transition hover:bg-white/20"
            >
              ×
            </button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_360px]">
          <section className="flex min-h-0 flex-col">
            <div
              className={`flex flex-1 flex-col gap-3 overflow-y-auto p-4 sm:p-6 ${
                hasConversation ? "justify-end" : "items-center justify-center text-center"
              }`}
            >
              {!hasConversation && (
                <div className="mx-auto max-w-md space-y-3 py-10">
                  <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-brand-yellow text-6xl shadow-lg">
                    🤖
                  </div>
                  <h2 className="text-3xl font-black uppercase italic tracking-tight text-red-800">
                    Order with Jollibee AI
                  </h2>
                  <p className="text-neutral-600">
                    Talk or type in English, Tagalog or Taglish. I can add items, change quantities,
                    check your cart and place the order when you confirm.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    {["1 chickenjoy", "2 yumburger", "jolly spaghetti", "ano nasa cart"].map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void send(prompt)}
                        className="rounded-full bg-neutral-100 px-4 py-2 text-sm font-semibold text-neutral-700 hover:bg-neutral-200"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {hasConversation && messages.map((message, index) => (
                <div
                  key={index}
                  className={
                    message.role === "user"
                      ? "ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-brand-red px-4 py-2 text-white"
                      : "mr-auto max-w-[85%] rounded-2xl rounded-bl-sm bg-neutral-100 px-4 py-2 text-neutral-900"
                  }
                >
                  {message.text}
                </div>
              ))}
              {latest?.clarification && latest.clarification.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {latest.clarification.map((item) => (
                    <Button key={item.id} variant="secondary" onClick={() => void send(item.name)}>
                      {item.name}
                    </Button>
                  ))}
                </div>
              )}
              {latest?.needsConfirmation && !latest.order && (
                <Button
                  size="lg"
                  className="w-full"
                  disabled={busy}
                  onClick={() => void send("checkout", true)}
                >
                  Confirm and place order
                </Button>
              )}
              {error && (
                <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                  {error}
                </p>
              )}
              <div ref={endRef} />
            </div>

            <div className="flex flex-wrap gap-2 border-t border-neutral-100 px-4 pt-3">
              {["1 chickenjoy", "2 yumburger", "jolly spaghetti", "ano nasa cart"].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void send(prompt)}
                  className="rounded-full bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-600 hover:bg-neutral-200"
                >
                  {prompt}
                </button>
              ))}
            </div>

            <form
              className="flex gap-2 border-t border-neutral-100 p-4"
              onSubmit={(event) => {
                event.preventDefault();
                void send(input);
              }}
            >
              <input
                aria-label="Message the assistant"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="e.g. dalawang chickenjoy at isang spag"
                className="min-h-12 flex-1 rounded-xl border border-neutral-300 px-4 text-base"
              />
              <Button type="submit" size="lg" disabled={busy}>
                {busy ? "Sending…" : "Send"}
              </Button>
            </form>
          </section>

          <aside className="hidden min-h-0 flex-col border-l border-neutral-100 bg-neutral-50 p-5 lg:flex">
            <h2 className="text-xs font-bold uppercase tracking-[0.18em] text-brand-red">Your order</h2>
            <p className="text-2xl font-black">Cart</p>
            <ul className="mt-4 space-y-3 overflow-y-auto">
              {lines.length === 0 && <li className="text-sm text-neutral-500">Nothing yet.</li>}
              {lines.map((line) => (
                <li key={line.lineId} className="flex justify-between gap-2 text-sm">
                  <span>
                    {line.quantity} × {line.name}
                    {line.optionNames.length > 0 && (
                      <span className="block text-xs text-neutral-500">{line.optionNames.join(", ")}</span>
                    )}
                  </span>
                  <span className="tabular-nums">{formatMoney(line.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex justify-between border-t border-neutral-200 pt-3 text-lg font-black">
              <span>Total</span>
              <span className="tabular-nums">{formatMoney(current.pricing.total)}</span>
            </div>
            <Button variant="secondary" className="mt-3 w-full" onClick={onClose}>
              Back to menu
            </Button>
          </aside>
        </div>
      </div>
    </div>
  );
}
