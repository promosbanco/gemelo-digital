-- =============================================================================
-- MIGRACIÓN v3 (FASE 1 + FASE 3) - CEREBRO, HÁBITOS, COMPRA, SALUD Y GMAIL
-- Script 100% idempotente (ejecutable varias veces sin error).
-- =============================================================================

-- 1. twin_memory: Memoria persistente a largo plazo del Gemelo Digital
create table if not exists public.twin_memory (
  id uuid primary key default gen_random_uuid(),
  topic text not null,
  content text not null,
  category text default 'personal',
  pinned boolean default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create unique index if not exists idx_twin_memory_topic_lower
  on public.twin_memory (lower(topic));

drop trigger if exists trg_twin_memory_updated_at on public.twin_memory;
create trigger trg_twin_memory_updated_at
  before update on public.twin_memory
  for each row execute function public.set_updated_at();

-- 2. chat_messages: Historial persistente en la nube (PWA + Atajos iOS)
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  executed jsonb default '[]'::jsonb,
  source text default 'pwa',
  created_at timestamptz default now()
);

create index if not exists idx_chat_messages_created
  on public.chat_messages (created_at desc);

-- 3. habits y habit_logs: Seguimiento de hábitos diarios y rachas
create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  icon text default '✅',
  frequency text default 'daily',
  target_per_week integer default 7,
  active boolean default true,
  sort_order integer default 0,
  created_at timestamptz default now()
);

create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits(id) on delete cascade,
  log_date date not null,
  completed boolean default true,
  notes text,
  created_at timestamptz default now(),
  unique (habit_id, log_date)
);

create index if not exists idx_habit_logs_date
  on public.habit_logs (log_date desc, habit_id);

-- Semilla inicial de hábitos solo si la tabla está vacía
insert into public.habits (name, icon, frequency, target_per_week, sort_order)
select v.name, v.icon, v.frequency, v.target_per_week, v.sort_order
from (values
  ('Hidratación 2L', '💧', 'daily', 7, 1),
  ('Movilidad / Fuerza 15m', '🧘', 'daily', 5, 2),
  ('Dormir antes de 23:30', '😴', 'daily', 7, 3)
) as v(name, icon, frequency, target_per_week, sort_order)
where not exists (select 1 from public.habits);

-- 4. Extensión de inbox_notes para Tareas reales, Proyectos, Recurrencia y Lista de la Compra
alter table if exists public.inbox_notes
  add column if not exists priority text default 'normal',
  add column if not exists due_date date,
  add column if not exists project text default 'personal',
  add column if not exists recurrence text,
  add column if not exists is_shopping boolean default false;

create index if not exists idx_inbox_notes_tasks_shopping
  on public.inbox_notes (done, is_shopping, due_date asc nulls last);

-- 5. health_daily_metrics: Métricas diarias desde Apple Health / Atajos iOS
create table if not exists public.health_daily_metrics (
  id uuid primary key default gen_random_uuid(),
  metric_date date unique not null,
  steps integer,
  sleep_hours numeric,
  resting_hr numeric,
  hrv_ms numeric,
  weight_kg numeric,
  active_kcal integer,
  notes text,
  source text default 'ios_shortcut',
  updated_at timestamptz default now()
);

drop trigger if exists trg_health_daily_metrics_updated_at on public.health_daily_metrics;
create trigger trg_health_daily_metrics_updated_at
  before update on public.health_daily_metrics
  for each row execute function public.set_updated_at();

-- 6. gmail_processed: Control de correos ya escaneados por Apps Script v3
create table if not exists public.gmail_processed (
  id uuid primary key default gen_random_uuid(),
  message_id text unique not null,
  subject text,
  sender text,
  received_at timestamptz,
  extracted_summary text,
  created_at timestamptz default now()
);

create index if not exists idx_gmail_processed_created
  on public.gmail_processed (created_at desc);

-- 7. RLS y Permisos
alter table public.twin_memory enable row level security;
alter table public.chat_messages enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
alter table public.health_daily_metrics enable row level security;
alter table public.gmail_processed enable row level security;

drop policy if exists "twin_memory_auth_all" on public.twin_memory;
create policy "twin_memory_auth_all"
  on public.twin_memory for all to authenticated using (true) with check (true);

drop policy if exists "chat_messages_auth_all" on public.chat_messages;
create policy "chat_messages_auth_all"
  on public.chat_messages for all to authenticated using (true) with check (true);

drop policy if exists "habits_auth_all" on public.habits;
create policy "habits_auth_all"
  on public.habits for all to authenticated using (true) with check (true);

drop policy if exists "habit_logs_auth_all" on public.habit_logs;
create policy "habit_logs_auth_all"
  on public.habit_logs for all to authenticated using (true) with check (true);

drop policy if exists "health_daily_metrics_auth_all" on public.health_daily_metrics;
create policy "health_daily_metrics_auth_all"
  on public.health_daily_metrics for all to authenticated using (true) with check (true);

drop policy if exists "gmail_processed_auth_all" on public.gmail_processed;
create policy "gmail_processed_auth_all"
  on public.gmail_processed for all to authenticated using (true) with check (true);

grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to authenticated, service_role;
grant all privileges on all sequences in schema public to authenticated, service_role;
