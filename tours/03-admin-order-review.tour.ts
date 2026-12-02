import { expect, test } from "@playwright/test";
import { FAMILIES, itemCard, pickSize, signInFamily } from "../e2e/helpers";
import { caption, DESKTOP, offCamera, pause, recordedWindow, show, typeInto } from "./tour";

// Admin: take one family's order from submitted to paid, including a change
// request. The Chen family's side happens off camera.
test("Admin: review, quote, bill and mark paid", async ({ browser }) => {
  // Off camera: Linda Chen submits Ava's order (jacket from setup + leggings).
  const fam = await offCamera(browser, "family");
  await signInFamily(fam.page, FAMILIES.chen.email);
  await fam.page.goto("/order");
  await pickSize(itemCard(fam.page, "Varsity jacket"), "youth", "7/8");
  const leggings = itemCard(fam.page, "Leggings");
  await leggings.getByRole("button", { name: "Add" }).click();
  await pickSize(leggings, "youth", "MC");
  await fam.page.getByRole("button", { name: "Submit for review" }).click();
  await expect(fam.page).toHaveURL(/submitted=1/);

  const { page, save } = await recordedWindow(browser, "03-admin-order-review", { as: "admin", size: DESKTOP });
  await page.goto("/admin");
  await caption(page, "Orders: every family's order for the season, by status", 2500);
  await page.getByRole("link", { name: /^Needs review/ }).click();
  await caption(page, "Needs review: submitted orders waiting for the studio", 2000);
  await page.getByRole("row").filter({ hasText: "Ava Chen" }).getByRole("link").first().click();

  await caption(page, "The order: each dancer's items, sizes and catalog prices", 2500);
  const leggingsRow = page.locator("tbody tr").filter({ has: page.locator("option:checked", { hasText: "Leggings" }) });
  const price = leggingsRow.locator('input[inputmode="decimal"]');
  await show(price);
  await caption(page, "Change anything before quoting, e.g. a family discount on the leggings");
  await typeInto(page, price, "20");
  await page.getByRole("button", { name: "Save lines" }).click();
  await expect(page.getByText("Lines saved.")).toBeVisible();
  await pause(page, 1000);

  await caption(page, "Send it for approval with an optional note to the family");
  const note = page.getByLabel("Note to the family (optional)");
  await show(note);
  await typeInto(page, note, "We took $5 off the leggings. Thanks for ordering early!");
  await page.getByRole("button", { name: "Email for approval" }).click();
  await expect(page.getByText("Marked ready for approval")).toBeVisible();
  await caption(page, "The family gets an email with the prices to approve or change", 2500);

  // Off camera: the family asks for a change.
  await fam.page.goto("/order/review");
  await fam.page.getByLabel("What should change?").fill("Could Ava's leggings be adult XS instead? She's growing fast.");
  await fam.page.getByRole("button", { name: "Send change request" }).click();
  await expect(fam.page.getByText("Your message was sent")).toBeVisible();

  await page.reload();
  await caption(page, "The family asked for a change. Their message shows at the top.", 3000);
  const size = leggingsRow.locator("select").nth(2);
  await show(size);
  await caption(page, "Switch the size and send it back");
  await size.selectOption({ label: "A XSA" });
  await page.getByRole("button", { name: "Save lines" }).click();
  await expect(page.getByText("Lines saved.")).toBeVisible();
  await page.getByRole("button", { name: "Email for approval" }).click();
  await expect(page.getByText("Marked ready for approval")).toBeVisible();
  await pause(page, 1200);

  // Off camera: the family approves.
  await fam.page.goto("/order/review");
  await fam.page.getByLabel("Type your name to approve").fill("Linda Chen");
  await fam.page.getByRole("button", { name: /^Approve \$/ }).click();
  await expect(fam.page.getByText("Approved, thank you!")).toBeVisible();

  await page.reload();
  await caption(page, "Approved by the parent. Send the bill when you're ready to collect.", 2500);
  await page.getByRole("button", { name: "Send bill" }).click();
  await expect(page.getByText("Marked billed")).toBeVisible();
  await caption(page, "The bill email has Venmo and PayPal instructions. PayPal confirms on its own.", 2500);

  await caption(page, "When a Venmo payment arrives, mark it paid");
  const ref = page.getByLabel("Reference (optional)");
  await show(ref);
  await typeInto(page, ref, "Linda Chen, Venmo");
  await page.getByRole("button", { name: "Mark paid" }).click();
  await expect(page.getByText("Marked paid.")).toBeVisible();
  await caption(page, "Paid. The timeline keeps a record of every step.", 1500);
  await show(page.getByRole("heading", { name: "Timeline" }), 3000);

  await fam.ctx.close();
  await save();
});
