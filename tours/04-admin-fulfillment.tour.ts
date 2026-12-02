import { expect, test } from "@playwright/test";
import { caption, DESKTOP, pause, recordedWindow, show } from "./tour";

// Admin: once orders are paid, see size totals, export them, and order from
// each supplier. Orders flip to Ordered when all their items are sent.
test("Admin: size totals and supplier orders", async ({ browser }) => {
  const { page, save } = await recordedWindow(browser, "04-admin-fulfillment", { as: "admin", size: DESKTOP });

  await page.goto("/admin/summary");
  await caption(page, "Summary: how many of each item and size, grouped by supplier", 3000);
  await page.getByRole("link", { name: "Paid", exact: true }).click();
  await caption(page, "Filter to paid orders only", 2000);
  await caption(page, "Download size totals or every line as a spreadsheet");
  await show(page.getByRole("link", { name: "Size totals CSV", exact: true }), 1500);

  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Suppliers", exact: true }).click();
  await caption(page, "Suppliers: paid items not yet ordered, with names to print", 3000);
  await caption(page, "InkMonkey can be emailed the order (once email is set up), or print the sheet");
  await show(page.getByRole("button", { name: "Print sheet" }), 1500);
  await caption(page, "Ordered it yourself? Mark the items as ordered");
  await page.getByRole("button", { name: /^I ordered these myself/ }).click();
  await expect(page.getByText(/^Marked \d+ items as ordered from InkMonkey/)).toBeVisible();
  await pause(page, 1500);

  await page.getByRole("link", { name: /^Weissman \d/ }).click();
  await caption(page, "Weissman: jackets and leggings, ordered on their site", 2500);
  await page.getByRole("button", { name: /^I ordered these myself/ }).click();
  await expect(page.getByText(/^Marked \d+ items as ordered from Weissman/)).toBeVisible();
  await caption(page, "Everything sent. 'Sent so far' keeps the history.", 2000);
  await show(page.getByRole("heading", { name: "Sent so far" }), 1500);

  await page.goto("/admin?s=ordered");
  await caption(page, "Orders with everything sent to suppliers are now marked Ordered", 3000);

  await save();
});
