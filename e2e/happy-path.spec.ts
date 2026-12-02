import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page) {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in (dev)" }).click();
  await page.waitForURL("/");
}

/** The real three-step flow: Add expense → what was it for → how much → Save. */
async function addExpense(page: Page, category: string, digits: string) {
  await page.getByRole("button", { name: "Add expense" }).click();
  await page.getByRole("dialog").getByRole("button", { name: category, exact: true }).click();
  const keypad = page.getByRole("group", { name: "Keypad" });
  for (const d of digits) await keypad.getByRole("button", { name: d, exact: true }).click();
  await page.getByRole("button", { name: /^Save ₹/ }).click();
}

test("routine expense in three taps, visible on the dashboard and in the list", async ({ page }) => {
  await signIn(page);
  await expect(page.getByText(/Cash out vs expense/)).toBeVisible();
  await addExpense(page, "Groceries", "321");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Saved" })).toBeVisible();
  await expect(dialog.getByText("₹321 for Groceries, today.")).toBeVisible();
  await dialog.getByRole("button", { name: "Done" }).click();
  await page.goto("/expenses");
  await expect(page.getByText("✓ ₹321").first()).toBeVisible();
});

test("an expense logged offline syncs after reconnect", async ({ page, context }) => {
  await signIn(page);
  await expect(page.getByText(/Cash out vs expense/)).toBeVisible();
  await context.setOffline(true);
  await addExpense(page, "Milk", "77");
  await expect(page.getByRole("dialog").getByText(/You’re offline. It is kept on this phone/)).toBeVisible();
  // still queued in IndexedDB while offline
  const queued = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open("paisa");
        open.onsuccess = () => {
          const tx = open.result.transaction("queue", "readonly");
          const c = tx.objectStore("queue").count();
          c.onsuccess = () => resolve(c.result);
        };
      }),
  );
  expect(queued).toBe(1);
  await context.setOffline(false);
  await expect
    .poll(async () => {
      const r = await page.request.get("/api/expenses?min=7700&max=7700");
      return ((await r.json()) as unknown[]).length;
    }, { timeout: 20_000 })
    .toBe(1);
});
