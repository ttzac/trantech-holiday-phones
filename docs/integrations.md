# Integrations (future)

The first release deliberately has no automatic phone-system changes. These are the seams for later work.

## Maxo API

- **Input:** the current revision (`request_revisions.payload`, validated by `draftSchema`) plus `closure_periods` (instants + timezone) and `phone_systems.maxo_reference`. `configurationBrief()` in `src/lib/staff/requests.ts` already maps a request to the fields a technician enters.
- **Where:** add `src/lib/integrations/maxo.ts` exposing `planChanges(request) → Change[]` and `applyChanges(changes) → result`. Call it from a new technician action, never from the client portal.
- **Rules:** keep human approval (an "Apply in Maxo" button on a request in `configuration_in_progress`), store the Maxo change id in `requests.maxo_reference`, tick checklist items from the result, and still require a technician to mark **verified**. Forwarding changes still need the phone confirmation item. Store Maxo credentials only in server env vars.
- Never write Maxo passwords or API keys to the database.

## Autotask PSA

Companies and contacts already come in through the encrypted directory export (`tools/autotask-export/export.mjs`, see [autotask-directory.md](autotask-directory.md)); its `autotaskClient()` can be reused server-side.

Tickets are already raised by email: `src/lib/tickets/` sends `support_ticket` emails to the support mailbox (see operations.md → Support tickets). To move to the Autotask REST API, keep `ticketEvents()` and the dedupe keys, swap the outbox send for an API call in the job, and store the Autotask ticket id against the outbox row so a "changed" ticket can update the original instead of opening a new one.

## Microsoft Entra ID / Microsoft 365

See authentication.md. Staff identity already keys on `auth.users.id`, so adding the Azure provider needs no data changes.

## SMS invitations

Add a channel to `email_outbox` (or a sibling `sms_outbox`) using the same dedupe-key + claim pattern; build links at send time with `invitationLink()`.

## Text-to-speech / audio greetings

Store generated or uploaded audio in a **private** Supabase Storage bucket keyed by revision id; serve via short-lived signed URLs to staff only.

## Permanent changes and general phone requests

Model as a new campaign `kind` (e.g. `standing_change`) or a separate `change_requests` table reusing revisions, checklist and status history. The client flow's steps are independent components, so a "permanent trading hours" flow can reuse step 2 and 3 unchanged.
