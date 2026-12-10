# Legacy customer journey (retired)

How the customer portal worked before Phase 1 (checkpoint tag `checkpoint/pre-legacy-archive-2137b5c`). Written from `src/app/portal/workspace.tsx`, which owned all of this state.

## Arriving
1. Invitation email → `/r#k=…` → emailed 6-digit code → `/portal` (the email's "No changes" button added `?intent=normal`, which opened the Review dialog immediately).
2. `/portal` rendered `PortalWorkspace`: sidebar (Calendar, Requests, Help), a header with **Add arrangement**, a service-status strip, and the month calendar.

## Entry points that all created or edited an arrangement
| # | Trigger | Opened |
|---|---|---|
| 1 | Click or tap a calendar date, or drag across dates, or Enter on a focused date | Shutdown modal (`onAddRange`) |
| 2 | Click an arrangement bar (or its mobile list row) | Details panel (bottom sheet) → Edit → Shutdown / Hours / Holiday modal |
| 3 | Click a public holiday on the calendar | Details panel with holiday info → "Configure" → Holiday edit modal |
| 4 | Header **Add arrangement** | "Add arrangements" chooser → Shutdown, Different hours, or Public holidays modal |
| 5 | Service strip: **Review draft** / **Confirm no changes needed** / **View request** | Review dialog, or request details |
| 6 | Invitation email `?intent=normal` | Review dialog on the "confirm no changes" stage |
| 7 | Requests list: **Amend** | Back to the calendar |
| 8 | Help: topics and "quick tour" | A tour whose targets were the Add button and the calendar |
| 9 | Details panel: Edit calls / Edit greeting | Calls dialog / Greeting dialog |

## Screens, drawers and dialogs
Add chooser · Shutdown modal · Hours modal · Public holidays modal · Holiday edit modal · Details panel / bottom sheet · Overlap dialog · Calls dialog · Greeting dialog · Review dialog (phones stage, then send stage) · "Request received" modal · Request details modal · Tour overlay · Undo toast.

## Duplication and circular paths
- Dates could be created through five different entry points (1, 2, 3, 4, 6) exposing different options (a holiday click offered holiday-specific fields, a date click offered shutdown fields, Add offered a menu).
- Every save in a date modal called `continueFromDates`, which opened the Review dialog; Review's "Add dates" reopened the Add chooser, and its "Edit" reopened the date modals: **Review ⇄ date modals ⇄ Add chooser**.
- Calls and greeting dialogs returned to Review when opened from it, and to the calendar otherwise (`resumeReview`): two different exits for one screen.
- Overlap detection opened its own dialog that sent the customer back into the Shutdown modal ("Change the existing one").
- The details panel offered Edit, Review and send, Edit calls and Edit greeting, duplicating Review.

## How arrangements were created, edited and submitted
- State: a single `Draft` (`src/lib/portal/schema.ts`) held by `usePortalDraft` (`use-draft.ts` + `draft-sync.ts`), autosaved to `POST /api/portal/draft` with optimistic concurrency. Autosave never submits.
- Edits went through `commit()` → `reconcileHolidays` / `upsertArrangement` / `deriveOperation` (`src/lib/portal/arrangements.ts`), then `findOverlap`.
- Submit: Review dialog → `POST /api/portal/submit` with an idempotency key → `submitRequest` (server re-validates with `validateForSubmit`; the database guard moves the request to `awaiting_review`).

All of the above except the data model, API, validation and business logic is archived. The new journey must be designed and approved before anything replaces it (Phase 2).
