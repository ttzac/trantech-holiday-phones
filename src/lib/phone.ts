/**
 * Australian phone number handling for call-forwarding destinations.
 * Forwarding can incur charges or enable fraud, so every destination is classified and anything
 * unusual is flagged for staff to confirm with the client through a known contact method.
 */

export type ForwardRisk = "standard" | "review" | "blocked";

export type PhoneCheck =
  | { ok: true; e164: string; display: string; kind: string; risk: ForwardRisk; reason: string | null }
  | { ok: false; error: string };

export function checkForwardingNumber(input: string): PhoneCheck {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Enter the number calls should go to." };
  if (!/^[+\d\s()-]+$/.test(raw)) return { ok: false, error: "Use digits only, for example 0412 345 678." };
  let digits = raw.replace(/[^\d+]/g, "");

  if (digits.startsWith("+")) {
    if (!digits.startsWith("+61")) {
      return digits.length >= 8 && digits.length <= 16
        ? { ok: true, e164: digits, display: digits, kind: "International", risk: "review", reason: "International destination" }
        : { ok: false, error: "That international number doesn't look complete." };
    }
    digits = "0" + digits.slice(3);
  } else if (digits.startsWith("0011")) {
    return { ok: true, e164: "+" + digits.slice(4), display: raw, kind: "International", risk: "review", reason: "International destination" };
  } else if (digits.startsWith("61") && digits.length === 11) {
    digits = "0" + digits.slice(2);
  }

  if (/^19\d+$/.test(digits)) {
    return { ok: false, error: "Premium-rate (19xx) numbers can't be used for call forwarding." };
  }
  if (/^1[38]00\d{6}$/.test(digits)) {
    return { ok: true, e164: digits, display: `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`, kind: digits.startsWith("18") ? "Freecall 1800" : "Local rate 1300", risk: "standard", reason: null };
  }
  if (/^13\d{4}$/.test(digits)) {
    return { ok: true, e164: digits, display: `${digits.slice(0, 2)} ${digits.slice(2)}`, kind: "13 number", risk: "standard", reason: null };
  }
  if (/^0\d{9}$/.test(digits)) {
    const e164 = "+61" + digits.slice(1);
    if (digits.startsWith("04")) {
      return { ok: true, e164, display: `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`, kind: "Mobile", risk: "standard", reason: null };
    }
    if (/^0[2378]/.test(digits)) {
      return { ok: true, e164, display: `(${digits.slice(0, 2)}) ${digits.slice(2, 6)} ${digits.slice(6)}`, kind: "Landline", risk: "standard", reason: null };
    }
    if (digits.startsWith("05")) {
      return { ok: true, e164, display: digits, kind: "Personal number (05)", risk: "review", reason: "Uncommon number range" };
    }
    if (digits.startsWith("014")) {
      return { ok: true, e164, display: digits, kind: "Satellite", risk: "review", reason: "Satellite number — call charges may be high" };
    }
    return { ok: false, error: "That number range isn't supported. Check the number and try again." };
  }
  return { ok: false, error: "Enter a full Australian number, for example 0412 345 678 or 07 3123 4567." };
}
