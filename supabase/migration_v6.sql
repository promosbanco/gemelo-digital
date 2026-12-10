-- =============================================================================
-- MIGRACIÓN v6 (GEMELO DIGITAL)
-- Sección discreta Aspecto: Notas personales aisladas (Nota / Rayada)
-- Script 100% idempotente (ejecutable varias veces sin error).
-- =============================================================================

create table if not exists public.aspect_notes (
  id uuid primary key default gen_random_uuid(),
  note_date date not null default current_date,
  kind text not null default 'nota' check (kind in ('nota', 'rayada')),
  content text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_aspect_notes_date_created
  on public.aspect_notes (note_date desc, created_at desc);

drop trigger if exists trg_aspect_notes_updated_at on public.aspect_notes;
create trigger trg_aspect_notes_updated_at
  before update on public.aspect_notes
  for each row execute function public.set_updated_at();

alter table public.aspect_notes enable row level security;

drop policy if exists "aspect_notes_auth_all" on public.aspect_notes;
create policy "aspect_notes_auth_all"
  on public.aspect_notes for all to authenticated using (true) with check (true);

grant usage on schema public to anon, authenticated, service_role;
grant all privileges on table public.aspect_notes to authenticated, service_role;
