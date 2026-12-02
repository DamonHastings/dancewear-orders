import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { WINDOW_TITLE } from "./env";
import { adminContext, expectFlash, familyContext, itemCard, signInFamily } from "./helpers";

// Catalog management, checked from the family side too.
test.describe.serial("Catalog", () => {
  let adminCtx: BrowserContext;
  let familyCtx: BrowserContext;
  let admin: Page;
  let family: Page;

  test.beforeAll(async ({ browser }) => {
    adminCtx = await adminContext(browser);
    familyCtx = await familyContext(browser);
    admin = await adminCtx.newPage();
    family = await familyCtx.newPage();
    await signInFamily(family, "catalog.parent@example.com");
    await family.getByText("Add a dancer", { exact: true }).click();
    await family.getByLabel("First name").fill("Noor");
    await family.getByRole("button", { name: "Add dancer" }).click();
    await expect(family.getByText("Added Noor.")).toBeVisible();
  });
  test.afterAll(async () => {
    await adminCtx?.close();
    await familyCtx?.close();
  });

  test("lists the paper form's items", async () => {
    await admin.goto("/admin/catalog");
    await expect(admin.getByRole("heading", { name: "Items (13)" })).toBeVisible();
    for (const item of ["Studio T-shirt", "Pullover hoodie", "Varsity jacket", "Baseball jersey", "Pajama pants"]) {
      await expect(admin.getByRole("link", { name: item, exact: true })).toBeVisible();
    }
  });

  test("window note is shown to families", async () => {
    await admin.goto("/admin/catalog");
    await admin.getByLabel("Note shown to families").fill("Orders are due before the winter showcase.");
    await admin.getByRole("button", { name: "Save window" }).click();
    await expectFlash(admin, "Saved.");

    await family.goto("/");
    await expect(family.getByRole("heading", { name: WINDOW_TITLE })).toBeVisible();
    await expect(family.getByText("Orders are due before the winter showcase.")).toBeVisible();
  });

  test("admin adds a new item with a supplier and one size", async () => {
    await admin.goto("/admin/catalog");
    await admin.getByRole("link", { name: "Add item", exact: true }).click();
    await expect(admin.getByRole("heading", { name: "New item" })).toBeVisible();
    await admin.getByLabel("Name", { exact: true }).fill("Dance bag");
    await admin.getByLabel("Style code").fill("DB-1");
    await admin.locator('select[name="supplier_id"]').selectOption({ label: "Amazon" });
    await admin.getByLabel("Price to families ($)").fill("18");
    await admin.getByLabel("Studio cost ($)").fill("11.50");
    await admin.getByLabel("Adult sizes").fill("One size");
    await admin.getByRole("button", { name: "Add item" }).click();
    await expectFlash(admin, "Item added.");
    await expect(admin.getByRole("heading", { name: "Dance bag" })).toBeVisible();

    await admin.goto("/admin/catalog");
    const row = admin.getByRole("row").filter({ has: admin.getByRole("link", { name: "Dance bag" }) });
    await expect(row).toContainText("Amazon");
    await expect(row).toContainText("$18");
    await expect(row).toContainText("One size");

    await family.goto("/order");
    const bag = itemCard(family, "Dance bag");
    await expect(bag).toContainText("Style DB-1 · $18");
    await bag.getByRole("button", { name: "Add" }).click();
    // A single size is picked automatically.
    await expect(bag.getByRole("radio", { name: "One size", checked: true })).toBeVisible();
  });

  test("bad prices are rejected", async () => {
    await admin.goto("/admin/catalog");
    await admin.getByRole("link", { name: "Dance bag" }).first().click();
    await admin.getByLabel("Price to families ($)").fill("eighteen");
    await admin.getByRole("button", { name: "Save item" }).click();
    await expectFlash(admin, /Couldn't do that: .*must be a dollar amount/);
  });

  test("a size can cost more than the item price", async () => {
    await admin.goto("/admin/catalog");
    await admin.getByRole("link", { name: "Studio T-shirt", exact: true }).click();
    await admin.locator("span", { hasText: /^Adult XXL$/ }).locator("xpath=following-sibling::input[1]").fill("24");
    await admin.getByRole("button", { name: "Save item" }).click();
    await expectFlash(admin, "Saved.");
    await admin.goto("/admin/catalog");
    await expect(admin.getByRole("row").filter({ has: admin.getByRole("link", { name: "Studio T-shirt", exact: true }) })).toContainText("1 size prices");
  });

  test("hiding an item removes it from the family order form", async () => {
    await admin.goto("/admin/catalog");
    await admin.getByRole("link", { name: "Dance bag" }).first().click();
    await admin.getByLabel("Price to families ($)").fill("18");
    await admin.getByLabel("Shown to families").uncheck();
    await admin.getByRole("button", { name: "Save item" }).click();
    await expectFlash(admin, "Saved.");
    await admin.goto("/admin/catalog");
    await expect(admin.getByRole("row").filter({ has: admin.getByRole("link", { name: "Dance bag" }) })).toContainText("hidden");

    await family.goto("/order");
    await expect(family.getByText("Leggings", { exact: true })).toBeVisible();
    await expect(family.getByText("Dance bag", { exact: true })).toHaveCount(0);
  });

  test("admin creates a draft window for next season with the items copied", async () => {
    await admin.goto("/admin/catalog");
    const form = admin.locator("form").filter({ has: admin.getByRole("button", { name: "Create window" }) });
    await form.getByLabel("Title").fill("Spring 2027 dancewear");
    await form.getByLabel("Status").selectOption("draft");
    await form.getByLabel("Copy items from").selectOption({ label: WINDOW_TITLE });
    await form.getByRole("button", { name: "Create window" }).click();
    await expectFlash(admin, /Created Spring 2027 dancewear with \d+ items copied/);
    await expect(admin.getByRole("link", { name: /Spring 2027 dancewear \(draft\)/ })).toBeVisible();

    // Draft windows stay hidden; families still see the open one.
    await family.goto("/");
    await expect(family.getByRole("heading", { name: WINDOW_TITLE })).toBeVisible();
  });
});
