-- =============================================================================
-- ESQUEMA MAESTRO SUPABASE - SISTEMA PERSONAL INTEGRAL (GEMELO DIGITAL)
-- =============================================================================

create extension if not exists pgcrypto;

-- Función genérica para mantener updated_at actualizado en tablas editables
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 1. published_catalog: Catálogo público de ofertas/comparativas (Web Estática)
-- -----------------------------------------------------------------------------
create table if not exists public.published_catalog (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  name text not null,
  benefit_summary text not null,
  net_value numeric,
  affiliate_url text not null,
  conditions text,
  is_active boolean default true,
  updated_at timestamptz default now()
);

create index if not exists idx_published_catalog_active_category
  on public.published_catalog (is_active, category);

create index if not exists idx_published_catalog_net_value
  on public.published_catalog (net_value desc nulls last);

drop trigger if exists trg_published_catalog_updated_at on public.published_catalog;
create trigger trg_published_catalog_updated_at
  before update on public.published_catalog
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 2. price_radar: Vigilancia de precios objetivo
-- -----------------------------------------------------------------------------
create table if not exists public.price_radar (
  id uuid primary key default gen_random_uuid(),
  product_name text not null,
  url text,
  target_price numeric,
  last_price numeric,
  store text,
  category text default 'todas',
  min_temp integer default 100,
  active boolean default true,
  last_checked_at timestamptz
);

create index if not exists idx_price_radar_active
  on public.price_radar (active, last_checked_at);

-- -----------------------------------------------------------------------------
-- 2b. deal_findings: Hallazgos estilo Chollómetro vinculados a price_radar
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 3. crypto_alerts: Alertas de criptomonedas
-- -----------------------------------------------------------------------------
create table if not exists public.crypto_alerts (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  condition text not null check (condition in ('above', 'below', 'signal')),
  threshold numeric,
  active boolean default true,
  last_triggered_at timestamptz
);

create index if not exists idx_crypto_alerts_active_symbol
  on public.crypto_alerts (active, symbol);

-- -----------------------------------------------------------------------------
-- 4. agenda_events: Agenda y calendario personal
-- -----------------------------------------------------------------------------
create table if not exists public.agenda_events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  event_date timestamptz not null,
  notes text,
  synced_google_cal boolean default false,
  google_event_id text,
  notified_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists idx_agenda_events_date
  on public.agenda_events (event_date asc);

create unique index if not exists idx_agenda_events_google_event_id
  on public.agenda_events (google_event_id)
  where google_event_id is not null;

-- -----------------------------------------------------------------------------
-- 5. inbox_notes: Bandeja rápida, tareas reales y lista de la compra
-- -----------------------------------------------------------------------------
create table if not exists public.inbox_notes (
  id uuid primary key default gen_random_uuid(),
  content text not null,
  category text default 'general',
  priority text default 'normal',
  due_date date,
  project text default 'personal',
  recurrence text,
  is_shopping boolean default false,
  remind_at timestamptz,
  notified_at timestamptz,
  done boolean default false,
  created_at timestamptz default now()
);

create index if not exists idx_inbox_notes_done_created
  on public.inbox_notes (done, created_at desc);

create index if not exists idx_inbox_notes_tasks_shopping
  on public.inbox_notes (done, is_shopping, due_date asc nulls last);

-- -----------------------------------------------------------------------------
-- 6. push_subscriptions: Suscripciones Web Push VAPID (iOS PWA)
-- -----------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text unique not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz default now()
);

-- -----------------------------------------------------------------------------
-- 7. running_activities: Carreras sincronizadas desde Strava / Intervals.icu
-- -----------------------------------------------------------------------------
create table if not exists public.running_activities (
  id uuid primary key default gen_random_uuid(),
  strava_id bigint unique,
  source text default 'apple_fitness',
  external_id text unique,
  name text not null,
  activity_date timestamptz not null,
  distance_km numeric not null,
  moving_time_sec integer not null,
  avg_pace_sec_km numeric,
  avg_hr numeric,
  max_hr numeric,
  elevation_gain numeric,
  avg_watts numeric,
  weighted_avg_watts numeric,
  max_watts numeric,
  avg_cadence numeric,
  avg_stride_length_m numeric,
  ground_contact_time_ms numeric,
  vertical_oscillation_cm numeric,
  elev_high numeric,
  elev_low numeric,
  calories integer,
  suffer_score numeric,
  splits_json jsonb,
  hr_zones_json jsonb,
  streams_json jsonb,
  device_name text,
  rpe_notes text,
  created_at timestamptz default now()
);

create index if not exists idx_running_activities_date
  on public.running_activities (activity_date desc);

-- -----------------------------------------------------------------------------
-- 8. training_plan: Plan de entrenamiento adaptativo con IA
-- -----------------------------------------------------------------------------
create table if not exists public.training_plan (
  id uuid primary key default gen_random_uuid(),
  planned_date date not null,
  session_type text not null,
  description text not null,
  target_distance_km numeric,
  target_pace text,
  status text default 'planned' check (status in ('planned', 'completed', 'skipped', 'adapted')),
  ai_adaptation_reason text,
  updated_at timestamptz default now()
);

create index if not exists idx_training_plan_date_status
  on public.training_plan (planned_date asc, status);

drop trigger if exists trg_training_plan_updated_at on public.training_plan;
create trigger trg_training_plan_updated_at
  before update on public.training_plan
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 9. twin_memory: Memoria persistente a largo plazo del Gemelo Digital
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 10. chat_conversations y chat_messages: Historial multi-hilo en la nube
-- -----------------------------------------------------------------------------
create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  title text not null default 'Nueva conversación',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_chat_conversations_updated
  on public.chat_conversations (updated_at desc);

drop trigger if exists trg_chat_conversations_updated_at on public.chat_conversations;
create trigger trg_chat_conversations_updated_at
  before update on public.chat_conversations
  for each row execute function public.set_updated_at();

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid references public.chat_conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  executed jsonb default '[]'::jsonb,
  source text default 'pwa',
  created_at timestamptz default now()
);

create index if not exists idx_chat_messages_created
  on public.chat_messages (created_at desc);

create index if not exists idx_chat_messages_conv_created
  on public.chat_messages (conversation_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 11. habits y habit_logs: Seguimiento de hábitos diarios
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 12. health_daily_metrics: Métricas diarias de Apple Health / Atajos iOS
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 13. gmail_processed: Registro de correos ya analizados desde Apps Script v3
-- -----------------------------------------------------------------------------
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

-- -----------------------------------------------------------------------------
-- 14. Radar Crypto X (Twitter): Perfiles, Posts y Resumen Diario IA
-- -----------------------------------------------------------------------------
create table if not exists public.crypto_x_profiles (
  id uuid primary key default gen_random_uuid(),
  handle text unique not null,
  display_name text,
  category text default 'general',
  rss_url text,
  notes text,
  active boolean default true,
  last_fetched_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists idx_crypto_x_profiles_active
  on public.crypto_x_profiles (active, handle);

insert into public.crypto_x_profiles (handle, display_name, category, active)
values
  ('realalphawhale', 'RealAlphaWhale', 'Whales & Alpha', true),
  ('royalkane_x', 'RoyalKane_X', 'Trading & Predicciones', true)
on conflict (handle) do nothing;

create table if not exists public.crypto_x_posts (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid references public.crypto_x_profiles(id) on delete cascade,
  tweet_id text unique not null,
  handle text not null,
  content text not null,
  posted_at timestamptz,
  url text,
  likes integer default 0,
  retweets integer default 0,
  fetched_at timestamptz default now()
);

create index if not exists idx_crypto_x_posts_posted
  on public.crypto_x_posts (posted_at desc, handle);

create table if not exists public.crypto_daily_digests (
  id uuid primary key default gen_random_uuid(),
  digest_date date unique not null,
  market_sentiment text default 'neutral' check (market_sentiment in ('alcista', 'bajista', 'mixto', 'neutral')),
  headline text not null,
  bullets jsonb default '[]'::jsonb,
  predictions jsonb default '[]'::jsonb,
  by_profile jsonb default '[]'::jsonb,
  posts_analyzed integer default 0,
  model_used text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_crypto_daily_digests_date
  on public.crypto_daily_digests (digest_date desc);

drop trigger if exists trg_crypto_daily_digests_updated_at on public.crypto_daily_digests;
create trigger trg_crypto_daily_digests_updated_at
  before update on public.crypto_daily_digests
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 15. app_integrations: Credenciales de conectores (Strava / Intervals.icu)
-- -----------------------------------------------------------------------------
create table if not exists public.app_integrations (
  provider text primary key,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);

drop trigger if exists trg_app_integrations_updated_at on public.app_integrations;
create trigger trg_app_integrations_updated_at
  before update on public.app_integrations
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- 16. aspect_notes: Notas personales privadas (sección Aspecto)
-- -----------------------------------------------------------------------------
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

-- =============================================================================
-- ROW LEVEL SECURITY (RLS)
-- =============================================================================

alter table public.published_catalog enable row level security;
alter table public.price_radar enable row level security;
alter table public.deal_findings enable row level security;
alter table public.crypto_alerts enable row level security;
alter table public.agenda_events enable row level security;
alter table public.inbox_notes enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.running_activities enable row level security;
alter table public.training_plan enable row level security;
alter table public.twin_memory enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;
alter table public.habits enable row level security;
alter table public.habit_logs enable row level security;
alter table public.health_daily_metrics enable row level security;
alter table public.gmail_processed enable row level security;
alter table public.crypto_x_profiles enable row level security;
alter table public.crypto_x_posts enable row level security;
alter table public.crypto_daily_digests enable row level security;
alter table public.app_integrations enable row level security;
alter table public.aspect_notes enable row level security;

-- published_catalog: lectura pública de activas; escritura solo autenticado
drop policy if exists "published_catalog_public_select" on public.published_catalog;
create policy "published_catalog_public_select"
  on public.published_catalog
  for select
  to anon, authenticated
  using (is_active = true);

drop policy if exists "published_catalog_auth_insert" on public.published_catalog;
create policy "published_catalog_auth_insert"
  on public.published_catalog
  for insert
  to authenticated
  with check (true);

drop policy if exists "published_catalog_auth_update" on public.published_catalog;
create policy "published_catalog_auth_update"
  on public.published_catalog
  for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "published_catalog_auth_delete" on public.published_catalog;
create policy "published_catalog_auth_delete"
  on public.published_catalog
  for delete
  to authenticated
  using (true);

-- Resto de tablas privadas: acceso completo únicamente para usuario autenticado
drop policy if exists "price_radar_auth_all" on public.price_radar;
create policy "price_radar_auth_all"
  on public.price_radar
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "deal_findings_auth_all" on public.deal_findings;
create policy "deal_findings_auth_all"
  on public.deal_findings
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "crypto_alerts_auth_all" on public.crypto_alerts;
create policy "crypto_alerts_auth_all"
  on public.crypto_alerts
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "agenda_events_auth_all" on public.agenda_events;
create policy "agenda_events_auth_all"
  on public.agenda_events
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "inbox_notes_auth_all" on public.inbox_notes;
create policy "inbox_notes_auth_all"
  on public.inbox_notes
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "push_subscriptions_auth_all" on public.push_subscriptions;
create policy "push_subscriptions_auth_all"
  on public.push_subscriptions
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "running_activities_auth_all" on public.running_activities;
create policy "running_activities_auth_all"
  on public.running_activities
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "training_plan_auth_all" on public.training_plan;
create policy "training_plan_auth_all"
  on public.training_plan
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "twin_memory_auth_all" on public.twin_memory;
create policy "twin_memory_auth_all"
  on public.twin_memory for all to authenticated using (true) with check (true);

drop policy if exists "chat_conversations_auth_all" on public.chat_conversations;
create policy "chat_conversations_auth_all"
  on public.chat_conversations for all to authenticated using (true) with check (true);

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

drop policy if exists "crypto_x_profiles_auth_all" on public.crypto_x_profiles;
create policy "crypto_x_profiles_auth_all"
  on public.crypto_x_profiles for all to authenticated using (true) with check (true);

drop policy if exists "crypto_x_posts_auth_all" on public.crypto_x_posts;
create policy "crypto_x_posts_auth_all"
  on public.crypto_x_posts for all to authenticated using (true) with check (true);

drop policy if exists "crypto_daily_digests_auth_all" on public.crypto_daily_digests;
create policy "crypto_daily_digests_auth_all"
  on public.crypto_daily_digests for all to authenticated using (true) with check (true);

drop policy if exists "app_integrations_auth_all" on public.app_integrations;
create policy "app_integrations_auth_all"
  on public.app_integrations for all to authenticated using (true) with check (true);

drop policy if exists "aspect_notes_auth_all" on public.aspect_notes;
create policy "aspect_notes_auth_all"
  on public.aspect_notes for all to authenticated using (true) with check (true);

-- Permisos explícitos de esquema y tablas para roles PostgREST (anon, authenticated, service_role)
grant usage on schema public to anon, authenticated, service_role;
grant select on public.published_catalog to anon;
grant all privileges on all tables in schema public to authenticated, service_role;
grant all privileges on all sequences in schema public to authenticated, service_role;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant all on sequences to authenticated, service_role;

-- =============================================================================
-- SEED DATA (Descomenta para cargar datos iniciales de ejemplo)
-- =============================================================================
-- insert into public.published_catalog
--   (category, name, benefit_summary, net_value, affiliate_url, conditions, is_active)
-- values
--   (
--     'Cuentas Remuneradas',
--     'Cuenta Remunerada Trade Republic 3,25% TAE',
--     'Intereses abonados mensualmente sin comisiones de mantenimiento y tarjeta virtual gratuita.',
--     325,
--     'https://ejemplo.com/afiliado/trade-republic',
--     'Remuneración hasta 50.000 €. Sin nómina obligatoria. IBAN español/europeo.',
--     true
--   ),
--   (
--     'Tarjetas Cashback',
--     'Tarjeta Cashback 1% Saveback',
--     '1% de devolución automática en compras del día a día reinvertido en plan de ahorro.',
--     180,
--     'https://ejemplo.com/afiliado/saveback',
--     'Requiere plan de ahorro mensual mínimo de 50 €. Máximo 15 €/mes de cashback.',
--     true
--   ),
--   (
--     'Crypto',
--     'Kraken Pro — Bono de bienvenida BTC',
--     'Comisiones maker desde 0,16% y bono de 20 € en Bitcoin tras primer depósito.',
--     20,
--     'https://ejemplo.com/afiliado/kraken',
--     'Válido para nuevos usuarios verificados con primer volumen superior a 100 €.',
--     true
--   ),
--   (
--     'Bancos',
--     'Cuenta Online Sin Comisiones + Bono Nómina',
--     '250 € netos de incentivo por domiciliar nómina y dos recibos durante 12 meses.',
--     250,
--     'https://ejemplo.com/afiliado/cuenta-nomina',
--     'Solo nuevos clientes. Permanencia de 12 meses con ingresos mínimos de 800 €/mes.',
--     true
--   );
--
-- insert into public.training_plan
--   (planned_date, session_type, description, target_distance_km, target_pace, status)
-- values
--   (current_date + 1, 'Rodaje Suave (Z2)', 'Carrera aeróbica cómoda controlando pulsaciones por debajo de 145 ppm.', 8.0, '5:25/km', 'planned'),
--   (current_date + 3, 'Series 5x1000m', '2 km calentamiento + 5x1000m con 90s trote suave + 1,5 km enfriamiento.', 9.5, '4:20/km', 'planned'),
--   (current_date + 5, 'Progresivo Aeróbico', 'Empezar suave los primeros 6 km y cerrar los últimos 3 km a ritmo medio.', 9.0, '4:55/km', 'planned'),
--   (current_date + 7, 'Tirada Larga', 'Sesión de resistencia continua en terreno mixto con hidratación a mitad.', 14.0, '5:15/km', 'planned');
