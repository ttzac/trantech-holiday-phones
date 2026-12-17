-- Whether reminder emails (and holiday heads-up emails) include the one-tap "No changes: we're open as normal" button.
-- Off by default: reminders only offer "I need to make a change". Invitations are unaffected.
alter table app.settings
  add column reminder_open_as_normal boolean not null default false;
