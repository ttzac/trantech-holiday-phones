import "server-only";

/**
 * Branded transactional email templates. Short, plain and table-based for email clients.
 * Every dynamic value is HTML-escaped. Links are passed in at send time (never stored).
 */

export type EmailContent = { subject: string; html: string; text: string };

export function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

type Layout = {
  baseUrl: string;
  preheader: string;
  heading: string;
  paragraphs: string[]; // already-escaped HTML fragments
  button?: { label: string; href: string };
  footnote?: string; // escaped HTML
  company: { name: string; email: string; phone: string };
};

export function layout(l: Layout): string {
  const logo = `${l.baseUrl}/brand/trantech-logo.png`;
  return `<!doctype html>
<html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(l.heading)}</title></head>
<body style="margin:0;padding:0;background:#f5f6f9;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0c0e29;">
<span style="display:none!important;opacity:0;color:transparent;height:0;width:0;overflow:hidden;">${esc(l.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f6f9;">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
<tr><td style="padding:0 4px 20px;"><img src="${logo}" width="132" height="52" alt="TranTech Computers" style="display:block;border:0;"></td></tr>
<tr><td style="background:#ffffff;border:1px solid #e3e5ec;border-radius:14px;padding:32px 28px;">
<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;font-weight:600;color:#0c0e29;">${esc(l.heading)}</h1>
${l.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#2c3054;">${p}</p>`).join("\n")}
${
  l.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 6px;"><tr><td style="border-radius:8px;background:#171b60;">
<a href="${esc(l.button.href)}" style="display:inline-block;padding:13px 22px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">${esc(l.button.label)}</a></td></tr></table>`
    : ""
}
${l.footnote ? `<p style="margin:18px 0 0;font-size:13px;line-height:1.55;color:#5a5f83;">${l.footnote}</p>` : ""}
</td></tr>
<tr><td style="padding:18px 4px 0;font-size:12px;line-height:1.6;color:#868baa;">
${esc(l.company.name)}${l.company.phone ? ` · ${esc(l.company.phone)}` : ""} · <a href="mailto:${esc(l.company.email)}" style="color:#5a5f83;">${esc(l.company.email)}</a>
</td></tr>
</table></td></tr></table></body></html>`;
}

function strip(html: string) {
  return html
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

export function toText(l: Layout): string {
  return [l.heading, "", ...l.paragraphs.map(strip), l.button ? `${l.button.label}: ${l.button.href}` : "", l.footnote ? strip(l.footnote) : "", "", `${l.company.name} · ${l.company.email}`]
    .filter((x, i, a) => !(x === "" && a[i - 1] === ""))
    .join("\n");
}

export type RenderInput = {
  kind: string;
  subject: string;
  params: Record<string, unknown>;
  baseUrl: string;
  company: { name: string; email: string; phone: string };
  link?: string | null;
};

export function renderEmail(input: RenderInput): EmailContent | null {
  const p = input.params;
  const common = { baseUrl: input.baseUrl, company: input.company };
  let l: Layout;
  switch (input.kind) {
    case "invitation":
    case "reminder": {
      if (!input.link) return null;
      const deadline = p.deadline ? ` Please reply by <strong>${esc(p.deadline)}</strong>.` : "";
      l = {
        ...common,
        preheader: `Tell us how ${p.businessName}'s phones should work over ${p.campaignName}.`,
        heading: input.kind === "reminder" ? `A reminder about ${String(p.campaignName)}` : String(p.campaignName),
        paragraphs: [
          `Hi ${esc(p.contactName || "there")},`,
          p.introMessage
            ? esc(p.introMessage)
            : `Let us know how the phones for <strong>${esc(p.businessName)}</strong> should work over ${esc(p.campaignName)}: when you're closed, what callers should hear, and where calls should go.`,
          `It takes about a minute.${deadline}`,
        ],
        button: { label: "Set your holiday arrangements", href: input.link },
        footnote: `This link is personal to ${esc(p.businessName)}, so please don't forward it. No password is needed. TranTech reviews every request before changing your phone system.`,
      };
      break;
    }
    case "verification_code": {
      const code = String(p.code ?? "");
      if (!/^\d{6}$/.test(code)) return null;
      l = {
        ...common,
        preheader: `Your verification code is ${code}. It expires in ${p.minutes} minutes.`,
        heading: "Your verification code",
        paragraphs: [
          `Enter this code to open the holiday phone arrangements for <strong>${esc(p.businessName)}</strong>:`,
          `<span style="display:inline-block;font-size:32px;font-weight:700;letter-spacing:8px;color:#171b60;font-family:'SF Mono',Menlo,Consolas,monospace;">${code}</span>`,
          `It expires in ${esc(p.minutes)} minutes and works once.`,
        ],
        footnote: "If you didn't ask for this, you can ignore this email. Nobody can open your arrangements without the code. Never share it with anyone, including TranTech staff.",
      };
      break;
    }
    case "clarification_request": {
      if (!input.link) return null;
      l = {
        ...common,
        preheader: `We need a little more detail on request ${p.reference}.`,
        heading: `We need a little more detail`,
        paragraphs: [`Hi ${esc(p.contactName || "there")},`, `Thanks for your request <strong>${esc(p.reference)}</strong>. Before we set it up:`, `<em>${esc(p.message)}</em>`, `You can update your request using the same link as before.`],
        button: { label: "Update your request", href: input.link },
      };
      break;
    }
    case "submission_confirmation":
    case "amendment_confirmation":
      l = {
        ...common,
        preheader: `Reference ${p.reference}. We'll review it and let you know when it's set up.`,
        heading: input.kind === "submission_confirmation" ? "We've received your request" : "We've received your changes",
        paragraphs: [
          `Thanks — your holiday phone arrangements for <strong>${esc(p.businessName)}</strong> are with our team.`,
          `Your reference is <strong>${esc(p.reference)}</strong>.`,
          `We haven't changed your phone system yet. A TranTech technician will review the request, set it up, and email you once it's been checked.`,
        ],
      };
      break;
    case "completion_confirmation":
      l = {
        ...common,
        preheader: `Your holiday phone arrangements (${p.reference}) are set up.`,
        heading: "Your holiday phone arrangements are set up",
        paragraphs: [
          `Our technician has set up and checked the holiday arrangements for <strong>${esc(p.businessName)}</strong> (reference ${esc(p.reference)}).`,
          p.summary ? esc(p.summary).replace(/\n/g, "<br>") : "",
          `If anything changes, use your original link before the closure starts, or contact us.`,
        ].filter(Boolean),
      };
      break;
    case "staff_new_request":
      l = {
        ...common,
        preheader: `${p.businessName} — ${p.reference}`,
        heading: `${p.needsReverification ? "Amended request needs re-verification" : "New request to review"}: ${String(p.businessName)}`,
        paragraphs: [
          `${esc(p.businessName)} ${Number(p.revisionNumber) > 1 ? `submitted revision ${esc(p.revisionNumber)} of` : "submitted"} <strong>${esc(p.reference)}</strong> for ${esc(p.campaignName)}.`,
          Array.isArray(p.riskFlags) && p.riskFlags.length ? `<strong>Includes call forwarding</strong> — confirm the destination with the client on a known contact number before enabling it.` : "",
        ].filter(Boolean),
        button: { label: "Open request", href: `${input.baseUrl}/app/requests/${esc(p.requestId)}` },
      };
      break;
    case "configuration_reminder":
      l = {
        ...common,
        preheader: `${p.count} request(s) close soon and aren't configured.`,
        heading: `${String(p.count)} request${Number(p.count) === 1 ? "" : "s"} close soon and aren't configured`,
        paragraphs: [esc(p.list).replace(/\n/g, "<br>")],
        button: { label: "Open ready-to-configure work", href: `${input.baseUrl}/app/requests?view=upcoming` },
      };
      break;
    case "restoration_reminder":
      l = {
        ...common,
        preheader: `Return to normal operation for ${p.businessName}.`,
        heading: `Restore normal phone operation: ${String(p.businessName)}`,
        paragraphs: [`The closure for <strong>${esc(p.businessName)}</strong> (${esc(p.reference)}) ends ${esc(p.due)}. Normal operation needs to be restored manually.`],
        button: { label: "Open request", href: `${input.baseUrl}/app/requests/${esc(p.requestId)}` },
      };
      break;
    case "daily_summary":
      l = {
        ...common,
        preheader: `Today: ${p.headline}`,
        heading: "Phone Planner — today",
        paragraphs: (Array.isArray(p.lines) ? p.lines : []).map((x) => esc(x)),
        button: { label: "Open Phone Planner", href: `${input.baseUrl}/app` },
      };
      break;
    case "support_ticket": {
      const type = String(p.ticketType ?? "");
      const pre = (text: unknown) => `<span style="font-family:'SF Mono',Menlo,Consolas,monospace;font-size:13px;">${esc(text).replace(/\n/g, "<br>")}</span>`;
      const statusLine = `Current status in Phone Planner: <strong>${esc(p.statusLabel)}</strong>${p.assignedName ? ` · assigned to ${esc(p.assignedName)}` : " · not assigned"}`;
      const warning = p.notConfigured && type !== "restore" ? `<strong>Not configured yet.</strong> This request hasn't been marked configured in Phone Planner.` : "";
      const lines = (v: unknown) => (Array.isArray(v) ? v.map((x) => `• ${esc(x)}`).join("<br>") : "");
      if (type === "new" || type === "amended") {
        l = {
          ...common,
          preheader: `${p.businessName} — ${p.reference}`,
          heading: type === "new" ? `Set up holiday phones: ${String(p.businessName)}` : `Holiday phones CHANGED: ${String(p.businessName)}`,
          paragraphs: [
            type === "new"
              ? `${esc(p.businessName)} submitted <strong>${esc(p.reference)}</strong> for ${esc(p.campaignName)}. Review it and set it up in Maxo.`
              : `${esc(p.businessName)} changed <strong>${esc(p.reference)}</strong> (revision ${esc(p.revisionNumber)}). The details below replace anything sent before.`,
            Array.isArray(p.obsolete) && p.obsolete.length ? `<strong>These earlier tickets no longer apply — close them:</strong><br>${lines(p.obsolete)}` : "",
            Array.isArray(p.schedule) && p.schedule.length ? `Reminder tickets will follow:<br>${lines(p.schedule)}` : "",
            statusLine,
            pre(p.brief),
          ].filter(Boolean),
          button: { label: "Open request in Phone Planner", href: `${input.baseUrl}/app/requests/${esc(p.requestId)}` },
          footnote: "Raised automatically by TranTech Phone Planner. Tick the checklist in Phone Planner as you go; this ticket doesn't update it.",
        };
      } else if (type === "activate" || type === "switch" || type === "restore") {
        const hours = Number(p.hoursLeft);
        l = {
          ...common,
          preheader: `${p.action} by ${p.due}`,
          heading: `${String(p.action)} by ${String(p.due)}`,
          paragraphs: [
            `<strong>${esc(p.action)}</strong> by <strong>${esc(p.due)}</strong>${Number.isFinite(hours) ? ` (about ${hours} hour${hours === 1 ? "" : "s"} from when this ticket was raised)` : ""}.`,
            esc(p.detail),
            warning,
            type === "restore" ? "If Maxo was scheduled to switch back on its own, check that it did and place a test call." : "If Maxo is already scheduled to make this change, confirm the schedule and place a test call once it's live.",
            statusLine,
            pre(p.brief),
          ].filter(Boolean),
          button: { label: "Open request in Phone Planner", href: `${input.baseUrl}/app/requests/${esc(p.requestId)}` },
          footnote: `Request ${esc(p.reference)} · ${esc(p.campaignName)}. Raised automatically by TranTech Phone Planner.`,
        };
      } else return null;
      break;
    }
    default:
      return null;
  }
  return { subject: input.subject, html: layout(l), text: toText(l) };
}
