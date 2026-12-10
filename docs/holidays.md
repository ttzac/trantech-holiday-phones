# Holiday data

Holiday dates are never computed or guessed. Every row in `app.holidays` has a source and a verification status.

## Loaded now

`supabase/migrations/20261201000300_holidays_2026_2027.sql` — 231 rows for 2026 and 2027, every state and territory, from the Fair Work Ombudsman's published lists (retrieved 1 Dec 2026):

- https://www.fairwork.gov.au/employment-conditions/public-holidays/2026-public-holidays
- https://www.fairwork.gov.au/employment-conditions/public-holidays/2027-public-holidays

Includes part-day holidays (Christmas Eve / New Year's Eve from 6 or 7 pm), substitute "additional" days, and the capital-city/regional holidays Fair Work lists (e.g. Royal Queensland Show — Brisbane area, Royal Hobart Regatta, Melbourne Cup). Fair Work doesn't list every regional show day — staff add those from the state government list via **Public holidays → Add a holiday** (recorded as "Added by us"; the source is optional).

The data.gov.au machine-readable dataset was checked but stops at 2025, so it wasn't used.

## Adding a new year

1. Save the official Fair Work page for the year (HTML) and parse it:
   ```bash
   node scripts/holidays/parse-fairwork.mjs fairwork-2028.html 2028 https://www.fairwork.gov.au/employment-conditions/public-holidays/2028-public-holidays > data/holidays/fairwork-2028.json
   ```
   The parser checks every weekday against the date and fails on anything it can't read.
2. Spot-check the JSON against the state government lists (especially QLD, the default).
3. Generate a migration: `node scripts/holidays/build-migration.mjs <retrieval-date> > supabase/migrations/<timestamp>_holidays_2028.sql` (it upserts everything in `data/holidays/`, so earlier years are unaffected).
4. `npm test`, then deploy and `supabase db push`.

The Public holidays page shows a warning for any year/state with no official data, so gaps are visible rather than silently empty.

## How holidays are used

- Holidays TranTech itself is closed for (its latest saved plan under Our hours) are always shown to clients, whatever their state, marked "Our office is closed on this day too".
- Clients see public holidays in their state within a week either side of the campaign period (plus any the campaign selected) and can add one as a closure in one tap. Part-day holidays start at the published time.
- The "Christmas shutdown" preset skips weekends, the client's non-trading days and full-day public holidays when working out the last trading day before and the first one after.
- Timezones come from the client (IANA, e.g. `Australia/Adelaide`), so daylight saving is handled per state.
