import { expect, test } from "@playwright/test";
import { ADMIN_PASSWORD } from "./env";
import { sql } from "./helpers";

test.describe("Admin login", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test.beforeEach(async () => {
    await sql`delete from rate_limits`;
  });

  test("admin pages and exports require logging in", async ({ page, request }) => {
    for (const path of ["/admin", "/admin/catalog", "/admin/roster", "/admin/summary"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/admin\/login/);
    }
    const res = await request.get("/admin/export/summary", { maxRedirects: 0 });
    expect(res.status()).not.toBe(200);
  });

  test("a wrong password is rejected", async ({ page }) => {
    await page.goto("/admin/login");
    await page.getByLabel("Password").fill("nope");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText("Wrong password.")).toBeVisible();
  });

  test("the admin logs in and out", async ({ page }) => {
    await page.goto("/admin/login");
    await page.getByLabel("Password").fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByRole("heading", { name: "Orders", exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Log out" }).click();
    await expect(page).toHaveURL(/\/admin\/login/);
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test("repeated wrong passwords are rate limited", async ({ page }) => {
    await page.goto("/admin/login");
    for (let i = 0; i < 5; i++) {
      await page.getByLabel("Password").fill(`wrong-${i}`);
      // Wait for each attempt to finish: React resets the form after the action.
      await Promise.all([page.waitForResponse((r) => r.request().method() === "POST"), page.getByRole("button", { name: "Log in" }).click()]);
      await expect(page.getByText("Wrong password.")).toBeVisible();
    }
    await page.getByLabel("Password").fill(ADMIN_PASSWORD);
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.getByText("Too many attempts. Wait a minute.")).toBeVisible();
    await sql`delete from rate_limits`;
  });
});

test("the admin nav reaches every section", async ({ page }) => {
  await page.goto("/admin");
  const nav = page.getByRole("navigation", { name: "Admin" });
  const sections: [string, RegExp][] = [
    ["Assign", /Assign items/],
    ["Summary", /^Summary$/],
    ["Suppliers", /^Suppliers$/],
    ["Catalog", /^Catalog$/],
    ["Roster", /^Roster$/],
    ["Orders", /^Orders$/],
  ];
  for (const [link, heading] of sections) {
    await nav.getByRole("link", { name: link, exact: true }).click();
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
});
