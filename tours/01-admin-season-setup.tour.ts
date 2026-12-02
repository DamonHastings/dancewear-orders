import { expect, test } from "@playwright/test";
import { caption, DESKTOP, pause, recordedWindow, show, typeInto } from "./tour";

// Admin: get the season ready. Price and assign suppliers in the catalog,
// import the roster, and require a team jacket for the Competition team.
test("Admin: set up the season", async ({ browser }) => {
  const { page, save } = await recordedWindow(browser, "01-admin-season-setup", { as: "admin", size: DESKTOP });

  await page.goto("/admin/catalog");
  await caption(page, "Catalog: every item from the paper order form, with its supplier and price", 2500);
  await show(page.getByRole("link", { name: "Varsity jacket", exact: true }));

  await caption(page, "Open an item to set its price, cost and supplier");
  await page.getByRole("link", { name: "Varsity jacket", exact: true }).click();
  await page.locator('select[name="supplier_id"]').selectOption({ label: "Weissman" });
  await typeInto(page, page.getByLabel("Price to families ($)"), "60");
  await typeInto(page, page.getByLabel("Studio cost ($)"), "42");
  await show(page.getByLabel("Adult sizes"));
  await caption(page, "Sizes come straight from the form: youth and adult runs", 2000);
  const xxl = page.locator("span", { hasText: /^Adult XXL$/ }).locator("xpath=following-sibling::input[1]");
  await show(xxl);
  await caption(page, "Bigger sizes can cost more: adult XXL is $65");
  await typeInto(page, xxl, "65");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await pause(page);

  // Leggings come from the same supplier.
  await page.goto("/admin/catalog");
  await page.getByRole("link", { name: "Leggings", exact: true }).click();
  await caption(page, "Leggings come from Weissman too", 800);
  await page.locator('select[name="supplier_id"]').selectOption({ label: "Weissman" });
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.goto("/admin/catalog");
  await caption(page, "The catalog now shows suppliers and prices", 2000);
  await show(page.getByRole("link", { name: "Leggings", exact: true }), 1200);

  // Roster import.
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Roster", exact: true }).click();
  await caption(page, "Roster: paste or upload the studio's CSV of dancers and parent emails", 2000);
  await typeInto(
    page,
    page.getByLabel("CSV text"),
    "Harper,Nguyen,kim.nguyen@example.com;tom.nguyen@example.com,Mini,Kim Nguyen\nElla,Nguyen,kim.nguyen@example.com,Mini,Kim Nguyen",
  );
  await page.getByRole("button", { name: "Import" }).click();
  await expect(page.getByText(/^Imported:/)).toBeVisible();
  await caption(page, "Dancers who share an email become one family. Parents sign in with that email.", 2500);

  // Assign a required item.
  await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Assign", exact: true }).click();
  await caption(page, "Assign: put an item on dancers' orders, like a required team jacket", 2000);
  await page.getByLabel("Item").selectOption({ label: "Varsity jacket" });
  await page.getByRole("button", { name: "Choose" }).click();
  await caption(page, "Required items can't be removed; families still pick the size");
  await page.getByLabel(/^Competition/).check();
  await pause(page, 1000);
  await page.getByRole("button", { name: "Add Varsity jacket to selected dancers" }).click();
  await expect(page.getByText(/^Added to 2 dancers/)).toBeVisible();
  await caption(page, "Done: both Competition dancers now have the jacket on their orders", 2500);

  await save();
});
