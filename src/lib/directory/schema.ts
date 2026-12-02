import { z } from "zod";

/** Shape of the decrypted export file written by tools/autotask-export/export.mjs (format version 1). */
const text = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((v) => (v == null ? null : v.trim() || null));

export const directoryContactSchema = z.object({
  id: z.number().int().positive(),
  firstName: text(100),
  lastName: text(100),
  email: text(320),
  phone: text(60),
  mobile: text(60),
  title: text(120),
  primary: z.boolean(),
  active: z.boolean(),
});

export const directoryCompanySchema = z.object({
  id: z.number().int().positive(),
  name: z.string().trim().min(1).max(200),
  number: text(60),
  type: text(60),
  active: z.boolean(),
  phone: text(60),
  address1: text(200),
  address2: text(200),
  city: text(100),
  state: text(60),
  postcode: text(20),
  website: text(300),
  contacts: z.array(directoryContactSchema).max(5000),
});

export const directoryFileSchema = z.object({
  format: z.literal("trantech-directory"),
  version: z.literal(1),
  source: z.literal("autotask"),
  exportedAt: z.iso.datetime({ offset: true }),
  companies: z.array(directoryCompanySchema).max(50000),
});

export type DirectoryContact = z.infer<typeof directoryContactSchema>;
export type DirectoryCompany = z.infer<typeof directoryCompanySchema>;
export type DirectoryFile = z.infer<typeof directoryFileSchema>;

/** What the "Add client" search decrypts for every row. Kept small on purpose. */
export type DirectorySummary = { name: string; number: string | null; type: string | null; city: string | null; state: string | null; active: boolean; contacts: number };

export function summarise(c: DirectoryCompany): DirectorySummary {
  return { name: c.name, number: c.number, type: c.type, city: c.city, state: c.state, active: c.active, contacts: c.contacts.length };
}

const STATE_NAMES: Record<string, string> = {
  QLD: "QLD", QUEENSLAND: "QLD",
  NSW: "NSW", NEWSOUTHWALES: "NSW",
  ACT: "ACT", AUSTRALIANCAPITALTERRITORY: "ACT",
  VIC: "VIC", VICTORIA: "VIC",
  TAS: "TAS", TASMANIA: "TAS",
  SA: "SA", SOUTHAUSTRALIA: "SA",
  NT: "NT", NORTHERNTERRITORY: "NT",
  WA: "WA", WESTERNAUSTRALIA: "WA",
};

/** Australia Post postcode ranges, used only when Autotask's state field is blank or unrecognised. */
function stateFromPostcode(postcode: string | null): string | null {
  if (!postcode || !/^\d{4}$/.test(postcode.trim())) return null;
  const p = Number(postcode.trim());
  if ((p >= 200 && p <= 299) || (p >= 2600 && p <= 2618) || (p >= 2900 && p <= 2920)) return "ACT";
  if (p >= 800 && p <= 999) return "NT";
  if (p >= 1000 && p <= 2999) return "NSW";
  if ((p >= 3000 && p <= 3999) || (p >= 8000 && p <= 8999)) return "VIC";
  if ((p >= 4000 && p <= 4999) || (p >= 9000 && p <= 9999)) return "QLD";
  if (p >= 5000 && p <= 5999) return "SA";
  if (p >= 6000 && p <= 6999) return "WA";
  if (p >= 7000 && p <= 7999) return "TAS";
  return null;
}

/** Best guess at the state or territory for a directory company. Staff confirm it on the form. */
export function guessJurisdiction(state: string | null, postcode: string | null): string | null {
  const key = (state ?? "").toUpperCase().replace(/[^A-Z]/g, "");
  return STATE_NAMES[key] ?? stateFromPostcode(postcode);
}

export function contactName(c: Pick<DirectoryContact, "firstName" | "lastName" | "email">): string {
  return [c.firstName, c.lastName].filter(Boolean).join(" ").trim() || c.email || "Contact";
}

export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
