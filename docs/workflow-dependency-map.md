# Workflow dependency map

What the retired workflow touched, and what keeps working. Verified by tracing every import (not by name).

## Shared: must stay
- **Staff "Our Hours"** (`src/components/staff/our-hours/*`) imports `arrangement-modals`, `overlap-dialog`, `use-draft` (→ `draft-sync`), `month-calendar`, `add-arrangements-modal`, `arrangement-editors/*`, `workspace/contracts`. These look like "customer workflow" files but are an administrative feature. They were **not** archived.
- **Staff request pages** use `lib/portal/arrangements`, `presets`, `greeting-audio` via `closure-calendar`, `revision-changes`, `request-summaries`.
- **Domain logic:** `src/lib/portal/{schema,service,arrangements,overlap,calendar-model,presets,closure-summary,requests,verification,audio,request-types}.ts` and `src/lib/{greeting,phone,time}.ts`.
- **API contracts:** `/api/portal/{draft,submit,preview,review-reminder,greeting-audio,onboarding,session,state,verify/*}` unchanged; the database guard (`app.requests_guard`) unchanged.
- **Tests:** unit and integration suites cover the above and are unchanged.

## Portal-only: archived
`workspace.tsx`, `dialogs/*`, `saved-dialog.tsx`, `types.ts`, `details-panel.tsx`, `bottom-sheet.tsx`, `onboarding/*`, and the e2e client flow. Nothing outside the portal imported them (checked for each file).

## Active portal after Phase 1
`page.tsx` → `overview.tsx` → `AppShell`, `ArrangementEntry`, `ServiceStrip`, `MonthCalendar readOnly`, `RequestsView`, `HistoryView`, `RequestDetails`, `HelpView`.

## Orphans left in place (cannot be removed yet)
`/api/portal/onboarding` and `loadOnboarding` (service layer, integration-tested) have no UI caller now; `/api/portal/review-reminder` and `greeting-audio` APIs have no portal UI caller until the new journey. They are API contracts and stay.
