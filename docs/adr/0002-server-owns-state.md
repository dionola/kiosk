# 0002: The server owns cart, conversation and prices; one domain package

**Status:** Accepted

## Context
The prototype kept the cart, chat history and prices in the browser and posted them back to the
server. Order totals were computed from client-sent prices, so they could be tampered with. UI taps
and AI replies overwrote each other's whole-cart saves, and the UI and the AI had two different
implementations of cart logic.

## Decision
- The cart, conversation and orders are stored server-side, keyed by an opaque session id
  (`x-kiosk-session`).
- Clients send intents (item id, quantity, option ids); responses are carts priced on the server.
- Every cart mutation goes through `CartService` → pure `cart/operations.ts`, used by the API routes
  *and* by the AI tools (in the Gateway Lambda). Writes use optimistic concurrency (`version`).
- Money is integer centavos.

## Consequences
- Prices cannot be forged, and concurrent writers can't lose each other's updates.
- The AI and the UI behave identically by construction.
- Each cart action is a network round trip. That is acceptable for a kiosk, and the UI renders exactly what the server returns.
