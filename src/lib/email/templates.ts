import "server-only";
import { buildVariables, fillTemplate, htmlToText, isCustomizable, specFor } from "./custom";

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
  /** Small label above the heading, e.g. the campaign name. */
  eyebrow?: string;
  heading: string;
  paragraphs: string[]; // already-escaped HTML fragments
  /** Key facts in a tinted box (escaped HTML values). */
  details?: { label: string; value: string }[];
  /** A short numbered "what happens next" list (escaped HTML). */
  steps?: { title: string; items: string[] };
  button?: { label: string; href: string };
  /** Two or more equal answers, each a button with a short line under it, for when the reader must answer one way or the other. */
  choices?: { label: string; href: string; hint: string; style: "solid" | "outline" }[];
  /** A highlighted note, e.g. "you can come back and change this" (escaped HTML), with an optional button. */
  callout?: { title: string; body: string; button?: { label: string; href: string } };
  footnote?: string; // escaped HTML
  company: { name: string; email: string; phone: string };
};

const C = {
  page: "#f5f6f9",
  card: "#ffffff",
  border: "#e3e5ec",
  brand: "#171b60",
  ink: "#0c0e29",
  body: "#2c3054",
  muted: "#5a5f83",
  faint: "#868baa",
  tint: "#f3f4fa",
  callout: "#eef1fd",
  calloutEdge: "#3b47c4",
};
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function solidButton(b: { label: string; href: string }, margin = "22px 0 6px") {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:${margin};"><tr><td style="border-radius:8px;background:${C.brand};">
<a href="${esc(b.href)}" style="display:inline-block;padding:13px 24px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:8px;">${esc(b.label)}</a></td></tr></table>`;
}

export function layout(l: Layout): string {
  const logo = `${l.baseUrl}/brand/trantech-logo.png`;
  const details = l.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:6px 0 18px;background:${C.tint};border-radius:10px;">
${l.details
  .map(
    (d, i) => `<tr><td style="padding:${i === 0 ? "14px" : "8px"} 18px ${i === l.details!.length - 1 ? "14px" : "0"};font-size:13px;line-height:1.5;color:${C.muted};width:38%;vertical-align:top;">${esc(d.label)}</td>
<td style="padding:${i === 0 ? "14px" : "8px"} 18px ${i === l.details!.length - 1 ? "14px" : "0"} 0;font-size:14px;line-height:1.5;color:${C.ink};font-weight:600;vertical-align:top;">${d.value}</td></tr>`,
  )
  .join("\n")}
</table>`
    : "";
  const steps = l.steps?.items.length
    ? `<p style="margin:22px 0 10px;font-size:13px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:${C.muted};">${esc(l.steps.title)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${l.steps.items
  .map(
    (s, i) => `<tr><td width="34" style="padding:0 0 12px;vertical-align:top;"><div style="width:24px;height:24px;border-radius:12px;background:${C.brand};color:#ffffff;font-size:12px;font-weight:700;line-height:24px;text-align:center;">${i + 1}</div></td>
<td style="padding:2px 0 12px;font-size:15px;line-height:1.55;color:${C.body};vertical-align:top;">${s}</td></tr>`,
  )
  .join("\n")}
</table>`
    : "";
  const choices = (l.choices ?? [])
    .map(
      (c) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0 0;"><tr><td align="center" style="border-radius:10px;${c.style === "solid" ? `background:${C.brand};` : `background:#ffffff;border:2px solid ${C.brand};`}">
<a href="${esc(c.href)}" style="display:block;padding:15px 18px;font-size:16px;font-weight:600;color:${c.style === "solid" ? "#ffffff" : C.brand};text-decoration:none;border-radius:10px;">${esc(c.label)}</a></td></tr>
<tr><td align="center" style="padding:6px 4px 0;font-size:13px;line-height:1.5;color:${C.muted};">${esc(c.hint)}</td></tr></table>`,
    )
    .join("\n");
  const callout = l.callout
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 0;"><tr><td style="background:${C.callout};border-left:4px solid ${C.calloutEdge};border-radius:8px;padding:16px 18px;">
<p style="margin:0 0 6px;font-size:15px;font-weight:600;line-height:1.4;color:${C.ink};">${esc(l.callout.title)}</p>
<p style="margin:0;font-size:14px;line-height:1.6;color:${C.body};">${l.callout.body}</p>
${l.callout.button ? solidButton(l.callout.button, "14px 0 2px") : ""}
</td></tr></table>`
    : "";
  const contact = [esc(l.company.phone), `<a href="mailto:${esc(l.company.email)}" style="color:${C.muted};text-decoration:underline;">${esc(l.company.email)}</a>`].filter(Boolean).join(" &nbsp;·&nbsp; ");
  return `<!doctype html>
<html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>${esc(l.heading)}</title></head>
<body style="margin:0;padding:0;background:${C.page};font-family:${FONT};color:${C.ink};-webkit-text-size-adjust:100%;">
<span style="display:none!important;opacity:0;color:transparent;height:0;width:0;overflow:hidden;mso-hide:all;">${esc(l.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};">
<tr><td align="center" style="padding:32px 16px 40px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;">
<tr><td style="padding:0 4px 18px;"><img src="${logo}" width="132" height="52" alt="${esc(l.company.name)}" style="display:block;border:0;"></td></tr>
<tr><td style="background:${C.card};border:1px solid ${C.border};border-radius:14px;overflow:hidden;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="height:5px;line-height:5px;font-size:0;background:${C.brand};border-radius:14px 14px 0 0;">&nbsp;</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:30px 30px 32px;">
${l.eyebrow ? `<p style="margin:0 0 8px;font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${C.calloutEdge};">${esc(l.eyebrow)}</p>` : ""}
<h1 style="margin:0 0 18px;font-size:22px;line-height:1.3;font-weight:700;color:${C.ink};">${esc(l.heading)}</h1>
${l.paragraphs.map((p) => `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:${C.body};">${p}</p>`).join("\n")}
${details}
${steps}
${l.button ? solidButton(l.button) : ""}
${choices}
${callout}
${l.footnote ? `<p style="margin:24px 0 0;padding-top:18px;border-top:1px solid ${C.border};font-size:13px;line-height:1.6;color:${C.muted};">${l.footnote}</p>` : ""}
</td></tr></table>
</td></tr>
<tr><td align="center" style="padding:22px 12px 0;font-size:12px;line-height:1.7;color:${C.faint};">
<strong style="color:${C.muted};font-weight:600;">${esc(l.company.name)}</strong><br>${contact}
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
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

export function toText(l: Layout): string {
  return [
    l.heading,
    "",
    ...l.paragraphs.flatMap((x) => [strip(x), ""]),
    ...(l.details?.length ? ["", ...l.details.map((d) => `${d.label}: ${strip(d.value)}`)] : []),
    ...(l.steps?.items.length ? ["", `${l.steps.title}:`, ...l.steps.items.map((s, i) => `${i + 1}. ${strip(s)}`)] : []),
    l.button ? `\n${l.button.label}: ${l.button.href}` : "",
    ...(l.choices ?? []).flatMap((c) => ["", `${c.label}\n${c.hint}\n${c.href}`]),
    ...(l.callout ? ["", l.callout.title, strip(l.callout.body), l.callout.button ? `${l.callout.button.label}: ${l.callout.button.href}` : ""] : []),
    l.footnote ? `\n${strip(l.footnote)}` : "",
    "",
    "--",
    [l.company.name, l.company.phone, l.company.email].filter(Boolean).join(" · "),
  ]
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
  /** The last day the personal link works, already formatted in the client's timezone. */
  linkExpires?: string | null;
  /** Reminder and heads-up emails only: include the "open as normal" button. Off unless an administrator turns it on. */
  offerOpenAsNormal?: boolean;
};

/** The "you can come back and change this" note that goes on every client email with a personal link. */
function comeBackCallout(input: RenderInput, opts: { button?: string; lead?: string } = {}): Layout["callout"] {
  const phone = input.company.phone ? ` on <strong>${esc(input.company.phone)}</strong>` : "";
  const callUs = input.company.phone ? `call us${phone}` : "contact us";
  const until = input.linkExpires ? ` It keeps working until <strong>${esc(input.linkExpires)}</strong>.` : "";
  if (!input.link) {
    return {
      title: "Need to change something later?",
      body: `Just reply to this email or ${callUs} and we'll send you a fresh link to update your arrangements.`,
    };
  }
  return {
    title: "You can come back and change this any time",
    body:
      `${opts.lead ?? "Plans change, and that's fine."} Open the link in this email again whenever you need to: your answers are saved, and you can update your dates, how calls are handled, or your message, then send it again.${until} ` +
      `We'll check every change before it goes live. If your closure starts in the next day or two, please also ${callUs} so we don't miss it.`,
    button: opts.button ? { label: opts.button, href: input.link } : undefined,
  };
}

export function renderEmail(input: RenderInput): EmailContent | null {
  const p = input.params;
  const common = { baseUrl: input.baseUrl, company: input.company };
  let l: Layout;
  switch (input.kind) {
    case "invitation":
    case "reminder": {
      if (!input.link) return null;
      // Both answers open the same personal link. The portal reads the choice from the end of the link, which stays in the URL fragment and never reaches our servers.
      const answer = (a: "normal" | "change") => `${input.link}&a=${a}`;
      const deadline = p.deadline ? ` Please let us know by <strong>${esc(p.deadline)}</strong>.` : "";
      // Reminders only offer the "open as normal" shortcut when an administrator has switched it on.
      const offerNormal = input.kind === "invitation" || input.offerOpenAsNormal === true;
      l = {
        ...common,
        preheader: `Quick question: do ${p.businessName}'s phones need to change for ${p.campaignName}? Tap one button to answer.`,
        eyebrow: `${input.kind === "reminder" ? "Reminder · " : ""}${String(p.campaignName)}`,
        heading: `${input.kind === "reminder" ? "Reminder: do" : "Do"} your phones need to change for ${String(p.campaignName)}?`,
        paragraphs: [
          `Hi ${esc(p.contactName || "there")},`,
          p.introMessage
            ? esc(p.introMessage)
            : `We're getting ready for ${esc(p.campaignName)} and want to make sure the phones for <strong>${esc(p.businessName)}</strong> do what you need. We'd just like to know if anything needs to change, for example if you'll be closed or have different hours.`,
          offerNormal
            ? `Please tap <strong>one</strong> of the buttons below. Either way, it lets us know.${deadline}`
            : `If you need to make a change, tap the button below.${deadline}`,
        ],
        choices: [
          ...(offerNormal ? [{ label: "No changes: we're open as normal", href: answer("normal"), hint: "One tap to confirm. Your phones stay exactly as they are.", style: "solid" as const }] : []),
          { label: "Yes, I need to make a change", href: answer("change"), hint: "Tell us your dates and how calls should be handled. About a minute.", style: offerNormal ? "outline" as const : "solid" as const },
        ],
        callout: comeBackCallout(input, { lead: "Not sure yet, or plans change later? That's fine." }),
        footnote: `This link is personal to ${esc(p.businessName)}, so please don't forward it. There's no password: to keep it secure, we'll email you a short code to confirm it's you (on a new device, or when it's been a while). TranTech never changes your phone system without a request from you.`,
      };
      break;
    }
    case "review_reminder": {
      if (!input.link) return null;
      l = {
        ...common,
        preheader: "Return to Phone Planner to review and send your request.",
        heading: "Your request is still waiting to be sent",
        paragraphs: [
          "Hi " + esc(p.contactName || "there") + ",",
          "Your latest phone arrangements for request " + esc(p.reference) + " haven't been sent to TranTech. Return to Phone Planner and choose <strong>Review and send</strong> to finish.",
        ],
        button: { label: "Return to Phone Planner", href: input.link },
      };
      break;
    }
    case "holiday_notice": {
      if (!input.link) return null;
      const answer = (a: "normal" | "change") => `${input.link}&a=${a}`;
      const deadline = p.deadline ? ` Please let us know by <strong>${esc(p.deadline)}</strong>.` : "";
      const days = Number(p.daysAway);
      const soon = Number.isFinite(days) && days > 0 ? ` starting in about ${days} day${days === 1 ? "" : "s"}` : "";
      l = {
        ...common,
        preheader: `${p.holidayPhrase || p.campaignName} is coming up. Start setting your phone dates for ${p.businessName}.`,
        eyebrow: String(p.campaignName),
        heading: `${String(p.holidayPhrase || p.campaignName)} is coming up: set your phone dates`,
        paragraphs: [
          `Hi ${esc(p.contactName || "there")},`,
          `${esc(p.campaignName)} is on its way${soon} (from <strong>${esc(p.periodStart)}</strong>). Now is a good time to tell us when <strong>${esc(p.businessName)}</strong> will be closed or on different hours, and how calls should be handled.`,
          `It only takes a minute, and you can change your dates later if your plans move.${deadline}`,
        ],
        choices: [
          { label: "Set my dates", href: answer("change"), hint: "Tell us your closed dates and how calls should be handled.", style: "solid" },
          ...(input.offerOpenAsNormal === true ? [{ label: "No changes: we're open as normal", href: answer("normal"), hint: "One tap to confirm. Your phones stay exactly as they are.", style: "outline" as const }] : []),
        ],
        callout: comeBackCallout(input, { lead: "Not sure of your dates yet? That's fine." }),
        footnote: `This link is personal to ${esc(p.businessName)}, so please don't forward it. TranTech never changes your phone system without a request from you.`,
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
        eyebrow: `Request ${String(p.reference)}`,
        heading: `We need a little more detail`,
        paragraphs: [`Hi ${esc(p.contactName || "there")},`, `Thanks for your request <strong>${esc(p.reference)}</strong>. Before we set it up, our technician asked:`],
        details: [{ label: "Question", value: esc(p.message).replace(/\n/g, "<br>") }],
        button: { label: "Update your request", href: input.link },
        callout: comeBackCallout(input, { lead: "This is the same link as before, and everything you've already told us is saved." }),
      };
      break;
    }
    case "submission_confirmation":
    case "amendment_confirmation": {
      const amended = input.kind === "amendment_confirmation";
      const normal = p.operation === "normal";
      l = {
        ...common,
        preheader: normal ? `Reference ${p.reference}. Your phones stay as they are.` : `Reference ${p.reference}. We'll review it and let you know when it's set up.`,
        eyebrow: p.campaignName ? String(p.campaignName) : undefined,
        heading: amended ? "We've received your changes" : normal ? "Thanks, we've got your answer" : "We've received your request",
        paragraphs: [
          `Hi ${esc(p.contactName || "there")},`,
          normal
            ? `Thanks for letting us know that <strong>${esc(p.businessName)}</strong> is open as normal. We won't change anything on your phones.`
            : `Thanks, your ${amended ? "updated " : ""}holiday phone arrangements for <strong>${esc(p.businessName)}</strong> are with our team. Nothing on your phone system has changed yet.`,
        ],
        details: [
          { label: "Business", value: esc(p.businessName) },
          { label: "Reference", value: esc(p.reference) },
          ...(amended && p.revisionNumber ? [{ label: "Version", value: `${esc(p.revisionNumber)} (replaces what you sent before)` }] : []),
        ],
        steps: normal
          ? undefined
          : {
              title: "What happens next",
              items: [
                "A TranTech technician reviews your request and contacts you if anything is unclear.",
                "They set up your phones to match, ready for your dates.",
                "We email you once it's set up and checked.",
              ],
            },
        callout: comeBackCallout(input, { button: "View or change your request", lead: normal ? "If that changes, for example you decide to close after all, you can tell us." : undefined }),
      };
      break;
    }
    case "completion_confirmation":
      l = {
        ...common,
        preheader: `Your holiday phone arrangements (${p.reference}) are set up.`,
        eyebrow: `Request ${String(p.reference)}`,
        heading: "Your holiday phone arrangements are set up",
        paragraphs: [`Hi ${esc(p.contactName || "there")},`, `Good news: our technician has set up and checked the holiday arrangements for <strong>${esc(p.businessName)}</strong>.`],
        details: [
          { label: "Reference", value: esc(p.reference) },
          ...(p.summary ? [{ label: "Arrangements", value: esc(p.summary).replace(/\n/g, "<br>") }] : []),
        ],
        callout: comeBackCallout(input, { button: "View or change your request", lead: "Need something different?" }),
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
      if (type === "test") {
        l = {
          ...common,
          preheader: "Test ticket from Phone Planner",
          heading: "Test support ticket",
          paragraphs: [
            `This is a <strong>test</strong> support ticket from TranTech Phone Planner, sent by ${esc(p.sentBy)}. No client or request is involved and nothing needs to be actioned.`,
            "If this arrived as a ticket in your helpdesk, real tickets will arrive the same way. You can close it.",
          ],
          footnote: "Sent manually from Settings in TranTech Phone Planner.",
        };
      } else if (type === "new" || type === "amended") {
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

export type CustomTemplate = { subject: string; html: string };

/** Renders an administrator's custom template for a real send. Returns null for kinds it doesn't cover or when a required link is missing. */
export function renderCustomEmail(input: RenderInput, template: CustomTemplate): EmailContent | null {
  const spec = specFor(input.kind);
  if (!spec) return null;
  const values = buildVariables(input);
  // Same guard as the built-in emails: never send a "click here" email with nothing to click.
  if (spec.requiresOneOf.length && spec.requiresOneOf.every((k) => !values[k])) return null;
  if (input.kind === "verification_code" && !/^\d{6}$/.test(values.code ?? "")) return null;
  const html = fillTemplate(template.html, values);
  const subject = template.subject.trim() ? fillTemplate(template.subject, values).replace(/<br>/g, " ").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">") : input.subject;
  return { subject, html, text: htmlToText(html) };
}

/**
 * The built-in design of an email written as an editable template: {{variables}} in place of real
 * values. This is what the editor starts from and what "Reset to built-in" restores.
 */
export function defaultTemplateSource(kind: string): string | null {
  if (!isCustomizable(kind)) return null;
  const spec = specFor(kind)!;
  const params: Record<string, unknown> = {};
  for (const v of spec.variables) params[v.key] = `{{${v.key}}}`;
  // Values the built-in layout parses rather than just prints.
  delete params.introMessage;
  params.daysAway = "";
  if (kind === "verification_code") params.code = "000000";
  if (kind === "submission_confirmation" || kind === "amendment_confirmation") params.operation = "change";
  const mail = renderEmail({
    kind,
    subject: "",
    params,
    baseUrl: "{{baseUrl}}",
    company: { name: "{{companyName}}", email: "{{companyEmail}}", phone: "{{companyPhone}}" },
    link: "{{link}}",
    linkExpires: "{{linkExpires}}",
  });
  if (!mail) return null;
  return mail.html
    .replace("{{baseUrl}}/brand/trantech-logo.png", "{{logoUrl}}")
    .replaceAll("{{link}}&amp;a=normal", "{{linkNormal}}")
    .replaceAll("{{link}}&amp;a=change", "{{linkChange}}")
    .replace("000000", "{{code}}")
    .replace(" Please let us know by <strong>{{deadline}}</strong>.", "{{#if deadline}} Please let us know by <strong>{{deadline}}</strong>.{{/if}}")
    .replace(" It keeps working until <strong>{{linkExpires}}</strong>.", "{{#if linkExpires}} It keeps working until <strong>{{linkExpires}}</strong>.{{/if}}");
}
