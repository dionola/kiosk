"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentReply, CartView, OrderView } from "@kiosk/contracts";
import { Button, formatMoney } from "@kiosk/ui";
import type { VoiceApi } from "@kiosk/voice";

import type { KioskApi } from "./api";

type Phase = "idle" | "listening" | "thinking" | "confirm" | "reply" | "error";

export function KioskVoiceOverlay({
  api,
  sessionId,
  cart,
  voice,
  onCart,
  onOrder,
  onClose,
}: {
  api: KioskApi;
  sessionId: string;
  cart: CartView;
  voice?: VoiceApi;
  onCart: (cart: CartView) => void;
  onOrder: (order: OrderView, token: string | null) => void;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [transcript, setTranscript] = useState("");
  const [partial, setPartial] = useState("");
  const [reply, setReply] = useState<AgentReply | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const preview = useCallback(
    async (message: string) => {
      if (!message.trim()) return;
      stopRef.current?.();
      stopRef.current = null;
      setTranscript(message);
      setPartial("");
      setPhase("thinking");
      setError(null);
      try {
        const result = await api.agentChat({ sessionId, message, preview: true });
        setReply(result);
        setPhase("confirm");
        voice?.speak(result.message);
      } catch (reason) {
        setPhase("error");
        setError(reason instanceof Error ? reason.message : "The assistant could not reply");
      }
    },
    [api, sessionId, voice],
  );

  const apply = useCallback(
    async (message: string, confirm = false) => {
      if (!message.trim()) return;
      setPhase("thinking");
      setError(null);
      try {
        const result = await api.agentChat({ sessionId, message, confirm });
        setReply(result);
        onCart(result.cart);
        setPhase("reply");
        voice?.speak(result.message);
        if (result.order) onOrder(result.order, result.orderToken);
      } catch (reason) {
        setPhase("error");
        setError(reason instanceof Error ? reason.message : "The assistant could not reply");
      }
    },
    [api, sessionId, onCart, onOrder, voice],
  );

  const startListening = useCallback(() => {
    if (!voice?.supported) {
      setPhase("idle");
      return;
    }
    stopRef.current?.();
    setError(null);
    setPartial("");
    setTranscript("");
    setPhase("listening");
    stopRef.current = voice.listen(
      (final) => {
        setTranscript(final);
        void preview(final);
      },
      (message) => {
        setPhase("error");
        setError(message);
      },
      setPartial,
    );
  }, [voice, preview]);

  useEffect(() => {
    return () => {
      stopRef.current?.();
      voice?.cancel();
    };
  }, [voice]);

  const stopListening = () => {
    stopRef.current?.();
    stopRef.current = null;
    setPhase("idle");
  };

  const edit = () => {
    setText(transcript);
    setPhase("idle");
    setTimeout(() => inputRef.current?.focus(), 0);
  };

  const label =
    phase === "listening"
      ? "Listening to your order…"
      : phase === "thinking"
        ? "Checking what I heard…"
        : phase === "confirm"
          ? "Is this right?"
          : phase === "reply"
            ? "Anything else?"
            : voice?.supported
              ? "Tap to speak"
              : "Voice unavailable — type below";

  const items = reply?.preview ?? [];
  const hasItems = items.length > 0;

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center bg-black/75 px-5 text-white backdrop-blur-md">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close assistant"
        className="absolute right-5 top-5 flex h-12 w-12 items-center justify-center rounded-full bg-white/10 text-3xl leading-none text-white transition hover:bg-white/20"
      >
        ×
      </button>

      <div className="flex w-full max-w-2xl flex-col items-center text-center">
        <div className="relative flex h-40 w-40 items-center justify-center">
          {phase === "listening" && (
            <>
              <span className="absolute h-40 w-40 animate-ping rounded-full bg-brand-yellow/30" />
              <span className="absolute h-32 w-32 animate-pulse rounded-full bg-brand-yellow/40" />
            </>
          )}
          <button
            type="button"
            onClick={phase === "listening" ? stopListening : startListening}
            aria-label={phase === "listening" ? "Stop listening" : "Start speaking"}
            disabled={!voice?.supported || phase === "thinking"}
            className="relative flex h-28 w-28 items-center justify-center rounded-full bg-brand-yellow text-red-700 shadow-2xl transition hover:scale-105 disabled:opacity-60"
          >
            <svg viewBox="0 0 24 24" className="h-12 w-12" fill="currentColor" aria-hidden="true">
              <path d="M12 15a3.5 3.5 0 0 0 3.5-3.5V5a3.5 3.5 0 1 0-7 0v6.5A3.5 3.5 0 0 0 12 15Z" />
              <path d="M18 11a1 1 0 1 0-2 0 4 4 0 0 1-8 0 1 1 0 1 0-2 0 6 6 0 0 0 5 5.91V20H8a1 1 0 1 0 0 2h8a1 1 0 1 0 0-2h-3v-3.09A6 6 0 0 0 18 11Z" />
            </svg>
          </button>
        </div>

        <h1 className="mt-4 text-xs font-black uppercase tracking-[0.3em] text-brand-yellow">
          Jollibee AI
        </h1>
        <p className="mt-2 text-sm font-semibold text-white/60">{label}</p>

        <p className="mt-4 min-h-[4rem] max-w-xl text-balance text-2xl font-black leading-snug sm:text-3xl">
          {partial || transcript || "Order by talking. Say “dalawang chickenjoy” or “ano nasa cart”."}
        </p>

        {phase === "thinking" && (
          <div className="mt-2 h-2 w-40 overflow-hidden rounded-full bg-white/15">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-brand-yellow" />
          </div>
        )}

        {phase === "confirm" && (
          <div className="mt-3 w-full rounded-3xl bg-white/10 p-5 text-left ring-1 ring-white/15">
            <p className="text-sm font-bold uppercase tracking-wide text-brand-yellow">
              What I understood
            </p>
            {hasItems ? (
              <ul className="mt-2 space-y-1 text-lg font-semibold">
                {items.map((item, index) => (
                  <li key={`${item.itemId}-${index}`}>
                    {item.action === "remove"
                      ? `Remove ${item.name}`
                      : `${item.quantity} × ${item.name}`}
                    {item.notes && <span className="text-sm text-white/60"> · {item.notes}</span>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-lg font-semibold">{reply?.message}</p>
            )}
            {reply?.clarification && reply.clarification.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {reply.clarification.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void preview(item.name)}
                    className="rounded-full bg-white px-4 py-2 text-sm font-bold text-red-700 hover:bg-brand-yellow"
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {hasItems && (
                <Button size="lg" onClick={() => void apply(transcript)}>
                  Looks right
                </Button>
              )}
              <Button size="lg" variant="secondary" onClick={edit}>
                Edit
              </Button>
              <Button size="lg" variant="secondary" onClick={startListening}>
                Re-record
              </Button>
            </div>
          </div>
        )}

        {phase === "reply" && reply && (
          <div className="mt-3 w-full rounded-3xl bg-white/10 p-5 ring-1 ring-white/15">
            <p className="text-lg font-semibold">{reply.message}</p>
            {reply.clarification.length > 0 && (
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                {reply.clarification.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void preview(item.name)}
                    className="rounded-full bg-white px-4 py-2 text-sm font-bold text-red-700 hover:bg-brand-yellow"
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            )}
            {reply.needsConfirmation && !reply.order && (
              <Button
                size="lg"
                className="mt-3 w-full"
                onClick={() => void apply(transcript, true)}
              >
                Confirm and place order
              </Button>
            )}
            {reply.order && (
              <p className="mt-2 text-sm font-bold text-brand-yellow">
                Order #{reply.order.orderNumberDisplay} · {formatMoney(reply.order.pricing.total)}
              </p>
            )}
          </div>
        )}

        {phase === "error" && (
          <p role="alert" className="mt-4 rounded-2xl bg-red-500/20 px-4 py-3 text-sm font-semibold text-red-100">
            {error ?? "Voice failed. Type your order below."}
          </p>
        )}

        <form
          className="mt-6 flex w-full max-w-xl gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void preview(text);
            setText("");
          }}
        >
          <input
            ref={inputRef}
            aria-label="Type your order"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Or type your order…"
            className="min-h-12 flex-1 rounded-full border border-white/20 bg-white/10 px-5 text-base text-white outline-none placeholder:text-white/40 focus:border-brand-yellow"
          />
          <Button type="submit" size="lg" className="rounded-full px-6">
            Send
          </Button>
        </form>

        <p className="mt-3 text-xs font-semibold text-white/40">
          Same cart · {cart.pricing.lines.reduce((sum, line) => sum + line.quantity, 0)} items ·{" "}
          {formatMoney(cart.pricing.total)}
        </p>
      </div>
    </div>
  );
}
