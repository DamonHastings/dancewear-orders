import { mkdirSync } from "node:fs";
import path from "node:path";
import type { Browser, BrowserContext, Page } from "@playwright/test";
import { ADMIN_STATE } from "../e2e/env";

// Helpers for the recorded walkthroughs. Each tour records one browser window
// to videos/<name>.webm, with a caption bar describing the current step.

export const VIDEO_DIR = path.resolve(__dirname, "../videos");
const RAW_DIR = path.resolve(__dirname, "../test-results/tour-videos");

export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1280, height: 800 };

type Recorded = { ctx: BrowserContext; page: Page; save: () => Promise<void> };

/**
 * Open a recorded window. `as: "admin"` starts logged in to the admin.
 * Call save() at the end to close the window and write videos/<name>.webm.
 */
export async function recordedWindow(browser: Browser, name: string, opts: { as: "admin" | "family"; size: { width: number; height: number } }): Promise<Recorded> {
  mkdirSync(VIDEO_DIR, { recursive: true });
  const ctx = await browser.newContext({
    viewport: opts.size,
    deviceScaleFactor: 1,
    isMobile: opts.size.width < 600,
    hasTouch: opts.size.width < 600,
    storageState: opts.as === "admin" ? ADMIN_STATE : { cookies: [], origins: [] },
    recordVideo: { dir: RAW_DIR, size: opts.size },
  });
  await ctx.addInitScript(captionScript);
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  return {
    ctx,
    page,
    save: async () => {
      await pause(page, 1500);
      const video = page.video();
      await ctx.close();
      await video?.saveAs(path.join(VIDEO_DIR, `${name}.webm`));
      await video?.delete();
    },
  };
}

/** An unrecorded window for steps that happen "off camera" (the other person's side). */
export async function offCamera(browser: Browser, as: "admin" | "family"): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext({ storageState: as === "admin" ? ADMIN_STATE : { cookies: [], origins: [] } });
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  return { ctx, page };
}

/** Show a caption for the next step. It stays on screen across page loads. */
export async function caption(page: Page, text: string, hold = 1200) {
  await page.evaluate((t) => {
    window.name = `tour:${t}`;
    (window as unknown as { __tourCaption?: (t: string) => void }).__tourCaption?.(t);
  }, text);
  await pause(page, hold);
}

/** Let the viewer read the screen. */
export const pause = (page: Page, ms = 1500) => page.waitForTimeout(ms);

/** Type like a person so the video shows the text appear. */
export async function typeInto(page: Page, locator: ReturnType<Page["locator"]>, text: string) {
  await locator.click();
  await locator.fill("");
  await locator.pressSequentially(text, { delay: 35 });
}

/** Scroll an element into the middle of the screen before acting on it. */
export async function show(locator: ReturnType<Page["locator"]>, ms = 600) {
  await locator.scrollIntoViewIfNeeded();
  await locator.evaluate((el) => el.scrollIntoView({ block: "center", behavior: "smooth" }));
  await locator.page().waitForTimeout(ms);
}

// Runs in every page: draws the caption bar from window.name (which survives
// navigation within the tab) and exposes a setter for caption().
function captionScript() {
  const draw = (text: string) => {
    let bar = document.getElementById("__tour_caption");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "__tour_caption";
      bar.setAttribute("aria-hidden", "true");
      Object.assign(bar.style, {
        position: "fixed", left: "12px", right: "12px", top: "12px", zIndex: "2147483647",
        padding: "10px 14px", borderRadius: "10px", background: "rgba(31,26,36,0.88)", color: "#fff",
        font: "600 15px/1.35 system-ui, -apple-system, sans-serif", boxShadow: "0 4px 18px rgba(0,0,0,.25)",
        pointerEvents: "none", textAlign: "center",
      });
      document.documentElement.appendChild(bar);
    }
    bar.textContent = text;
  };
  (window as unknown as { __tourCaption: (t: string) => void }).__tourCaption = draw;
  // Hide the Next.js dev-mode badge so it isn't in the videos.
  const hideDevBadge = () => {
    const style = document.createElement("style");
    style.textContent = "nextjs-portal { display: none !important; }";
    document.documentElement.appendChild(style);
  };
  const fromName = () => (window.name.startsWith("tour:") ? window.name.slice(5) : "");
  const init = () => {
    hideDevBadge();
    if (fromName()) draw(fromName());
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
}
