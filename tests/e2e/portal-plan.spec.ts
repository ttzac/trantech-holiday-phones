import { mkdirSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";
import postgres from "postgres";

/**
 * The customer portal's guidance and wizard, in a real browser. It reuses the verified session that
 * full-workflow.spec.ts saves (tests run in file order, one worker), so it starts from a real
 * customer who has already sent a request. Screenshots for the visual quality gate go to design/screenshots/phase-2.
 */
const STATE = "test-results/client-state.json";
const SHOTS = "design/screenshots/phase-2";
mkdirSync(SHOTS, { recursive: true });

test.describe.configure({ mode: "serial" });

const hint = (page: Page) => page.getByRole("group", { name: /^Hint:/ });
const settle = (page: Page) => page.waitForTimeout(600);
const tour = (page: Page) => page.locator(".driver-popover");
const tourTitle = (page: Page) => page.locator(".driver-popover-title");

async function open(browser: Browser, viewport = { width: 1440, height: 900 }, opts: { reducedMotion?: "reduce" } = {}) {
  const ctx = await browser.newContext({ storageState: STATE, viewport, reducedMotion: opts.reducedMotion, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
  const page = await ctx.newPage();
  await page.goto("/portal");
  await expect(page.getByRole("heading", { name: "Holiday phone arrangements" })).toBeVisible();
  return { ctx, page };
}

async function draftState() {
  const db = postgres(`postgres://postgres:postgres@127.0.0.1:${process.env.E2E_DB_PORT ?? 54399}/postgres`, { max: 1 });
  try {
    const rows = await db`select draft_version, draft, response_status, implementation_status from app.requests order by created_at desc limit 1`;
    return JSON.stringify(rows[0]);
  } finally {
    await db.end();
  }
}

async function setHints(page: Page, on: boolean) {
  await page.goto("/portal?view=help");
  const toggle = page.getByRole("switch", { name: "Show helpful hints" });
  await expect(toggle).toBeVisible();
  if ((await toggle.isChecked()) !== on) await toggle.click({ force: true });
  await expect(toggle).toBeChecked({ checked: on });
}

test("hints are on by default, a dismissed hint stays away for the visit, and the portal works without them", async ({ browser }) => {
  const { ctx, page } = await open(browser);
  await expect(hint(page)).toBeVisible();
  await expect(hint(page)).toContainText("Start here to tell us when your business will be closed.");
  // It never blocks the control it describes.
  const box = (await page.getByRole("button", { name: /Plan a closure|Change your closure/ }).boundingBox())!;
  const hb = (await hint(page).boundingBox())!;
  expect(hb.y >= box.y + box.height - 1 || hb.y + hb.height <= box.y + 1).toBe(true);
  await settle(page);
    await page.screenshot({ path: `${SHOTS}/1440-calendar-hint.png` });
  await hint(page).getByRole("button", { name: "Got it" }).click();
  await expect(hint(page)).toHaveCount(0);
  // Moving around the portal doesn't bring a dismissed hint back during this visit.
  await page.getByRole("button", { name: /Requests/ }).first().click();
  await page.getByRole("button", { name: /Calendar/ }).first().click();
  await page.waitForTimeout(1500);
  await expect(hint(page)).toHaveCount(0);
  await ctx.close();
});

test("hiding hints persists across visits; Help & support turns them back on", async ({ browser }) => {
  const { ctx, page } = await open(browser);
  await hint(page).getByRole("button", { name: "Hide these hints" }).click();
  await expect(page.getByText("Hints hidden. You can turn them back on in Help & support.")).toBeVisible();
  await expect(hint(page)).toHaveCount(0);
  await ctx.close();

  // A brand-new visit (fresh tab storage, same customer): still hidden, with no flash of guidance.
  const again = await open(browser);
  await again.page.waitForTimeout(1800);
  await expect(hint(again.page)).toHaveCount(0);
  await again.page.goto("/portal?view=help");
  await expect(again.page.getByRole("switch", { name: "Show helpful hints" })).not.toBeChecked();
  await again.page.screenshot({ path: `${SHOTS}/1440-help-hints-off.png` });

  // Turning them on is saved, and the hint returns on the next visit.
  await setHints(again.page, true);
  await again.ctx.close();
  const third = await open(browser);
  await expect(hint(third.page)).toBeVisible();
  await third.ctx.close();
});

test("replaying the guide works with hints off, never changes the preference or the draft, and skips missing targets", async ({ browser }) => {
  const { ctx, page } = await open(browser);
  await setHints(page, false);
  const before = await draftState();

  await expect(page.getByRole("button", { name: "Replay interactive guide" })).toBeVisible();
  // One target is never available (however often React re-renders it): the guide skips it instead of failing.
  await page.addInitScript(() => {
    const hide = () => document.querySelectorAll('[data-tour="closure-calendar"]').forEach((e) => e.setAttribute("data-tour", "gone"));
    new MutationObserver(hide).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await page.goto("/portal?view=help");
  await page.getByRole("button", { name: "Replay interactive guide" }).click();

  await expect(tourTitle(page)).toHaveText("Let's plan your holiday");
  await settle(page);
    await page.screenshot({ path: `${SHOTS}/1440-tour-1-welcome.png` });
  await tour(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(tourTitle(page)).toHaveText("Choose when you're closed"); // "See your upcoming arrangements" was skipped
  await expect(page.getByText("Demonstration only. Nothing here is saved or sent.")).toBeVisible();
  await settle(page);
    await page.screenshot({ path: `${SHOTS}/1440-tour-3-dates.png` });
  await tour(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(tourTitle(page)).toHaveText("Choose what happens to your calls");
  await settle(page);
    await page.screenshot({ path: `${SHOTS}/1440-tour-4-calls.png` });
  await tour(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(tourTitle(page)).toHaveText("Make your greeting personal");
  await tour(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(tourTitle(page)).toHaveText("Check your arrangements");
  await settle(page);
    await page.screenshot({ path: `${SHOTS}/1440-tour-6-review.png` });
  await tour(page).getByRole("button", { name: "Back", exact: true }).click();
  await expect(tourTitle(page)).toHaveText("Make your greeting personal");
  await tour(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(tourTitle(page)).toHaveText("Check your arrangements");
  await tour(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(tourTitle(page)).toHaveText("Track your request");
  await tour(page).getByRole("button", { name: "Next", exact: true }).click();
  await expect(tourTitle(page)).toHaveText("We're here to help");
  await settle(page);
    await page.screenshot({ path: `${SHOTS}/1440-tour-8-help.png` });
  await tour(page).getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator(".driver-popover")).toHaveCount(0);

  // Back where they started, hints still off, draft and request untouched.
  await expect(page.getByRole("heading", { name: "Help and support" })).toBeVisible();
  await expect(page.getByRole("switch", { name: "Show helpful hints" })).not.toBeChecked();
  expect(await draftState()).toBe(before);
  await ctx.close();
});

test("closing the guide mid-way restores the portal and 'Hide these hints' in the guide saves the choice", async ({ browser }) => {
  const { ctx, page } = await open(browser);
  await setHints(page, true);
  await page.getByRole("button", { name: "Replay interactive guide" }).click();
  await tour(page).getByRole("button", { name: "Next", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".driver-popover")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Holiday phone arrangements" }).or(page.getByRole("heading", { name: "Help and support" }))).toBeVisible();
  await page.goto("/portal?view=help");
  await expect(page.getByRole("switch", { name: "Show helpful hints" })).toBeChecked(); // closing never disables hints

  await page.getByRole("button", { name: "Replay interactive guide" }).click();
  await tour(page).getByRole("button", { name: "Hide these hints" }).click();
  await expect(page.getByText("Hints hidden. You can turn them back on in Help & support.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("switch", { name: "Show helpful hints" })).not.toBeChecked();
  await ctx.close();
});

test("the wizard keeps progress between steps, validates in place and never sends by itself", async ({ browser }) => {
  const { ctx, page } = await open(browser);
  await setHints(page, true);
  const before = await draftState();
  await page.goto("/portal?view=plan");
  await expect(page.getByRole("heading", { name: "When are you closed?" })).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("radio", { name: /Send calls to another phone/ }).click({ force: true });
  const number = page.getByLabel("Number to forward to");
  await expect(number).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(/forward|number|digit/i).first()).toBeVisible(); // blocked, with a reason, in place
  await number.fill("0412 345 678");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Confirm your arrangements" })).toBeVisible();
  await expect(page.getByText("Calls go to 0412 345 678.")).toBeVisible();
  // Back keeps the answers.
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.getByLabel("Number to forward to")).toHaveValue("0412 345 678");
  // Opening and walking the wizard doesn't send anything.
  const after = JSON.parse(await draftState());
  const was = JSON.parse(before);
  expect(after.response_status).toBe(was.response_status);
  expect(after.implementation_status).toBe(was.implementation_status);
  await ctx.close();
});

test("reduced motion: steps change without sliding", async ({ browser }) => {
  const { ctx, page } = await open(browser, undefined, { reducedMotion: "reduce" });
  await page.goto("/portal?view=plan");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What happens to your calls?" })).toBeVisible();
  const transform = await page.getByRole("heading", { name: "What happens to your calls?" }).evaluate((el) => getComputedStyle(el.parentElement!).transform);
  expect(transform === "none" || transform === "matrix(1, 0, 0, 1, 0, 0)").toBe(true);
  await ctx.close();
});

const viewports = [
  { name: "1440", size: { width: 1440, height: 900 } },
  { name: "1920", size: { width: 1920, height: 1080 } },
  { name: "390", size: { width: 390, height: 844 } },
  { name: "360", size: { width: 360, height: 800 } },
];
for (const vp of viewports) {
  test(`visual gate at ${vp.name}: every step fits, nothing overflows, guidance stays on screen`, async ({ browser }) => {
    const { ctx, page } = await open(browser, vp.size);
    await setHints(page, true);
    const noOverflow = async (label: string) => {
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over, `${label}: horizontal overflow`).toBeLessThanOrEqual(1);
    };
    await page.goto("/portal");
    await expect(hint(page)).toBeVisible();
    const inView = async (sel: string, label: string) => {
      const r = await page.locator(sel).first().boundingBox();
      expect(r, label).not.toBeNull();
      expect(r!.x, `${label} left`).toBeGreaterThanOrEqual(-1);
      expect(r!.x + r!.width, `${label} right`).toBeLessThanOrEqual(vp.size.width + 1);
    };
    await inView('[role="group"][aria-label^="Hint:"]', "hint");
    await noOverflow("calendar");
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-calendar.png` });
    await hint(page).getByRole("button", { name: "Got it" }).click();

    await page.goto("/portal?view=plan");
    await expect(page.getByRole("heading", { name: "When are you closed?" })).toBeVisible();
    await noOverflow("step 1");
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-step1-dates.png`, fullPage: true });
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "What happens to your calls?" })).toBeVisible();
    await noOverflow("step 2");
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-step2-calls.png`, fullPage: true });
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: "Confirm your arrangements" })).toBeVisible();
    await noOverflow("step 3");
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-step3-review.png`, fullPage: true });

    await page.goto("/portal?view=help");
    await noOverflow("help");
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-help.png`, fullPage: true });

    // The tour: the popover stays inside the screen, including after the window is resized.
    await page.getByRole("button", { name: "Replay interactive guide" }).click();
    await expect(tourTitle(page)).toHaveText("Let's plan your holiday");
    await inView(".driver-popover", "tour popover");
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-tour-welcome.png` });
    await tour(page).getByRole("button", { name: "Next", exact: true }).click();
    await expect(tourTitle(page)).toHaveText("See your upcoming arrangements");
    await tour(page).getByRole("button", { name: "Next", exact: true }).click();
    await expect(tourTitle(page)).toHaveText("Choose when you're closed");
    await page.setViewportSize({ width: vp.size.width, height: Math.round(vp.size.height * 0.8) });
    await page.waitForTimeout(500);
    await inView(".driver-popover", "tour popover after resize");
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-tour-dates.png` });
    await page.keyboard.press("Escape");
    await ctx.close();
  });
}
