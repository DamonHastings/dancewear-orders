import { expect, test } from "@playwright/test";
import { FAMILIES, itemCard, pickSize } from "../e2e/helpers";
import { caption, offCamera, pause, PHONE, recordedWindow, show, typeInto } from "./tour";

// The typical parent on their phone: sign in by email link, order for two
// dancers, approve the studio's prices, and pay. The studio's steps happen
// off camera in a second window.
test("Family: order, approve and pay", async ({ browser }) => {
  const { page, save } = await recordedWindow(browser, "02-family-journey", { as: "family", size: PHONE });
  const studio = await offCamera(browser, "admin");

  await page.goto("/");
  await caption(page, "A parent opens the order site", 2000);
  await page.getByRole("link", { name: "Sign in with your email" }).click();
  await caption(page, "They sign in with the email the studio has for them. No password.");
  await typeInto(page, page.getByLabel("Email"), FAMILIES.rodriguez.email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await caption(page, "The sign-in link arrives by email (shown here as a link in test mode)", 2000);
  await page.getByRole("link", { name: "open your sign-in link" }).click();
  await page.getByRole("button", { name: "Continue to my order" }).click();
  await expect(page.getByText(/Signed in as the/)).toBeVisible();
  await caption(page, "Their dancers are already listed, with the studio's jacket on the order", 2500);
  await show(page.getByText("Your dancers"), 1000);

  await page.getByRole("link", { name: "Finish your order" }).click();
  await caption(page, "One order covers every dancer. The studio's required jacket is already here.", 2500);
  const jacket = itemCard(page, "Varsity jacket");
  await show(jacket);
  await caption(page, "Pick Maya's jacket size");
  await pickSize(jacket, "youth", "9/11");

  await caption(page, "Add a studio T-shirt with her name printed on it");
  const tee = itemCard(page, "Studio T-shirt");
  await show(tee);
  await tee.getByRole("button", { name: "Add" }).click();
  await pickSize(tee, "youth", "M");
  await tee.getByRole("checkbox", { name: /Print a name/ }).check();
  await pause(page, 800);
  await tee.getByRole("button", { name: "More" }).click();
  await caption(page, "Two of them, so she has a spare", 1500);

  await caption(page, "Switch to Sofia");
  await page.getByRole("button", { name: /^Sofia/ }).click();
  await expect(page.getByRole("heading", { name: "For Sofia" })).toBeVisible();
  const hoodie = itemCard(page, "Pullover hoodie");
  await show(hoodie);
  await hoodie.getByRole("button", { name: "Add" }).click();
  await pickSize(hoodie, "youth", "S");
  await caption(page, "A pullover hoodie for Sofia", 1200);

  await caption(page, "Submit for review. Nothing is charged yet.");
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText("Thanks! Your order was sent to the studio.")).toBeVisible();
  await caption(page, "The studio checks sizes and emails the prices to approve", 2500);
  const code = (await page.locator("span.font-mono").first().innerText()).replace("#", "").trim();

  // Off camera: the studio sends prices.
  await studio.page.goto("/admin?s=all");
  await studio.page.getByRole("link", { name: `#${code}` }).click();
  await studio.page.getByLabel("Note to the family (optional)").fill("Jackets run small, so we went up a size if you're unsure. Thanks!");
  await studio.page.getByRole("button", { name: "Email for approval" }).click();
  await expect(studio.page.getByText("Marked ready for approval")).toBeVisible();

  await page.goto("/");
  await caption(page, "Later: the prices are in", 2000);
  await page.getByRole("link", { name: "Review and approve" }).click();
  await caption(page, "Each dancer's items with prices, and a note from the studio", 2500);
  await show(page.getByText("Total", { exact: true }), 1500);
  await caption(page, "Approve by typing their name (it replaces the paper signature)");
  const approve = page.getByLabel("Type your name to approve");
  await show(approve);
  await typeInto(page, approve, "Maria Rodriguez");
  await page.getByRole("button", { name: /^Approve \$/ }).click();
  await expect(page.getByText("Approved, thank you!")).toBeVisible();
  await caption(page, "Approved. The studio sends the bill next.", 2000);

  // Off camera: the studio bills.
  await studio.page.reload();
  await studio.page.getByRole("button", { name: "Send bill" }).click();
  await expect(studio.page.getByText("Marked billed")).toBeVisible();

  await page.goto("/");
  await caption(page, "The bill is ready", 1500);
  await page.getByRole("link", { name: "Pay now" }).click();
  await caption(page, "Pay by Venmo (preferred) or PayPal, with the order number in the note", 3000);
  await show(page.getByRole("link", { name: "Pay with PayPal" }), 2000);

  // Off camera: the studio sees the Venmo payment and marks it paid.
  await studio.page.reload();
  await studio.page.getByLabel("Reference (optional)").fill("Maria R");
  await studio.page.getByRole("button", { name: "Mark paid" }).click();
  await expect(studio.page.getByText("Marked paid.")).toBeVisible();

  await page.goto("/");
  await caption(page, "Once the studio confirms the payment, the order shows Paid", 3000);

  await studio.ctx.close();
  await save();
});
