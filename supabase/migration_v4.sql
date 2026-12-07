-- =============================================================================
-- MIGRACIÓN v4 (FASE 0 - GEMELO DIGITAL v6.0)
-- Multi-conversación, Running completo (potencia/cadencia/streams), Radar Crypto X
-- Script 100% idempotente (ejecutable varias veces sin error).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Multi-conversación en Chat con Gemini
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

alter table if exists public.chat_messages
  add column if not exists conversation_id uuid references public.chat_conversations(id) on delete cascade;

create index if not exists idx_chat_messages_conv_created
  on public.chat_messages (conversation_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 2. Running con métricas completas (Strava Detailed + Streams / Intervals.icu)
-- -----------------------------------------------------------------------------
alter table if exists public.running_activities
  add column if not exists avg_watts numeric,
  add column if not exists weighted_avg_watts numeric,
  add column if not exists max_watts numeric,
  add column if not exists avg_cadence numeric,
  add column if not exists avg_stride_length_m numeric,
  add column if not exists ground_contact_time_ms numeric,
  add column if not exists vertical_oscillation_cm numeric,
  add column if not exists elev_high numeric,
  add column if not exists elev_low numeric,
  add column if not exists calories integer,
  add column if not exists suffer_score numeric,
  add column if not exists splits_json jsonb,
  add column if not exists hr_zones_json jsonb,
  add column if not exists streams_json jsonb,
  add column if not exists device_name text;

-- -----------------------------------------------------------------------------
-- 3. Radar Crypto X (Twitter): Perfiles, Posts y Resumen Diario IA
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
-- 4. RLS y Permisos
-- -----------------------------------------------------------------------------
alter table public.chat_conversations enable row level security;
alter table public.crypto_x_profiles enable row level security;
alter table public.crypto_x_posts enable row level security;
alter table public.crypto_daily_digests enable row level security;

drop policy if exists "chat_conversations_auth_all" on public.chat_conversations;
create policy "chat_conversations_auth_all"
  on public.chat_conversations for all to authenticated using (true) with check (true);

drop policy if exists "crypto_x_profiles_auth_all" on public.crypto_x_profiles;
create policy "crypto_x_profiles_auth_all"
  on public.crypto_x_profiles for all to authenticated using (true) with check (true);

drop policy if exists "crypto_x_posts_auth_all" on public.crypto_x_posts;
create policy "crypto_x_posts_auth_all"
  on public.crypto_x_posts for all to authenticated using (true) with check (true);

drop policy if exists "crypto_daily_digests_auth_all" on public.crypto_daily_digests;
create policy "crypto_daily_digests_auth_all"
  on public.crypto_daily_digests for all to authenticated using (true) with check (true);

grant usage on schema public to anon, authenticated, service_role;
grant all privileges on all tables in schema public to authenticated, service_role;
grant all privileges on all sequences in schema public to authenticated, service_role;
