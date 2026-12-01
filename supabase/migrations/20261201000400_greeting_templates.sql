-- Default greeting templates. Staff can edit, add or retire templates from the app.
-- Variables: {{business_name}} {{holiday_name}} {{closed_from}} {{reopen_date}} {{reopen_time}}
--            {{forward_number}} {{emergency_sentence}}
insert into app.greeting_templates (name, call_option, body, is_default, sort_order) values
(
  'Closed — leave a message', 'greeting_voicemail',
  'Thank you for calling {{business_name}}. Our office is closed for {{holiday_name}}. We reopen on {{reopen_date}} at {{reopen_time}}. Please leave your name, number and a short message after the tone, and we will call you back when we reopen.{{emergency_sentence}}',
  true, 10
),
(
  'Closed — greeting only', 'greeting_only',
  'Thank you for calling {{business_name}}. Our office is closed for {{holiday_name}} and will reopen on {{reopen_date}} at {{reopen_time}}. Please call back then.{{emergency_sentence}}',
  true, 20
),
(
  'Closed — message then end call', 'message_disconnect',
  'Thank you for calling {{business_name}}. Our office is closed for {{holiday_name}}. We reopen on {{reopen_date}} at {{reopen_time}}. Thank you, and we look forward to speaking with you then.{{emergency_sentence}}',
  true, 30
),
(
  'Closed — forwarding calls', 'forward',
  'Thank you for calling {{business_name}}. Our office is closed for {{holiday_name}}. Please hold while we transfer your call.',
  true, 40
),
(
  'Season''s greetings — leave a message', 'greeting_voicemail',
  'Thank you for calling {{business_name}}, and season''s greetings from our team. We are closed for the holiday break and reopen on {{reopen_date}} at {{reopen_time}}. Please leave your name, number and a short message, and we will return your call when we are back.{{emergency_sentence}}',
  false, 50
);
