import { expect, test } from "@playwright/test";
import { FAMILIES, signInFamily, sql } from "./helpers";

test.use({ storageState: { cookies: [], origins: [] } });

test.describe("Family sign-in", () => {
  test("home page invites families to sign in", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Order for all your dancers in one place" })).toBeVisible();
    await page.getByRole("link", { name: "Sign in with your email" }).click();
    await expect(page).toHaveURL(/\/signin$/);
  });

  test("family pages require signing in", async ({ page }) => {
    for (const path of ["/order", "/order/review", "/order/pay"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/signin/);
    }
  });

  test("a roster parent signs in by magic link and sees their dancers", async ({ page }) => {
    await signInFamily(page, FAMILIES.rodriguez.second);
    for (const name of FAMILIES.rodriguez.dancers) await expect(page.getByText(name, { exact: true })).toBeVisible();
    await expect(page.getByText(FAMILIES.rodriguez.email)).toBeVisible();
    await expect(page.getByRole("link", { name: "Start your order" })).toBeVisible();

    // Signed-in families skip the sign-in page.
    await page.goto("/signin");
    await expect(page).toHaveURL(/\/$/);
  });

  test("email addresses are matched without regard to case or spaces", async ({ page }) => {
    await signInFamily(page, `  ${FAMILIES.chen.email.toUpperCase()} `);
    await expect(page.getByText("Ava Chen", { exact: true })).toBeVisible();
  });

  test("a sign-in link works only once", async ({ page }) => {
    const link = await signInFamily(page, FAMILIES.chen.email);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("link", { name: "Sign in with your email" })).toBeVisible();

    await page.goto(link);
    await page.getByRole("button", { name: "Continue to my order" }).click();
    await expect(page).toHaveURL(/expired=1/);
    await expect(page.getByText("That link has expired or was already used.")).toBeVisible();
  });

  test("an expired sign-in link is refused", async ({ page }) => {
    await sql`delete from rate_limits`;
    await page.goto("/signin");
    await page.getByLabel("Email").fill(FAMILIES.chen.email);
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    const link = (await page.getByRole("link", { name: "open your sign-in link" }).getAttribute("href"))!;
    await sql`update login_tokens set expires_at = now() - interval '1 minute' where email = ${FAMILIES.chen.email} and used_at is null`;
    await page.goto(link);
    await page.getByRole("button", { name: "Continue to my order" }).click();
    await expect(page.getByText("That link has expired or was already used.")).toBeVisible();
  });

  test("a made-up token is refused", async ({ page }) => {
    await page.goto("/signin/verify?token=not-a-real-token");
    await page.getByRole("button", { name: "Continue to my order" }).click();
    await expect(page).toHaveURL(/expired=1/);
  });

  test("too many link requests for one email are rate limited", async ({ page }) => {
    await sql`delete from rate_limits`;
    for (let i = 0; i < 3; i++) {
      await page.goto("/signin");
      await page.getByLabel("Email").fill("rate.limit@example.com");
      await page.getByRole("button", { name: "Email me a sign-in link" }).click();
      await expect(page.getByText("Check your email.")).toBeVisible();
    }
    await page.goto("/signin");
    await page.getByLabel("Email").fill("rate.limit@example.com");
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(page.getByText("Too many sign-in emails.")).toBeVisible();
    await sql`delete from rate_limits`;
  });
});
