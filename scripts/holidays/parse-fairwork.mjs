// Parses saved Fair Work Ombudsman "<year> public holidays" pages into structured JSON.
// Usage: node parse-fairwork.mjs <html-file> <year> <source-url>
import { readFileSync } from "node:fs";

const [file, yearArg, sourceUrl] = process.argv.slice(2);
const year = Number(yearArg);
const html = readFileSync(file, "utf8");
let text = html
  .replace(/<script[\s\S]*?<\/script>/g, "")
  .replace(/<style[\s\S]*?<\/style>/g, "")
  .replace(/<\/(p|li|h\d|tr|div|td|th)>/g, "\n")
  .replace(/<br\s*\/?>/g, "\n")
  .replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ")
  .replace(/&amp;/g, "&")
  .replace(/&#39;|&rsquo;|’/g, "'")
  .replace(/&ndash;|–/g, "-");

const STATES = {
  "Australian Capital Territory": "ACT",
  "New South Wales": "NSW",
  "Northern Territory": "NT",
  Queensland: "QLD",
  "South Australia": "SA",
  Tasmania: "TAS",
  Victoria: "VIC",
  "Western Australia": "WA",
};
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

const start = text.indexOf("About our information\nEach state");
const body = text.slice(start === -1 ? 0 : start, text.indexOf("Source reference for page"));
const lines = body.split("\n").map((l) => l.trim()).filter(Boolean);

const out = [];
let state = null;
for (const line of lines) {
  if (STATES[line]) { state = STATES[line]; continue; }
  if (!state) continue;
  const m = line.match(/^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday) (\d{1,2}) ([A-Za-z]+): (.+)$/);
  if (!m) continue;
  const month = MONTHS.indexOf(m[3]);
  if (month < 0) throw new Error(`Unknown month in: ${line}`);
  const date = `${year}-${String(month + 1).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
  // Sanity check weekday matches the date (guards against parse errors).
  const wd = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-AU", { weekday: "long", timeZone: "UTC" });
  if (wd !== m[1]) throw new Error(`Weekday mismatch for ${line} (${date} is ${wd})`);
  let name = m[4];
  let partDay = null;
  const pd = name.match(/\(from (\d{1,2}) ?pm to midnight\)/i);
  if (pd) { partDay = { from: `${String(Number(pd[1]) + 12).padStart(2, "0")}:00`, to: "24:00" }; name = name.replace(pd[0], "").trim(); }
  let regional = null;
  const rg = name.match(/\(([^)]*(only|areas|area)[^)]*)\)/i);
  if (rg) { regional = rg[1]; name = name.replace(rg[0], "").trim(); }
  const substitute = /^Additional public holiday/i.test(name);
  name = name.replace(/ - the day after Good Friday$/, "");
  out.push({ date, jurisdiction: state, name, part_day: partDay, regional_note: regional, is_substitute: substitute, source_url: sourceUrl });
}
process.stdout.write(JSON.stringify(out, null, 2));
process.stderr.write(`${out.length} records\n`);
