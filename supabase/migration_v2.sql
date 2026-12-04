-- =============================================================================
-- MIGRACIÓN V2 - GEMELO DIGITAL
-- Ejecutar en Supabase -> SQL Editor -> New query (100% idempotente)
-- =============================================================================

-- 1. Agenda: control de notificaciones enviadas y sincronización bidireccional
alter table public.agenda_events
  add column if not exists notified_at timestamptz;

create unique index if not exists idx_agenda_events_google_event_id
  on public.agenda_events (google_event_id)
  where google_event_id is not null;

-- 2. Notas: control de notificaciones enviadas para recordatorios
alter table public.inbox_notes
  add column if not exists notified_at timestamptz;

-- 3. Radar de Chollos (price_radar): soporta producto/categoría sin URL obligatoria
alter table public.price_radar
  alter column url drop not null;

alter table public.price_radar
  alter column target_price drop not null;

alter table public.price_radar
  add column if not exists category text default 'todas';

alter table public.price_radar
  add column if not exists min_temp integer default 100;

-- 4. Hallazgos estilo Chollómetro (deal_findings)
create table if not exists public.deal_findings (
  id uuid primary key default gen_random_uuid(),
  radar_id uuid references public.price_radar(id) on delete cascade,
  external_guid text unique not null,
  title text not null,
  price numeric,
  price_text text,
  store text,
  category text,
  temperature integer default 0,
  url text not null,
  image_url text,
  ai_verdict text,
  is_hot boolean default false,
  published_at timestamptz,
  found_at timestamptz default now(),
  notified_at timestamptz
);

create index if not exists idx_deal_findings_radar_found
  on public.deal_findings (radar_id, found_at desc);

create index if not exists idx_deal_findings_found_at
  on public.deal_findings (found_at desc);

alter table public.deal_findings enable row level security;

drop policy if exists "deal_findings_auth_all" on public.deal_findings;
create policy "deal_findings_auth_all"
  on public.deal_findings
  for all
  to authenticated
  using (true)
  with check (true);

grant all privileges on table public.deal_findings to authenticated, service_role;
