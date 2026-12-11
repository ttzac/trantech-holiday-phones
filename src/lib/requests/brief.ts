import { checkForwardingNumber } from "../phone";
import { describePeriod } from "../portal/presets";
import { CALL_OPTION_LABELS, draftNeedsRequestGreeting, needsGreeting, type Draft } from "../portal/schema";
import { timezoneLabel } from "../time";

export type BriefInput = {
  businessName: string;
  campaignName: string;
  reference: string;
  clientMaxo: string | null;
  timezone: string;
  revisionNumber: number | null | undefined;
  greetingText: string | null | undefined;
  draft: Draft;
  locations: { id: string; name: string }[];
  phoneSystems: { id: string; name: string; maxoReference: string | null }[];
};

/** Plain-text configuration brief for pasting into Maxo notes or a ticket. */
export function buildBrief(r: BriefInput): string {
  const d = r.draft;
  const lines = [`${r.businessName} — ${r.campaignName} (${r.reference}, revision ${r.revisionNumber ?? "?"})`];
  if (r.clientMaxo) lines.push(`Maxo account: ${r.clientMaxo}`);
  if (d.operation === "normal") {
    lines.push("Operating as normal. No phone changes requested.");
    return lines.join("\n");
  }
  const system = (p: BriefInput["phoneSystems"][number]) => `${p.name}${p.maxoReference ? ` (${p.maxoReference})` : ""}`;
  const scope =
    d.scope.mode === "selected"
      ? [...r.locations.filter((l) => d.scope.locationIds.includes(l.id)).map((l) => l.name), ...r.phoneSystems.filter((p) => d.scope.phoneSystemIds.includes(p.id)).map(system)].join(", ")
      : "All phone systems" + (r.phoneSystems.length ? `: ${r.phoneSystems.map(system).join(", ")}` : "");
  lines.push(`Applies to: ${scope}`);
  lines.push(`Schedule (${timezoneLabel(r.timezone)} time):`);
  for (const p of d.periods) {
    lines.push(`  - ${p.label ? p.label + ": " : ""}${describePeriod(p, r.timezone)}`);
    if (p.calls) {
      lines.push("    Calls: " + CALL_OPTION_LABELS[p.calls.option]);
      if (p.calls.option === "forward") {
        const f = checkForwardingNumber(p.calls.forwardNumber);
        lines.push("    Forward to: " + (f.ok ? f.e164 : p.calls.forwardNumber) + " (verify with client on a known number before enabling)");
      }
      if (p.calls.instructions.trim()) lines.push("    Instructions: " + p.calls.instructions.trim());
      if (p.calls.greetingText !== undefined && needsGreeting(p.calls.option) && p.calls.greetingText.trim()) lines.push("    Greeting for this period:\n    \"" + p.calls.greetingText.trim().replace(/\n/g, "\n    ") + "\"");
    }
  }
  if (d.customHours.trim()) lines.push(`Hours notes: ${d.customHours.trim()}`);
  const usesDefault = d.periods.length === 0 || d.periods.some((p) => !p.calls);
  if (usesDefault) lines.push(`Default call handling: ${d.callOption ? CALL_OPTION_LABELS[d.callOption] : "Not specified"}`);
  if (usesDefault && d.callOption === "forward") {
    const f = checkForwardingNumber(d.forwardNumber);
    lines.push(`Forward to: ${f.ok ? `${f.e164} (${f.kind})` : d.forwardNumber} — VERIFY WITH CLIENT ON A KNOWN NUMBER BEFORE ENABLING`);
  }
  if (usesDefault && d.callInstructions.trim()) lines.push(`Instructions: ${d.callInstructions.trim()}`);
  if (!draftNeedsRequestGreeting(d)) {
    // Every period that needs a greeting has its own, listed above.
  } else if (d.greetingMode === "assist") lines.push("Greeting: client asked TranTech to write it.");
  else if (d.greetingMode === "audio" && d.greetingAudio) lines.push("Greeting: client supplied an audio recording. Play or download it from the request page.");
  else if (r.greetingText) lines.push(`Greeting:\n"${r.greetingText}"`);
  if (d.notes.trim()) lines.push(`Client notes: ${d.notes.trim()}`);
  lines.push(`Contact: ${d.contactName} ${d.contactEmail}${d.contactPhone ? " " + d.contactPhone : ""}`);
  return lines.join("\n");
}
