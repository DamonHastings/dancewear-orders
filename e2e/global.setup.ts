import { execFileSync } from "node:child_process";
import postgres from "postgres";
import { expect, test as setup } from "@playwright/test";
import { ADMIN_PASSWORD, ADMIN_STATE, E2E_DATABASE_URL } from "./env";
import { sql } from "./helpers";

// Fresh database for every run: create it if needed, migrate, then seed the
// paper-form catalog plus the demo roster (Rodriguez and Chen families).
setup("reset the e2e database", async () => {
  const url = new URL(E2E_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!/e2e|test/.test(name)) throw new Error(`Refusing to wipe "${name}": the e2e database name must contain "e2e" or "test".`);

  const admin = postgres({ host: url.hostname, port: Number(url.port || 5432), username: url.username || undefined, password: url.password || undefined, database: "postgres", onnotice: () => {} });
  const [exists] = await admin`select 1 from pg_database where datname = ${name}`;
  if (!exists) await admin.unsafe(`create database "${name}"`);
  await admin.end();

  const env = { ...process.env, DATABASE_URL: E2E_DATABASE_URL };
  execFileSync("npx", ["tsx", "scripts/migrate.ts"], { env, stdio: "pipe" });
  execFileSync("npx", ["tsx", "--conditions=react-server", "scripts/seed.ts", "--reset", "--demo"], { env, stdio: "pipe" });

  // Prices are $0 in the seed; give the items the tests use real prices.
  const prices: [string, number, number?][] = [
    ["Studio T-shirt", 2000, 500],
    ["Pullover hoodie", 3500],
    ["Zip-up hoodie (thin)", 3000],
    ["Zip-up hoodie (thick)", 4000],
    ["Varsity jacket", 6000],
    ["Leggings", 2500],
  ];
  for (const [item, price, nameFee = 0] of prices) {
    await sql`update items set price_cents = ${price}, printed_name_fee_cents = ${nameFee} where name = ${item}`;
  }
  await sql`update suppliers set email = 'orders@inkmonkey.example.com' where name = 'InkMonkey'`;
});

setup("log in as admin once", async ({ page }) => {
  await sql`delete from rate_limits`;
  await page.goto("/admin/login");
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Orders", exact: true })).toBeVisible();
  await page.context().storageState({ path: ADMIN_STATE });
});
