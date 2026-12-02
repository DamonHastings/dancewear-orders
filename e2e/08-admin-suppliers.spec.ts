import { expect, test } from "@playwright/test";
import { expectFlash } from "./helpers";

test.describe.serial("Supplier settings", () => {
  test("seeded suppliers are listed", async ({ page }) => {
    await page.goto("/admin/suppliers");
    for (const s of ["InkMonkey", "Weissman", "Amazon"]) await expect(page.getByRole("link", { name: new RegExp(`^${s} \\d`) })).toBeVisible();
  });

  test("admin updates InkMonkey's order email", async ({ page }) => {
    await page.goto("/admin/suppliers");
    const ink = page.locator("form").filter({ has: page.locator('input[name="name"][value="InkMonkey"]') });
    await ink.getByLabel("Order email").fill("not an email");
    await ink.getByRole("button", { name: "Save" }).click();
    // type=email blocks it in the browser; fill a valid one.
    await ink.getByLabel("Order email").fill("print@inkmonkey.example.com");
    await ink.getByLabel("Notes").fill("Needs names in caps.");
    await ink.getByRole("button", { name: "Save" }).click();
    await expectFlash(page, "Supplier saved.");
    await expect(page.locator('input[name="email"][value="print@inkmonkey.example.com"]')).toBeVisible();
  });

  test("admin adds a supplier and assigns an item to it", async ({ page }) => {
    await page.goto("/admin/suppliers");
    const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Add supplier" }) });
    await add.getByLabel("Name").fill("Capezio");
    await add.getByLabel("How we order").selectOption("manual");
    await add.getByRole("button", { name: "Add supplier" }).click();
    await expectFlash(page, "Supplier saved.");
    await expect(page.getByRole("link", { name: /^Capezio 0/ })).toBeVisible();

    await page.goto("/admin/catalog");
    await page.getByRole("link", { name: "Leggings", exact: true }).click();
    await page.locator('select[name="supplier_id"]').selectOption({ label: "Capezio" });
    await page.getByRole("button", { name: "Save item" }).click();
    await expectFlash(page, "Saved.");
    await page.goto("/admin/catalog");
    await expect(page.getByRole("row").filter({ has: page.getByRole("link", { name: "Leggings", exact: true }) })).toContainText("Capezio");
  });
});
