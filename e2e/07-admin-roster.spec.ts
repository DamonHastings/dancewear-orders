import { expect, test, type Page } from "@playwright/test";
import { acceptDialogs, expectFlash, familyContext, signInFamily, sql } from "./helpers";

// Roster import and family management, then an order the studio starts on a
// family's behalf, with notes, cancel and reopen.
test.describe.serial("Roster", () => {
  const csv = [
    "Harper,Nguyen,kim.nguyen@example.com;tom.nguyen@example.com,Mini,Kim Nguyen",
    "Ella,Nguyen,kim.nguyen@example.com,Mini,Kim Nguyen",
  ].join("\n");

  const openNguyen = async (page: Page) => {
    await page.goto("/admin/roster?q=nguyen");
    await page.getByRole("link", { name: "Nguyen family" }).click();
    await expect(page.getByRole("heading", { name: "Nguyen family" })).toBeVisible();
  };

  test("admin imports families from CSV text", async ({ page }) => {
    await page.goto("/admin/roster");
    await page.getByLabel("CSV text").fill(csv);
    await page.getByRole("button", { name: "Import" }).click();
    await expectFlash(page, "Imported: 1 new families, 2 new dancers, 0 updated.");

    // Re-importing doesn't duplicate.
    await page.getByLabel("CSV text").fill(csv);
    await page.getByRole("button", { name: "Import" }).click();
    await expectFlash(page, /Imported: 0 new families, 0 new dancers/);
  });

  test("admin imports a CSV file with a header row", async ({ page }) => {
    await page.goto("/admin/roster");
    await page.locator('input[type="file"]').setInputFiles({
      name: "roster.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("dancer_first,dancer_last,parent_email,team,parent_name\nZoe,Okafor,ada.okafor@example.com,Teen,Ada Okafor\n"),
    });
    await page.getByRole("button", { name: "Import" }).click();
    await expectFlash(page, "Imported: 1 new families, 1 new dancers, 0 updated.");
  });

  test("a CSV of parent emails connects families that had none", async ({ page }) => {
    // Like dancers imported from paper forms: on the roster, but no parent email.
    const [fam] = await sql<{ id: string }[]>`insert into families default values returning id`;
    await sql`insert into dancers (family_id, first_name, last_name) values (${fam.id}, 'Mila', 'Santos'), (${fam.id}, 'Leo', 'Santos')`;

    await page.goto("/admin/roster");
    await page.getByLabel("CSV text").fill(
      ["Parent Name,Parent Email,Dancer", "Rosa Santos,rosa.santos@example.com,Mila Santos", "Rosa Santos,rosa.santos@example.com,leo santos", "Pat Doe,not-an-email,Sam Doe"].join("\n"),
    );
    await page.getByRole("button", { name: "Import" }).click();
    await expectFlash(page, `Imported: 0 new families, 0 new dancers, 2 updated, 1 email added to existing families. Skipped 1 line: Line 4: "not-an-email" isn't a valid email.`);

    const row = page.getByRole("row").filter({ hasText: "Mila Santos" });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Leo Santos");
    await expect(row.getByRole("textbox", { name: "Parent emails for Santos family" })).toHaveValue("rosa.santos@example.com");
  });

  test("search finds families by dancer, email or team", async ({ page }) => {
    await page.goto("/admin/roster");
    for (const q of ["harper", "tom.nguyen", "mini"]) {
      await page.getByPlaceholder("Search name, email, team").fill(q);
      await page.getByRole("button", { name: "Search" }).click();
      await expect(page.getByRole("link", { name: "Nguyen family" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Chen family" })).toHaveCount(0);
    }
  });

  test("admin edits a family's dancers and emails", async ({ page }) => {
    await openNguyen(page);
    const harper = page.locator("form").filter({ has: page.locator('input[name="first_name"][value="Harper"]') });
    await harper.getByLabel("Team").fill("Junior");
    await harper.getByRole("button", { name: "Save" }).click();
    await expectFlash(page, "Dancer saved.");

    const add = page.locator("form").filter({ has: page.getByRole("button", { name: "Add", exact: true }) });
    await add.getByPlaceholder("First name").fill("Milo");
    await add.getByPlaceholder("Last name").fill("Nguyen");
    await add.getByRole("button", { name: "Add", exact: true }).click();
    await expectFlash(page, "Dancer added.");
    await expect(page.locator('input[name="first_name"][value="Milo"]')).toBeVisible();

    await page.getByLabel("Parent emails").fill("kim.nguyen@example.com\nbad-email");
    await page.getByRole("button", { name: "Save family" }).click();
    await expectFlash(page, "Couldn't save: one of those emails doesn't look right.");

    await page.getByLabel("Family name (optional)").fill("The Nguyens");
    await page.getByLabel("Parent emails").fill("kim.nguyen@example.com\ntom.nguyen@example.com\ngrandma.nguyen@example.com");
    await page.getByRole("button", { name: "Save family" }).click();
    await expectFlash(page, "Family saved.");
    await expect(page.getByRole("heading", { name: "The Nguyens" })).toBeVisible();
  });

  test("admin edits a family's emails in the roster table", async ({ page }) => {
    await page.goto("/admin/roster?q=nguyen");
    const row = page.getByRole("row").filter({ has: page.getByRole("link", { name: "The Nguyens" }) });
    const box = row.getByRole("textbox", { name: "Parent emails for The Nguyens" });
    await expect(box).toHaveValue("grandma.nguyen@example.com\nkim.nguyen@example.com\ntom.nguyen@example.com");
    await box.fill("kim.nguyen@example.com, tom.nguyen@example.com; grandma.nguyen@example.com uncle.nguyen@example.com");
    await row.getByRole("button", { name: "Save" }).click();
    await expect(row.getByText("Saved")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Parent emails for The Nguyens" })).toHaveValue(
      "grandma.nguyen@example.com\nkim.nguyen@example.com\ntom.nguyen@example.com\nuncle.nguyen@example.com",
    );
  });

  test("the CSV import is below the roster table", async ({ page }) => {
    await page.goto("/admin/roster");
    const table = await page.getByRole("table").boundingBox();
    const importHeading = await page.getByRole("heading", { name: "Import families from CSV" }).boundingBox();
    expect(importHeading!.y).toBeGreaterThan(table!.y + table!.height);
  });

  test("a newly added parent email can sign in to the family", async ({ browser }) => {
    const ctx = await familyContext(browser);
    const family = await ctx.newPage();
    await signInFamily(family, "grandma.nguyen@example.com");
    for (const name of ["Harper Nguyen", "Ella Nguyen", "Milo Nguyen"]) await expect(family.getByText(name, { exact: true })).toBeVisible();
    await ctx.close();
  });

  test("admin starts an order for a family and quotes it", async ({ page }) => {
    acceptDialogs(page);
    await page.goto("/admin/roster?q=nguyens");
    await page.getByRole("link", { name: "The Nguyens" }).click();
    await page.getByRole("button", { name: "Start an order for them" }).click();
    await expect(page.getByText("No lines yet.")).toBeVisible();

    await page.getByRole("button", { name: "+ Add line" }).click();
    const row = page.locator("tbody tr").last();
    await row.locator("select").nth(0).selectOption({ label: "Ella" });
    await row.locator("select").nth(1).selectOption({ label: "Studio T-shirt" });
    await row.locator("select").nth(2).selectOption({ label: "Y S" });
    await row.getByPlaceholder("Printed name").fill("ELLA");
    await row.locator('input[inputmode="decimal"]').fill("22");
    await row.getByRole("checkbox", { name: "Required" }).check();
    await page.getByRole("button", { name: "Save lines" }).click();
    await expect(page.getByText("Lines saved.")).toBeVisible();
    await expect(page.locator("tfoot")).toContainText("$22");

    await page.getByRole("textbox").last().fill("Prefers pickup on Tuesdays.");
    await page.getByRole("button", { name: "Save note" }).click();
    await expectFlash(page, "Note saved.");
    await expect(page.getByRole("textbox").last()).toHaveValue("Prefers pickup on Tuesdays.");

    await page.getByRole("button", { name: "Email for approval" }).click();
    await expectFlash(page, "Marked ready for approval");
    await expect(page.getByText("$24.04").first()).toBeVisible(); // $22 + 9.25% tax
  });

  test("admin cancels and reopens the order", async ({ page }) => {
    acceptDialogs(page);
    await page.goto("/admin/roster?q=nguyens");
    await page.getByRole("link", { name: "The Nguyens" }).click();
    await page.getByRole("link", { name: "Open order" }).click();

    await page.getByRole("button", { name: "Cancel order" }).click();
    await expectFlash(page, "Order cancelled.");
    await expect(page.getByText("Cancelled", { exact: true }).first()).toBeVisible();

    await page.goto("/admin?s=cancelled");
    await expect(page.getByRole("row").filter({ hasText: "Ella Nguyen" })).toBeVisible();
    await page.getByRole("row").filter({ hasText: "Ella Nguyen" }).getByRole("link").first().click();

    await page.getByRole("button", { name: "Reopen" }).click();
    await expectFlash(page, "Order reopened.");
    await expect(page.getByText("Reopened", { exact: true })).toBeVisible();
  });
});
