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
const YEAR = new Date().getUTCFullYear() + 1; // the e2e campaign runs over the following Christmas
const closures = (page: Page) => page.getByRole("list", { name: "Your closures" }).getByRole("listitem");

/** Dismisses the contextual hint if one is showing, so it can't sit over what a test is about to click. */
async function gotIt(page: Page) {
  const g = hint(page).getByRole("button", { name: "Got it" });
  if (await g.isVisible().catch(() => false)) await g.click();
  else if (await g.waitFor({ state: "visible", timeout: 1500 }).then(() => true, () => false)) await g.click();
}

/** Taps the first and last day (in December of the campaign year) in the wizard's date picker. */
async function pickDays(page: Page, from: number, to: number) {
  const cell = (d: number) => page.getByRole("button", { name: new RegExp(`(^|\\D)${d} December ${YEAR}|December ${d}, ${YEAR}`) }).first();
  await cell(from).click();
  await cell(to).click();
}

/** Adds a closure from the review (Yes, plan another) with the given December days and call choice. */
async function addClosure(page: Page, from: number, to: number, opts: { forward?: string } = {}) {
  await page.getByRole("button", { name: /Yes, plan another closure/ }).click();
  await expect(page.getByRole("heading", { name: "When are you closed?" })).toBeVisible();
  await pickDays(page, from, to);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("heading", { name: "What happens to your calls?" })).toBeVisible();
  if (opts.forward) {
    await page.getByRole("radio", { name: /Send calls to another phone/ }).click({ force: true });
    await page.getByLabel("Number to forward to").fill(opts.forward);
  }
  await page.getByRole("button", { name: "Continue to review" }).click();
  await expect(page.getByRole("heading", { name: "Confirm your arrangements" })).toBeVisible();
}

async function latestRevision() {
  const db = postgres(`postgres://postgres:postgres@127.0.0.1:${process.env.E2E_DB_PORT ?? 54399}/postgres`, { max: 1 });
  try {
    const rows = await db`select rr.revision_number, rr.payload from app.request_revisions rr join app.requests r on r.id = rr.request_id order by r.created_at desc, rr.revision_number desc limit 1`;
    return rows[0] as { revision_number: number; payload: { periods: { id: string; startDate: string; endDate: string; calls?: { option: string; forwardNumber: string; greetingText?: string } }[] } };
  } finally {
    await db.end();
  }
}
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

test("plan several closures one at a time: add, refuse an overlap, change, remove, cancel, refresh and send together", async ({ browser }) => {
  const { ctx, page } = await open(browser);
  await setHints(page, true);
  await page.goto("/portal?view=plan");

  // A customer who already has a closure lands on the review of everything, with the question in plain view.
  await expect(page.getByRole("heading", { name: "Confirm your arrangements" })).toBeVisible();
  await expect(closures(page)).toHaveCount(1);
  await expect(hint(page)).toContainText("Need another closure?");
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/1440-review-first-closure.png`, fullPage: true });
  await gotIt(page);

  // Yes repeats the same two steps, with empty dates and nothing carried over.
  await page.getByRole("button", { name: /Yes, plan another closure/ }).click();
  await expect(page.getByRole("heading", { name: "When are you closed?" })).toBeVisible();
  await expect(page.getByText("Closure 2 · Step 1 of 3")).toBeVisible();
  await expect(page.getByText("Your previous arrangements are safely saved.")).toBeVisible();
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByText("Choose the first and last day your business will be closed.").first()).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/1440-closure-2-step1-error.png`, fullPage: true });

  // Dates that overlap the first closure are refused, naming it by its dates.
  await pickDays(page, 26, 28);
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: `You've already planned a closure for 24 December ${YEAR}` })).toBeVisible();
  await pickDays(page, 6, 8);
  await expect(page.getByText(/3 days closed\./)).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/1440-closure-2-step1.png`, fullPage: true });
  await page.getByRole("button", { name: "Continue", exact: true }).click();

  // Calls for this closure are its own: the default is offered again, and this one forwards.
  await expect(page.getByRole("radio", { name: /A holiday message, then voicemail/ })).toBeChecked();
  await expect(page.getByLabel("Your greeting")).toHaveValue(/9 December/);
  await page.getByRole("radio", { name: /Send calls to another phone/ }).click({ force: true });
  await page.getByRole("button", { name: "Continue to review" }).click();
  await expect(page.getByText("Enter the phone number you want calls sent to.")).toBeVisible();
  await page.getByLabel("Number to forward to").fill("0412 345 678");
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/1440-closure-2-step2.png`, fullPage: true });
  await page.getByRole("button", { name: "Continue to review" }).click();

  // Both closures, in date order, each with its own calls.
  await expect(page.getByRole("heading", { name: "Confirm your arrangements" })).toBeVisible();
  await expect(closures(page)).toHaveCount(2);
  await expect(closures(page).nth(0)).toContainText("Calls go to 0412 345 678.");
  await expect(closures(page).nth(1)).not.toContainText("Calls go to");
  await expect(closures(page).nth(1)).toContainText("A holiday message, then voicemail");
  await expect(page.getByText("Your previous arrangements are safely saved.")).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/1440-review-two-closures.png`, fullPage: true });

  // Changing one closure opens the same wizard on it; cancelling leaves it exactly as it was.
  await page.getByRole("button", { name: new RegExp(`Change closure 24 December ${YEAR}`) }).click();
  await expect(page.getByRole("heading", { name: "When are you closed?" })).toBeVisible();
  await expect(page.getByText(/10 days closed\./)).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(closures(page)).toHaveCount(2);

  // Removing asks inline first, names the closure by its dates, and removes only that one.
  const first = new RegExp(`Remove closure 6 December ${YEAR} to 8 December ${YEAR}`);
  const confirm = page.getByRole("group", { name: first });
  await page.getByRole("button", { name: first }).click();
  await expect(page.getByText("Remove this closure from your request?")).toBeVisible();
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(closures(page)).toHaveCount(2);
  await page.getByRole("button", { name: first }).click();
  await expect(confirm).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/1440-review-remove-confirm.png`, fullPage: true });
  await confirm.getByRole("button", { name: /^Remove closure/ }).click();
  await expect(closures(page)).toHaveCount(1);

  // Cancelling an extra closure keeps the saved ones, with a plain reassurance.
  await page.getByRole("button", { name: /Yes, plan another closure/ }).click();
  await page.getByRole("button", { name: "Cancel this additional closure" }).click();
  await expect(page.getByText("Your other arrangements are still saved.").first()).toBeVisible();
  await expect(closures(page)).toHaveCount(1);

  // Refreshing keeps what was saved. (Saves are debounced and a real refresh warns while one is pending, so wait for it.)
  await expect.poll(async () => (JSON.parse(await draftState()).draft.periods as unknown[]).length, { timeout: 10_000 }).toBe(1);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Confirm your arrangements" })).toBeVisible();
  await expect(closures(page)).toHaveCount(1);

  // Add it back, then send everything together.
  await gotIt(page);
  await addClosure(page, 6, 8, { forward: "0412 345 678" });
  await expect(closures(page)).toHaveCount(2);
  await page.getByRole("button", { name: /No, send to TranTech/ }).dblclick();
  await expect(page.getByRole("heading", { name: "Sent to TranTech" })).toBeVisible();

  const rev = await latestRevision();
  expect(rev.payload.periods).toHaveLength(2);
  const byStart = [...rev.payload.periods].sort((a, b) => a.startDate.localeCompare(b.startDate));
  expect(byStart[0].calls).toMatchObject({ option: "forward", forwardNumber: "0412 345 678" });
  expect(byStart[1].calls?.option).toBe("greeting_voicemail");
  expect(byStart[1].calls?.greetingText).toMatch(/.{10,}/);
  expect(byStart[0].calls?.greetingText).not.toBe(byStart[1].calls?.greetingText);
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await ctx.close();
});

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
  await expect(tourTitle(page)).toHaveText("Need another closure?");
  await expect(page.getByText("Demonstration only. Nothing here is saved or sent.")).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${SHOTS}/1440-tour-7-another.png` });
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

test("reduced motion: steps change without sliding", async ({ browser }) => {
  const { ctx, page } = await open(browser, undefined, { reducedMotion: "reduce" });
  await page.goto("/portal?view=plan");
  await gotIt(page);
  await page.getByRole("button", { name: /Yes, plan another closure/ }).click();
  await expect(page.getByRole("heading", { name: "When are you closed?" })).toBeVisible();
  const transform = await page.getByRole("heading", { name: "When are you closed?" }).evaluate((el) => getComputedStyle(el.parentElement!).transform);
  expect(transform === "none" || transform === "matrix(1, 0, 0, 1, 0, 0)").toBe(true);
  await ctx.close();
});

const viewports = [
  { name: "1440", size: { width: 1440, height: 900 } },
  { name: "1920", size: { width: 1920, height: 1080 } },
  { name: "390", size: { width: 390, height: 844 } },
  { name: "360", size: { width: 360, height: 800 } },
];
const DAYS: Record<string, [number, number]> = { "1440": [13, 15], "1920": [16, 17], "390": [20, 21], "360": [9, 10] };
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
    await expect(page.getByRole("heading", { name: "Confirm your arrangements" })).toBeVisible();
    await noOverflow("review");
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-review-hint.png`, fullPage: true });
    await gotIt(page);
    const [from, to] = DAYS[vp.name];
    await page.getByRole("button", { name: /Yes, plan another closure/ }).click();
    await expect(page.getByRole("heading", { name: "When are you closed?" })).toBeVisible();
    await noOverflow("step 1");
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-step1-dates-empty.png`, fullPage: true });
    await pickDays(page, from, to);
    await expect(page.getByText(/days? closed\./)).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-step1-dates.png`, fullPage: true });
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { name: "What happens to your calls?" })).toBeVisible();
    await noOverflow("step 2");
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-step2-calls.png`, fullPage: true });
    await page.getByRole("button", { name: "Continue to review" }).click();
    await expect(page.getByRole("heading", { name: "Confirm your arrangements" })).toBeVisible();
    await noOverflow("review with several closures");
    await expect(page.getByRole("button", { name: /No, send to TranTech/ })).toBeVisible();
    await settle(page);
    await page.screenshot({ path: `${SHOTS}/${vp.name}-review-several.png`, fullPage: true });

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
