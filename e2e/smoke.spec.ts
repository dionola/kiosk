import { expect, test, type APIRequestContext } from "@playwright/test";

interface SeededOrder {
  orderId: string;
  display: string;
  token: string;
}

async function seedPaidOrder(request: APIRequestContext): Promise<SeededOrder> {
  const session = await (await request.post("/api/sessions")).json();
  await request.post(`/api/sessions/${session.sessionId}/cart/lines`, {
    data: { itemId: "yumburger", quantity: 7 },
  });
  const created = await (
    await request.post("/api/orders", {
      data: { sessionId: session.sessionId, orderType: "dine-in" },
      headers: { "Idempotency-Key": `e2e-${Date.now()}-${Math.random()}` },
    })
  ).json();
  const order = created.order;
  const paid = await request.post(`/api/orders/${order.orderId}/payments`, {
    data: {
      tenders: [{ method: "cash", amount: order.pricing.total }],
      expectedVersion: order.version,
    },
    headers: { "X-Actor-Role": "cashier", "X-Actor-Id": "e2e" },
  });
  expect(paid.ok()).toBeTruthy();
  return { orderId: order.orderId, display: order.orderNumberDisplay, token: created.token };
}

test("kiosk places an order and shows the queue number", async ({ page }) => {
  await page.goto("/kiosk");
  await page.getByRole("button", { name: /1-pc\. Chickenjoy/ }).first().click();
  await page.getByRole("button", { name: /^Add / }).click();
  await page.getByRole("button", { name: "Place order" }).click();
  await expect(page.getByText("Queue number")).toBeVisible();
  await expect(page.getByText("Salamat! Your order is in.")).toBeVisible();
});

test("POS prepares, kitchen bumps, board shows ready", async ({ page, request }) => {
  const seeded = await seedPaidOrder(request);

  await page.goto("/pos");
  const card = page
    .locator("article")
    .filter({ hasText: `#${seeded.display}` })
    .filter({ hasText: "7× Yumburger" })
    .first();
  await expect(card).toBeVisible();
  await Promise.all([
    page.waitForResponse((response) => response.url().includes("/transitions") && response.ok()),
    card.getByRole("button", { name: "Start preparing" }).click(),
  ]);

  await page.goto("/kitchen");
  const kitchen = page
    .locator("article")
    .filter({ hasText: `#${seeded.display}` })
    .filter({ hasText: "7× Yumburger" })
    .first();
  await expect(kitchen).toBeVisible();
  await Promise.all([
    page.waitForResponse((response) => response.url().includes("/transitions") && response.ok()),
    kitchen.getByRole("button", { name: "Bump to ready" }).click(),
  ]);

  await page.goto("/board");
  await expect(page.getByText(`#${seeded.display}`).first()).toBeVisible();
});

test("staff sign-in shows the session", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Staff sign in" })).toBeVisible();
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("SIGNED IN")).toBeVisible();
  await expect(page.getByText("manager@kubo.test", { exact: true })).toBeVisible();
});

test("manager report and shift pages render", async ({ page }) => {
  await page.goto("/admin/reports");
  await expect(page.getByRole("heading", { name: "Daily sales report" })).toBeVisible();
  await expect(page.getByText("Payments")).toBeVisible();

  await page.goto("/admin/shifts");
  await expect(page.getByRole("heading", { name: "Shifts and cash" })).toBeVisible();

  await page.goto("/admin/audit");
  await expect(page.getByRole("heading", { name: "Audit log" })).toBeVisible();
});
