-- LOCAL DEVELOPMENT SEED ONLY. Fictional businesses for exercising the app.
-- Applied by `npm run db:local` / tests. Never applied to Supabase projects (the Supabase CLI
-- does not read this folder) and never deployed to production.

insert into auth.users (id, email) values
  ('00000000-0000-4000-8000-000000000001', 'admin@example.test'),
  ('00000000-0000-4000-8000-000000000002', 'tech@example.test'),
  ('00000000-0000-4000-8000-000000000003', 'viewer@example.test'),
  ('00000000-0000-4000-8000-000000000004', 'former@example.test')
on conflict do nothing;

insert into app.staff_profiles (id, email, full_name, role, is_active, deactivated_at) values
  ('00000000-0000-4000-8000-000000000001', 'admin@example.test', 'Alex Admin', 'admin', true, null),
  ('00000000-0000-4000-8000-000000000002', 'tech@example.test', 'Taylor Tech', 'technician', true, null),
  ('00000000-0000-4000-8000-000000000003', 'viewer@example.test', 'Riley Viewer', 'read_only', true, null),
  ('00000000-0000-4000-8000-000000000004', 'former@example.test', 'Former Staff', 'technician', false, now())
on conflict do nothing;

update app.settings set support_phone = '07 0000 0000', staff_notification_email = 'phones-team@example.test' where id = 1;

insert into app.clients (id, business_name, jurisdiction, holiday_region, timezone, maxo_reference, internal_notes) values
  ('10000000-0000-4000-8000-000000000001', 'Harbourside Dental (example)', 'QLD', 'Brisbane', 'Australia/Brisbane', 'MAXO-1001', 'Two sites. Reception prefers email.'),
  ('10000000-0000-4000-8000-000000000002', 'Ridgeway Accounting (example)', 'NSW', null, 'Australia/Sydney', 'MAXO-1002', ''),
  ('10000000-0000-4000-8000-000000000003', 'Southbank Physio (example)', 'VIC', null, 'Australia/Melbourne', 'MAXO-1003', ''),
  ('10000000-0000-4000-8000-000000000004', 'Coral Coast Legal (example)', 'QLD', null, 'Australia/Brisbane', 'MAXO-1004', '')
on conflict do nothing;

insert into app.client_contacts (client_id, full_name, email, phone, role_title, is_primary) values
  ('10000000-0000-4000-8000-000000000001', 'Jordan Lee', 'jordan@harbourside.example', '0400 000 001', 'Practice manager', true),
  ('10000000-0000-4000-8000-000000000002', 'Sam Patel', 'sam@ridgeway.example', '0400 000 002', 'Director', true),
  ('10000000-0000-4000-8000-000000000003', 'Casey Nguyen', 'casey@southbank.example', '0400 000 003', 'Office manager', true),
  ('10000000-0000-4000-8000-000000000004', 'Morgan Ellis', 'morgan@coralcoast.example', '0400 000 004', 'Partner', true);

insert into app.client_locations (id, client_id, name, address, jurisdiction, holiday_region, timezone) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Brisbane CBD', 'Level 2, Example St, Brisbane QLD', 'QLD', 'Brisbane', 'Australia/Brisbane'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Gold Coast', 'Example Ave, Southport QLD', 'QLD', null, 'Australia/Brisbane');

insert into app.phone_systems (client_id, location_id, name, maxo_reference, phone_numbers, current_arrangement) values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Brisbane reception', 'MAXO-1001-A', '{"07 0000 1001"}', 'Hunt group to reception, voicemail after 30s'),
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002', 'Gold Coast reception', 'MAXO-1001-B', '{"07 0000 1002"}', 'Rings front desk'),
  ('10000000-0000-4000-8000-000000000002', null, 'Main line', 'MAXO-1002-A', '{"02 0000 2001"}', ''),
  ('10000000-0000-4000-8000-000000000003', null, 'Main line', 'MAXO-1003-A', '{"03 0000 3001"}', ''),
  ('10000000-0000-4000-8000-000000000004', null, 'Main line', 'MAXO-1004-A', '{"07 0000 4001"}', '');

insert into app.trading_hours (client_id, weekday, is_closed, opens, closes)
select c.id, d, d >= 5, case when d < 5 then time '08:30' end, case when d < 5 then time '17:00' end
from app.clients c cross join generate_series(0, 6) d
on conflict do nothing;
