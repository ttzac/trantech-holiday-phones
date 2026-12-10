-- Which revision of a request the phones team has opened. A request with revision_count above this
-- has something new from the client (a first submission or a change), shown until a staff member opens it.
alter table app.requests add column staff_seen_revision integer not null default 0;

-- Everything already submitted before this existed counts as seen, so nothing lights up at once.
update app.requests set staff_seen_revision = revision_count;
