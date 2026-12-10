// ARCHIVED (legacy-holiday-workflow-v1). This drove the retired calendar/dialog arrangement workflow in a real browser.
// It is not run: it lives outside tests/e2e and the archive is excluded from every tool. To restore it, see ../../README.md.
// It relied on the helpers (inviteLink, emailedCode, year) from tests/e2e/full-workflow.spec.ts at the checkpoint tag.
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
  let review = page.getByRole("dialog", { name: "Review your arrangements" });
  await expect(review).toBeVisible();
  await expect(review.getByText(/doesn't need any changes/)).toBeVisible();
  await expect(review.getByRole("button", { name: "Confirm no changes needed" })).toBeVisible();
  await review.getByRole("button", { name: "Close", exact: true }).last().click();
  await page.getByRole("button", { name: "Leave for now" }).click(); // they actually need a change
  await expect(review).toBeHidden();
  await expect(page.getByRole("grid")).toBeVisible();

  // Add a shutdown from the calendar. The dialog is booking-style and already set to the campaign's
  // typical closed days, so many clients only need to confirm.
  await page.getByRole("button", { name: "Add arrangement" }).click();
  await page.getByRole("button", { name: /Shutdown period/ }).click();
  let dialog = page.getByRole("dialog", { name: "When will you be away?" });
  await expect(dialog.getByText("Closed from Friday 24 December through Sunday 2 January, inclusive.")).toBeVisible();
  await expect(dialog.getByText("Phones go back to normal from Monday 3 January.")).toBeVisible();

  // Two taps pick a new first and last day, across the new year. The last day is included.
  await dialog.getByRole("button", { name: new RegExp(` 23 December ${year}`) }).tap();
  await dialog.getByRole("button", { name: "Next month" }).tap();
  await dialog.getByRole("button", { name: new RegExp(` 4 January ${year + 1}`) }).tap();
  await expect(dialog.getByText("Closed from Thursday 23 December through Tuesday 4 January, inclusive.")).toBeVisible();
  const saved = page.waitForResponse((r) => r.url().includes("/api/portal/draft") && r.ok());
  await dialog.getByRole("button", { name: "Continue" }).click();
  await expect(dialog).toBeHidden();
  const phones = page.getByRole("dialog", { name: "What should happen to your calls?" });
  await expect(phones).toBeVisible();
  await phones.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Leave for now" }).click();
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
  dialog = page.getByRole("dialog", { name: "When will you be away?" });
  await expect(dialog.getByText("Closed from Thursday 23 December through Tuesday 4 January, inclusive.")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  await sheet.getByRole("button", { name: "Clear selection" }).click();

  // On a computer, dragging across the calendar picks the range.
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.getByRole("button", { name: /Holiday shutdown.*draft/i }).first().click();
  await page.getByRole("dialog", { name: "Details" }).getByRole("button", { name: "Edit", exact: true }).click();
  dialog = page.getByRole("dialog", { name: "When will you be away?" });
  await dialog.getByRole("button", { name: new RegExp(` 22 December ${year}`) }).dragTo(dialog.getByRole("button", { name: new RegExp(` 4 January ${year + 1}`) }));
  await expect(dialog.getByText("Closed from Wednesday 22 December through Tuesday 4 January, inclusive.")).toBeVisible();
  await dialog.getByRole("button", { name: "Continue" }).click();
  await phones.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Leave for now" }).click();
  await page.setViewportSize({ width: 390, height: 844 });

  // Different hours that clash with the shutdown offer a one-click fix.
  await page.getByRole("button", { name: "Add arrangement" }).click();
  await page.getByRole("button", { name: /Different opening hours/ }).click();
  dialog = page.getByRole("dialog", { name: "Change opening hours" });
  await dialog.getByRole("button", { name: new RegExp(` 29 December ${year}`) }).tap();
  await dialog.getByRole("button", { name: new RegExp(` 29 December ${year}`) }).tap();
  // Dates that overlap an existing record can't be saved: change that record, or remove it and add the new one.
  await expect(dialog.getByRole("alert").getByText(/overlap something you've already added/)).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Continue" })).toBeDisabled();
  await expect(dialog.getByRole("button", { name: "Remove it and add these dates" })).toBeVisible();
  await dialog.getByRole("button", { name: "Change the existing one" }).click();
  dialog = page.getByRole("dialog", { name: "When will you be away?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("button", { name: "Review draft" }).click();
  await phones.getByRole("button", { name: "Continue to review" }).click();
  await expect(phones.getByText("One thing to check before continuing")).toBeVisible();
  await phones.getByRole("radiogroup").getByText("Play a holiday greeting, then take a voicemail", { exact: true }).click();
  await phones.getByRole("button", { name: /(Set up|Review) greeting/ }).click();
  const greeting = page.getByRole("dialog", { name: "Greeting" });
  await expect(greeting.getByLabel("Greeting", { exact: true })).toHaveValue(/reopen on Wednesday 5 January at 8:30 am/);
  await greeting.getByRole("button", { name: "Cancel" }).click();
  await phones.getByRole("button", { name: "Continue to review" }).click();
  review = page.getByRole("dialog", { name: "Review your arrangements" });
  // No name/email fields: contact details come from the contact who verified the invitation.
  await expect(review.getByLabel("Your name")).toHaveCount(0);
  await expect(review.getByLabel("Email for confirmation")).toHaveCount(0);

  const send = review.getByRole("button", { name: "Submit request" });
  await expect(send).toBeEnabled();
  await page.route("**/api/portal/submit", route => route.abort(), { times: 1 });
  await send.click();
  await expect(review.getByText(/couldn.t reach TranTech/)).toBeVisible();
  await send.dblclick();
  // They land back on the calendar workspace with honest feedback: received, not yet set up.
  await expect(page.getByRole("dialog", { name: "Your request has been received" })).toBeVisible();
  await page.getByRole("button", { name: "Done", exact: true }).click();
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

