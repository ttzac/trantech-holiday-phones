# UX rebuild foundation (Phase 1)

The legacy arrangement workflow is archived (`archive/legacy-holiday-workflow-v1/`, see its README). The portal is now a read-only overview, ready for a single new journey.

## What the customer sees
- Calendar: arrangements and public holidays, month navigation, nothing selectable (no date, holiday or bar opens anything).
- A plain notice that changing arrangements is temporarily unavailable, with TranTech's contact details.
- Requests / History: existing requests with real status, details and printing. No Amend button.
- Help: support contact details.
- Sign-in, verification and permissions are unchanged.

## Integration point for Phase 2
`src/components/portal/arrangement-entry.tsx` is the one place the new workflow should be mounted. Rules for it: one entry point, one flow, no second route into configuration from the calendar or a holiday. Reuse the unchanged backend: `POST /api/portal/draft`, `POST /api/portal/submit`, `lib/portal/*`.

## Constraints that still hold
- Opening a page never changes request status (the overview has no draft state at all).
- Do not deploy this intermediate state to production: customers cannot respond to invitations in it.
- The email's "No changes" button (`?intent=normal`) now just opens the overview.
- Phase 2 must not start until the new journey is designed and approved.
