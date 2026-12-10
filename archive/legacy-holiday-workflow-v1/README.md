# Legacy holiday arrangement workflow (v1) — archived

Retired in Phase 1 of the UX rebuild. **Reference only.** Nothing here is compiled, linted, bundled, tested or served:

- `tsconfig.json` excludes `archive/`, `eslint.config.mjs` ignores `archive/**`, `src/styles/globals.css` has `@source not "../../archive"`, and Vitest/Playwright only look in `tests/`.
- No active file imports anything from here. Do not add such an import.
- No secrets or environment configuration are copied here.

## What is archived (moved with `git mv`, paths mirror `src/`)

| Archived file | What it was |
|---|---|
| `src/app/portal/workspace.tsx` | The orchestrator (a copy; its slim replacement is `src/app/portal/overview.tsx`). Owned all modal/dialog/selection state and every entry point. |
| `src/app/portal/dialogs/review-dialog.tsx` | Two-stage review → "Submit request" dialog; called `/api/portal/submit`. |
| `src/app/portal/dialogs/calls-dialog.tsx`, `greeting-dialog.tsx` | Call handling and greeting editors opened from the calendar or the review. |
| `src/app/portal/saved-dialog.tsx` | Already unused before the archive. |
| `src/app/portal/types.ts` | `FlowCtx`, the context type the workflow components shared. |
| `src/components/portal/workspace/details-panel.tsx` | Side panel for a selected date, arrangement or **public holiday** (Edit / Configure / Review and send). |
| `src/components/portal/workspace/bottom-sheet.tsx` | Phone container for that panel. |
| `src/components/portal/onboarding/*` | The guided tour, welcome card, checklist and steps; every step taught the retired workflow. |
| `tests/e2e/legacy-client-flow.spec.ts` | The browser test that drove the whole workflow (extracted from `tests/e2e/full-workflow.spec.ts`). |

## What was deliberately NOT archived

These files are part of the old workflow but are **still imported by the staff "Our Hours" screen** (`src/components/staff/our-hours/workspace.tsx`), so removing them would break an administrative feature. They stay where they are, unreferenced by the customer portal:

`src/app/portal/arrangement-modals.tsx`, `overlap-dialog.tsx`, `use-draft.ts`, `draft-sync.ts`, `greeting-audio.tsx`, `src/components/portal/workspace/add-arrangements-modal.tsx`, `src/components/shared/arrangement-editors/*`, and `src/components/portal/calendar/month-calendar.tsx` (now has a `readOnly` mode the portal uses).

Business logic (`src/lib/portal/*`), the portal API routes (`/api/portal/*`), validation and the database are untouched. See `docs/workflow-dependency-map.md`.

## How to restore

The complete pre-archive state is recoverable two ways:

```powershell
git checkout checkpoint/pre-legacy-archive      # branch at the last commit before Phase 1
git show checkpoint/pre-legacy-archive-2137b5c:src/app/portal/workspace.tsx   # tag: read any old file
```

To bring the workflow back into a working tree (not recommended: the point is to replace it):

1. `git mv archive/legacy-holiday-workflow-v1/src/* src/` (copy each file back to the same path under `src/`).
2. Restore the old `src/app/portal/page.tsx` and `workspace.tsx` from the tag, and `help-view.tsx` / `requests-view.tsx` `onAmend` wiring.
3. Move `tests/e2e/legacy-client-flow.spec.ts` back into `tests/e2e/` and re-merge it into `full-workflow.spec.ts` (staff tests depend on its submission).
4. Run `npm run typecheck && npm run lint && npm test && npm run build`.
