import { describe, expect, it } from "vitest";
import { buildVariables, fillTemplate, htmlToText, TEMPLATE_SPECS, validateTemplate } from "@/lib/email/custom";
import { defaultTemplateSource, renderCustomEmail } from "@/lib/email/templates";

describe("custom email templates", () => {
  it("fills variables with escaped values and honours {{#if}}", () => {
    const out = fillTemplate("Hi {{name}}{{#if deadline}} by {{deadline}}{{/if}}.{{#if gone}} hidden{{/if}}", { name: "<b>Ava</b>", deadline: "1 May", gone: "" });
    expect(out).toBe("Hi &lt;b&gt;Ava&lt;/b&gt; by 1 May.");
  });

  it("flags unknown variables, scripts, missing links and unclosed blocks", () => {
    const bad = validateTemplate("invitation", "", `<script>x</script><a href="{{lnk}}">Go</a>{{#if deadline}}`);
    expect(bad.join(" ")).toMatch(/script/i);
    expect(bad.join(" ")).toMatch(/\{\{lnk\}\}/);
    expect(bad.join(" ")).toMatch(/matching/);
    expect(bad.join(" ")).toMatch(/must include/);
  });

  it("every built-in design converts to a template that passes validation and renders", () => {
    for (const spec of TEMPLATE_SPECS) {
      const source = defaultTemplateSource(spec.kind);
      expect(source, spec.kind).toBeTruthy();
      expect(validateTemplate(spec.kind, spec.defaultSubject, source!), spec.kind).toEqual([]);
    }
  });

  it("sends the custom design with real values and a plain-text copy", () => {
    const source = defaultTemplateSource("invitation")!;
    const mail = renderCustomEmail(
      { kind: "invitation", subject: "orig", baseUrl: "https://example.test", company: { name: "TranTech", email: "h@example.test", phone: "07" }, link: "https://example.test/r#k=abc", params: { businessName: "Kestrel", campaignName: "Christmas", contactName: "Ava", deadline: "10 December" } },
      { subject: "Hello {{contactName}}", html: source },
    )!;
    expect(mail.subject).toBe("Hello Ava");
    expect(mail.html).toContain('href="https://example.test/r#k=abc&amp;a=normal"');
    expect(mail.html).not.toContain("{{");
    expect(mail.text).toContain("https://example.test/r#k=abc&a=change");
  });

  it("refuses to send a link email with no link, and a code email with a bad code", () => {
    const base = { subject: "s", baseUrl: "https://e.test", company: { name: "T", email: "e", phone: "p" } };
    expect(renderCustomEmail({ ...base, kind: "invitation", params: {}, link: null }, { subject: "", html: "<a href=\"{{link}}\">x</a>" })).toBeNull();
    expect(renderCustomEmail({ ...base, kind: "verification_code", params: { code: "12" } }, { subject: "", html: "{{code}}" })).toBeNull();
  });

  it("derives readable text and variables", () => {
    expect(htmlToText('<p>Hi</p><a href="https://x.test/a?b=1&amp;c=2">Open</a>')).toContain("Open (https://x.test/a?b=1&c=2)");
    expect(buildVariables({ params: {}, baseUrl: "https://e.test", company: { name: "T", email: "e", phone: "p" }, link: "L" }).linkChange).toBe("L&a=change");
  });
});
