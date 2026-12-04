import { expect, test } from "@playwright/test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// The export tool is an ES module; Playwright compiles specs to CommonJS, so load it dynamically.
const loadTool = (): Promise<typeof import("../../tools/autotask-export/export.mjs")> => import(pathToFileURL(resolve("tools/autotask-export/export.mjs")).href);

/**
 * Admin uploads an encrypted Autotask export, nothing becomes a client, then adds one client by
 * searching the directory, choosing contacts and confirming the invitation email. Fictional data.
 */

const payload = {
  format: "trantech-directory",
  version: 1,
  source: "autotask",
  exportedAt: new Date().toISOString(),
  companies: [
    {
      id: 501,
      name: "Pelican Bay Veterinary",
      number: "PB-77",
      type: "Customer",
      active: true,
      phone: null,
      address1: null,
      address2: null,
      city: "Cairns",
      state: "QLD",
      postcode: "4870",
      website: null,
      contacts: [
        { id: 7001, firstName: "Noah", lastName: "Patel", email: "noah@pelican.example", phone: "07 4000 0001", mobile: null, title: "Practice manager", primary: true, active: true },
        { id: 7002, firstName: "Ruby", lastName: "Walsh", email: "ruby@pelican.example", phone: null, mobile: null, title: null, primary: false, active: true },
      ],
    },
    { id: 502, name: "Saltbush Joinery", number: null, type: "Prospect", active: true, phone: null, address1: null, address2: null, city: "Mildura", state: "VIC", postcode: "3500", website: null, contacts: [] },
  ],
};

test("admin imports the Autotask directory and adds a client from it", async ({ page }) => {
  const { sealDirectory } = await loadTool();
  await page.goto("/staff/sign-in");
  await page.getByLabel(/Alex Admin/).check({ force: true });
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/app$/);

  await page.goto("/app/clients/directory");
  const key = (await page.locator("code", { hasText: /^ttdk1_/ }).first().textContent())!.trim();
  await page.getByLabel("Directory export file").setInputFiles({ name: "autotask-directory.ttdir", mimeType: "application/octet-stream", buffer: sealDirectory(payload, key) });
  await page.getByRole("button", { name: "Upload directory" }).click();
  await expect(page.getByText("Imported 2 companies and 2 contacts")).toBeVisible();

  await page.goto("/app/clients?q=Pelican");
  await expect(page.getByText("Pelican Bay Veterinary")).toHaveCount(0); // imported ≠ client

  await page.goto("/app/clients/new");
  await page.getByRole("combobox", { name: "Company name or Autotask number" }).fill("pelican");
  await page.getByRole("option", { name: /Pelican Bay Veterinary/ }).click();
  await expect(page.getByLabel("Business name")).toHaveValue("Pelican Bay Veterinary");
  await expect(page.getByLabel("Invitation email")).toHaveValue("noah@pelican.example");

  // Saving is blocked until the email is confirmed; switching primary resets the confirmation.
  await page.getByRole("checkbox", { name: /is the right email/ }).check({ force: true });
  await page.getByRole("radio", { name: "Make Ruby Walsh the primary contact" }).check({ force: true });
  await expect(page.getByLabel("Invitation email")).toHaveValue("ruby@pelican.example");
  await expect(page.getByRole("checkbox", { name: /is the right email/ })).not.toBeChecked();
  await page.getByRole("radio", { name: "Make Noah Patel the primary contact" }).check({ force: true });
  await page.getByLabel("Invitation email").fill("reception@pelican.example");
  await page.getByRole("checkbox", { name: /reception@pelican\.example is the right email for Noah Patel/ }).check({ force: true });
  await page.getByRole("button", { name: "Save client" }).click();

  await expect(page.getByRole("heading", { name: "Pelican Bay Veterinary" })).toBeVisible();
  await expect(page.getByText("reception@pelican.example")).toBeVisible();
  await expect(page.getByText("ruby@pelican.example")).toBeVisible();

  await page.goto("/app/clients/new");
  await page.getByRole("combobox", { name: "Company name or Autotask number" }).fill("pelican");
  await expect(page.getByRole("option", { name: /Pelican Bay Veterinary.*Already a client/ })).toHaveAttribute("aria-disabled", "true");
});
