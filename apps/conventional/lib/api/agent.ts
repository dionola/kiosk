import type { AgentChatInput, AgentReply, CartView, Menu, OrderView } from "@kiosk/contracts";

import { addLine, cartChoices, getCart, removeLine } from "./cart";
import { loadMenu } from "./menu";
import { createOrder, getOrderRecord } from "./orders";
import { plan, type AgentAction } from "../domain/agent";
import { newId } from "../domain/ids";
import { NotFoundError } from "../domain/errors";

const PESO = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" });

interface ChatState {
  sessionId: string;
  mutations: string[];
  cart: CartView;
  nameOf: (itemId: string) => string;
}

function emptyCart(sessionId: string, order: OrderView | null): CartView {
  return {
    sessionId,
    branchId: order?.branchId ?? "demo",
    version: 0,
    expiresAt: order?.createdAt ?? new Date().toISOString(),
    pricing: {
      currency: "PHP",
      subtotal: 0,
      vatableSale: 0,
      vatExemptSale: 0,
      zeroRatedSale: 0,
      vatAmount: 0,
      discount: 0,
      total: 0,
      lines: [],
    },
  };
}

function reply(
  message: string,
  state: ChatState,
  extra: Partial<AgentReply> = {},
): AgentReply {
  return {
    message,
    cart: state.cart,
    mutations: state.mutations,
    clarification: [],
    needsConfirmation: false,
    order: null,
    orderToken: null,
    ...extra,
  };
}

async function applyAdd(state: ChatState, action: Extract<AgentAction, { kind: "add" }>): Promise<void> {
  state.cart = await addLine(state.sessionId, {
    itemId: action.itemId,
    quantity: action.quantity,
    optionIds: [],
    notes: action.notes,
  });
  state.mutations.push(`added ${action.quantity} x ${state.nameOf(action.itemId)}`);
}

async function applyRemove(
  state: ChatState,
  action: Extract<AgentAction, { kind: "remove" }>,
): Promise<void> {
  const choices = await cartChoices(state.sessionId);
  const line = choices.find((choice) => choice.itemId === action.itemId);
  if (!line) return;
  state.cart = await removeLine(state.sessionId, line.lineId);
  state.mutations.push(`removed ${state.nameOf(action.itemId)}`);
}

async function mutate(state: ChatState, action: AgentAction): Promise<void> {
  if (action.kind === "add") await applyAdd(state, action);
  if (action.kind === "remove") await applyRemove(state, action);
}

async function statusReply(state: ChatState, orderId: string | null): Promise<AgentReply> {
  if (!orderId) {
    return reply("Share your order number and I'll check its status.", state);
  }
  try {
    const order = await getOrderRecord(orderId);
    return reply(
      `Order #${order.orderNumberDisplay} is ${order.status}; payment is ${order.paymentStatus}.`,
      state,
      { order },
    );
  } catch {
    return reply("I couldn't find that order. Please check the number.", state);
  }
}

async function checkoutReply(state: ChatState, action: Extract<AgentAction, { kind: "checkout" }>, confirm: boolean): Promise<AgentReply> {
  if (state.cart.pricing.lines.length === 0) {
    return reply("Your cart is empty. Tell me what you'd like to order.", state);
  }
  if (!confirm) {
    const total = PESO.format(state.cart.pricing.total / 100);
    return reply(`Ready to place the order for ${total}? Reply "confirm" to place it.`, state, {
      needsConfirmation: true,
    });
  }
  const created = await createOrder(
    { sessionId: state.sessionId, orderType: action.orderType, source: "agent" },
    `agent-${state.sessionId}-${state.cart.version}`,
    newId("req"),
  );
  const total = PESO.format(state.cart.pricing.total / 100);
  return reply(
    `Order #${created.order.orderNumberDisplay} is placed for ${total}. Show this number at the counter and pay there.`,
    state,
    {
      cart: emptyCart(state.sessionId, created.order),
      mutations: [...state.mutations, "checkout"],
      order: created.order,
      orderToken: created.token,
    },
  );
}

async function nonMutationReply(
  state: ChatState,
  action: AgentAction,
  options: { orderId: string | null; confirm: boolean },
): Promise<AgentReply | null> {
  if (action.kind === "clarify") {
    return reply(`Which one do you mean by "${action.query}"?`, state, { clarification: action.options });
  }
  if (action.kind === "unknown") {
    const names = action.suggestions.map((item) => item.name).join(", ");
    return reply(`I couldn't find "${action.query}". Popular picks: ${names}.`, state);
  }
  if (action.kind === "status") return statusReply(state, options.orderId);
  if (action.kind === "checkout") return checkoutReply(state, action, options.confirm);
  return null;
}

function finalReply(state: ChatState): AgentReply {
  const summary = state.mutations.length > 0 ? state.mutations.join(", ") : "Your cart is unchanged";
  return reply(`${summary}. Total: ${PESO.format(state.cart.pricing.total / 100)}.`, state);
}

export async function agentChat(input: AgentChatInput): Promise<AgentReply> {
  const menu = await loadMenu();
  const state: ChatState = {
    sessionId: input.sessionId,
    mutations: [],
    cart: await recoverCart(input.sessionId, null),
    nameOf: (itemId: string) => menu.items.find((item) => item.id === itemId)?.name ?? itemId,
  };
  const options = { orderId: input.orderId ?? null, confirm: input.confirm ?? false };
  for (const action of plan(input.message, menu)) {
    const control = await nonMutationReply(state, action, options);
    if (control) return control;
    await mutate(state, action);
  }
  return finalReply(state);
}

export async function recoverCart(sessionId: string, order: OrderView | null): Promise<CartView> {
  try {
    return await getCart(sessionId);
  } catch (error) {
    if (!(error instanceof NotFoundError)) throw error;
    return emptyCart(sessionId, order);
  }
}

export type { Menu };
