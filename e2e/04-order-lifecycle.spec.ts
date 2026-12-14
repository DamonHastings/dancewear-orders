import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { PAYPAL_EMAIL, VENMO_HANDLE } from "./env";
import { acceptDialogs, adminContext, expectFlash, FAMILIES, familyContext, itemCard, orderCode, pickSize, signInFamily } from "./helpers";

// The whole life of one order, switching between the Rodriguez family and the
// studio admin: build → submit → quote → change request → re-quote → approve →
// bill → pay → mark paid → summary → order from supplier.
//
// Prices (set in global.setup): T-shirt $20 + $5 printed name, pullover $35, zip-up $30.
// Whole-dollar amounts display without cents ("$85"). Totals add 9.25% sales tax: $85 → $92.86, $115 → $125.64.
test.describe.serial("Order lifecycle", () => {
  let familyCtx: BrowserContext;
  let adminCtx: BrowserContext;
  let family: Page;
  let admin: Page;
  let code = "";

  test.beforeAll(async ({ browser }) => {
    familyCtx = await familyContext(browser);
    adminCtx = await adminContext(browser);
    family = await familyCtx.newPage();
    admin = await adminCtx.newPage();
    acceptDialogs(admin);
    await signInFamily(family, FAMILIES.rodriguez.email);
  });

  test.afterAll(async () => {
    await familyCtx?.close();
    await adminCtx?.close();
  });

  const openAdminOrder = async () => {
    await admin.goto("/admin?s=all");
    await admin.getByRole("link", { name: `#${code}` }).click();
    await expect(admin.getByText(`#${code}`).first()).toBeVisible();
  };

  test("family builds an order for two dancers", async () => {
    await family.getByRole("link", { name: "Start your order" }).click();
    await expect(family.getByRole("heading", { name: "For Maya" })).toBeVisible();

    const tee = itemCard(family, "Studio T-shirt");
    await tee.getByRole("button", { name: "Add" }).click();

    // Submitting with a missing size jumps to the problem.
    await family.getByRole("button", { name: "Submit for review" }).click();
    await expect(family.getByText("Maya's Studio T-shirt: Pick a size.")).toBeVisible();

    await pickSize(tee, "youth", "M");
    await tee.getByRole("checkbox", { name: /Print a name/ }).check();
    await expect(tee.getByLabel("Name to print")).toHaveValue("MAYA");
    await tee.getByRole("button", { name: "More" }).click();

    await family.getByRole("button", { name: /^Sofia/ }).click();
    await expect(family.getByRole("heading", { name: "For Sofia" })).toBeVisible();
    const hoodie = itemCard(family, "Pullover hoodie");
    await hoodie.getByRole("button", { name: "Add" }).click();
    await pickSize(hoodie, "youth", "S");

    await family.getByRole("button", { name: "Save", exact: true }).click();
    await expect(family.getByText("Saved. Submit when you're ready")).toBeVisible();
    await family.reload();
    await expect(family.getByRole("button", { name: "Maya (2)" })).toBeVisible();
    await expect(family.getByRole("button", { name: "Sofia (1)" })).toBeVisible();
  });

  test("family submits the order for review", async () => {
    await family.getByRole("button", { name: "Submit for review" }).click();
    await expect(family).toHaveURL(/\/order\/review\?submitted=1/);
    await expect(family.getByText("Thanks! Your order was sent to the studio.")).toBeVisible();
    await expect(family.getByText("Studio T-shirt")).toBeVisible();
    await expect(family.getByText("Pullover hoodie")).toBeVisible();
    code = await orderCode(family);
    expect(code).toMatch(/^[A-Z0-9]{4,}$/);

    // No prices yet, and the order can still be edited until it's quoted.
    await expect(family.getByText("Total", { exact: true })).toHaveCount(0);
    await family.goto("/");
    await expect(family.getByText("The studio is checking sizes and prices.")).toBeVisible();
  });

  test("admin sees it under Needs review and sends it for approval", async () => {
    await admin.goto("/admin");
    await admin.getByRole("link", { name: /^Needs review/ }).click();
    const row = admin.getByRole("row").filter({ has: admin.getByRole("link", { name: `#${code}` }) });
    await expect(row).toContainText("Maya Rodriguez");
    await expect(row).toContainText("Needs review");

    await openAdminOrder();
    await expect(admin.getByText("Family submitted the order")).toBeVisible();
    await admin.getByLabel("Note to the family (optional)").fill("Hoodies run small, so we sized up.");
    await admin.getByRole("button", { name: "Email for approval" }).click();
    await expectFlash(admin, "Marked ready for approval, but email isn't set up");
    await expect(admin.getByText("$92.86").first()).toBeVisible();
    await expect(admin.getByText("$85 + $7.86 tax")).toBeVisible();
    await expect(admin.getByText("Waiting on family").first()).toBeVisible();
  });

  test("family sees the prices and asks for a change", async () => {
    await family.goto("/");
    await expect(family.getByText("Your order is priced at $92.86.")).toBeVisible();
    await family.getByRole("link", { name: "Review and approve" }).click();
    await expect(family.getByText("Hoodies run small, so we sized up.")).toBeVisible();
    await expect(family.getByText("Subtotal")).toBeVisible();
    await expect(family.getByText("$7.86")).toBeVisible();
    await expect(family.getByText("$92.86").last()).toBeVisible();
    await expect(family.getByRole("button", { name: "Approve $92.86" })).toBeVisible();

    await family.getByLabel("What should change?").fill("Please add a thin zip-up hoodie for Sofia, youth L.");
    await family.getByRole("button", { name: "Send change request" }).click();
    await expect(family.getByText("Your message was sent to the studio.")).toBeVisible();
  });

  test("admin adds the requested item and re-sends for approval", async () => {
    await openAdminOrder();
    await expect(admin.getByText("Change request: Please add a thin zip-up hoodie for Sofia")).toBeVisible();

    await admin.getByRole("button", { name: "+ Add line" }).click();
    const row = admin.locator("tbody tr").last();
    await row.locator("select").nth(0).selectOption({ label: "Sofia" });
    await row.locator("select").nth(1).selectOption({ label: "Zip-up hoodie (thin)" });
    await row.locator("select").nth(2).selectOption({ label: "Y L" });
    await expect(admin.getByText("Total (unsaved)")).toBeVisible();
    await admin.getByRole("button", { name: "Save lines" }).click();
    await expect(admin.getByText("Lines saved.")).toBeVisible();

    await admin.getByRole("button", { name: "Email for approval" }).click();
    await expectFlash(admin, "Marked ready for approval");
    await expect(admin.getByText("$125.64").first()).toBeVisible();
    await expect(admin.getByText("Family asked for changes")).toBeVisible();
  });

  test("family approves the updated order", async () => {
    await family.goto("/order/review");
    await expect(family.getByText("Zip-up hoodie (thin)")).toBeVisible();
    await family.getByLabel("Type your name to approve").fill("Maria Rodriguez");
    await family.getByRole("button", { name: "Approve $125.64" }).click();
    await expect(family.getByText("Approved, thank you!")).toBeVisible();
    await expect(family.getByText(/Approved by Maria Rodriguez on/)).toBeVisible();
    await expect(family.getByRole("link", { name: "Pay now" })).toBeVisible();
    // Approved orders can't be edited by the family.
    await expect(family.getByRole("link", { name: "Edit your order" })).toHaveCount(0);
    await family.goto("/order");
    await expect(family).toHaveURL(/\/order\/review/);
  });

  test("approving billed the order without an admin step; the bill can be resent", async () => {
    await openAdminOrder();
    await expect(admin.getByText("Approved by Maria Rodriguez.")).toBeVisible();
    await expect(admin.getByText("Billed automatically on approval")).toBeVisible();
    await expect(admin.getByRole("button", { name: "Send bill", exact: true })).toHaveCount(0);
    await admin.getByRole("button", { name: "Resend bill" }).click();
    await expectFlash(admin, "Marked billed, but email isn't set up");
    await expect(admin.getByText("Lines are locked once an order is billed.")).toBeVisible();
    await expect(admin.getByRole("button", { name: "Resend bill" })).toBeVisible();
  });

  test("family sees Venmo (preferred) and PayPal payment options", async () => {
    await family.goto("/");
    await expect(family.getByText("Your bill is ready: $125.64.")).toBeVisible();
    await family.getByRole("link", { name: "Pay now" }).click();
    await expect(family.getByRole("heading", { name: "Pay $125.64" })).toBeVisible();
    await expect(family.getByText("Venmo is preferred", { exact: false })).toBeVisible();
    await expect(family.getByText(`@${VENMO_HANDLE}`)).toBeVisible();
    await expect(family.getByText(`Dancewear order #${code}`).first()).toBeVisible();

    const venmo = await family.getByRole("link", { name: "Open Venmo" }).getAttribute("href");
    expect(venmo).toContain(`recipients=${VENMO_HANDLE}`);
    expect(venmo).toContain("amount=125.64");
    const paypal = new URL((await family.getByRole("link", { name: "Pay with PayPal" }).getAttribute("href"))!);
    expect(paypal.hostname).toContain("paypal.com");
    expect(paypal.searchParams.get("business")).toBe(PAYPAL_EMAIL);
    expect(paypal.searchParams.get("amount")).toBe("125.64");
    await expect(family.getByRole("img", { name: `Venmo QR code for @${VENMO_HANDLE}` })).toBeVisible();
  });

  test("admin marks the Venmo payment received", async () => {
    await openAdminOrder();
    await admin.getByLabel("Paid by").selectOption("venmo_manual");
    await admin.getByLabel("Reference (optional)").fill("Maria R via Venmo");
    await admin.getByRole("button", { name: "Mark paid" }).click();
    await expectFlash(admin, "Marked paid.");
    await expect(admin.getByText("Paid: to order").first()).toBeVisible();

    await family.goto("/order/pay");
    await expect(family.getByRole("heading", { name: "Paid, thank you!" })).toBeVisible();
  });

  test("summary counts the paid order by item and size, and exports CSVs", async () => {
    await admin.goto("/admin/summary");
    const tee = admin.locator("div.break-inside-avoid").filter({ has: admin.getByText("Studio T-shirt", { exact: true }) });
    await expect(tee).toContainText("2 total");
    await expect(tee).toContainText("Y M 2");
    await expect(admin.getByRole("heading", { name: "InkMonkey" })).toBeVisible();

    for (const [label, expected] of [["Size totals CSV", "Studio T-shirt"], ["Every line CSV", "MAYA"]] as const) {
      const href = (await admin.getByRole("link", { name: label, exact: true }).getAttribute("href"))!;
      const res = await admin.request.get(href);
      expect(res.ok()).toBe(true);
      expect(res.headers()["content-type"]).toContain("text/csv");
      expect(res.headers()["content-disposition"]).toContain("attachment");
      expect(await res.text()).toContain(expected);
    }

    // One supplier's own export, from its section of the page.
    const ink = admin.getByRole("region", { name: "InkMonkey" });
    const sizes = await admin.request.get((await ink.getByRole("link", { name: "InkMonkey size totals CSV" }).getAttribute("href"))!);
    expect(sizes.headers()["content-disposition"]).toContain('filename="fall-2026-inkmonkey-summary.csv"');
    const sizeRows = (await sizes.text()).trim().split("\r\n");
    expect(sizeRows[0]).toBe("Supplier,Item,Youth/Adult,Size,Qty");
    expect(sizeRows.slice(1).every((r) => r.startsWith("InkMonkey,"))).toBe(true);
    expect(sizeRows).toContain("InkMonkey,Studio T-shirt,Youth,M,2");

    const lines = await admin.request.get((await ink.getByRole("link", { name: "InkMonkey every line CSV" }).getAttribute("href"))!);
    expect(lines.headers()["content-disposition"]).toContain('filename="fall-2026-inkmonkey-lines.csv"');
    const lineRows = (await lines.text()).trim().split("\r\n");
    expect(lineRows).toHaveLength(4); // header + T-shirt, pullover, zip-up
    expect(lineRows.join("\n")).toContain("MAYA");

    // PDFs: one supplier's, and every supplier's together.
    for (const [link, file] of [
      [ink.getByRole("link", { name: "InkMonkey PDF" }), "fall-2026-inkmonkey-supplier-summary.pdf"],
      [admin.getByRole("link", { name: "All suppliers PDF" }), "fall-2026-supplier-summary.pdf"],
    ] as const) {
      const pdf = await admin.request.get((await link.getAttribute("href"))!);
      expect(pdf.headers()["content-type"]).toBe("application/pdf");
      expect(pdf.headers()["content-disposition"]).toContain(`filename="${file}"`);
      expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
    }

    // A supplier with nothing ordered exports just the header.
    const href = (await ink.getByRole("link", { name: "InkMonkey size totals CSV" }).getAttribute("href"))!;
    const empty = await admin.request.get(href.replace("supplier=InkMonkey", "supplier=Weissman"));
    expect((await empty.text()).trim()).toBe("Supplier,Item,Youth/Adult,Size,Qty");
  });

  test("admin orders the paid items from InkMonkey and the order becomes Ordered", async () => {
    await admin.goto("/admin/suppliers");
    await expect(admin.getByRole("link", { name: /^InkMonkey 3/ })).toBeVisible();
    await expect(admin.getByRole("cell", { name: "Maya Rodriguez" })).toBeVisible();
    await expect(admin.getByText("MAYA").first()).toBeVisible();
    // Email isn't configured in e2e, so the page says so instead of sending.
    await expect(admin.getByText("Email isn't set up yet (Resend)")).toBeVisible();

    await admin.getByRole("button", { name: "I ordered these myself: mark all 3 as ordered" }).click();
    await expectFlash(admin, "Marked 3 items as ordered from InkMonkey.");
    await expect(admin.getByText("Nothing waiting for InkMonkey.")).toBeVisible();
    await expect(admin.getByText("marked ordered", { exact: true })).toBeVisible();

    await openAdminOrder();
    await expect(admin.getByText("Ordered", { exact: true }).first()).toBeVisible();
    for (const event of ["Sent for approval", "Family asked for changes", "Family approved", "Bill sent", "Marked paid", "Ordered from suppliers"]) {
      await expect(admin.getByText(event, { exact: true }).first()).toBeVisible();
    }

    await family.goto("/");
    await expect(family.getByText("Your dancewear has been ordered.")).toBeVisible();
  });
});
