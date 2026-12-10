# Portal onboarding (guided tour)

Helps a first-time client find their way around the portal workspace. It points at the real controls and never changes a request.

## Pieces (`src/components/portal/onboarding`)

| File | Job |
|---|---|
| `steps.ts` | The wording, order and targets. `MAIN_TOUR` is the 4-step first tour; `HELP_TOPICS` are one-step replays from Help and support. Bump `TOUR_VERSION` only if saved state should be read differently. |
| `use-tour.ts` | Which of welcome / tour / nothing is showing, and saving progress in the background (a failed save never interrupts the client). |
| `welcome.tsx`, `tour.tsx`, `checklist.tsx`, `illustrations.tsx` | Presentation. Motion is instant under `prefers-reduced-motion`. |

Targets are found by `data-tour-id` (`calendar`, `details`, `add`, `more-actions`, `review`). If none is on screen the card sits in the middle instead. Keep these attributes when restructuring the workspace.

## Behaviour

- The welcome appears only when nothing is saved for the client **and** the request has no arrangements and nothing submitted, and the invitation button was not "nothing is changing".
- Left partway: the tour resumes at that step on the next load. Finished or skipped: never shown on its own again; replay it from Help.
- The checklist ("Your holiday arrangements") is derived from the draft (dates, call handling, sent), never from the tour, and hides once everything is sent.
- The dimming does not catch clicks, so the real controls stay usable during a step.

## Storage

`app.portal_onboarding` (one row per **client**, not per campaign): tour version, status, step, last completed step. RLS on, no grants to API roles. Written only by `saveOnboarding` via `POST /api/portal/onboarding` (same-origin, JSON, rate limited, session-scoped; the client id comes from the session). It never reads or writes requests or drafts.
