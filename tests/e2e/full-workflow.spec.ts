import { createDecipheriv } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";

/**
 * The definition-of-done workflow, end to end in a real browser:
 * admin signs in → creates a campaign → adds a client → launches → copies the client's link →
 * client opens it on a phone, refreshes mid-way, resumes, double-clicks submit → staff review,
 * configure, verify and complete. Also checks bad links and that refreshes never submit.
 */

const year = new Date().getUTCFullYear() + 1;
let inviteLink = "";
let campaignUrl = "";

/**
 * No email is sent in e2e, so read the portal's code the way the server's email job would: decrypt the
 * newest stored challenge with the e2e key from playwright.config.ts. (The bot check is skipped on a
 * local developer build that has no Turnstile keys.)
 */
async function emailedCode(): Promise<string> {
  const db = postgres(`postgres://postgres:postgres@127.0.0.1:${process.env.E2E_DB_PORT ?? 54399}/postgres`, { max: 1 });
  try {
    const [row] = await db<{ ciphertext: string }[]>`select code_ciphertext as ciphertext from app.portal_challenges where code_ciphertext is not null order by created_at desc limit 1`;
    const [, iv, ct, tag] = row.ciphertext.split(".");
    const d = createDecipheriv("aes-256-gcm", Buffer.alloc(32, 9), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
  } finally {
    await db.end();
  }
}

async function signInAs(page: Page, name: string) {
  await page.goto("/staff/sign-in");
  await page.getByLabel(new RegExp(name)).check({ force: true });
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);
}

/** Date pickers are segmented (dd/mm/yyyy) rather than native inputs: type the digits in order. */
async function fillDate(page: Page, label: string, iso: string) {
  const [y, m, d] = iso.split("-");
  await page.getByRole("group", { name: label }).getByRole("spinbutton").first().click();
  await page.keyboard.type(`${d}${m}${y}`);
}

test.describe.configure({ mode: "serial" });

test("unauthenticated visitors can't reach staff pages or exports", async ({ page, request }) => {
  await page.goto("/app/requests");
  await expect(page).toHaveURL(/\/staff\/sign-in/);
  const res = await request.get("/api/export/requests");
  expect(res.status()).toBe(401);
  const tick = await request.get("/api/jobs/tick");
  expect(tick.status()).toBe(401);
});

test("an invalid link shows a clear, branded error", async ({ page }) => {
  await page.goto(`/r#k=${"A".repeat(43)}`);
  await expect(page.getByRole("heading", { name: "This link isn't valid" })).toBeVisible();
  await expect(page).toHaveURL(/\/r$/); // token removed from the address bar
});

test("admin creates and launches a campaign", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signInAs(page, "Alex Admin");
  await page.getByRole("link", { name: "Campaigns" }).first().click();
  await page.getByRole("link", { name: "New campaign" }).click();
  await page.getByLabel("Campaign name").fill(`Christmas and New Year ${year} (e2e)`);
  await fillDate(page, "First closed day (typical)", `${year}-12-24`);
  await fillDate(page, "Last closed day (typical)", `${year + 1}-01-02`);
  await fillDate(page, "Reply by", `${year}-12-10`);
  await fillDate(page, "Links expire after", `${year + 1}-01-20`);
  await page.getByRole("button", { name: "Create draft" }).click();
  await expect(page.getByRole("heading", { name: `Christmas and New Year ${year} (e2e)` })).toBeVisible();
  campaignUrl = page.url();

  await page.getByLabel("Search clients", { exact: true }).fill("Harbourside");
  await page.getByRole("checkbox", { name: /Harbourside Dental/ }).check({ force: true });
  await page.getByRole("button", { name: /Add 1 selected/ }).click();
  await expect(page.getByText("Added 1 client")).toBeVisible();

  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Launch" }).click();
  await expect(page.getByText("Active", { exact: true })).toBeVisible();
  await expect(page.getByText("Email isn't set up")).toBeVisible(); // honest: nothing was emailed

  // Per-client actions live in a drawer opened from the client's row.
  await page.getByRole("button", { name: /Harbourside Dental/ }).click();
  const drawer = page.getByRole("dialog", { name: /Harbourside Dental/ });
  await drawer.getByRole("button", { name: "Copy personal link" }).click();
  await expect(drawer.getByRole("button", { name: "Link copied" })).toBeVisible();
  inviteLink = await page.evaluate(() => navigator.clipboard.readText());
  expect(inviteLink).toMatch(/\/r#k=[A-Za-z0-9_-]{43}$/);
});

test("client verifies their link, plans a closure and sends it", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();

  await page.goto(`${inviteLink}&a=normal`);
  await expect(page.getByRole("heading", { name: `Christmas and New Year ${year} (e2e)` })).toBeVisible();
  await expect(page.getByText("Harbourside Dental (example)", { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/r$/);

  // The link alone doesn't open the portal: a code is emailed first, and a wrong one is refused.
  await expect(page.getByRole("heading", { name: /confirm it's you/ })).toBeVisible();
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText(/sent a 6-digit code to/)).toBeVisible();
  const code = await emailedCode();
  await page.getByLabel("Verification code").fill(code === "000000" ? "000001" : "000000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText(/That code isn't right\. 4 tries left\./)).toBeVisible();
  await expect(page).toHaveURL(/\/r$/);
  await page.getByLabel("Verification code").fill(code);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/portal\?intent=normal$/);

  // The portal is an overview with one obvious action. A date on the calendar opens nothing.
  await expect(page.getByRole("heading", { name: "Holiday phone arrangements" })).toBeVisible();
  await expect(page.getByRole("grid")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add arrangement" })).toHaveCount(0);
  await page.getByRole("gridcell").first().click({ force: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The first-visit hint points at the one primary action, and doesn't block it.
  await expect(page.getByRole("group", { name: /Hint: Let's plan your holiday/ })).toBeVisible();

  // Plan a closure: dates (started from the campaign's typical days), calls, confirm.
  await page.getByRole("button", { name: "Plan a closure" }).click();
  await expect(page.getByRole("heading", { name: "When are you closed?" })).toBeVisible();
  await expect(page.getByText(/\d+ days? closed\./)).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "What happens to your calls?" })).toBeVisible();
  await expect(page.getByRole("radio", { name: /A holiday message, then voicemail/ })).toBeChecked();
  await expect(page.getByLabel("Your greeting")).toHaveValue(/.{10,}/);
  await page.getByRole("button", { name: "Continue to review" }).click();
  await expect(page.getByRole("heading", { name: "Confirm your arrangements" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Do you need to plan another closure?" })).toBeVisible();

  // A failed send keeps everything; a double press still creates one request.
  const send = page.getByRole("button", { name: /No, send to TranTech/ });
  await page.route("**/api/portal/submit", (route) => route.abort(), { times: 1 });
  await send.click();
  await expect(page.getByText(/couldn.t send your request/)).toBeVisible();
  await send.dblclick();
  await expect(page.getByRole("heading", { name: "Sent to TranTech" })).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("grid")).toBeVisible();
  await ctx.storageState({ path: "test-results/client-state.json" });

  // Existing requests stay visible, with their real status and reference.
  await page.reload();
  await page.getByRole("button", { name: /Requests/ }).first().click();
  await expect(page.getByText("Received — TranTech will review it").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /Amend/ })).toHaveCount(0);
  await page.getByRole("button", { name: /^View/ }).first().click();
  await expect(page.getByRole("dialog").getByText(/TT-[0-9A-Z]{4}-[0-9A-Z]{4}/).first()).toBeVisible();
  await ctx.close();
});

test("staff review, configure, verify and complete the request", async ({ page }) => {
  await signInAs(page, "Taylor Tech");
  await page.goto(campaignUrl);
  await expect(page.getByText("Submitted").first()).toBeVisible();
  await page.goto("/app/requests?view=review");
  // The inbox loads in place; picking a request updates the detail pane without leaving the workspace.
  const item = page.getByRole("link", { name: /Harbourside Dental \(example\)/ }).first();
  await item.click();
  await expect(page).toHaveURL(/\/app\/requests\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { level: 2, name: "Harbourside Dental (example)" })).toBeVisible();
  await expect(item).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("region", { name: "Closure summary" })).toBeVisible();
  // Something new from the client is flagged until someone opens it; opening it clears the flag for everyone.
  await expect(page.getByText("New request from the client")).toBeVisible();

  // Selection and filters survive a refresh and the back button.
  await page.reload();
  await expect(page.getByText("New request from the client")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Harbourside Dental \(example\)/ }).first()).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("heading", { level: 2, name: "Harbourside Dental (example)" })).toBeVisible();

  await page.getByRole("tab", { name: /^Setup/ }).click(); // the brief and checklist live on the Setup tab
  await expect(page.getByText(/Maxo setup brief/)).toBeVisible();

  // Accept and start configuring in one step; the workspace moves to the Setup tab.
  await page.getByRole("button", { name: "Accept & configure" }).click();
  await expect(page.getByText("Configuring").first()).toBeVisible();

  // Can't mark configured until the checklist is done.
  await page.getByRole("button", { name: "Mark configured in Maxo" }).click();
  await expect(page.getByText(/Tick off \(or mark not applicable\)/)).toBeVisible();

  for (;;) {
    const done = page.getByRole("button", { name: "Done", exact: true });
    const count = await done.count();
    if (count <= 1) break; // leave "Configuration verified" for later
    await done.first().click();
    await expect(done).toHaveCount(count - 1);
  }
  await page.getByRole("button", { name: "Mark configured in Maxo" }).click();
  await expect(page.getByText("Configured in Maxo").first()).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.getByRole("button", { name: "Verify configuration" }).click();
  await expect(page.getByText("Verified").first()).toBeVisible();
  await page.getByRole("button", { name: "Complete and notify client" }).click();
  await page.getByRole("button", { name: "Complete and notify", exact: true }).click(); // confirm dialog
  await expect(page.getByText("Completed").first()).toBeVisible();
  await page.getByRole("button", { name: "More actions" }).click(); // Reopen lives in the overflow menu
  await expect(page.getByRole("menuitem", { name: "Reopen request" })).toBeVisible();
});

test("the inbox is keyboard-navigable and filters live in the URL", async ({ page }) => {
  await signInAs(page, "Taylor Tech");
  await page.goto("/app/requests");
  await expect(page.getByRole("heading", { level: 1, name: "Requests" })).toBeVisible();
  await expect(page.getByText("Select a request")).toBeVisible();
  const first = page.getByRole("list", { name: /requests/ }).getByRole("link").first();
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/app\/requests\/[0-9a-f-]{36}/);
  await page.getByRole("button", { name: "Awaiting client", exact: true }).click();
  await expect(page).toHaveURL(/view=client/);
  await page.getByRole("searchbox", { name: "Search requests" }).fill("zzz-no-such-client");
  await expect(page.getByText("No requests match that search")).toBeVisible();
  await expect(page).toHaveURL(/q=zzz-no-such-client/);
});

test("read-only staff see requests but can't act on them", async ({ page }) => {
  await signInAs(page, "Riley Viewer");
  await page.goto("/app/requests?view=completed");
  await page.getByRole("link", { name: /Harbourside Dental \(example\)/ }).first().click();
  await expect(page.getByText("Completed").first()).toBeVisible();
  await page.getByRole("button", { name: "More actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Reopen request" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto("/app/settings/staff");
  await expect(page).toHaveURL(/\/app\?denied=1/);
});

test("only admins can delete a campaign, and only before clients respond", async ({ page }) => {
  await signInAs(page, "Taylor Tech");
  await page.goto(campaignUrl);
  await expect(page.getByRole("button", { name: "Duplicate" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);

  await page.context().clearCookies(); // sign out
  await signInAs(page, "Alex Admin");
  await page.goto(campaignUrl);
  // The client has responded: the request is a permanent record, so the dialog explains why not.
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "This campaign can't be deleted" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete campaign" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  // A duplicate is a fresh draft nobody has seen: that one can go.
  await page.getByRole("button", { name: "Duplicate" }).click();
  await expect(page).toHaveURL(/\/edit\?duplicated=1/);
  await page.goto(page.url().replace(/\/edit\?duplicated=1$/, ""));
  const name = (await page.getByRole("heading", { level: 1 }).textContent())!.trim();
  await page.getByRole("button", { name: "Delete" }).click();
  const confirm = page.getByRole("button", { name: "Delete campaign" });
  await expect(confirm).toBeDisabled();
  await page.getByLabel(/to confirm/).fill("wrong name");
  await expect(confirm).toBeDisabled();
  await page.getByLabel(/to confirm/).fill(name);
  await confirm.click();
  await expect(page).toHaveURL(/\/app\/campaigns\?deleted=1$/);
  await expect(page.getByText("Campaign deleted")).toBeVisible();
  await expect(page.getByRole("heading", { name })).toHaveCount(0);
});

test("staff add a public holiday and see it straight away", async ({ page }) => {
  await signInAs(page, "Alex Admin");
  await page.goto(`/app/holidays?year=${year}&state=QLD`);
  await page.getByRole("button", { name: "Add a holiday" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a holiday" });
  await dialog.getByLabel("Name").fill("E2E Show Day");
  await fillDate(page, "Date", `${year}-08-12`);
  await dialog.getByRole("button", { name: "Add holiday" }).click();
  // It jumps to the new holiday and says clients will see it.
  await expect(page.getByText("Clients in QLD will now see it in their portal.")).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "E2E Show Day" })).toBeVisible();

  // Adding the same one again is refused, not silently ignored.
  await page.getByRole("button", { name: "Add a holiday" }).click();
  const again = page.getByRole("dialog", { name: "Add a holiday" });
  await again.getByLabel("Name").fill("E2E Show Day");
  await fillDate(page, "Date", `${year}-08-12`);
  await again.getByRole("button", { name: "Add holiday" }).click();
  await expect(again.getByText(/already on the list/).first()).toBeVisible();
});
