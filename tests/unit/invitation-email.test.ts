import { describe, expect, it } from "vitest";
import { renderEmail } from "@/lib/email/templates";

const base = {
  baseUrl: "https://example.test",
  company: { name: "TranTech Computers", email: "help@example.test", phone: "07 0000 0000" },
  link: "https://example.test/r#k=abc123",
  params: { businessName: "Kestrel Plumbing", campaignName: "Christmas and New Year 2026", contactName: "Ava", deadline: "10 December" },
};

describe("invitation email", () => {
  it("asks one simple question and gives two equal ways to answer it", () => {
    const mail = renderEmail({ ...base, kind: "invitation", subject: "x" })!;
    expect(mail.html).toContain("Do your phones need to change for Christmas and New Year 2026?");
    expect(mail.html).toContain("No changes: we&#39;re open as normal");
    expect(mail.html).toContain("Yes, I need to make a change");
    // Both answers open the same personal link; the choice rides in the fragment, never in a server-visible URL.
    expect(mail.html).toContain('href="https://example.test/r#k=abc123&amp;a=normal"');
    expect(mail.html).toContain('href="https://example.test/r#k=abc123&amp;a=change"');
    expect(mail.text).toContain("https://example.test/r#k=abc123&a=normal");
    expect(mail.text).toContain("https://example.test/r#k=abc123&a=change");
    expect(mail.text).toContain("10 December");
  });

  it("says it's a reminder on reminders and has no link-less variant", () => {
    expect(renderEmail({ ...base, kind: "reminder", subject: "x" })!.html).toContain("Reminder: do your phones need to change");
    expect(renderEmail({ ...base, link: null, kind: "invitation", subject: "x" })).toBeNull();
  });
});
