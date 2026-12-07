-- =============================================================================
-- MIGRACIÓN v5 (GEMELO DIGITAL v6.1)
-- Integraciones persistentes (Strava / Intervals.icu) + limpieza tweets obsoletos
-- Script 100% idempotente.
-- =============================================================================

create table if not exists public.app_integrations (
  provider text primary key,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);

drop trigger if exists trg_app_integrations_updated_at on public.app_integrations;
create trigger trg_app_integrations_updated_at
  before update on public.app_integrations
  for each row execute function public.set_updated_at();

alter table public.app_integrations enable row level security;

drop policy if exists "app_integrations_auth_all" on public.app_integrations;
create policy "app_integrations_auth_all"
  on public.app_integrations for all to authenticated using (true) with check (true);

grant usage on schema public to anon, authenticated, service_role;
grant all privileges on table public.app_integrations to authenticated, service_role;

-- Limpiar posts obsoletos (>14 días) para evitar ruido histórico antiguo en el digest
delete from public.crypto_x_posts
where posted_at is not null
  and posted_at < now() - interval '14 days';
