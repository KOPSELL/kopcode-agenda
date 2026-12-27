-- Device-level owner notification preferences; only the authenticated Edge
-- Function may read/write them after checking the app and OneSignal identities.
create table public.agenda_push_device_preferences (
  barbershop_id uuid not null references public.barbershops(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription_id uuid not null,
  -- NULL means all professionals. A deleted barber's ID is intentionally
  -- retained, rather than reverting that device to an unrestricted scope.
  barber_id uuid,
  updated_at timestamptz not null default now(),
  primary key (barbershop_id,user_id,subscription_id)
);
alter table public.agenda_push_device_preferences enable row level security;
revoke all on public.agenda_push_device_preferences from public,anon,authenticated;
grant select,insert,update,delete on public.agenda_push_device_preferences to service_role;
