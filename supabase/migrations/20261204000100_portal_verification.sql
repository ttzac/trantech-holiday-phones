-- Email verification codes for the client portal.
--
-- An invitation link alone no longer opens the portal. After a bot check, the person is emailed a
-- one-time code at the address the invitation was sent to, and must enter it before a session starts.
--
-- A challenge stores only a keyed hash of the code (for checking) and an AES-GCM ciphertext (so the
-- email can be rendered at send time, like invitation links). The ciphertext is wiped once the email
-- has been handed to the provider, or when the challenge is used up. Codes are never logged.

create table app.portal_challenges (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references app.invitations (id) on delete cascade,
  code_hash bytea not null,                    -- HMAC-SHA256(INVITATION_TOKEN_PEPPER, challenge id + code)
  code_ciphertext text,                        -- AES-256-GCM(code); null once sent, used or closed
  recipient_hint text not null check (length(recipient_hint) <= 120), -- masked address shown to the person, e.g. j***@example.com
  attempts int not null default 0 check (attempts >= 0),
  max_attempts int not null default 5 check (max_attempts between 1 and 10),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,                     -- the code was entered correctly
  closed_at timestamptz,                       -- replaced by a newer code or locked after too many wrong attempts
  client_fingerprint text,                     -- coarse, hashed; never a raw IP address
  check (expires_at > created_at)
);
create index portal_challenges_invitation on app.portal_challenges (invitation_id, created_at desc);
create index portal_challenges_expiry on app.portal_challenges (expires_at);

-- Like client_sessions and rate_limits: RLS on, no policies and no grants to any API role.
alter table app.portal_challenges enable row level security;

-- The outbox and invitation history learn about verification.
alter table app.email_outbox drop constraint if exists email_outbox_kind_check;
alter table app.email_outbox add constraint email_outbox_kind_check check (kind in (
  'invitation', 'reminder', 'submission_confirmation', 'staff_new_request', 'clarification_request',
  'amendment_confirmation', 'configuration_reminder', 'completion_confirmation', 'restoration_reminder',
  'daily_summary', 'staff_invite', 'verification_code'
));

alter table app.invitation_events drop constraint if exists invitation_events_kind_check;
alter table app.invitation_events add constraint invitation_events_kind_check check (kind in (
  'created', 'queued', 'sent', 'delivered', 'delivery_failed', 'bounced', 'passive_access',
  'interaction', 'session_started', 'draft_saved', 'submitted', 'revoked', 'rotated', 'expired', 'link_copied',
  'verification_sent', 'verification_failed', 'verified'
));
