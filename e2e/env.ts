// Shared settings for the Playwright suite. Test-only values, never real ones.
export const PORT = 3200;
export const BASE_URL = `http://localhost:${PORT}`;
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://localhost:5432/dancewear_e2e";
export const ADMIN_PASSWORD = "e2e-admin-password";
export const ADMIN_STATE = "e2e/.auth/admin.json";
export const VENMO_HANDLE = "Test-Venmo";
export const PAYPAL_EMAIL = "paypal-e2e@example.com";
export const WINDOW_TITLE = "Fall 2026 dancewear";
