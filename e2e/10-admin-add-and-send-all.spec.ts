import { expect, test } from "@playwright/test";
import { acceptDialogs, expectFlash, sql } from "./helpers";

// Families and orders added by hand in admin, holding an order, and sending
// every order that needs review for approval at once. Also checks the
// thick/thin hoodie and regular/wide-leg sweatpants items.
test.describe.serial("Add by hand and send all for approval", () => {
  test("the catalog has thick and thin zip-ups and both sweatpants", async ({ page }) => {
    await page.goto("/admin/catalog");
    for (const name of ["Zip-up hoodie (thin)", "Zip-up hoodie (thick)", "Sweatpants (regular)", "Sweatpants (wide-leg)"]) {
      await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
    }
  });

  test("admin adds a family on the roster", async ({ page }) => {
    await page.goto("/admin/roster");
    await page.getByRole("link", { name: "Add family" }).click();
    await page.getByLabel("Parent emails (optional)").fill("jo.patel@example.com");
    await page.getByLabel("Dancer 1 first name").fill("Priya");
    await page.getByLabel("Dancer 1 last name").fill("Patel");
    await page.getByLabel("Dancer 1 team").fill("Mini");
    await page.getByLabel("Dancer 2 first name").fill("Anika");
    await page.getByLabel("Dancer 2 last name").fill("Patel");
    await page.getByRole("button", { name: "Add family" }).click();
    await expectFlash(page, "Family added.");
    await expect(page.getByRole("heading", { name: "Patel family" })).toBeVisible();
    await expect(page.getByLabel("First name").first()).toHaveValue("Anika");
    await expect(page.getByLabel("Parent emails")).toHaveValue("jo.patel@example.com");
  });

  test("a parent email that's already on the roster is refused", async ({ page }) => {
    await page.goto("/admin/roster");
    await page.getByLabel("Parent emails (optional)").fill("jo.patel@example.com");
    await page.getByLabel("Dancer 1 first name").fill("Someone");
    await page.getByRole("button", { name: "Add family" }).click();
    await expectFlash(page, /Couldn't add the family: jo\.patel@example\.com already belongs to another family/);
  });

  test("New order starts an order for a new family", async ({ page }) => {
    await page.goto("/admin");
    await page.getByRole("link", { name: "New order" }).click();
    await expect(page.getByRole("heading", { name: "New order" })).toBeVisible();
    // The Patel family has no order yet, so it's in the list.
    await expect(page.getByRole("option", { name: /Patel family/ })).toHaveCount(1);
    await page.getByLabel("Family name (optional)").fill("Lopez family");
    await page.getByLabel("Dancer 1 first name").fill("Mateo");
    await page.getByLabel("Dancer 1 last name").fill("Lopez");
    await page.getByRole("button", { name: "Add family" }).click();
    await expectFlash(page, "Family added. Add their items below.");
    await expect(page.getByRole("heading", { name: "Lopez family" })).toBeVisible();
    await expect(page.getByText("No parent email on file.")).toBeVisible();
    // A studio-started order can be submitted for review, once it has items.
    await page.getByRole("button", { name: "Submit for review" }).click();
    await expectFlash(page, "Couldn't do that: Add at least one item.");
  });

  test("New order starts an order for a family already on the roster", async ({ page }) => {
    await page.goto("/admin/orders/new");
    await page.locator('select[name="family_id"]').selectOption({ label: "Patel family: Anika Patel, Priya Patel" });
    await page.getByRole("button", { name: "Start order" }).click();
    await expect(page.getByRole("heading", { name: "Patel family" })).toBeVisible();
    await expect(page.getByText("Not submitted").first()).toBeVisible();
  });

  test("send all for approval skips held and incomplete orders", async ({ page }) => {
    acceptDialogs(page);
    // Put both new orders in Needs review: Lopez complete, Patel missing a size.
    const [thick] = await sql<{ id: string; size_id: string }[]>`
      select i.id, (select z.id from item_sizes z where z.item_id = i.id order by z.size_group desc, z.sort limit 1) as size_id
      from items i where i.name = 'Zip-up hoodie (thick)'`;
    const orders = await sql<{ id: string; code: string; name: string; dancer: string }[]>`
      select o.id, o.code, f.name, (select d.id from dancers d where d.family_id = f.id order by d.first_name limit 1) as dancer
      from orders o join families f on f.id = o.family_id
      where f.name = 'Lopez family' or exists (select 1 from family_contacts c where c.family_id = f.id and c.email = 'jo.patel@example.com')`;
    const lopez = orders.find((o) => o.name === "Lopez family")!;
    const patel = orders.find((o) => o.name !== "Lopez family")!;
    await sql`insert into order_lines (order_id, dancer_id, item_id, size_id) values (${lopez.id}, ${lopez.dancer}, ${thick.id}, ${thick.size_id})`;
    await sql`insert into order_lines (order_id, dancer_id, item_id, size_id) values (${patel.id}, ${patel.dancer}, ${thick.id}, null)`;
    await sql`update orders set status = 'submitted', submitted_at = now() where id = any(${[lopez.id, patel.id]}::uuid[])`;
    // Hold every other order waiting for review, so this test sends only Lopez.
    await sql`update orders set on_hold = true where status = 'submitted' and id <> all(${[lopez.id, patel.id]}::uuid[])`;

    await page.goto("/admin");
    await page.getByRole("link", { name: /Send all for approval/ }).click();
    const ready = page.locator("div.overflow-hidden").filter({ has: page.getByRole("heading", { name: /^Ready to send/ }) }).last();
    const blocked = page.locator("div.overflow-hidden").filter({ has: page.getByRole("heading", { name: /^Can't send yet/ }) }).last();
    await expect(ready.getByRole("row").filter({ hasText: "Lopez family" })).toContainText("no parent email");
    await expect(blocked.getByRole("row").filter({ hasText: `#${patel.code}` })).toContainText("1 item without a size");

    // Hold Lopez from here, then release it again.
    await ready.getByRole("row").filter({ hasText: "Lopez family" }).getByRole("button", { name: "Hold" }).click();
    await expectFlash(page, "On hold: Send all for approval will skip this order.");
    const held = page.locator("div.overflow-hidden").filter({ has: page.getByRole("heading", { name: /^On hold/ }) }).last();
    await held.getByRole("row").filter({ hasText: "Lopez family" }).getByRole("button", { name: "Release" }).click();
    await expectFlash(page, "Hold released.");

    await page.getByRole("button", { name: "Send 1 for approval" }).click();
    await expectFlash(page, /^Sent 1 order for approval\. 1 family with no parent email/);
    const [after] = await sql<{ status: string; total_cents: number; tax_cents: number }[]>`select status, total_cents, tax_cents from orders where id = ${lopez.id}`;
    expect(after.status).toBe("quoted");
    expect(after).toMatchObject({ total_cents: 4370, tax_cents: 370 }); // $40 thick zip-up + 9.25%
    const [{ status: patelStatus }] = await sql<{ status: string }[]>`select status from orders where id = ${patel.id}`;
    expect(patelStatus).toBe("submitted");
  });

  test("hold and release from the order page", async ({ page }) => {
    const [o] = await sql<{ id: string }[]>`
      select o.id from orders o join family_contacts c on c.family_id = o.family_id where c.email = 'jo.patel@example.com'`;
    await page.goto(`/admin/orders/${o.id}`);
    await page.getByRole("button", { name: "Put on hold" }).click();
    await expectFlash(page, "On hold");
    await expect(page.getByText("On hold", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Put on hold", { exact: true }).last()).toBeVisible(); // timeline
    await page.getByRole("button", { name: "Release hold" }).click();
    await expectFlash(page, "Hold released.");
    await sql`update orders set on_hold = false`;
  });

  test("orders approved before approval sent the bill can be billed in one go", async ({ page }) => {
    acceptDialogs(page);
    // The order quoted above, as if its family approved under the old flow.
    const [o] = await sql<{ id: string }[]>`
      update orders set status = 'approved', approved_at = now(), approver_name = 'Parent'
      where id = (select id from orders where status = 'quoted' and total_cents = 4370 limit 1) returning id`;
    await page.goto("/admin");
    await page.getByRole("button", { name: "Send bills to approved (1)" }).click();
    await expectFlash(page, "Billed 1 approved order.");
    await expect(page.getByRole("button", { name: /Send bills to approved/ })).toHaveCount(0);
    const [after] = await sql<{ status: string }[]>`select status from orders where id = ${o.id}`;
    expect(after.status).toBe("billed");
    // The bill email was attempted (email is off in e2e).
    await expect.poll(async () => (await sql`select 1 from order_events where order_id = ${o.id} and kind = 'email' and body like 'Bill%'`).length).toBe(1);
  });

  test("a billed order can be marked paid from the orders list", async ({ page }) => {
    acceptDialogs(page);
    const [lopez] = await sql<{ id: string }[]>`select o.id from orders o join families f on f.id = o.family_id where f.name = 'Lopez family'`;
    await page.goto("/admin?s=billed");
    await page.getByRole("row").filter({ hasText: "Lopez family" }).getByRole("button", { name: "Mark paid", exact: true }).click();
    await expectFlash(page, "Marked 1 order paid. Receipt sent.");
    const [after] = await sql<{ status: string; payment_method: string }[]>`select status, payment_method from orders where id = ${lopez.id}`;
    expect(after).toMatchObject({ status: "paid", payment_method: "venmo_manual" });
    await expect.poll(async () => (await sql`select 1 from order_events where order_id = ${lopez.id} and kind = 'paid'`).length).toBe(1);
  });

  test("several billed orders can be ticked and marked paid at once", async ({ page }) => {
    acceptDialogs(page);
    const orders = await sql<{ id: string }[]>`
      update orders set status = 'billed', paid_at = null, payment_method = null, total_cents = 4370
      where family_id in (select f.id from families f where f.name = 'Lopez family'
        or exists (select 1 from family_contacts c where c.family_id = f.id and c.email = 'jo.patel@example.com'))
      returning id`;
    expect(orders).toHaveLength(2);
    await page.goto("/admin?s=billed");
    const button = page.getByRole("button", { name: "Mark selected paid" });
    await expect(button).toBeDisabled();
    await page.getByLabel("Select all billed orders").check();
    await expect(page.getByText(/2 selected · \$87\.40/)).toBeVisible();
    await page.getByLabel("Paid by").selectOption("other");
    await button.click();
    await expectFlash(page, "Marked 2 orders paid. Receipts sent.");
    const after = await sql<{ status: string; payment_method: string }[]>`select status, payment_method from orders where id = any(${orders.map((o) => o.id)}::uuid[])`;
    expect(after).toEqual([
      { status: "paid", payment_method: "other" },
      { status: "paid", payment_method: "other" },
    ]);
  });
});
