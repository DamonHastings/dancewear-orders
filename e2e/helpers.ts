import postgres from "postgres";
import { expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { ADMIN_STATE, E2E_DATABASE_URL } from "./env";

/** Direct access to the e2e database, for setup and resetting rate limits only. */
export const sql = postgres(E2E_DATABASE_URL, { max: 2, onnotice: () => {} });

/** Demo roster from `seed.ts --demo`. */
export const FAMILIES = {
  rodriguez: { email: "maria.rodriguez@example.com", second: "carlos.rodriguez@example.com", dancers: ["Maya Rodriguez", "Sofia Rodriguez"] },
  chen: { email: "linda.chen@example.com", dancers: ["Ava Chen"] },
};

/** A browser context with no admin cookie, for a family. */
export async function familyContext(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({ storageState: { cookies: [], origins: [] } });
}

/** A browser context signed in as the admin (saved by the setup project). */
export async function adminContext(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({ storageState: ADMIN_STATE });
}

/** Accept every confirm() dialog on this page (the "Mark paid?" style buttons). */
export function acceptDialogs(page: Page) {
  page.on("dialog", (d) => d.accept());
}

/**
 * Sign in by magic link. Email isn't configured in e2e, so the "check your
 * email" page shows the link. Returns the link so tests can try reusing it.
 */
export async function signInFamily(page: Page, email: string): Promise<string> {
  await sql`delete from rate_limits`;
  await page.goto("/signin");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByText("Check your email.")).toBeVisible();
  const link = page.getByRole("link", { name: "open your sign-in link" });
  const href = (await link.getAttribute("href"))!;
  await link.click();
  await page.getByRole("button", { name: "Continue to my order" }).click();
  await expect(page.getByText(/Signed in as the/)).toBeVisible();
  return href;
}

/** The catalog card for an item in the family order builder. */
export function itemCard(page: Page, name: string): Locator {
  return page.locator("div.overflow-hidden").filter({ has: page.getByText(name, { exact: true }) }).first();
}

/** Pick a size chip on one size line inside an item card (nth line when there are several). */
export async function pickSize(card: Locator, group: "youth" | "adult", label: string, nth = 0) {
  await card.getByRole("radiogroup", { name: `${group} sizes` }).nth(nth).getByRole("radio", { name: label, exact: true }).click();
}

/** Flash message shown after an admin action redirects. */
export async function expectFlash(page: Page, text: string | RegExp) {
  await expect(page.getByText(text).first()).toBeVisible();
}

/** Order code from the family review page ("Order #ABCDE"). */
export async function orderCode(page: Page): Promise<string> {
  const text = await page.locator("span.font-mono").first().innerText();
  return text.replace("#", "").trim();
}
