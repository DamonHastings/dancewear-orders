import { expect, test } from "@playwright/test";
import type { ExtractedForm, ExtractedLine } from "../src/lib/form-match";
import { expectFlash, familyContext, signInFamily, sql } from "./helpers";

// The review-and-import side of "Import paper forms". Claude's reading of a
// PDF is inserted directly (as if just uploaded), so no API call is made.

const line = (over: Partial<ExtractedLine>): ExtractedLine => ({
  item: "Studio T-shirt", item_as_written: "Studio T-shirt", size_group: "youth", size: "M", color: null, qty: 1,
  printed_name: null, embroidery_text: null, unclear: false, note: null, ...over,
});

const FORMS: ExtractedForm[] = [
  {
    // Paper forms have no parent emails.
    pages: [1], dancer_first_name: "Ava", dancer_last_name: "Chen", parent_name: "Linda Chen", parent_email: null, team: null, notes: null,
    lines: [
      line({ printed_name: "AVA" }),
      line({ item: "Leggings", item_as_written: "Leggings 17105", size: "M", unclear: true, note: "Circle is between MC and LC" }),
    ],
  },
  {
    pages: [2, 3], dancer_first_name: "Zoe", dancer_last_name: "Park", parent_name: "Jin Park", parent_email: null, team: "Mini",
    notes: "Parent wrote: please call if the jacket runs small.",
    lines: [
      line({ item: "Varsity jacket", item_as_written: "Varsity jacket", size: "7/8" }),
      line({ item: "Other", item_as_written: "Tutu", size: "S" }),
    ],
  },
  {
    // Zoe's brother: same last name, so suggested as one family with one order.
    pages: [4], dancer_first_name: "Theo", dancer_last_name: "Park", parent_name: "Jin Park", parent_email: null, team: "Mini", notes: null,
    lines: [line({ size: "S", printed_name: "THEO" })],
  },
  {
    pages: [5], dancer_first_name: "Maya", dancer_last_name: "Rodriguez", parent_name: null, parent_email: null, team: null, notes: null,
    lines: [line({ item: "Pullover hoodie", item_as_written: "Pullover hoodie", size: "L" })],
  },
  {
    // Ava's form scanned twice; the jacket is already on her order (assign spec).
    pages: [6], dancer_first_name: "Ava", dancer_last_name: "Chen", parent_name: null, parent_email: null, team: null, notes: null,
    lines: [line({ item: "Varsity jacket", item_as_written: "Varsity jacket", size: "7/8" })],
  },
];

async function insertImport(filename: string, forms: ExtractedForm[]): Promise<string> {
  const [win] = await sql<{ id: string }[]>`select id from order_windows where slug = 'fall-2026'`;
  const [row] = await sql<{ id: string }[]>`
    insert into form_imports (window_id, filename, forms, document_notes, model, input_tokens, output_tokens)
    values (${win.id}, ${filename}, ${sql.json(forms as never)}, 'Page 5 is a blank form.', 'claude-opus-5-5', 12000, 3000)
    returning id`;
  return row.id;
}

test.describe.serial("Import paper forms", () => {
  test("upload is turned off until an Anthropic key is set", async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Import", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Import paper forms" })).toBeVisible();
    await expect(page.getByText("Form reading isn't set up yet")).toBeVisible();
    await expect(page.getByRole("button", { name: "Upload and read forms" })).toBeDisabled();
  });

  test("admin reviews what was read, fixes it, and imports", async ({ page }) => {
    await insertImport("paper-forms.pdf", FORMS);
    await page.goto("/admin/import");
    const row = page.getByRole("row").filter({ hasText: "paper-forms.pdf" });
    await expect(row).toContainText("5 to review");
    await row.getByRole("link", { name: "paper-forms.pdf" }).click();

    await expect(page.getByText("About the PDF: Page 5 is a blank form.")).toBeVisible();
    const card = (name: string) => page.locator("div.overflow-hidden").filter({ has: page.getByRole("checkbox", { name: `Import ${name}` }) }).first();

    // Ava: on the roster; leggings flagged as hard to read and missing a size.
    const ava = card("Ava Chen");
    await expect(ava.getByText("On the roster")).toBeVisible();
    await expect(ava.getByText("Hard to read: Circle is between MC and LC")).toBeVisible();
    await expect(ava.getByRole("textbox", { name: "Printed name" })).toHaveValue("AVA");
    await ava.getByRole("combobox", { name: "Size" }).nth(1).selectOption({ label: "Youth LC" });

    // Zoe: new dancer prefilled from the form; the tutu isn't in the catalog so it's left out.
    const zoe = card("Zoe Park");
    await expect(zoe.getByText("Not on the roster")).toBeVisible();
    await expect(zoe.getByRole("textbox", { name: "Parent email (optional) for Zoe Park" })).toHaveValue("");
    await expect(zoe.getByText(/→ New family with a new order\. No parent email yet/)).toBeVisible();
    await expect(zoe.getByText("Note from the form: Parent wrote: please call if the jacket runs small.")).toBeVisible();
    await expect(zoe.getByText('Not in the catalog: "Tutu"')).toBeVisible();
    await expect(zoe.getByRole("checkbox", { name: /^Include Tutu/ })).not.toBeChecked();

    // Theo is suggested as Zoe's brother: same new family, one order.
    const theo = card("Theo Park");
    await expect(theo.getByText("Put in one family with Zoe Park (same last name).", { exact: false })).toBeVisible();
    await expect(theo.getByText("→ Joins Zoe Park's new family (page 2, 3), on one shared order")).toBeVisible();
    await expect(theo.getByRole("combobox", { name: "Family for Theo Park" })).toHaveValue("form:1");
    await expect(theo.getByRole("checkbox", { name: "Import Theo Park" })).toBeChecked();

    // Maya's order is already with suppliers (lifecycle spec): unticked, with the reason.
    const maya = card("Maya Rodriguez");
    await expect(maya.getByText(/is already ordered, so this form will be skipped/)).toBeVisible();
    await expect(maya.getByRole("checkbox", { name: "Import Maya Rodriguez" })).not.toBeChecked();

    // Ava's second form: flagged as a repeat, and the jacket is already on her order.
    await expect(ava.getByText("Ava Chen is also on page 6.")).toBeVisible();
    await expect(ava.getByText(/→ Adds to the Chen family order #\w+ \(submitted\)/)).toBeVisible();
    const avaAgain = page.locator("div.overflow-hidden").filter({ has: page.getByText("Page 6", { exact: true }) });
    await expect(avaAgain.getByText("Already on Ava's order")).toBeVisible();
    await expect(avaAgain.getByRole("checkbox", { name: "Import Ava Chen" })).not.toBeChecked();

    await expect(page.getByText("5 dancers to review: 3 on the roster, 0 likely matches to check, 2 not on the roster.")).toBeVisible();
    const importTicked = page.getByRole("button", { name: "Import 3 ticked forms (4 items)" });
    await expect(importTicked).toBeVisible();

    // An email is optional, but a typed one has to look right.
    const zoeEmail = zoe.getByRole("textbox", { name: "Parent email (optional) for Zoe Park" });
    await zoeEmail.fill("not-an-email");
    await importTicked.click();
    await expect(page.getByText(`"not-an-email" doesn't look like an email (page 2, 3). Fix it or leave it blank.`)).toBeVisible();
    await zoeEmail.fill("");

    // One form at a time: Theo shares Zoe's new family, so Zoe has to go first.
    await theo.getByRole("button", { name: "Import Theo Park now" }).click();
    await expect(theo.getByText("Theo (page 4) shares a new family with Zoe Park: import Zoe Park first, or pick another family.")).toBeVisible();

    // Import just Ava's form: it leaves the list, everything else stays.
    await ava.getByRole("button", { name: "Import Ava Chen now" }).click();
    await expectFlash(page, "Imported 2 items for 1 dancer.");
    await expect(page.getByRole("checkbox", { name: "Import Ava Chen" })).toHaveCount(1); // only the page-6 repeat is left
    await expect(page.getByRole("checkbox", { name: "Import Zoe Park" })).toBeVisible();
    await expect(page.getByText("4 dancers to review", { exact: false })).toBeVisible();
    const handled = page.getByRole("region", { name: "Already handled" });
    await expect(handled).toContainText("Ava Chen");
    await expect(handled).toContainText(/2 items for Ava Chen, order #\w+/);
    await expect(handled.getByRole("link", { name: /^Open order #/ })).toBeVisible();

    // Then the ticked ones together: Zoe and Theo, as one new family.
    await page.getByRole("button", { name: "Import 2 ticked forms (2 items)" }).click();
    await expectFlash(page, "Imported 2 items for 2 dancers (2 new). 1 new family has no parent email yet: add one on the Roster page so they can sign in.");

    // Maya's order is locked and Ava's repeat isn't needed: remove both without importing.
    await card("Maya Rodriguez").getByRole("button", { name: "Remove Maya Rodriguez without importing" }).click();
    await expectFlash(page, "Removed that form. Nothing from it was imported.");
    await page.getByRole("button", { name: "Remove Ava Chen without importing" }).click();
    await expect(page.getByText("All done: 3 of 5 forms imported.")).toBeVisible();
    await expect(handled).toContainText("Removed");
    await expect(page.getByRole("button", { name: /^Import/ })).toHaveCount(0);

    // Past uploads stay open for review: each imported form shows its order's status and what Claude read.
    await page.goto("/admin/import");
    await page.getByRole("row").filter({ hasText: "paper-forms.pdf" }).getByRole("link", { name: "paper-forms.pdf" }).click();
    await expect(page.getByRole("heading", { name: "Already handled (5)" })).toBeVisible();
    const zoeDone = handled.locator("> div > div").filter({ hasText: "Zoe Park" });
    await expect(zoeDone.getByText("Needs review")).toBeVisible();
    await zoeDone.getByText(/What Claude read/).click();
    await expect(zoeDone.getByText(/Varsity jacket · youth 7\/8/)).toBeVisible();

    // A removed form can be put back into review.
    await page.getByRole("button", { name: "Put back Ava Chen" }).click();
    await expectFlash(page, "Put the form back for review.");
    await expect(page.getByRole("button", { name: "Import Ava Chen now" })).toBeVisible();
    await expect(page.getByText("1 dancer to review", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Remove Ava Chen without importing" }).click();
    await expect(page.getByText("All done: 3 of 5 forms imported.")).toBeVisible();

    await page.goto("/admin/import");
    await expect(page.getByRole("row").filter({ hasText: "paper-forms.pdf" })).toContainText("Imported");
  });

  test("imported lines are on the orders, which wait for review", async ({ page }) => {
    await page.goto("/admin?s=submitted");
    await page.getByRole("row").filter({ hasText: "Ava Chen" }).getByRole("link").first().click();
    await expect(page.getByText("Imported from a paper form")).toBeVisible();
    await expect(page.getByText(/2 items for Ava Chen from paper-forms\.pdf \(page 1\)/)).toBeVisible();

    // Zoe and Theo share one family with no email yet; the roster lists it.
    await page.goto("/admin/roster");
    await page.getByRole("link", { name: /\d+ without a parent email/ }).click();
    const family = page.getByRole("row").filter({ hasText: "Zoe Park" });
    await expect(family).toContainText("Theo Park");
    await expect(family.getByText("No email yet: they can't sign in.")).toBeVisible();
    await expect(family).toContainText("Needs review");

    // Its order says why the family isn't getting emails.
    await family.getByRole("link").last().click();
    await expect(page.getByText("No parent email on file.")).toBeVisible();
  });

  test("admin adds the parent email later, right in the roster table", async ({ page }) => {
    await page.goto("/admin/roster?missing=1");
    const row = page.getByRole("row").filter({ hasText: "Zoe Park" });
    const box = row.getByRole("textbox", { name: "Parent emails for Park family" });
    await expect(box).toHaveValue("");

    // Mistakes are explained in place.
    await box.fill("jin.park");
    await row.getByRole("button", { name: "Add" }).click();
    await expect(row.getByText(`"jin.park" doesn't look like an email.`)).toBeVisible();
    await box.fill("linda.chen@example.com");
    await row.getByRole("button", { name: "Add" }).click();
    await expect(row.getByText("linda.chen@example.com already belongs to another family")).toBeVisible();

    // Saving drops the family from the "without a parent email" list.
    await box.fill("jin.park@example.com");
    await row.getByRole("button", { name: "Add" }).click();
    await expect(page.getByRole("row").filter({ hasText: "Zoe Park" })).toHaveCount(0);

    await page.goto("/admin/roster?q=jin.park");
    const saved = page.getByRole("row").filter({ hasText: "Zoe Park" });
    await expect(saved.getByRole("textbox", { name: "Parent emails for Park family" })).toHaveValue("jin.park@example.com");
    await saved.getByRole("link", { name: "Park family" }).click();
    await expect(page.getByText("No parent email yet.")).toHaveCount(0);
  });

  test("the new family can sign in and see the imported order", async ({ browser }) => {
    const ctx = await familyContext(browser);
    const family = await ctx.newPage();
    await signInFamily(family, "jin.park@example.com");
    await expect(family.getByText("Zoe Park", { exact: true })).toBeVisible();
    await expect(family.getByText("Theo Park", { exact: true })).toBeVisible();
    await expect(family.getByText("The studio is checking sizes and prices.")).toBeVisible();
    await family.getByRole("link", { name: "View your order" }).click();
    // One order for both siblings, grouped by dancer.
    await expect(family.getByText("Varsity jacket")).toBeVisible();
    await expect(family.getByText("Youth S · Printed: THEO")).toBeVisible();
    await expect(family.getByText("Tutu")).toHaveCount(0);
    await ctx.close();
  });

  test("an upload can be discarded without importing anything", async ({ page }) => {
    const id = await insertImport("wrong-file.pdf", FORMS.slice(0, 1));
    await page.goto(`/admin/import/${id}`);
    await page.getByRole("button", { name: "Discard the rest" }).click();
    await expectFlash(page, "Upload discarded. The forms still in review weren't imported.");
    await expect(page.getByRole("row").filter({ hasText: "wrong-file.pdf" })).toContainText("Discarded");
  });
});
