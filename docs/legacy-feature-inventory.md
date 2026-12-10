# Legacy feature inventory

Everything the old portal could do, and what happened to it in Phase 1. "Kept" means it still works in the active app; "Archived" means the UI moved to `archive/legacy-holiday-workflow-v1/` and the capability must be re-provided by the new journey.

| Capability | Where | Status |
|---|---|---|
| Invitation link, code verification, session | `/r`, `/api/portal/verify/*`, `/api/portal/session` | Kept |
| Calendar month view, public holiday markers, arrangement bars with draft/requested/confirmed status | `month-calendar.tsx`, `calendar-model.ts` | Kept, read-only in the portal (`readOnly`); interactive for staff Our Hours |
| Service status strip ("Normal phone service", "Holiday arrangements scheduled") | `service-strip.tsx` | Kept |
| Requests list, history, details, printing, status timeline | `requests-view.tsx`, `history-view.tsx`, `request-details.tsx`, `summary.tsx` | Kept (Amend button hidden) |
| TranTech's clarification message to the customer | `overview.tsx` | Kept, displayed read-only |
| Help and support contact details | `help-view.tsx` | Kept (guided topics and tour removed) |
| Create/edit shutdown, different hours, public holiday arrangements | modals in `arrangement-modals.tsx` | UI no longer reachable from the portal; file kept for staff Our Hours |
| Overlap detection and resolution | `overlap.ts`, `overlap-dialog.tsx` | Logic kept; portal dialog use retired |
| Call handling choice, forwarding number, instructions | `calls-editor.tsx` (shared), `calls-dialog.tsx` | Editor kept (staff); dialog archived |
| Greeting wording, templates, recorded/uploaded audio | `greeting-editor.tsx`, `greeting-audio.tsx`, `/api/portal/greeting-audio*` | Editor/API kept; dialog archived |
| Review and Submit request, with retry and double-click safety | `review-dialog.tsx`, `/api/portal/submit` | Dialog archived; API kept |
| "Confirm no changes needed" | Service strip, Review dialog, `?intent=normal` | Archived (intent ignored) |
| Draft autosave and conflict handling | `use-draft.ts`, `draft-sync.ts`, `/api/portal/draft` | Kept (staff Our Hours uses it) |
| Review reminder, onboarding state | `/api/portal/review-reminder`, `/api/portal/onboarding` | API kept; tour UI archived |
| Details panel for a date, arrangement or public holiday | `details-panel.tsx`, `bottom-sheet.tsx` | Archived |
| Guided tour, welcome card, checklist | `components/portal/onboarding/*` | Archived |

Known gaps while the portal is read-only: customers cannot create, edit, confirm or amend a request in the app; unsent drafts that already exist are still shown on the calendar as drafts but cannot be sent.
