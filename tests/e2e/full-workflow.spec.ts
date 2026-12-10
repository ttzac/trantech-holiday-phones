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

test("client completes the request on a phone, with a refresh in the middle", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();

  // The email's "No changes" button opens the same link with an answer on the end.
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

  // It opens on a one-tap confirmation in a review dialog, but nothing is sent until they press it.
  let review = page.getByRole("dialog", { name: "Review and send" });
  await expect(review).toBeVisible();
  await expect(review.getByText(/doesn't need any changes/)).toBeVisible();
  await expect(review.getByRole("button", { name: "Confirm: no changes needed" })).toBeVisible();
  await review.getByRole("button", { name: "Back to calendar" }).click(); // they actually need a change
  await expect(review).toBeHidden();
  await expect(page.getByRole("grid")).toBeVisible();

  // Add a shutdown from the calendar. The dialog is booking-style and already set to the campaign's
  // typical closed days, so many clients only need to confirm.
  await page.getByRole("button", { name: "Add arrangements" }).click();
  await page.getByRole("button", { name: /Shutdown period/ }).click();
  let dialog = page.getByRole("dialog", { name: "Add a shutdown" });
  await expect(dialog.getByText("Closed from Friday 24 December through Sunday 2 January, inclusive.")).toBeVisible();
  await expect(dialog.getByText("Phones go back to normal from Monday 3 January.")).toBeVisible();

  // Two taps pick a new first and last day, across the new year. The last day is included.
  await dialog.getByRole("button", { name: new RegExp(` 23 December ${year}`) }).tap();
  await dialog.getByRole("button", { name: "Next month" }).tap();
  await dialog.getByRole("button", { name: new RegExp(` 4 January ${year + 1}`) }).tap();
  await expect(dialog.getByText("Closed from Thursday 23 December through Tuesday 4 January, inclusive.")).toBeVisible();
  const saved = page.waitForResponse((r) => r.url().includes("/api/portal/draft") && r.ok());
  await dialog.getByRole("button", { name: "Add shutdown" }).click();
  await expect(dialog).toBeHidden();
  // A simple confirmation lists what's planned and asks whether to add more or send.
  const confirmation = page.getByRole("dialog", { name: "Saved" });
  await expect(confirmation.getByText("Just saved")).toBeVisible();
  await expect(confirmation.getByText("Do you need to add anything else?")).toBeVisible();
  await expect(confirmation.getByRole("button", { name: "Add another date or time" })).toBeVisible();
  await confirmation.getByRole("button", { name: "Back to calendar" }).click();
  await expect(confirmation).toBeHidden();
  await expect(page.getByRole("button", { name: /Holiday shutdown.*draft/i }).first()).toBeVisible();
  await saved;

  // Refresh: the draft is still there and nothing has been submitted.
  await page.reload();
  await expect(page.getByRole("grid")).toBeVisible();
  await expect(page.getByRole("button", { name: /Holiday shutdown.*draft/i }).first()).toBeVisible();

  // Edit opens that exact shutdown; Cancel leaves it alone. On a phone the details open in a bottom sheet.
  await page.getByRole("button", { name: /Holiday shutdown.*draft/i }).first().click();
  const sheet = page.getByRole("dialog", { name: "Details" });
  await expect(sheet.getByRole("button", { name: "Clear selection" })).toHaveCount(1);
  await sheet.getByRole("button", { name: "Edit", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Change your shutdown" });
  await expect(dialog.getByText("Closed from Thursday 23 December through Tuesday 4 January, inclusive.")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  // On a computer, dragging across the calendar picks the range.
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByRole("button", { name: /Holiday shutdown.*draft/i }).first().click();
  await page.getByRole("complementary", { name: "Details" }).getByRole("button", { name: "Edit", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "Change your shutdown" });
  await dialog.getByRole("button", { name: new RegExp(` 22 December ${year}`) }).dragTo(dialog.getByRole("button", { name: new RegExp(` 4 January ${year + 1}`) }));
  await expect(dialog.getByText("Closed from Wednesday 22 December through Tuesday 4 January, inclusive.")).toBeVisible();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Closed all day · 14 days").first()).toBeVisible();
  await page.getByRole("dialog", { name: "Saved" }).getByRole("button", { name: "Back to calendar" }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("dialog", { name: "Details" }).getByRole("button", { name: "Clear selection" }).click(); // the selection reopens as a sheet on a phone

  // Different hours that clash with the shutdown offer a one-click fix.
  await page.getByRole("button", { name: "Add arrangements" }).click();
  await page.getByRole("button", { name: /Different opening hours/ }).click();
  dialog = page.getByRole("dialog", { name: "Change opening hours" });
  await dialog.getByRole("button", { name: new RegExp(` 29 December ${year}`) }).tap();
  await dialog.getByRole("button", { name: new RegExp(` 29 December ${year}`) }).tap();
  // Dates that overlap an existing record can't be saved: change that record, or remove it and add the new one.
  await expect(dialog.getByRole("alert").getByText(/overlap something you've already added/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Save hours" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Remove it and add these dates" })).toBeVisible();
  await dialog.getByRole("button", { name: "Change the existing one" }).click();
  dialog = page.getByRole("dialog", { name: "Change your shutdown" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Review and send" }).first().click();
  // One review dialog, not steps. What's missing is listed, and each item opens the right editor.
  review = page.getByRole("dialog", { name: "Review and send" });
  await expect(review).toBeVisible();
  await expect(review.getByRole("button", { name: "Send to TranTech" })).toBeDisabled();
  await review.getByRole("button", { name: "Choose what should happen to incoming calls." }).click();
  const calls = page.getByRole("dialog", { name: "Incoming calls" });
  await expect(calls).toBeVisible();
  await calls.getByText("Play a holiday greeting, then take a voicemail").click();
  await calls.getByRole("button", { name: "Save" }).click();

  // Back in the review, with the recommended greeting filled in from their dates. Greeting has its own dialog.
  review = page.getByRole("dialog", { name: "Review and send" });
  await expect(review.getByText(/Harbourside Dental \(example\)[\s\S]*reopen on Wednesday 5 January at 8:30 am/)).toBeVisible();
  await review.getByRole("link", { name: /Edit what callers will hear/ }).click();
  const greeting = page.getByRole("dialog", { name: "Greeting" });
  await expect(greeting.getByLabel("Greeting", { exact: true })).toHaveValue(/reopen on Wednesday 5 January at 8:30 am/);
  await greeting.getByRole("button", { name: "Cancel" }).click();
  review = page.getByRole("dialog", { name: "Review and send" });
  // No name/email fields: contact details come from the contact who verified the invitation.
  await expect(review.getByLabel("Your name")).toHaveCount(0);
  await expect(review.getByLabel("Email for confirmation")).toHaveCount(0);

  const send = review.getByRole("button", { name: "Send to TranTech" });
  await expect(send).toBeEnabled();
  await send.dblclick();
  // They land back on the calendar workspace with honest feedback: received, not yet set up.
  await expect(page.getByRole("status").filter({ hasText: "Request received" })).toBeVisible();
  await expect(page.getByRole("grid")).toBeVisible();

  // My requests shows the real status and the reference.
  await page.getByRole("button", { name: /Requests/ }).first().click();
  await expect(page.getByText("Received — TranTech will review it").first()).toBeVisible();
  await page.getByRole("button", { name: /^View/ }).first().click();
  await expect(page.getByRole("dialog").getByText(/TT-[0-9A-Z]{4}-[0-9A-Z]{4}/).first()).toBeVisible();
  await page.keyboard.press("Escape");

  // Refreshing never creates a second submission; the status is still there.
  await page.reload();
  await expect(page.getByText("Received — TranTech will review it").first()).toBeVisible();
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
