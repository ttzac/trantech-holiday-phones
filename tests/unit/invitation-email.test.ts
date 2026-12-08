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

describe("coming back to change things", () => {
  it("tells invitees they can reopen the same link later, and until when", () => {
    const mail = renderEmail({ ...base, kind: "invitation", subject: "x", linkExpires: "Friday 30 January 2027" })!;
    expect(mail.html).toContain("You can come back and change this any time");
    expect(mail.html).toContain("Friday 30 January 2027");
    expect(mail.text).toContain("You can come back and change this any time");
  });

  it("puts a working link to view or change the request on confirmations", () => {
    for (const kind of ["submission_confirmation", "amendment_confirmation", "completion_confirmation"]) {
      const mail = renderEmail({ ...base, kind, subject: "x", params: { ...base.params, reference: "TT-1042", revisionNumber: 2, summary: "Closed 24 Dec to 2 Jan" } })!;
      expect(mail.html).toContain("View or change your request");
      expect(mail.html).toContain('href="https://example.test/r#k=abc123"');
      expect(mail.html).toContain("TT-1042");
      expect(mail.text).toContain("View or change your request: https://example.test/r#k=abc123");
    }
  });

  it("offers a fresh link instead when the old one no longer works", () => {
    const mail = renderEmail({ ...base, link: null, kind: "submission_confirmation", subject: "x", params: { ...base.params, reference: "TT-1" } })!;
    expect(mail.html).not.toContain("r#k=");
    expect(mail.html).toContain("we'll send you a fresh link");
    expect(mail.html).toContain("07 0000 0000");
  });

  it("doesn't promise a phone change when the client is open as normal", () => {
    const mail = renderEmail({ ...base, kind: "submission_confirmation", subject: "x", params: { ...base.params, reference: "TT-1", operation: "normal" } })!;
    expect(mail.html).toContain("We won't change anything on your phones");
    expect(mail.html).not.toContain("What happens next");
  });
});
