import { expect, test, type Page } from "@playwright/test";

/**
 * TranTech's own opening hours and holiday arrangements (/app/our-hours), staff only:
 * not configured at first, weekly hours, a Christmas closure picked on the calendar, autosave and
 * refresh, saving a revision, recording it as applied in Maxo, and a read-only staff member.
 */

const now = new Date();
const xmasYear = now.getUTCMonth() === 11 && now.getUTCDate() > 25 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
const xmas = `${xmasYear}-12-25`;

async function signInAs(page: Page, name: string) {
  await page.goto("/staff/sign-in");
  await page.getByLabel(new RegExp(name)).check({ force: true });
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);
}

async function pick(page: Page, label: RegExp, option: string) {
  await page.getByRole("button", { name: label }).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

async function gotoXmas(page: Page) {
  const cell = page.locator(`[data-date="${xmas}"]`);
  for (let i = 0; i < 16 && (await cell.count()) === 0; i++) await page.getByRole("button", { name: /^Next month/ }).click();
  return cell;
}

test.describe.configure({ mode: "serial" });

test("signed-out visitors cannot reach the page or its APIs", async ({ page, request }) => {
  await page.goto("/app/our-hours");
  await expect(page).toHaveURL(/\/staff\/sign-in/);
  const draft = await request.post("/api/staff/own-plan/draft", { data: { draft: {}, baseVersion: 0 } });
  expect([401, 403]).toContain(draft.status());
  expect((await request.get("/api/staff/own-greeting-audio?id=00000000-0000-4000-8000-000000000000")).status()).toBe(401);
});

test("a technician sees hours as not configured, then sets them", async ({ page }) => {
  await signInAs(page, "Taylor Tech");
  await page.goto("/app/our-hours");
  await expect(page.getByRole("heading", { name: "Our opening hours" })).toBeVisible();
  await expect(page.getByText("Manage TranTech's business hours and holiday phone arrangements.")).toBeVisible();
  await expect(page.getByText("Not configured yet.")).toBeVisible();
  await expect(page.getByText("Nothing saved yet")).toBeVisible();

  await page.getByRole("button", { name: "Edit normal hours" }).click();
  const dialog = page.getByRole("dialog", { name: "Edit normal hours" });
  await expect(dialog.getByText("Not configured yet. Choose the hours for each day.")).toBeVisible();
  await pick(page, /Monday opens/, "9 am");
  await pick(page, /Monday closes/, "5 pm");
  await dialog.getByRole("button", { name: "Copy Monday to other days" }).click();
  for (const day of ["Saturday", "Sunday"]) {
    const closed = dialog.getByRole("switch", { name: day + " closed" });
    if (!(await closed.isChecked())) await closed.press("Space");
    await expect(closed).toBeChecked();
  }
  await dialog.getByRole("button", { name: "Save hours" }).click();
  await expect(page.getByText("Normal hours saved.")).toBeVisible();
  await expect(page.getByText("9 am – 5 pm").first()).toBeVisible();

  await page.reload();
  await expect(page.getByText("9 am – 5 pm").first()).toBeVisible();
  await expect(page.getByText("Closed", { exact: true }).first()).toBeVisible();
});

test("Christmas is closed from the calendar, autosaves, and survives a refresh", async ({ page }) => {
  await signInAs(page, "Taylor Tech");
  await page.goto("/app/our-hours");
  await (await gotoXmas(page)).click();
  await page.getByRole("button", { name: "Configure holiday" }).click();
  const dialog = page.getByRole("dialog", { name: "Christmas Day" });
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Draft saved")).toBeVisible();
  await expect(page.getByText("Unsaved changes")).toBeVisible();

  // Saving needs call handling and a greeting first.
  await page.getByRole("button", { name: "Save arrangements" }).click();
  await expect(page.getByText(/Incoming calls: Choose what should happen/)).toBeVisible();

  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Incoming calls and greeting" }).click();
  const calls = page.getByRole("dialog", { name: "Incoming calls and greeting" });
  await calls.getByRole("radio", { name: /Play a holiday greeting only/ }).check({ force: true });
  await calls.getByText("Write my own", { exact: true }).scrollIntoViewIfNeeded();
  await calls.getByText("Write my own", { exact: true }).click();
  await calls.getByRole("textbox", { name: "Greeting" }).fill("Thank you for calling TranTech. We are closed for Christmas and will be back soon.");
  await calls.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Draft saved")).toBeVisible();

  await page.reload();
  await expect(page.getByText("Unsaved changes")).toBeVisible(); // the draft persisted, but nothing is saved as a version yet
  await gotoXmas(page);
  await page.getByRole("button", { name: /^Christmas Day, closed/ }).click();
  await expect(page.getByText("Christmas Day").first()).toBeVisible();
});

test("saving a version, then recording it as applied in Maxo", async ({ page }) => {
  await signInAs(page, "Taylor Tech");
  await page.goto("/app/our-hours");
  await page.getByRole("button", { name: "Save arrangements" }).click();
  await expect(page.getByText(/Arrangements saved\. They haven't been applied in Maxo yet\./)).toBeVisible();
  await expect(page.getByText("Saved, not applied")).toBeVisible();
  await expect(page.getByText("Applied in Maxo", { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Mark applied in Maxo" }).click();
  const confirm = page.getByRole("dialog", { name: "Mark as applied in Maxo?" });
  await expect(confirm.getByText("This app never changes the phone system itself.")).toBeVisible();
  await confirm.getByRole("button", { name: /Yes, it's configured/ }).click();
  await expect(page.getByText("Version 1 recorded as applied in Maxo.")).toBeVisible();
  await expect(page.getByText("Applied in Maxo", { exact: true }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByText(/Version 1 applied in Maxo/)).toBeVisible();
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "History" }).click();
  const history = page.getByRole("dialog", { name: "History" });
  await expect(history.getByText("Version 1")).toBeVisible();
  await expect(history.getByText("Applied in Maxo")).toBeVisible();
  await history.getByRole("button", { name: "View" }).click();
  await expect(page.getByRole("dialog", { name: "Version 1" }).getByText("Read only. This is what was saved.")).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Version 1" }).getByText("Christmas Day")).toBeVisible();
});

test("read-only staff can see everything but not change it", async ({ page }) => {
  await signInAs(page, "Riley Viewer");
  await page.goto("/app/our-hours");
  await expect(page.getByRole("heading", { name: "Our opening hours" })).toBeVisible();
  await expect(page.getByText("View only")).toBeVisible();
  await expect(page.getByText("9 am – 5 pm").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Save arrangements" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add arrangements" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit normal hours" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Mark applied in Maxo" })).toHaveCount(0);
  await page.getByRole("button", { name: "History" }).click();
  await expect(page.getByRole("dialog", { name: "History" }).getByText("Version 1")).toBeVisible();

  const res = await page.request.post("/api/staff/own-plan/draft", { data: { draft: {}, baseVersion: 0 }, headers: { origin: new URL(page.url()).origin } });
  expect(res.status()).toBe(403);
});
