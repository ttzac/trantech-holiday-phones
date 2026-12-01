-- Pin search_path on trigger and helper functions that don't need to resolve other schemas.
alter function app.touch_updated_at() set search_path = '';
alter function app.audit_events_immutable() set search_path = '';
alter function app.response_transition_allowed(app.response_status, app.response_status) set search_path = '';
alter function app.implementation_transition_allowed(app.implementation_status, app.implementation_status) set search_path = '';
alter function app.revisions_immutable() set search_path = '';
alter function app.checklist_guard() set search_path = '';
alter function app.invitations_guard() set search_path = '';
