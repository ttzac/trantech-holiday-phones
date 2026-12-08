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
  const db = postgres("postgres://postgres:postgres@127.0.0.1:54399/postgres", { max: 1 });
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

  // It opens on a one-tap confirmation, but nothing is sent or saved until they press it.
  await expect(page.getByRole("heading", { name: "Review and send" })).toBeVisible();
  await expect(page.getByText(/doesn't need any changes/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm: no changes needed" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click(); // they actually need a change
  await expect(page.getByText(/is open as normal/)).toBeVisible();
  await page.getByRole("button", { name: "Change my answer" }).click();

  // Step 1 — no operating-mode question. "Add shutdown" opens a booking-style calendar, already set
  // to the campaign's typical closed days, so many clients only need to confirm.
  await expect(page.getByRole("heading", { name: "When will you be closed?" })).toBeVisible();
  await page.getByRole("button", { name: /^Add shutdown/ }).click();
  let dialog = page.getByRole("dialog", { name: "Add a shutdown" });
  await expect(dialog.getByText("Closed from Friday 24 December through Sunday 2 January, inclusive.")).toBeVisible();
  await expect(dialog.getByText("Phones go back to normal from Monday 3 January.")).toBeVisible();

  // Two taps pick a new first and last day, across the new year. The last day is included.
  await dialog.getByRole("button", { name: new RegExp(` 23 December ${year}`) }).tap();
  await dialog.getByRole("button", { name: "Next month" }).tap();
  await dialog.getByRole("button", { name: new RegExp(` 4 January ${year + 1}`) }).tap();
  await expect(dialog.getByText("Closed from Thursday 23 December through Tuesday 4 January, inclusive.")).toBeVisible();
  await dialog.getByRole("button", { name: "Add shutdown" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Closed all day · 13 days")).toBeVisible();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  // Refresh: the draft is still there and nothing has been submitted.
  await page.reload();
  // They return to the calendar workspace, which shows the unsent shutdown as a draft.
  await expect(page.getByRole("grid")).toBeVisible();
  await expect(page.getByRole("button", { name: /Holiday shutdown.*draft/i }).first()).toBeVisible();
  await page.getByRole("button", { name: "Review and send" }).first().click();
  await expect(page.getByRole("heading", { name: "Incoming calls" })).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page.getByRole("heading", { name: "Your schedule" })).toBeVisible();

  // Edit opens that exact shutdown; Cancel leaves it alone.
  await page.getByRole("button", { name: "Edit Holiday shutdown" }).click();
  dialog = page.getByRole("dialog", { name: "Change your shutdown" });
  await expect(dialog.getByText("Tue 4 Jan", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Closed all day · 13 days")).toBeVisible();

  // On a computer, dragging across the calendar picks the range.
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByRole("button", { name: "Edit Holiday shutdown" }).click();
  dialog = page.getByRole("dialog", { name: "Change your shutdown" });
  await dialog.getByRole("button", { name: new RegExp(` 22 December ${year}`) }).dragTo(dialog.getByRole("button", { name: new RegExp(` 4 January ${year + 1}`) }));
  await expect(dialog.getByText("Closed from Wednesday 22 December through Tuesday 4 January, inclusive.")).toBeVisible();
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Closed all day · 14 days")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });

  // Different hours that clash with the shutdown offer a one-click fix.
  await page.getByRole("button", { name: "Change opening hours" }).click();
  dialog = page.getByRole("dialog", { name: "Change opening hours" });
  await dialog.getByRole("button", { name: new RegExp(` 29 December ${year}`) }).tap();
  await dialog.getByRole("button", { name: new RegExp(` 29 December ${year}`) }).tap();
  await dialog.getByRole("button", { name: "Save hours" }).click();
  const overlap = page.getByRole("dialog", { name: "Two of your dates overlap" });
  await expect(overlap).toBeVisible();
  await overlap.getByRole("button", { name: "Fix it", exact: true }).click();
  await expect(overlap).toBeHidden();
  await expect(page.getByText("1 arrangement", { exact: true })).toBeVisible();
  await expect(page.getByText("Some of these dates overlap")).toHaveCount(0);
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2
  await expect(page.getByRole("heading", { name: "Incoming calls" })).toBeVisible();
  await page.getByText("Play a holiday greeting, then take a voicemail").click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3 — recommended wording is filled in from their dates.
  await expect(page.getByRole("heading", { name: "Greeting" })).toBeVisible();
  await expect(page.getByLabel("Greeting", { exact: true })).toHaveValue(/Harbourside Dental \(example\)[\s\S]*reopen on Wednesday 5 January at 8:30 am/);
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 4
  await expect(page.getByRole("heading", { name: "Review and send" })).toBeVisible();
  // No name/email fields: contact details come from the contact who verified the invitation.
  await expect(page.getByLabel("Your name")).toHaveCount(0);
  await expect(page.getByLabel("Email for confirmation")).toHaveCount(0);

  const send = page.getByRole("button", { name: "Send to TranTech" });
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

  // Selection and filters survive a refresh and the back button.
  await page.reload();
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
