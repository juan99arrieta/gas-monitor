-- Run this once in the Supabase SQL editor (Project -> SQL Editor -> New query)

create table if not exists public.readings (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  device_id text not null default 'arduino-01',
  sensor_type text not null default 'MQ-2',
  gas_ppm double precision not null,
  raw_value integer,
  is_dangerous boolean not null default false,
  -- Groups the readings from the 3 sensors that were sampled together in the
  -- same Arduino loop() iteration, so the dashboard can pair them back up
  -- into one "sample" (one row per sensor, same cycle number) even though
  -- each sensor is sent as its own POST request. Not globally unique: it
  -- only needs to be unique per device_id.
  reading_cycle bigint not null default 0,
  -- true for a sensor read via digital DO (only ever reports 0 or 100),
  -- false for a sensor read via analog AO (continuous 0-100 value). The
  -- dashboard uses this to decide whether to draw a continuous line or a
  -- safe/danger status strip for that sensor_type.
  is_digital boolean not null default false
);

-- Already have a `readings` table from before the 3-sensor upgrade? Run this
-- once instead of the create table above:
--   alter table public.readings add column if not exists reading_cycle bigint not null default 0;
--   alter table public.readings add column if not exists is_digital boolean not null default false;

-- Fast "give me the latest N readings" queries
create index if not exists readings_created_at_idx
  on public.readings (created_at desc);

-- Single-row table used to throttle alert emails so we don't send
-- one email per sample while gas stays dangerous.
create table if not exists public.alert_state (
  id boolean primary key default true,
  last_alert_at timestamptz,
  was_dangerous boolean not null default false,
  constraint alert_state_singleton check (id)
);

insert into public.alert_state (id, was_dangerous)
values (true, false)
on conflict (id) do nothing;

-- Row Level Security: keep the table locked down. The Next.js API routes
-- talk to Supabase using the service_role key (server-side only), which
-- bypasses RLS, so the browser/anon key never gets direct read/write access.
alter table public.readings enable row level security;
alter table public.alert_state enable row level security;
