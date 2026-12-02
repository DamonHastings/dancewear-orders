import { defineConfig, devices } from "@playwright/test";
import { ADMIN_PASSWORD, ADMIN_STATE, BASE_URL, E2E_DATABASE_URL, PAYPAL_EMAIL, PORT, VENMO_HANDLE } from "./e2e/env";

// End-to-end tests for every user workflow. They run against their own dev
// server (port 3200, build folder .next-e2e) and their own database, which the
// setup project wipes and reseeds on every run. Email is left unconfigured so
// sign-in links show on the "check your email" page.
export default defineConfig({
  testDir: "./e2e",
  // The workflows share one database, so run them one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"], ["html", { open: "on-failure" }]],
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /global\.setup\.ts/ },
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], storageState: ADMIN_STATE },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    command: `npx next dev --port ${PORT}`,
    url: `${BASE_URL}/signin`,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
    env: {
      NEXT_DIST_DIR: ".next-e2e",
      NEXT_DEV_INDICATORS: "off",
      DATABASE_URL: E2E_DATABASE_URL,
      NEXT_PUBLIC_SITE_URL: BASE_URL,
      NEXT_PUBLIC_ORG_NAME: "Stambusky Studios",
      ADMIN_PASSWORD,
      SESSION_SECRET: "e2e-session-secret-not-for-production-0123456789",
      VENMO_HANDLE,
      PAYPAL_EMAIL,
      PAYMENT_METHODS: "venmo_manual,paypal_link",
      // Empty values beat .env.local, so no real email is ever sent.
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
      STUDIO_NOTIFY_EMAIL: "",
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
      TURNSTILE_SECRET_KEY: "",
      // No Claude calls in tests; the paper-form spec inserts what Claude would have read.
      ANTHROPIC_API_KEY: "",
    },
  },
});
