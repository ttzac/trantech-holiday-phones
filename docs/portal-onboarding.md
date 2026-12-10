> **Retired (Phase 1 UX rebuild):** the tour UI described here is archived in `archive/legacy-holiday-workflow-v1/`. Only the `/api/portal/onboarding` endpoint and its stored state remain.

# Portal onboarding (guided tour)

Helps a first-time client find their way around the portal workspace. It points at the real controls and never changes a request.

## Pieces (`src/components/portal/onboarding`)

| File | Job |
|---|---|
| `steps.ts` | The wording, order and targets. `MAIN_TOUR` is the 4-step first tour; `HELP_TOPICS` are one-step replays from Help and support. Bump `TOUR_VERSION` only if saved state should be read differently. |
| `use-tour.ts` | Which help topic or tour step is showing, and saving progress in the background (a failed save never interrupts the client). |
| `tour.tsx` | Presentation. Motion is instant under `prefers-reduced-motion`. |

Targets are found by `data-tour-id` (`calendar` or `add`). The card sits in the middle if its target is unavailable.

## Behaviour

- The dashboard opens directly on the calendar. Customers can open the quick tour or an individual topic from Help and support.
- An interrupted tour resumes at its saved step when the customer next opens the quick tour. A completed or dismissed tour replays from the start.
- The dimming does not catch clicks, so the real controls stay usable during a step.

## Storage

`app.portal_onboarding` (one row per **client**, not per campaign): tour version, status, step, last completed step. RLS on, no grants to API roles. Written only by `saveOnboarding` via `POST /api/portal/onboarding` (same-origin, JSON, rate limited, session-scoped; the client id comes from the session). It never reads or writes requests or drafts.

