import { expect, test } from '@playwright/test'

test('tap-to-order: customize, edit in cart, and place an order', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Chickenjoy', exact: true }).click()

  // 1-pc Chickenjoy: chicken type defaults to Regular; add a drink (+₱20).
  await page.getByTestId('menu-item-1-pc-chickenjoy').click()
  const dialog = page.getByRole('dialog', { name: '1-pc. Chickenjoy' })
  await expect(dialog.getByRole('radio', { name: /Regular Chickenjoy/ })).toHaveAttribute('aria-checked', 'true')
  await dialog.getByRole('radio', { name: /Coke - Regular/ }).click()
  await dialog.getByRole('button', { name: 'Increase quantity' }).click()
  await expect(dialog.getByText('₱210')).toBeVisible() // (₱85 + ₱20) × 2
  await dialog.getByRole('button', { name: 'Add to Cart' }).click()
  await expect(page.getByTestId('cart-count')).toHaveText('2')

  // Meals with an included drink cannot be added until a drink is chosen.
  await page.getByRole('button', { name: 'Kiddie Meals', exact: true }).click()
  await page.getByTestId('menu-item-1-pc-chickenjoy-kiddie-meal').click()
  const meal = page.getByRole('dialog', { name: '1-pc. Chickenjoy Kiddie Meal' })
  await expect(meal.getByRole('button', { name: 'Add to Cart' })).toBeDisabled()
  await meal.getByRole('radio', { name: /Iced Tea - Regular/ }).click()
  await meal.getByRole('button', { name: 'Add to Cart' }).click()
  await expect(page.getByTestId('cart-count')).toHaveText('3')

  // The cart shows server-computed totals and supports quantity changes.
  await page.getByRole('button', { name: /Open cart/ }).click()
  await expect(page.getByTestId('cart-line')).toHaveCount(2)
  await expect(page.getByTestId('cart-total')).toHaveText('₱362') // 210 + 152
  await page.getByTestId('cart-line').first().getByRole('button', { name: 'Decrease quantity' }).click()
  await expect(page.getByTestId('cart-total')).toHaveText('₱257')

  // The cart survives a reload because it lives on the server.
  await page.reload()
  await expect(page.getByTestId('cart-count')).toHaveText('2')

  await page.getByRole('button', { name: /Open cart/ }).click()
  await page.getByRole('button', { name: /Proceed to Pay/ }).click()
  await page.getByRole('button', { name: /Dine In/ }).click()
  await expect(page.getByTestId('order-number')).toHaveText(/^\d{3}$/)
  await page.getByRole('button', { name: /Close & Finish/ }).click()
  await expect(page.getByTestId('cart-count')).toHaveCount(0)
})

test('AI assistant degrades gracefully when it is turned off', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open AI assistant' }).click()
  await page.getByRole('textbox', { name: 'Message the assistant' }).fill('Isang Yumburger po')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByTestId('chat-assistant').last()).toContainText('Please order from the menu')
})
