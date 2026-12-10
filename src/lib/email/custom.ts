/**
 * Custom email templates: the catalog of emails that can be customised, the {{variables}} each one
 * offers, and the small pure engine that fills them in. No server-only code here, so the settings
 * editor can run the very same function for its live preview that the sender runs for real emails.
 *
 * Syntax: {{name}} inserts an HTML-escaped value. {{#if name}}…{{/if}} keeps its content only when
 * the value is not empty. Nothing else is interpreted, so a template can never run code.
 */

export type TemplateVariable = { key: string; label: string; sample: string };

export type CustomizableKind = (typeof CUSTOMIZABLE_KINDS)[number];
export const CUSTOMIZABLE_KINDS = [
  "invitation",
  "reminder",
  "holiday_notice",
  "verification_code",
  "clarification_request",
  "submission_confirmation",
  "amendment_confirmation",
  "completion_confirmation",
] as const;

const COMMON: TemplateVariable[] = [
  { key: "companyName", label: "Your company name (Settings → General)", sample: "TranTech Computers" },
  { key: "companyEmail", label: "Support email address", sample: "help@trantech.com.au" },
  { key: "companyPhone", label: "Support phone number", sample: "07 3000 0000" },
  { key: "logoUrl", label: "Web address of the TranTech logo image", sample: "/brand/trantech-logo.png" },
  { key: "baseUrl", label: "Web address of this app", sample: "" },
];

const PERSON: TemplateVariable[] = [
  { key: "contactName", label: "Client contact's first name (or “there”)", sample: "Ava" },
  { key: "businessName", label: "Client business name", sample: "Kestrel Plumbing" },
];

const PERSONAL_LINK: TemplateVariable[] = [
  { key: "link", label: "The client's personal link", sample: "#" },
  { key: "linkExpires", label: "Date the link stops working", sample: "28 February 2027" },
];

const ANSWER_LINKS: TemplateVariable[] = [
  { key: "linkNormal", label: "Link that answers “open as normal”", sample: "#" },
  { key: "linkChange", label: "Link that answers “I need to change something”", sample: "#" },
];

const CAMPAIGN: TemplateVariable[] = [
  { key: "campaignName", label: "Campaign name", sample: "Christmas and New Year 2026" },
  { key: "deadline", label: "Reply-by date (may be empty)", sample: "18 December" },
];

export type TemplateSpec = {
  kind: CustomizableKind;
  label: string;
  description: string;
  /** Who gets it and when, in plain words. */
  when: string;
  defaultSubject: string;
  variables: TemplateVariable[];
  /** At least one of these must appear, or the email would be useless (e.g. no link to click). */
  requiresOneOf: string[];
};

export const TEMPLATE_SPECS: TemplateSpec[] = [
  {
    kind: "invitation",
    label: "Invitation",
    description: "The first email to a client in a campaign.",
    when: "When staff send a campaign's invitations.",
    defaultSubject: "Do your phones need to change for {{campaignName}}?",
    variables: [...COMMON, ...PERSON, ...CAMPAIGN, { key: "introMessage", label: "Custom intro written for the campaign (may be empty)", sample: "" }, ...PERSONAL_LINK, ...ANSWER_LINKS],
    requiresOneOf: ["link", "linkNormal", "linkChange"],
  },
  {
    kind: "reminder",
    label: "Reminder",
    description: "A nudge to clients who haven't answered yet.",
    when: "Automatically, on the reminder schedule, until they answer.",
    defaultSubject: "Reminder: do your phones need to change for {{campaignName}}?",
    variables: [...COMMON, ...PERSON, ...CAMPAIGN, { key: "introMessage", label: "Custom intro written for the campaign (may be empty)", sample: "" }, ...PERSONAL_LINK, ...ANSWER_LINKS],
    requiresOneOf: ["link", "linkNormal", "linkChange"],
  },
  {
    kind: "holiday_notice",
    label: "Holiday heads-up",
    description: "Tells clients a holiday is coming and asks for their dates.",
    when: "Automatically, a set number of days before a holiday period.",
    defaultSubject: "{{holidayPhrase}} is coming up: set your phone dates",
    variables: [
      ...COMMON,
      ...PERSON,
      ...CAMPAIGN,
      { key: "holidayPhrase", label: "Holiday in everyday words, e.g. “Christmas”", sample: "Christmas" },
      { key: "periodStart", label: "First day of the holiday period", sample: "Friday 25 December" },
      { key: "daysAway", label: "Days until it starts", sample: "21" },
      ...PERSONAL_LINK,
      ...ANSWER_LINKS,
    ],
    requiresOneOf: ["link", "linkNormal", "linkChange"],
  },
  {
    kind: "verification_code",
    label: "Verification code",
    description: "The six-digit code that lets a client open their link on a new device.",
    when: "When a client asks to verify it's them in the portal.",
    defaultSubject: "Your TranTech verification code",
    variables: [...COMMON, ...PERSON.slice(1), { key: "code", label: "The six-digit code", sample: "482913" }, { key: "minutes", label: "Minutes until the code expires", sample: "10" }],
    requiresOneOf: ["code"],
  },
  {
    kind: "clarification_request",
    label: "Question from a technician",
    description: "Asks a client for more detail about their request.",
    when: "When a technician asks for clarification on a request.",
    defaultSubject: "A question about your phone request {{reference}}",
    variables: [
      ...COMMON,
      ...PERSON.slice(0, 1),
      { key: "reference", label: "Request reference", sample: "TT-1042" },
      { key: "message", label: "The technician's question", sample: "Should calls forward to your mobile, or go to voicemail?" },
      ...PERSONAL_LINK,
    ],
    requiresOneOf: ["link"],
  },
  {
    kind: "submission_confirmation",
    label: "Request received",
    description: "Confirms a client's first submission.",
    when: "Right after a client submits their request.",
    defaultSubject: "We've received your request {{reference}}",
    variables: [
      ...COMMON,
      ...PERSON,
      { key: "campaignName", label: "Campaign name", sample: "Christmas and New Year 2026" },
      { key: "reference", label: "Request reference", sample: "TT-1042" },
      { key: "link", label: "The client's personal link (empty if it no longer works)", sample: "#" },
      { key: "linkExpires", label: "Date the link stops working", sample: "28 February 2027" },
    ],
    requiresOneOf: [],
  },
  {
    kind: "amendment_confirmation",
    label: "Changes received",
    description: "Confirms a client's updated request.",
    when: "Right after a client sends changes to an existing request.",
    defaultSubject: "We've received your changes to {{reference}}",
    variables: [
      ...COMMON,
      ...PERSON,
      { key: "campaignName", label: "Campaign name", sample: "Christmas and New Year 2026" },
      { key: "reference", label: "Request reference", sample: "TT-1042" },
      { key: "revisionNumber", label: "Version number of the request", sample: "2" },
      { key: "link", label: "The client's personal link (empty if it no longer works)", sample: "#" },
      { key: "linkExpires", label: "Date the link stops working", sample: "28 February 2027" },
    ],
    requiresOneOf: [],
  },
  {
    kind: "completion_confirmation",
    label: "Set up and checked",
    description: "Tells the client their phones are configured.",
    when: "When a technician marks a request completed.",
    defaultSubject: "Set up: your holiday phone arrangements ({{reference}})",
    variables: [
      ...COMMON,
      ...PERSON,
      { key: "reference", label: "Request reference", sample: "TT-1042" },
      { key: "summary", label: "Plain-words summary of the arrangements (may be empty)", sample: "Closed Fri 25 Dec to Mon 4 Jan. Calls go to voicemail." },
      { key: "link", label: "The client's personal link (empty if it no longer works)", sample: "#" },
      { key: "linkExpires", label: "Date the link stops working", sample: "28 February 2027" },
    ],
    requiresOneOf: [],
  },
];

export function specFor(kind: string): TemplateSpec | undefined {
  return TEMPLATE_SPECS.find((s) => s.kind === kind);
}

export function isCustomizable(kind: string): kind is CustomizableKind {
  return (CUSTOMIZABLE_KINDS as readonly string[]).includes(kind);
}

export function sampleValues(spec: TemplateSpec, baseUrl: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const v of spec.variables) out[v.key] = v.sample;
  out.baseUrl = baseUrl;
  out.logoUrl = `${baseUrl}/brand/trantech-logo.png`;
  if (out.link) out.link = "#";
  if (out.linkNormal) out.linkNormal = "#";
  if (out.linkChange) out.linkChange = "#";
  return out;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const IF_BLOCK = /\{\{#if\s+([a-zA-Z][a-zA-Z0-9]*)\s*\}\}([\s\S]*?)\{\{\/if\}\}/g;
const VARIABLE = /\{\{\s*([a-zA-Z][a-zA-Z0-9]*)\s*\}\}/g;

/** Fills a template. Unknown variables render as nothing; every value is HTML-escaped. */
export function fillTemplate(template: string, values: Record<string, string>): string {
  let out = template;
  // Resolve {{#if}} blocks first (innermost-first by repeating, so simple nesting works).
  for (let i = 0; i < 5 && IF_BLOCK.test(out); i++) {
    IF_BLOCK.lastIndex = 0;
    out = out.replace(IF_BLOCK, (_m, key: string, body: string) => (values[key]?.trim() ? body : ""));
  }
  IF_BLOCK.lastIndex = 0;
  return out.replace(VARIABLE, (_m, key: string) => escapeHtml(values[key] ?? "").replace(/\r?\n/g, "<br>"));
}

/** A readable plain-text version for email clients that don't show HTML. */
export function htmlToText(html: string): string {
  return html
    .replace(/<head[\s\S]*?<\/head>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<a\s[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
      const text = label.replace(/<[^>]+>/g, "").trim();
      const url = href.replace(/&amp;/g, "&");
      return text && url && !url.startsWith("#") && !url.startsWith("mailto:") ? `${text} (${url})` : text;
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type TemplateProblem = string;

/**
 * Checks a template before it is saved. Returns a list of plain-English problems (empty = fine).
 * The aim is to catch what an AI rewrite commonly gets wrong: renamed variables, dropped links,
 * scripts, and unclosed {{#if}} blocks.
 */
export function validateTemplate(kind: string, subject: string, html: string): TemplateProblem[] {
  const spec = specFor(kind);
  if (!spec) return ["That email can't be customised."];
  const problems: string[] = [];
  if (!html.trim()) return ["The template is empty."];
  if (html.length > 200_000) problems.push("The template is too large (limit 200,000 characters).");
  if (/<\s*(script|iframe|object|embed|form|link|base)\b/i.test(html)) problems.push("Remove <script>, <iframe>, <object>, <embed>, <form>, <link> and <base> tags. Email clients block them and they aren't allowed here.");
  if (/\son[a-z]+\s*=/i.test(html)) problems.push("Remove inline event handlers such as onclick=. They aren't allowed.");
  if (/(href|src)\s*=\s*["']?\s*(javascript|data|vbscript):/i.test(html)) problems.push("Links and images can't use javascript:, data: or vbscript: addresses.");

  const known = new Set(spec.variables.map((v) => v.key));
  const used = new Set<string>();
  for (const text of [html, subject]) {
    for (const m of text.matchAll(/\{\{\s*(?:#if\s+)?([a-zA-Z][a-zA-Z0-9]*)\s*\}\}/g)) used.add(m[1]!);
  }
  const unknown = [...used].filter((k) => !known.has(k));
  if (unknown.length) problems.push(`Unknown variable${unknown.length === 1 ? "" : "s"}: ${unknown.map((k) => `{{${k}}}`).join(", ")}. Check the spelling against the variable list.`);

  const opens = (html.match(/\{\{#if\s+[a-zA-Z][a-zA-Z0-9]*\s*\}\}/g) ?? []).length;
  const closes = (html.match(/\{\{\/if\}\}/g) ?? []).length;
  if (opens !== closes) problems.push("Every {{#if …}} needs a matching {{/if}}.");
  const leftover = `${html}\n${subject}`.replace(/\{\{\s*(?:#if\s+)?[a-zA-Z][a-zA-Z0-9]*\s*\}\}/g, "").replace(/\{\{\/if\}\}/g, "");
  if (/\{\{|\}\}/.test(leftover)) problems.push("There's a broken {{ }} placeholder. Each one must look exactly like {{name}}.");

  if (spec.requiresOneOf.length && !spec.requiresOneOf.some((k) => html.includes(`{{${k}}}`))) {
    problems.push(`This email must include ${spec.requiresOneOf.map((k) => `{{${k}}}`).join(" or ")}, otherwise the reader has nothing to ${spec.kind === "verification_code" ? "enter" : "click"}.`);
  }
  if (subject.length > 300) problems.push("The subject is too long.");
  return problems;
}

export type VarsInput = {
  params: Record<string, unknown>;
  baseUrl: string;
  company: { name: string; email: string; phone: string };
  link?: string | null;
  linkExpires?: string | null;
};

/** Builds the {{variable}} values for a real send. */
export function buildVariables(input: VarsInput): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.params)) {
    if (typeof v === "string" || typeof v === "number") out[k] = String(v);
  }
  out.contactName = String(input.params.contactName || "there");
  out.companyName = input.company.name;
  out.companyEmail = input.company.email;
  out.companyPhone = input.company.phone;
  out.baseUrl = input.baseUrl;
  out.logoUrl = `${input.baseUrl}/brand/trantech-logo.png`;
  out.link = input.link ?? "";
  out.linkNormal = input.link ? `${input.link}&a=normal` : "";
  out.linkChange = input.link ? `${input.link}&a=change` : "";
  out.linkExpires = input.linkExpires ?? "";
  return out;
}
