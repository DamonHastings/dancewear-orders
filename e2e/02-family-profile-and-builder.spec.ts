import { expect, test } from "@playwright/test";
import { itemCard, pickSize, signInFamily } from "./helpers";

test.use({ storageState: { cookies: [], origins: [] } });

// A parent the studio doesn't know yet: signs in, adds their dancer and a
// second parent, then tries out the order builder without submitting.
test.describe.serial("New family", () => {
  const email = "new.parent@example.com";
  const second = "second.parent@example.com";

  test("an unknown email gets a new, empty family", async ({ page }) => {
    await signInFamily(page, email);
    await expect(page.getByText("No dancers yet. Add yours below.")).toBeVisible();
    await expect(page.getByText("Add your dancer below to start an order.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Start your order" })).toHaveCount(0);

    await page.goto("/order");
    await expect(page.getByText("Add a dancer on the home page first.")).toBeVisible();
  });

  test("the parent adds a dancer and a second parent's email", async ({ page }) => {
    await signInFamily(page, email);
    await page.getByText("Add a dancer", { exact: true }).click();
    await page.getByLabel("First name").fill("Lily");
    await page.getByLabel("Last name").fill("Park");
    await page.getByRole("button", { name: "Add dancer" }).click();
    await expect(page.getByText("Added Lily.")).toBeVisible();
    await expect(page.getByText("Lily Park", { exact: true })).toBeVisible();
    await expect(page.getByText(/Signed in as the Park family/)).toBeVisible();

    await page.getByText("Add another parent's email").click();
    await page.getByLabel("Email").fill(second);
    await page.getByRole("button", { name: "Add email" }).click();
    await expect(page.getByText(`${second} can now sign in and gets order emails too.`)).toBeVisible();

    await page.getByLabel("Email").fill("not-an-email");
    await page.getByRole("button", { name: "Add email" }).click();
    // The browser blocks invalid emails before submitting.
    await expect(page.getByText("can now sign in")).toHaveCount(1);
  });

  test("the second parent signs in to the same family", async ({ page }) => {
    await signInFamily(page, second);
    await expect(page.getByText("Lily Park", { exact: true })).toBeVisible();
    await expect(page.getByText(email, { exact: true })).toBeVisible();
  });

  test("the builder saves a draft with two sizes of one item, then removes one", async ({ page }) => {
    await signInFamily(page, email);
    await page.getByRole("link", { name: "Start your order" }).click();
    await expect(page.getByRole("heading", { name: "For Lily" })).toBeVisible();

    await page.getByRole("button", { name: "Submit for review" }).click();
    await expect(page.getByText("Add at least one item first.")).toBeVisible();

    const leggings = itemCard(page, "Leggings");
    await leggings.getByRole("button", { name: "Add" }).click();
    await pickSize(leggings, "youth", "MC");
    await leggings.getByRole("button", { name: "+ Add another size" }).click();
    await pickSize(leggings, "adult", "SA", 1);
    await leggings.getByRole("button", { name: "More" }).nth(1).click();
    await expect(page.getByText("3 items · unsaved")).toBeVisible();

    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved. Submit when you're ready")).toBeVisible();

    await page.reload();
    await expect(page.getByText("3 items", { exact: true })).toBeVisible();
    await expect(leggings.getByRole("radio", { name: "MC", checked: true })).toHaveCount(1);
    await expect(leggings.getByRole("radio", { name: "SA", checked: true })).toHaveCount(1);

    await leggings.getByRole("button", { name: "Remove" }).first().click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved. Submit when you're ready")).toBeVisible();
    await page.reload();
    await expect(page.getByText("2 items", { exact: true })).toBeVisible();

    await page.goto("/");
    await expect(page.getByText("You have 1 item picked but haven't submitted yet.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Finish your order" })).toBeVisible();
  });

  test("items with colors start on their first color", async ({ page }) => {
    await signInFamily(page, email);
    await page.goto("/order");
    const top = itemCard(page, "Cropped acro top");
    await top.getByRole("button", { name: "Add" }).click();
    await pickSize(top, "youth", "MC");
    // Any item can be embroidered, not only the printed InkMonkey ones; the text starts as the dancer's name.
    await top.getByRole("checkbox", { name: /Embroider/ }).check();
    await expect(top.getByLabel("Embroidery text")).toHaveValue("Lily");
    await expect(top.getByRole("checkbox", { name: /Print a name/ })).toHaveCount(0);
    await expect(top.getByRole("button", { name: "Black" })).toHaveClass(/bg-brand /);
    await expect(top.getByRole("button", { name: "Navy" })).not.toHaveClass(/bg-brand /);
    await top.getByRole("button", { name: "Navy" }).click();
    await expect(top.getByRole("button", { name: "Navy" })).toHaveClass(/bg-brand /);
    await top.getByRole("button", { name: "Remove" }).click();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved. Submit when you're ready")).toBeVisible();
  });
});
