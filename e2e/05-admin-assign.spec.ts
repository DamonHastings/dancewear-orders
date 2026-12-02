import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { adminContext, expectFlash, FAMILIES, familyContext, itemCard, pickSize, signInFamily } from "./helpers";

// The studio requires a Varsity jacket for Ava; her family can pick the size
// but can't remove it. Then a recommended item the family can remove.
test.describe.serial("Assigning studio items", () => {
  let adminCtx: BrowserContext;
  let familyCtx: BrowserContext;
  let admin: Page;
  let family: Page;

  test.beforeAll(async ({ browser }) => {
    adminCtx = await adminContext(browser);
    familyCtx = await familyContext(browser);
    admin = await adminCtx.newPage();
    family = await familyCtx.newPage();
  });
  test.afterAll(async () => {
    await adminCtx?.close();
    await familyCtx?.close();
  });

  const chooseItem = async (name: string) => {
    await admin.goto("/admin/assign");
    await admin.getByLabel("Item").selectOption({ label: name });
    await admin.getByRole("button", { name: "Choose" }).click();
  };

  test("admin must pick a dancer", async () => {
    await chooseItem("Varsity jacket");
    await admin.getByRole("button", { name: "Add Varsity jacket to selected dancers" }).click();
    await expectFlash(admin, "Couldn't assign: pick at least one dancer.");
  });

  test("admin requires a Varsity jacket for Ava", async () => {
    await chooseItem("Varsity jacket");
    await expect(admin.getByText("0 selected")).toBeVisible();
    await admin.getByLabel(/^Ava Chen/).check();
    await expect(admin.getByText("1 selected")).toBeVisible();
    await admin.getByRole("button", { name: "Add Varsity jacket to selected dancers" }).click();
    await expectFlash(admin, /^Added to 1 dancer/);
    await expect(admin.getByLabel(/^Ava Chen/)).toBeDisabled();
    await expect(admin.getByText("already has it")).toBeVisible();
  });

  test("admin recommends Leggings for the whole Competition team", async () => {
    await chooseItem("Leggings");
    await admin.getByLabel("Recommended (family can remove)").check();
    // Team checkbox selects everyone on the team who doesn't have it yet.
    await admin.getByLabel(/^Competition/).check();
    await admin.getByRole("button", { name: "Add Leggings to selected dancers" }).click();
    // Maya is skipped when her order is already past approval (after the lifecycle spec).
    await expectFlash(admin, /^Added to [12] dancers?/);
  });

  test("family sees the required and recommended items", async () => {
    await signInFamily(family, FAMILIES.chen.email);
    await expect(family.getByText("You have 2 items picked but haven't submitted yet.")).toBeVisible();
    await family.getByRole("link", { name: "Finish your order" }).click();

    const jacket = itemCard(family, "Varsity jacket");
    await expect(jacket.getByText("Required by the studio")).toBeVisible();
    await expect(jacket.getByRole("button", { name: "Remove" })).toHaveCount(0);

    const leggings = itemCard(family, "Leggings");
    await expect(leggings.getByText("Recommended by the studio")).toBeVisible();
    await leggings.getByRole("button", { name: "Remove" }).click();

    await family.getByRole("button", { name: "Submit for review" }).click();
    await expect(family.getByText("Ava's Varsity jacket: Pick a size.")).toBeVisible();
    await pickSize(jacket, "youth", "7/8");
    await family.getByRole("button", { name: "Submit for review" }).click();
    await expect(family).toHaveURL(/submitted=1/);
    await expect(family.getByText("Varsity jacket")).toBeVisible();
    await expect(family.getByText("Required", { exact: true })).toBeVisible();
    await expect(family.getByText("Leggings")).toHaveCount(0);
  });

  test("admin sees Ava's submitted order", async () => {
    await admin.goto("/admin?s=submitted");
    const row = admin.getByRole("row").filter({ hasText: "Ava Chen" });
    await expect(row).toContainText("Needs review");
  });
});
