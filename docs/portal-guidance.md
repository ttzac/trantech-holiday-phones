# Portal journey and Interactive Guide

## Journey (one workflow)
Portal (calendar, requests, help) -> **Plan a closure** (the only entry point, `data-tour="plan-closure-button"`):
1. **When are you closed?** Range picker with public-holiday marks, a live plain-English summary, optional exact closing/reopening times.
2. **What happens to your calls?** Four plain choices; a forwarding number appears only for "send calls to another phone"; the greeting appears only when the choice includes a message.
3. **Confirm your arrangements.** Review with Change links, then **Send to TranTech** (idempotent, double-press safe). Nothing is sent before this.
Progress autosaves through the existing draft hook; the wizard edits one closure and leaves other arrangements on the request untouched.

## Guidance architecture (`src/components/portal/guidance`)
- `registry.ts`: tour chapters, hints and stable `data-tour` targets (the only place copy and targets live), `activeHint`, `waitForTarget`.
- `guidance-provider.tsx`: the single controller (preference, per-visit dismissals, scene, tour state, notices). Business logic never imports it except to publish its scene.
- `contextual-hint.tsx`: non-blocking React Aria popover, one at a time, shown after the target exists.
- `interactive-tour.tsx`: driver.js adapter. Waits for each target, skips missing ones, cleans up on unmount. The tour shows a **demonstration** wizard backed by a throwaway store; the customer's real wizard stays mounted and hidden, so their draft, step and choices are untouched and the demo can never submit.
- `help-guide-controls.tsx`: Getting started in Help & support (Replay + "Show helpful hints" switch).

## Preference persistence
`app.portal_guidance_preferences (contact_id, client_id, hints_enabled default true)`, keyed by the verified contact and tenant, RLS on and no grants to API roles. `POST /api/portal/guidance` (same-origin JSON, rate-limited, session-scoped). Default is on. Dismissing a hint or finishing/closing the tour only silences hints for the current visit (sessionStorage `tt-guidance-dismissed`); only "Hide these hints" or the Help switch changes the saved value. Replay never changes it.

## Motion
Tokens in `src/lib/motion.ts`. Step transitions slide in the direction of travel, progress segments animate, hints spring in, field expansion uses height/opacity, success check is a single restrained draw. No bounce, pulse, confetti or looping motion. Reduced motion: no slide, no driver animation, no smooth scroll.

## Design skills applied
Anthropic frontend-design (distinct, restrained identity within existing tokens), UI/UX Pro Max (task-first hierarchy, plain language), Vercel web-design-guidelines (focus management, live regions, touch targets, tokens-only colour; an independent audit drove the fixes), Vercel React best practices (lazy-loaded tour, effect cleanup, server-loaded preference). Skills were read, not installed.

## Known limitations
- "Confirm no changes needed" (previously `?intent=normal`) is not in the new journey yet.
- The wizard edits a single closure; additional arrangements on a request can be seen, not edited.
- Screenshots are in `design/screenshots/phase-2/`; no recorded video.
