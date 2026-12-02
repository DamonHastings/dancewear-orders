import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// Recorded walkthroughs of the main workflows: `npm run tours` writes one
// .webm per tour to videos/. Same test server and fresh database as the e2e
// suite, but slowed down to human speed.
export default defineConfig({
  ...base,
  testDir: "./tours",
  timeout: 240_000,
  retries: 0,
  reporter: [["list"]],
  use: {
    ...base.use,
    trace: "off",
    screenshot: "off",
    video: "off", // each tour records its own window; see tours/tour.ts
    launchOptions: { slowMo: 120 },
  },
  projects: [
    { name: "setup", testDir: "./e2e", testMatch: /global\.setup\.ts/ },
    { name: "tours", testMatch: /\.tour\.ts$/, dependencies: ["setup"] },
  ],
});
